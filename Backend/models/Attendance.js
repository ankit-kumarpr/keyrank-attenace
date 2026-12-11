const mongoose = require("mongoose");

const photoSchema = new mongoose.Schema({
    url: { type: String, required: true, trim: true },
    publicId: { type: String, required: true, trim: true },
}, { _id: false });

const locationSchema = new mongoose.Schema({
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    // Distance from the company location at punch time
    distanceMeters: { type: Number, required: true, min: 0 },
    allowedRangeMeters: { type: Number, min: 0 },
}, { _id: false });

const punchSchema = new mongoose.Schema({
    time: { type: Date, required: true },
    // Required for employee self-punch; optional when admin sets attendance
    photo: { type: photoSchema, default: null },
    // Only for employee self-punch; admin-set punches have no location
    location: { type: locationSchema, default: null },
}, { _id: false });

const attendanceSchema = new mongoose.Schema({
    employee: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
    },
    // Calendar day in Asia/Kolkata, e.g. "2026-11-17"
    dateKey: {
        type: String,
        required: true,
        match: /^\d{4}-\d{2}-\d{2}$/,
    },
    punchIn: { type: punchSchema, default: null },
    punchOut: { type: punchSchema, default: null },
    status: {
        type: String,
        enum: ["OPEN", "COMPLETED", "ABSENT"],
        default: "OPEN",
        index: true,
    },
    // Who last changed this record (employee self-punch or admin edit)
    markedBy: {
        type: String,
        enum: ["EMPLOYEE", "ADMIN"],
        default: "EMPLOYEE",
    },
    workMinutes: { type: Number, default: 0, min: 0 },
    remark: { type: String, trim: true, maxlength: 500, default: "" },
}, { timestamps: true });

attendanceSchema.index({ employee: 1, dateKey: 1 }, { unique: true });
attendanceSchema.index({ dateKey: 1 });

module.exports = mongoose.model("Attendance", attendanceSchema);
