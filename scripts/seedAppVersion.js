require("dotenv").config();
const mongoose = require("mongoose");
const AppVersion = require("../src/api/model/AppVersion");

const records = [
  {
    platform: "android",
    minimumVersion: "1.18.0",
    storeUrl: "https://play.google.com/store/apps/details?id=com.teqnoor.coreflow.app",
    message: "Please update Coreflow to continue.",
  },
];

if (process.env.IOS_APP_STORE_ID) {
  records.push({
    platform: "ios",
    minimumVersion: "1.18.0",
    storeUrl: `https://apps.apple.com/app/id${process.env.IOS_APP_STORE_ID}`,
    message: "Please update Coreflow to continue.",
  });
}

(async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    for (const record of records) {
      await AppVersion.updateOne(
        { platform: record.platform },
        { $setOnInsert: record },
        { upsert: true }
      );
    }
    console.log(`Seeded: ${records.map((r) => r.platform).join(", ")}`);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();