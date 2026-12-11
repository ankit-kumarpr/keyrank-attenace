const jwt = require("jsonwebtoken");

const crypto = require("crypto");

const ALGORITHM = "HS256";

const generateAccessToken = (userId) => {
    return jwt.sign({ id: userId }, process.env.JWT_ACCESS_SECRET, {
        algorithm: ALGORITHM,
        expiresIn: process.env.ACCESS_TOKEN_EXPIRY || "15m",
    });
};

// jti keeps two refresh tokens issued in the same second distinct, so rotation always changes the stored hash
const generateRefreshToken = (userId) => {
    return jwt.sign({ id: userId }, process.env.JWT_REFRESH_SECRET, {
        algorithm: ALGORITHM,
        expiresIn: process.env.REFRESH_TOKEN_EXPIRY || "7d",
        jwtid: crypto.randomBytes(12).toString("hex"),
    });
};

const verifyAccessToken = (token) => {
    return jwt.verify(token, process.env.JWT_ACCESS_SECRET, { algorithms: [ALGORITHM] });
};

const verifyRefreshToken = (token) => {
    return jwt.verify(token, process.env.JWT_REFRESH_SECRET, { algorithms: [ALGORITHM] });
};

/** True when the token was issued before the user's last password change. */
const issuedBeforePasswordChange = (decoded, user) => {
    if (!user?.passwordChangedAt || !decoded?.iat) return false;
    return decoded.iat < Math.floor(new Date(user.passwordChangedAt).getTime() / 1000);
};

module.exports = {
    generateAccessToken,
    generateRefreshToken,
    verifyAccessToken,
    verifyRefreshToken,
    issuedBeforePasswordChange,
};
