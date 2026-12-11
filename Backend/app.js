require("dotenv").config();
const express = require("express");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const compression = require("compression");
const { connectDB } = require("./config/db");
const { validateEnv } = require("./utils/env");
const { sanitizeInput } = require("./middlewares/sanitize.middleware");

validateEnv();

const app = express();

app.set("trust proxy", process.env.NODE_ENV === "production" ? 1 : false);

connectDB();

app.use(
    helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'"],
                imgSrc: ["'self'", "data:"],
                connectSrc: ["'self'"],
                fontSrc: ["'self'"],
                objectSrc: ["'none'"],
                frameSrc: ["'none'"],
                upgradeInsecureRequests: [],
            },
        },
        hsts: {
            maxAge: 31536000,
            includeSubDomains: true,
            preload: true,
        },
        referrerPolicy: { policy: "strict-origin-when-cross-origin" },
        noSniff: true,
        xssFilter: true,
        hidePoweredBy: true,
        frameguard: { action: "deny" },
    })
);

const allowedOrigins = (process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(",").map((o) => o.trim().replace(/\/+$/, ""))
    : ["http://localhost:3000", "http://localhost:5173"]
).filter(Boolean);

app.use(
    cors({
        origin(origin, callback) {
            if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
            return callback(new Error("CORS policy: this website is not allowed"));
        },
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization", "Accept"],
        exposedHeaders: ["X-RateLimit-Limit", "X-RateLimit-Remaining"],
        maxAge: 86400,
    })
);

app.use(compression({ level: 6, threshold: 1024 }));
app.use(express.json({ limit: "256kb" }));
app.use(express.urlencoded({ extended: false, limit: "256kb" }));
app.use(cookieParser());
app.use(sanitizeInput);
app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

const { ipKeyGenerator } = require("express-rate-limit");
const crypto = require("crypto");

const globalLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 800,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
        const header = req.headers.authorization || "";
        const secret = header.startsWith("Bearer ") ? header.slice(7) : (req.cookies?.accessToken || "");
        if (secret) return `user:${crypto.createHash("sha256").update(secret).digest("hex").slice(0, 24)}`;
        return `ip:${ipKeyGenerator(req.ip)}`;
    },
    message: {
        success: false,
        message: "Too many requests. Please try again after 10 minutes",
    },
    skip: (req) => req.path === "/api/v1/health",
});
app.use(globalLimiter);

app.use("/api/v1/auth", require("./routes/auth.routes"));
app.use("/api/v1/admin", require("./routes/admin.routes"));
app.use("/api/v1/employee", require("./routes/employee.routes"));

app.get("/api/v1/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "API is running",
        timestamp: new Date().toISOString(),
    });
});

app.use((req, res) => {
    res.status(404).json({ success: false, message: "Route not found" });
});

app.use((err, req, res, next) => {
    if (err.message && err.message.startsWith("CORS policy")) {
        return res.status(403).json({ success: false, message: err.message });
    }

    if (err.type === "entity.parse.failed") {
        return res.status(400).json({ success: false, message: "Request body is not valid JSON" });
    }
    if (err.type === "entity.too.large") {
        return res.status(413).json({ success: false, message: "Request body is too large" });
    }

    if (err.name === "CastError") {
        return res.status(400).json({
            success: false,
            message: `Invalid ${err.path}: not a valid value`,
        });
    }

    if (err.code === 11000) {
        const field = Object.keys(err.keyValue || {})[0] || "field";
        return res.status(409).json({
            success: false,
            message: `This ${field} already exists`,
        });
    }

    if (err.name === "ValidationError") {
        const messages = Object.values(err.errors).map((e) => e.message);
        return res.status(400).json({
            success: false,
            message: messages.join(", "),
        });
    }

    if (err.name === "JsonWebTokenError") {
        return res.status(401).json({ success: false, message: "Invalid token" });
    }
    if (err.name === "TokenExpiredError") {
        return res.status(401).json({ success: false, message: "Token expired", code: "TOKEN_EXPIRED" });
    }

    const status = Number(err.status || err.statusCode) || 500;
    const serverError = status >= 500;
    if (serverError) console.error(`[${new Date().toISOString()}] ERROR ${status} ${req.method} ${req.originalUrl}:`, err.stack || err.message);

    res.status(status).json({
        success: false,
        message: serverError && process.env.NODE_ENV === "production"
            ? "Internal Server Error"
            : (err.message || "Internal Server Error"),
    });
});

module.exports = app;
