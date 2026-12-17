require("dotenv").config();
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

(async () => {
  const core = await stripe.products.create({ name: "Core Flow Fit Core" });
  const premium = await stripe.products.create({ name: "Core Flow Fit Premium Coaching" });

  const prices = [
    { product: core.id, amount: 3500 },
    { product: premium.id, amount: 9900 },
    { product: premium.id, amount: 7900 },
  ];

  for (const p of prices) {
    const price = await stripe.prices.create({
      product: p.product,
      unit_amount: p.amount,
      currency: "gbp",
      recurring: { interval: "month" },
    });
    console.log(price.id, p.amount / 100);
  }
})().catch((error) => console.error(error.message));