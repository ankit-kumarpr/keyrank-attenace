const mongoose = require("mongoose");

const attachmentSchema = new mongoose.Schema({
    name: { type: String, trim: true, maxlength: 120, default: "" },
    url: { type: String, required: true, trim: true },
    publicId: { type: String, required: true, trim: true },
    resourceType: { type: String, default: "image" },
    format: { type: String, default: "" },
}, { _id: false });

const leaveSchema = new mongoose.Schema({
    employee: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
    },
    leaveType: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "LeaveType",
        required: true,
    },
    durationType: {
        type: String,
        enum: ["FULL_DAY", "HALF_DAY", "MULTI_DAY"],
        required: true,
    },
    halfDaySession: {
        type: String,
        enum: ["FIRST_HALF", "SECOND_HALF", null],
        default: null,
    },
    // Calendar days in Asia/Kolkata, e.g. "2026-11-17"; toDate === fromDate for single-day leaves
    fromDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    toDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    totalDays: { type: Number, required: true, min: 0.5 },
    // Balance year, taken from fromDate
    year: { type: Number, required: true },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    attachment: { type: attachmentSchema, default: null },
    status: {
        type: String,
        enum: ["PENDING", "APPROVED", "REJECTED"],
        default: "PENDING",
    },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: "" },
    adminRemark: { type: String, trim: true, maxlength: 500, default: "" },
    appliedBy: {
        type: String,
        enum: ["EMPLOYEE", "ADMIN"],
        default: "EMPLOYEE",
    },
    actionBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
    },
    actionAt: { type: Date, default: null },
}, { timestamps: true });

leaveSchema.index({ employee: 1, fromDate: -1 });
leaveSchema.index({ employee: 1, leaveType: 1, year: 1, status: 1 });
leaveSchema.index({ status: 1, createdAt: -1 });
leaveSchema.index({ fromDate: 1, toDate: 1 });

module.exports = mongoose.model("Leave", leaveSchema);
