const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const addressSchema = new mongoose.Schema({
    city: { type: String, required: true },
    state: { type: String, required: true },
    pincode: { type: String, required: true },
    locality: { type: String, required: true },
    street: { type: String, required: true },
    landmark: { type: String },
}, { _id: false });

const documentSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 80 },
    url: { type: String, required: true, trim: true },
    publicId: { type: String, required: true, trim: true },
    resourceType: { type: String, default: "image" },
    format: { type: String, default: "" },
}, { _id: true });

const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    phone: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    userType: {
        type: String,
        enum: ["ADMIN", "EMPLOYEE"],
        required: true,
    },
    status: {
        type: String,
        enum: ["ACTIVE", "INACTIVE", "BLOCKED"],
        default: "ACTIVE",
    },
    address: { type: addressSchema, required: true },
    profilePhoto: {
        url: { type: String, trim: true },
        publicId: { type: String, trim: true },
    },

    employeeId: { type: String, unique: true, sparse: true },
    department: { type: mongoose.Schema.Types.ObjectId, ref: "Department" },
    designation: { type: mongoose.Schema.Types.ObjectId, ref: "Designation" },
    salary: { type: Number, min: 0 },
    joiningDate: { type: Date },
    dob: { type: Date },
    responsibility: { type: String, trim: true, maxlength: 20000 },
    documents: { type: [documentSchema], default: [] },

    refreshToken: { type: String },
    // Set once the user picks their own password; tokens issued before this moment stop working
    passwordChangedAt: { type: Date, default: null },
    // True while the account still uses the default password (phone number)
    mustChangePassword: { type: Boolean, default: false },
}, { timestamps: true });

userSchema.index({ userType: 1, status: 1 });
userSchema.index({ department: 1 });
userSchema.index({ name: 1 });

userSchema.pre("save", async function () {
    if (!this.isModified("password")) return;
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.matchPassword = async function (enteredPassword) {
    if (typeof enteredPassword !== "string" || !enteredPassword || enteredPassword.length > 128) return false;
    return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model("User", userSchema);
