const mongoose = require("mongoose");

const leaveTypeSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        maxlength: 60,
    },
    // Short code shown in UI, e.g. "CL", "SL", "EL"
    code: {
        type: String,
        required: true,
        unique: true,
        uppercase: true,
        trim: true,
        maxlength: 10,
    },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    // Suggested yearly quota; actual per-employee quota lives in LeaveAllocation
    defaultDays: { type: Number, min: 0, max: 365, default: 0 },
    isPaid: { type: Boolean, default: true },
    allowHalfDay: { type: Boolean, default: true },
    status: {
        type: String,
        enum: ["ACTIVE", "INACTIVE"],
        default: "ACTIVE",
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
    },
}, { timestamps: true });

leaveTypeSchema.index({ status: 1 });

module.exports = mongoose.model("LeaveType", leaveTypeSchema);
