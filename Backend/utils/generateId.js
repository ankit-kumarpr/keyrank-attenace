const Counter = require("../models/Counter");

/**
 * Generates employee IDs like emp0001, emp0002
 */
const generateEmployeeId = async () => {
    const counter = await Counter.findOneAndUpdate(
        { id: "EMP" },
        { $inc: { seq: 1 } },
        { returnDocument: "after", upsert: true }
    );

    return `emp${String(counter.seq).padStart(4, "0")}`;
};

module.exports = generateEmployeeId;
