const { body } = require("express-validator");

const addressValidation = [
    body("address.city").notEmpty().withMessage("City is required"),
    body("address.state").notEmpty().withMessage("State is required"),
    body("address.pincode")
        .notEmpty().withMessage("Pincode is required")
        .matches(/^[0-9]{6}$/).withMessage("Pincode must be exactly 6 digits"),
    body("address.locality").notEmpty().withMessage("Locality is required"),
    body("address.street").notEmpty().withMessage("Street is required"),
];

const phoneValidation = body("phone")
    .notEmpty().withMessage("Phone is required")
    .matches(/^[0-9]{10}$/).withMessage("Phone number must be exactly 10 digits");

const registerValidator = [
    body("name").notEmpty().withMessage("Name is required").isLength({ min: 2 }).withMessage("Name must be at least 2 characters"),
    body("email").isEmail().withMessage("Provide a valid email").normalizeEmail(),
    phoneValidation,
    body("password")
        .isString().withMessage("Password is required")
        .isLength({ min: 8, max: 64 }).withMessage("Password must be 8-64 characters")
        .matches(/[A-Za-z]/).withMessage("Password must contain a letter")
        .matches(/\d/).withMessage("Password must contain a number"),
    ...addressValidation,
];

const employeeCreateValidator = [
    body("name").notEmpty().withMessage("Name is required").isLength({ min: 2 }).withMessage("Name must be at least 2 characters"),
    body("email").isEmail().withMessage("Provide a valid email").normalizeEmail(),
    phoneValidation,
    ...addressValidation,
];

const loginValidator = [
    body("password")
        .isString().withMessage("Password is required")
        .notEmpty().withMessage("Password is required")
        .isLength({ max: 128 }).withMessage("Invalid credentials"),
    body().custom((_, { req }) => {
        const email = String(req.body.email || "").trim();
        const employeeId = String(req.body.employeeId || "").trim();
        if (!email && !employeeId) {
            throw new Error("Email or employee ID is required");
        }
        return true;
    }),
];

module.exports = {
    registerValidator,
    employeeCreateValidator,
    loginValidator,
};
