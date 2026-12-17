const mongoose = require("mongoose");

// One document per founding seat. _id is the seat number (1-20).
const foundingSlotSchema = new mongoose.Schema(
  {
    _id: { type: Number },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    status: { type: String, enum: ["reserved", "claimed"], default: "reserved" },
    reservedUntil: { type: Date },
    subscriptionId: { type: String },
  },
  { timestamps: true }
);

module.exports = mongoose.model("FoundingSlot", foundingSlotSchema);