const REQUIRED = [
    "MONGOURL",
    "JWT_ACCESS_SECRET",
    "JWT_REFRESH_SECRET",
    "CLOUDINARY_CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET",
];

/**
 * Checks configuration once at boot. In production a weak or missing setting stops the server,
 * in development it only prints a warning so local work is never blocked.
 */
const validateEnv = () => {
    const production = process.env.NODE_ENV === "production";
    const problems = [];
    const warnings = [];

    for (const key of REQUIRED) {
        if (!String(process.env[key] || "").trim()) problems.push(`${key} is not set`);
    }

    const access = String(process.env.JWT_ACCESS_SECRET || "");
    const refresh = String(process.env.JWT_REFRESH_SECRET || "");
    if (access && access.length < 32) problems.push("JWT_ACCESS_SECRET must be at least 32 characters");
    if (refresh && refresh.length < 32) problems.push("JWT_REFRESH_SECRET must be at least 32 characters");
    if (access && access === refresh) problems.push("JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different");

    if (production) {
        if (!String(process.env.ALLOWED_ORIGINS || "").trim()) {
            problems.push("ALLOWED_ORIGINS must list the admin panel URL(s) in production");
        } else if (/localhost|127\.0\.0\.1/.test(process.env.ALLOWED_ORIGINS)) {
            warnings.push("ALLOWED_ORIGINS contains localhost entries");
        }
        if (["true", "1"].includes(String(process.env.ALLOW_ADMIN_REGISTER || "").trim().toLowerCase())) {
            warnings.push("ALLOW_ADMIN_REGISTER is on — turn it off once the first admin exists");
        }
    }

    for (const message of warnings) console.warn(`[config] WARNING: ${message}`);
    if (!problems.length) return;

    const text = `[config] ${problems.join("; ")}`;
    if (production) {
        console.error(text);
        process.exit(1);
    }
    console.warn(`${text} (allowed in development only)`);
};

module.exports = { validateEnv };
