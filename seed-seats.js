require("dotenv").config();
const mongoose = require("mongoose");
const FoundingSlot = require("./src/api/model/foundingslot");

(async () => {
  await mongoose.connect(process.env.MONGO_URI); // use your own connection variable name

  for (let seat = 1; seat <= 20; seat++) {
    await FoundingSlot.updateOne(
      { _id: seat },
      {
        $setOnInsert: {
          userId: new mongoose.Types.ObjectId(),
          status: "claimed",
          subscriptionId: "seed",
        },
      },
      { upsert: true }
    );
  }

  console.log("Seats filled:", await FoundingSlot.countDocuments());
  await mongoose.disconnect();
})();