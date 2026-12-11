const mongoose = require("mongoose");

const attendanceAuditSchema = new mongoose.Schema({
    attendance: { type: mongoose.Schema.Types.ObjectId, ref: "Attendance", index: true },
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    action: {
        type: String,
        enum: ["PUNCH_IN", "PUNCH_OUT", "MARK_ABSENT", "SET_PRESENT", "UPDATE"],
        required: true,
    },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    actorType: { type: String, enum: ["ADMIN", "EMPLOYEE"], required: true },
    before: { type: mongoose.Schema.Types.Mixed, default: null },
    after: { type: mongoose.Schema.Types.Mixed, default: null },
    remark: { type: String, trim: true, maxlength: 500, default: "" },
    ip: { type: String, default: "" },
    userAgent: { type: String, default: "", maxlength: 300 },
}, { timestamps: true });

attendanceAuditSchema.index({ employee: 1, dateKey: 1, createdAt: -1 });
attendanceAuditSchema.index({ actor: 1, createdAt: -1 });

module.exports = mongoose.model("AttendanceAudit", attendanceAuditSchema);
