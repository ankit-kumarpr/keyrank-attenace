const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

const passwordChangeLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `pwd:${req.user?._id || ipKeyGenerator(req.ip)}`,
    message: { success: false, message: "Too many password change attempts. Try again after 15 minutes." },
});

module.exports = { passwordChangeLimiter };
