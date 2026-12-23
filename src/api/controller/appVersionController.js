const AppVersion = require("../model/AppVersion");

const PLATFORMS = ["ios", "android"];
const INVALID_PLATFORM = { success: false, message: "platform must be ios or android" };

exports.getAppVersion = async (req, res) => {
  try {
    const { platform, version } = req.query;

    if (!PLATFORMS.includes(platform)) {
      return res.status(400).json(INVALID_PLATFORM);
    }

    console.log(`Version check: platform=${platform} version=${version}`);

    const record = await AppVersion.findOne({ platform }).lean();
    if (!record) {
      return res.status(404).json({ success: false, message: "Version config not found" });
    }

    res.set("Cache-Control", "no-store");
    return res.status(200).json({
      success: true,
      minimumVersion: record.minimumVersion,
      storeUrl: record.storeUrl,
      message: record.message,
    });
  } catch (error) {
    console.error("getAppVersion error:", error);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

exports.updateAppVersion = async (req, res) => {
  try {
    const { platform } = req.params;

    if (!PLATFORMS.includes(platform)) {
      return res.status(400).json(INVALID_PLATFORM);
    }

    const updates = {};
    for (const field of ["minimumVersion", "storeUrl", "message"]) {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    }

    const record = await AppVersion.findOneAndUpdate({ platform }, updates, {
      new: true,
      runValidators: true,
    });

    if (!record) {
      return res.status(404).json({ success: false, message: "Version config not found" });
    }

    return res.status(200).json({ success: true, data: record });
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ success: false, message: error.message });
    }
    console.error("updateAppVersion error:", error);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};