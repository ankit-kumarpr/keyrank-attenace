const mongoose = require("mongoose");

const addressSchema = new mongoose.Schema({
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    pincode: { type: String, required: true, trim: true },
    locality: { type: String, required: true, trim: true },
    street: { type: String, required: true, trim: true },
    landmark: { type: String, trim: true },
}, { _id: false });

const companyProfileSchema = new mongoose.Schema({
    // Singleton key — always "default"
    key: { type: String, required: true, unique: true, default: "default" },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    logo: {
        url: { type: String, trim: true },
        publicId: { type: String, trim: true },
    },
    address: { type: addressSchema, required: true },
    location: {
        latitude: { type: Number, required: true, min: -90, max: 90 },
        longitude: { type: Number, required: true, min: -180, max: 180 },
    },
    /** Radius (meters) inside which employees can mark attendance */
    attendanceRangeMeters: { type: Number, required: true, min: 10, max: 50000, default: 100 },
    // Optional; when unset attendance is not compared against office hours
    officeTimings: {
        type: new mongoose.Schema({
            startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):([0-5]\d)$/ },
            endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):([0-5]\d)$/ },
            graceMinutes: { type: Number, min: 0, max: 180, default: 0 },
        }, { _id: false }),
        default: null,
    },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true });

module.exports = mongoose.model("CompanyProfile", companyProfileSchema);
