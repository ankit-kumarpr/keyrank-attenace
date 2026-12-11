const mongoose = require("mongoose");

const leaveAllocationSchema = new mongoose.Schema({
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
    year: { type: Number, required: true, min: 2000, max: 2100 },
    allocated: {
        type: Number,
        required: true,
        min: 0,
        max: 365,
        validate: {
            validator: (v) => Number.isInteger(v * 2),
            message: "Allocated days must be a multiple of 0.5",
        },
    },
    note: { type: String, trim: true, maxlength: 300, default: "" },
    assignedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
    },
}, { timestamps: true });

leaveAllocationSchema.index({ employee: 1, leaveType: 1, year: 1 }, { unique: true });
leaveAllocationSchema.index({ leaveType: 1, year: 1 });
leaveAllocationSchema.index({ year: 1 });

module.exports = mongoose.model("LeaveAllocation", leaveAllocationSchema);
