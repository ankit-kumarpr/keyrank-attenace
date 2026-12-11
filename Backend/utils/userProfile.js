const mongoose = require("mongoose");
const User = require("../models/User");

const loadUserProfile = async (userId, { employeesOnly = false } = {}) => {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
        const error = new Error("Invalid profile");
        error.status = 400;
        throw error;
    }
    const filter = { _id: userId };
    if (employeesOnly) filter.userType = "EMPLOYEE";
    const person = await User.findOne(filter)
        .select("-password -refreshToken")
        .populate("department", "name")
        .populate("designation", "name");
    if (!person) return null;

    return { data: person };
};

module.exports = { loadUserProfile };
