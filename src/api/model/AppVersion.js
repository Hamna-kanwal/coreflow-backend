const mongoose = require("mongoose");

const appVersionSchema = new mongoose.Schema(
  {
    platform: {
      type: String,
      required: true,
      unique: true,
      enum: ["ios", "android"],
    },
    minimumVersion: {
      type: String,
      required: true,
      trim: true,
      match: [/^\d+(\.\d+)*$/, "minimumVersion must contain digits and dots only"],
    },
    storeUrl: {
      type: String,
      required: true,
      trim: true,
      match: [/^https:\/\/\S+$/, "storeUrl must be an https link"],
    },
    message: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("AppVersion", appVersionSchema);