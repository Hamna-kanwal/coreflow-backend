require("dotenv").config();
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

const [subscriptionId, paymentMethod = "pm_card_visa"] = process.argv.slice(2);

(async () => {
  if (!process.env.STRIPE_SECRET_KEY.startsWith("sk_test_")) {
    throw new Error("Not a test key. Stopping.");
  }

  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const setupIntentId =
    typeof subscription.pending_setup_intent === "string"
      ? subscription.pending_setup_intent
      : subscription.pending_setup_intent?.id;

  if (setupIntentId) {
    const result = await stripe.setupIntents.confirm(setupIntentId, { payment_method: paymentMethod });
    console.log("Setup intent:", result.status);
    return;
  }

  const invoiceId =
    typeof subscription.latest_invoice === "string"
      ? subscription.latest_invoice
      : subscription.latest_invoice?.id;

  const invoice = await stripe.invoices.pay(invoiceId, { payment_method: paymentMethod });
  console.log("Invoice:", invoice.status);
})().catch((error) => console.error("Result:", error.message));