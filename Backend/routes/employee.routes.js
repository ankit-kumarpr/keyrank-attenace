const express = require("express");
const rateLimit = require("express-rate-limit");
const router = express.Router();

const {
    punchIn,
    punchOut,
    getToday,
    getMySummary,
} = require("../controllers/attendance.controller");
const { getMyProfile, updateMyProfile, changeMyPassword } = require("../controllers/auth.controller");
const { passwordChangeLimiter } = require("../middlewares/rateLimit.middleware");
const { getCompanyProfile } = require("../controllers/company.controller");
const { authenticate, authorize } = require("../middlewares/auth.middleware");
const { receiveAttendancePhoto, receiveProfilePhoto, receiveLeaveAttachment } = require("../config/cloudinary");
const {
    getMyLeaveBalance,
    applyLeave,
    getMyLeaves,
    getMyLeaveById,
    updateMyLeave,
    deleteMyLeave,
} = require("../controllers/leave.controller");

const punchLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `punch:${req.user._id}`,
    message: { success: false, message: "Too many punch attempts. Try again in a few minutes." },
});

router.use(authenticate, authorize("EMPLOYEE"));

router.get("/profile", getMyProfile);
router.patch("/profile", receiveProfilePhoto, updateMyProfile);
router.post("/change-password", passwordChangeLimiter, changeMyPassword);

router.get("/company-profile", getCompanyProfile);

router.get("/attendance/today", getToday);
router.get("/attendance/summary", getMySummary);
router.post("/attendance/punch-in", punchLimiter, receiveAttendancePhoto, punchIn);
router.post("/attendance/punch-out", punchLimiter, receiveAttendancePhoto, punchOut);

router.get("/leaves/balance", getMyLeaveBalance);
router.post("/leaves/apply", receiveLeaveAttachment, applyLeave);
router.get("/leaves/list", getMyLeaves);
router.get("/leaves/details/:id", getMyLeaveById);
router.patch("/leaves/update/:id", receiveLeaveAttachment, updateMyLeave);
router.delete("/leaves/:id", deleteMyLeave);

module.exports = router;
