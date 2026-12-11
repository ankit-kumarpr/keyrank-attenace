const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_DEPTH = 10;

/** Drops MongoDB operator keys ("$gt", "a.b") and prototype-pollution keys from user input, in place. */
const clean = (value, depth = 0) => {
    if (depth > MAX_DEPTH || value === null || typeof value !== "object") return;
    if (Buffer.isBuffer(value)) return;
    for (const key of Object.keys(value)) {
        if (key.startsWith("$") || key.includes(".") || BLOCKED_KEYS.has(key)) {
            delete value[key];
        } else {
            clean(value[key], depth + 1);
        }
    }
};

const sanitizeInput = (req, res, next) => {
    clean(req.body);
    clean(req.params);
    next();
};

module.exports = { sanitizeInput, clean };
