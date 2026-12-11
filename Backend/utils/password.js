const bcrypt = require("bcryptjs");

const MIN_LENGTH = 8;
const MAX_LENGTH = 64;

// Hash of a random value, compared against when the account does not exist so the response time does not reveal it
const DUMMY_HASH = bcrypt.hashSync("keyrank-dummy-password-value", 12);

const httpError = (status, message) => {
    const error = new Error(message);
    error.status = status;
    return error;
};

/** Rules for any password a person chooses themselves. Throws a 400 error with a readable message. */
const assertStrongPassword = (password, { phone, email, employeeId } = {}) => {
    if (typeof password !== "string") throw httpError(400, "New password is required");
    if (password.length < MIN_LENGTH) throw httpError(400, `New password must be at least ${MIN_LENGTH} characters`);
    if (password.length > MAX_LENGTH) throw httpError(400, `New password must be at most ${MAX_LENGTH} characters`);
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        throw httpError(400, "New password must contain at least one letter and one number");
    }
    const lower = password.toLowerCase();
    const personal = [phone, employeeId, String(email || "").split("@")[0]]
        .map((v) => String(v || "").trim().toLowerCase())
        .filter((v) => v.length >= 4);
    if (personal.some((v) => lower.includes(v))) {
        throw httpError(400, "New password must not contain your phone number, email or employee ID");
    }
};

const burnPasswordCheck = (password) => bcrypt.compare(String(password || ""), DUMMY_HASH).then(() => false);

module.exports = { assertStrongPassword, burnPasswordCheck, MIN_LENGTH };
