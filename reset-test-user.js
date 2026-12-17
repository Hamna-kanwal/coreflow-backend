require("dotenv").config();
const mongoose = require("mongoose");
const User = require("./src/api/model/user");
const FoundingSlot = require("./src/api/model/foundingslot");

const TEST_EMAIL = "hamnakanwal725@gmail.com";

(async () => {
  await mongoose.connect(process.env.MONGO_URI); // use your own connection variable name

  const user = await User.findOne({ email: TEST_EMAIL });
  if (!user) throw new Error("User not found");

  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        isSubscriptionActive: false,
        hasUsedTrial: false,
        isFoundingMember: false,
        cancelAtPeriodEnd: false,
      },
      $unset: {
        subscriptionPlan: 1,
        subscriptionStartDate: 1,
        subscriptionEndDate: 1,
        stripeCustomerId: 2,
        stripeSubscriptionId: 2,
        coachNotifiedFor: 1,
      },
    }
  );

  await FoundingSlot.deleteOne({ userId: user._id });

  console.log("Reset done for", TEST_EMAIL);
  await mongoose.disconnect();
})().catch((error) => console.error(error.message));