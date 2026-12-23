const express = require("express");
const { getAppVersion, updateAppVersion } = require("../controller/appVersionController");
const { isAuthenticated, verifyAdmin } = require("../middleware/isAuthenticated");

const router = express.Router();

router.get("/version", getAppVersion);
router.put("/version/:platform", isAuthenticated, verifyAdmin, updateAppVersion);

module.exports = router;