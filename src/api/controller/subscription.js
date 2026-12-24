const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY, {
  apiVersion: "2025-03-31.basil",
});
const nodemailer = require("nodemailer");
const User = require("../model/user");
const Payment = require("../model/payment");
const FoundingSlot = require("../model/foundingslot");

const TRIAL_DAYS = 7;
const FOUNDING_LIMIT = 20;
const RESERVATION_MINUTES = 30;
const FOUNDING_START = new Date(process.env.FOUNDING_START || "2027-01-01T00:00:00Z");
const FOUNDING_END = new Date(process.env.FOUNDING_END || "2027-02-01T00:00:00Z");
const FOUNDING_PREVIEW_EMAILS = ["usama02@yopmail.com,hamnakanwal725@gmail.com"];

const isFoundingPreviewUser = (user) =>
  FOUNDING_PREVIEW_EMAILS.includes(String(user?.email || "").trim().toLowerCase());

// productName must match the product name in the Stripe dashboard exactly.
const PLANS = {
  core: {
    label: "Core Flow Fit Core",
    productName: "Core Flow Fit Core",
    price: 35,
    features: ["Full access to workout videos"],
  },
  premium: {
    label: "Core Flow Fit Premium Coaching",
    productName: "Core Flow Fit Premium Coaching",
    price: 99,
    foundingPrice: 79,
    features: [
      "Everything in Core",
      "Direct WhatsApp access to your coach",
      "Written nutrition plan",
    ],
  },
};

const getTransporter = () =>
  nodemailer.createTransport({
    host: "smtp.hostinger.com",
    port: 465,
    secure: true,
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  });

const priceCache = {};

// Finds the active monthly GBP price in Stripe by product name and amount.
const findPriceId = async (productName, amountInPounds) => {
  const cacheKey = `${productName}:${amountInPounds}`;
  if (priceCache[cacheKey]) return priceCache[cacheKey];

  const { data } = await stripe.prices.list({
    active: true,
    type: "recurring",
    currency: "gbp",
    limit: 100,
    expand: ["data.product"],
  });

  const match = data.find(
    (price) =>
      price.unit_amount === amountInPounds * 100 &&
      price.recurring?.interval === "month" &&
      price.product?.name === productName
  );

  if (!match) {
    throw new Error(`No active Stripe price found for ${productName} at £${amountInPounds}`);
  }

  priceCache[cacheKey] = match.id;
  return match.id;
};

const isFoundingWindow = () => {
  const now = new Date();
  return now >= FOUNDING_START && now < FOUNDING_END;
};

const getSpotsLeft = async (user) => {
  if (isFoundingPreviewUser(user)) return 1;

  if (!isFoundingWindow()) return 0;
  const own = await FoundingSlot.findOne({ userId: user._id });
  if (own) return own.status === "claimed" ? 0 : 1;
  const taken = await FoundingSlot.countDocuments({
    $or: [{ status: "claimed" }, { reservedUntil: { $gt: new Date() } }],
  });
  return Math.max(FOUNDING_LIMIT - taken, 0);
};

const cancelIfOpen = async (subscriptionId) => {
  if (!subscriptionId) return;
  try {
    const sub = await stripe.subscriptions.retrieve(subscriptionId);
    if (!["canceled", "incomplete_expired"].includes(sub.status)) {
      await stripe.subscriptions.cancel(subscriptionId);
    }
  } catch (error) {
    if (error.code !== "resource_missing") throw error;
  }
};

// Atomically holds one founding seat so that no more than 20 can ever be sold.
const reserveFoundingSlot = async (user) => {
  if (isFoundingPreviewUser(user)) return { preview: true };

  if (!isFoundingWindow()) return null;

  const reservedUntil = new Date(Date.now() + RESERVATION_MINUTES * 60 * 1000);

  const own = await FoundingSlot.findOne({ userId: user._id });
  if (own) {
    if (own.status === "claimed") return null;
    own.reservedUntil = reservedUntil;
    await own.save();
    return own;
  }

  for (let seat = 1; seat <= FOUNDING_LIMIT; seat++) {
    try {
      return await FoundingSlot.create({ _id: seat, userId: user._id, reservedUntil });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }

  // All seats are used: take over an abandoned reservation if there is one.
  const expired = await FoundingSlot.findOneAndUpdate(
    { status: "reserved", reservedUntil: { $lt: new Date() } },
    { $set: { userId: user._id, reservedUntil }, $unset: { subscriptionId: 1 } },
    { new: false }
  );
  if (!expired) return null;

  await cancelIfOpen(expired.subscriptionId);
  return FoundingSlot.findById(expired._id);
};

const getPlans = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    const spotsLeft = await getSpotsLeft(user);

    return res.status(200).json({
      success: true,
      currency: "gbp",
      trialDays: user.hasUsedTrial ? 0 : TRIAL_DAYS,
      plans: [
        {
          key: "core",
          label: PLANS.core.label,
          price: PLANS.core.price,
          features: PLANS.core.features,
        },
        {
          key: "premium",
          label: PLANS.premium.label,
          price: spotsLeft > 0 ? PLANS.premium.foundingPrice : PLANS.premium.price,
          regularPrice: PLANS.premium.price,
          isFoundingPrice: spotsLeft > 0,
          features: PLANS.premium.features,
        },
      ],
    });
  } catch (error) {
    console.error("GET PLANS ERROR:", error);
    return res.status(500).json({ success: false, message: "Unable to load plans" });
  }
};

const createPaymentIntent = async (req, res) => {
  try {
    const { plan } = req.body; // "core" | "premium"
    const config = PLANS[plan];
    if (!config) {
      return res.status(400).json({ success: false, message: "Invalid or missing plan" });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    if (user.isSubscriptionActive && user.subscriptionEndDate > new Date()) {
      return res.status(400).json({ success: false, message: "You already have an active plan" });
    }

    let customerId = user.stripeCustomerId;

    if (customerId) {
      try {
        await stripe.customers.retrieve(customerId);
      } catch (error) {
        if (error.code !== "resource_missing") throw error;
        customerId = null;
      }
    }

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: user.fullname,
        metadata: { userId: String(user._id) },
      });
      customerId = customer.id;
      user.stripeCustomerId = customerId;
      await user.save();
    }

    // Remove any earlier unfinished attempt before creating a new one.
    await cancelIfOpen(user.stripeSubscriptionId);

    const slot = plan === "premium" ? await reserveFoundingSlot(user) : null;
    const trialDays = user.hasUsedTrial ? 0 : TRIAL_DAYS;

    const priceId = await findPriceId(
      config.productName,
      slot ? config.foundingPrice : config.price
    );

    const subscription = await stripe.subscriptions.create({
      customer: customerId,
      items: [{ price: priceId }],
      payment_behavior: "default_incomplete",
      payment_settings: {
        payment_method_types: ["card"],
        save_default_payment_method: "on_subscription",
      },
      ...(trialDays && {
        trial_period_days: trialDays,
        trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
      }),
      metadata: { userId: String(user._id), plan, founding: slot ? "yes" : "no" },
      expand: ["pending_setup_intent", "latest_invoice.confirmation_secret"],
    });

    user.stripeSubscriptionId = subscription.id;
    if (trialDays) user.hasUsedTrial = true;
    await user.save();

    if (slot?._id) {
      await FoundingSlot.updateOne({ _id: slot._id }, { subscriptionId: subscription.id });
    }

    const setupSecret = subscription.pending_setup_intent?.client_secret;

    return res.status(200).json({
      success: true,
      type: setupSecret ? "setup" : "payment",
      clientSecret: setupSecret || subscription.latest_invoice?.confirmation_secret?.client_secret,
      subscriptionId: subscription.id,
      plan,
      amount: slot ? config.foundingPrice : config.price,
      trialDays,
      isFoundingPrice: Boolean(slot),
    });
  } catch (error) {
    console.error("CREATE SUBSCRIPTION ERROR:", error);
    return res.status(500).json({ success: false, message: "Unable to create subscription" });
  }
};

// Emails the coach once for each new Premium subscription.
const notifyCoach = async (user, subscription) => {
  const claim = await User.updateOne(
    { _id: user._id, coachNotifiedFor: { $ne: subscription.id } },
    { $set: { coachNotifiedFor: subscription.id } }
  );
  if (!claim.modifiedCount) return;

  try {
    await getTransporter().sendMail({
      from: `"CoreFlowFit" <${process.env.EMAIL_USER}>`,
      to: process.env.COACH_EMAIL,
      subject: "New Premium Coaching member",
      text: [
        "A new member has joined Premium Coaching.",
        "",
        `Name: ${user.fullname}`,
        `Email: ${user.email}`,
        `Phone: ${user.phonenumber || "Not provided"}`,
        `Status: ${subscription.status === "trialing" ? "Free trial" : "Paid"}`,
        "",
        "Please contact them on WhatsApp and send their nutrition plan.",
      ].join("\n"),
    });
  } catch (error) {
    console.error("COACH EMAIL ERROR:", error);
    await User.updateOne({ _id: user._id }, { $unset: { coachNotifiedFor: 1 } });
  }
};

// Keeps the user record in line with Stripe.
const syncSubscription = async (subscription) => {
  const user = await User.findOne({ stripeSubscriptionId: subscription.id });
  if (!user) return null;

  const isLive =
    subscription.status === "active" ||
    subscription.status === "trialing";

  if (isLive) {
    const periodEnd = subscription.items.data[0].current_period_end;
    user.isSubscriptionActive = true;
    user.subscriptionPlan = subscription.metadata.plan;
    user.subscriptionStartDate = new Date(subscription.start_date * 1000);
    // One extra day so a delayed renewal webhook does not lock the user out.
    user.subscriptionEndDate = new Date((periodEnd + 86400) * 1000);
    user.cancelAtPeriodEnd = subscription.cancel_at_period_end;
    if (subscription.status === "trialing") user.hasUsedTrial = true;

    if (subscription.metadata.founding === "yes") {
      user.isFoundingMember = true;
      await FoundingSlot.updateOne(
        { userId: user._id },
        { $set: { status: "claimed" }, $unset: { reservedUntil: 1 } }
      );
    }
  } else if (
    ["canceled", "unpaid", "past_due", "paused", "incomplete", "incomplete_expired"].includes(subscription.status)
  ) {
    user.isSubscriptionActive = false;
    user.subscriptionEndDate = null;
    user.subscriptionPlan = null;
  }

  await user.save();

  if (isLive && subscription.metadata.plan === "premium") {
    await notifyCoach(user, subscription);
  }
  return user;
};

const verifyMobilePayment = async (req, res) => {
  try {
    const { subscriptionId } = req.body;
    if (!subscriptionId) {
      return res.status(400).json({ success: false, message: "subscriptionId is required" });
    }

    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    if (subscription.metadata.userId !== String(req.user.id)) {
      return res.status(403).json({ success: false, message: "Not allowed" });
    }

    const user = await syncSubscription(subscription);

    return res.status(200).json({
      paymentStatus: Boolean(user?.isSubscriptionActive),
      plan: user?.subscriptionPlan || null,
      subscriptionEndDate: user?.subscriptionEndDate || null,
    });
  } catch (error) {
    console.error("VERIFY PAYMENT ERROR:", error);
    return res.status(500).json({ paymentStatus: false });
  }
};

const recordInvoice = async (invoice) => {
  if (!invoice.amount_paid) return; // Skip the zero-value trial invoice.
  if (await Payment.findOne({ sessionId: invoice.id })) return;

  const user = await User.findOne({ stripeCustomerId: invoice.customer });
  if (!user) return;

  const subscriptionId =
    invoice.parent?.subscription_details?.subscription || invoice.subscription;
  if (!subscriptionId) return;

  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const plan = subscription.metadata.plan;
  if (!PLANS[plan]) return;

  await Payment.create({
    userId: user._id,
    sessionId: invoice.id,
    amount: invoice.amount_paid,
    status: "succeeded",
    plan,
    discountPercent: 0,
    durationDays: 30,
  });

  try {
    await getTransporter().sendMail({
      from: `"CoreFlowFit" <${process.env.EMAIL_USER}>`,
      to: user.email,
      subject: "Payment Successful",
      html: `
        <h2>Payment Confirmation</h2>
        <p>Dear ${user.fullname},</p>
        <p>Your payment of £${(invoice.amount_paid / 100).toFixed(2)} has been successfully received.</p>
        <p>Plan: <b>${PLANS[plan].label}</b></p>
        <p>Thank you for your purchase</p>
      `,
    });
  } catch (mailError) {
    console.error("PAYMENT EMAIL ERROR:", mailError);
  }
};

const stripeWebhook = async (req, res) => {
  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    return res.status(400).send(`Webhook error: ${error.message}`);
  }

  try {
    const object = event.data.object;
    if (event.type.startsWith("customer.subscription.")) {
      // Fetch the latest state because events can arrive out of order.
      await syncSubscription(await stripe.subscriptions.retrieve(object.id));
    } else if (event.type === "invoice.paid") {
      await recordInvoice(object);
    }
    return res.status(200).json({ received: true });
  } catch (error) {
    console.error("WEBHOOK ERROR:", error);
    return res.status(500).json({ received: false });
  }
};

const cancelSubscription = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user?.stripeSubscriptionId) {
      return res.status(404).json({ success: false, message: "No subscription found" });
    }

    await stripe.subscriptions.update(user.stripeSubscriptionId, { cancel_at_period_end: true });
    user.cancelAtPeriodEnd = true;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Your subscription will end at the close of the current period",
    });
  } catch (error) {
    console.error("CANCEL SUBSCRIPTION ERROR:", error);
    return res.status(500).json({ success: false, message: "Unable to cancel subscription" });
  }
};

// The WhatsApp link is returned only to active Premium members.
const getCoachingAccess = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    const isPremium = user?.isSubscriptionActive && user.subscriptionPlan === "premium";

    if (!isPremium) {
      return res.status(403).json({ success: false, message: "Premium Coaching is required" });
    }

    return res.status(200).json({
      success: true,
      whatsappUrl: `https://wa.me/${process.env.PREMIUM_WHATSAPP_NUMBER}`,
    });
  } catch (error) {
    console.error("COACHING ACCESS ERROR:", error);
    return res.status(500).json({ success: false, message: "Unable to load coaching access" });
  }
};

module.exports = {
  getPlans,
  createPaymentIntent,
  verifyMobilePayment,
  cancelSubscription,
  getCoachingAccess,
  stripeWebhook,
  cancelIfOpen,
};