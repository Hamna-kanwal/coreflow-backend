require("dotenv").config();
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

stripe.webhookEndpoints
  .create({
  url: "https://www.api.coreflowfit.com/api/v1/stripe/webhook",
    enabled_events: [
      "customer.subscription.created",
      "customer.subscription.updated",
      "customer.subscription.deleted",
      "invoice.paid",
    ],
  })
  .then((endpoint) => {
    console.log("Webhook ID:", endpoint.id);
    console.log("Signing secret:", endpoint.secret);
  })
  .catch((error) => console.error(error.message));