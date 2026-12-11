const crypto = require("crypto");
const User = require("../models/User");
const { clearAuthUser } = require("../middlewares/auth.middleware");
const { generateAccessToken, generateRefreshToken, verifyRefreshToken, issuedBeforePasswordChange } = require("../utils/tokenUtils");
const { assertStrongPassword, burnPasswordCheck } = require("../utils/password");
const { loadUserProfile } = require("../utils/userProfile");
const { uploadProfilePhoto, destroyCloudinaryFile } = require("../config/cloudinary");
const { assertPhone, normalizeAddress } = require("../utils/fieldRules");

const parseRegisterPayload = (req, res, next) => {
    if (typeof req.body.address === "string") {
        try {
            req.body.address = JSON.parse(req.body.address);
        } catch {
            return res.status(400).json({ success: false, message: "Address is not valid" });
        }
    }
    next();
};

const saveProfilePhoto = async (file) => {
    if (!file) return null;
    const result = await uploadProfilePhoto(file);
    return { url: result.secure_url, publicId: result.public_id };
};

const timingSafeCompare = (a, b) => {
    try {
        return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
    } catch {
        return false;
    }
};

const hashToken = (value) => crypto.createHash("sha256").update(String(value)).digest("hex");

const accessMaxAge = () => {
    const match = String(process.env.ACCESS_TOKEN_EXPIRY || "15m").match(/^(\d+)([mhd])$/);
    if (!match) return 15 * 60 * 1000;
    const amount = Number(match[1]);
    const unit = match[2] === "h" ? 60 * 60 * 1000 : match[2] === "d" ? 24 * 60 * 60 * 1000 : 60 * 1000;
    return amount * unit;
};

const cookieBase = () => {
    const production = process.env.NODE_ENV === "production";
    return {
        httpOnly: true,
        secure: production,
        sameSite: production ? "none" : "lax",
    };
};

const setAuthCookies = (res, accessToken, refreshToken) => {
    const base = cookieBase();
    res.cookie("accessToken", accessToken, { ...base, maxAge: accessMaxAge() });
    res.cookie("refreshToken", refreshToken, { ...base, maxAge: 7 * 24 * 60 * 60 * 1000 });
};

const clearAuthCookies = (res) => {
    const base = cookieBase();
    res.clearCookie("accessToken", base);
    res.clearCookie("refreshToken", base);
};

/** Issues a fresh token pair, stores the refresh hash on the user (not saved here) and sets cookies. */
const issueSession = (res, user) => {
    const accessToken = generateAccessToken(user._id);
    const refreshToken = generateRefreshToken(user._id);
    user.refreshToken = hashToken(refreshToken);
    setAuthCookies(res, accessToken, refreshToken);
    return { accessToken, refreshToken };
};

/** Sets a new self-chosen password and starts a fresh session for the current device only. */
const applyNewPassword = (res, user, newPassword) => {
    user.password = newPassword;
    user.passwordChangedAt = new Date();
    user.mustChangePassword = false;
    return issueSession(res, user);
};

const isAdminRegisterAllowed = () => {
    const flag = String(process.env.ALLOW_ADMIN_REGISTER || "").trim().toLowerCase();
    if (flag === "true" || flag === "1") return true;
    // Development: allow first admin bootstrap when flag unset
    if (process.env.NODE_ENV !== "production") return true;
    return false;
};

const assertStrongAdminSecret = (secret) => {
    const configured = String(process.env.ADMIN_CREATION_SECRET || "");
    if (configured.length < 32) {
        const error = new Error("Server ADMIN_CREATION_SECRET must be at least 32 characters");
        error.status = 500;
        throw error;
    }
    if (!secret || !timingSafeCompare(String(secret), configured)) {
        const error = new Error("Invalid admin creation secret");
        error.status = 403;
        throw error;
    }
};

const registerAdmin = async (req, res, next) => {
    try {
        if (!isAdminRegisterAllowed()) {
            return res.status(403).json({
                success: false,
                message: "Admin registration is disabled. Set ALLOW_ADMIN_REGISTER=true only for one-time bootstrap.",
                code: "ADMIN_REGISTER_DISABLED",
            });
        }

        const { admin_secret, name, email, phone, password, address } = req.body;

        try {
            assertStrongAdminSecret(admin_secret);
        } catch (error) {
            return res.status(error.status || 403).json({ success: false, message: error.message });
        }

        // One-time by default: once an ADMIN exists, block more public admin creates
        const allowMultiple = String(process.env.ALLOW_MULTIPLE_ADMINS || "").trim().toLowerCase() === "true";
        if (!allowMultiple) {
            const adminCount = await User.countDocuments({ userType: "ADMIN" });
            if (adminCount > 0) {
                return res.status(403).json({
                    success: false,
                    message: "Admin already exists. Public admin register is one-time only. Disable ALLOW_ADMIN_REGISTER after bootstrap.",
                    code: "ADMIN_ALREADY_EXISTS",
                });
            }
        }

        const existingUser = await User.findOne({ $or: [{ email }, { phone }] });
        if (existingUser) {
            return res.status(409).json({ success: false, message: "User with email or phone already exists" });
        }

        let profilePhoto = null;
        try {
            profilePhoto = await saveProfilePhoto(req.file);
        } catch (error) {
            return res.status(error.status || 500).json({ success: false, message: error.message || "Could not save profile photo" });
        }

        try {
            const newAdmin = await User.create({
                name,
                email,
                phone,
                password,
                address,
                profilePhoto: profilePhoto || undefined,
                userType: "ADMIN",
            });

            res.status(201).json({
                success: true,
                message: "Admin created successfully. Turn OFF ALLOW_ADMIN_REGISTER in production now.",
                data: {
                    id: newAdmin._id,
                    name: newAdmin.name,
                    email: newAdmin.email,
                    profilePhoto: newAdmin.profilePhoto,
                },
            });
        } catch (error) {
            if (profilePhoto?.publicId) await destroyCloudinaryFile(profilePhoto.publicId);
            throw error;
        }
    } catch (error) {
        next(error);
    }
};

const login = async (req, res, next) => {
    try {
        const password = req.body.password;
        const email = String(req.body.email || "").trim().toLowerCase();
        const employeeId = String(req.body.employeeId || "").trim().toLowerCase();

        let user = null;
        if (email) {
            user = await User.findOne({ email })
                .populate("department", "name")
                .populate("designation", "name");
        } else if (employeeId) {
            user = await User.findOne({ employeeId, userType: "EMPLOYEE" })
                .populate("department", "name")
                .populate("designation", "name");
        }

        if (!user) {
            await burnPasswordCheck(password);
            return res.status(401).json({ success: false, message: "Invalid credentials" });
        }

        const isMatch = await user.matchPassword(password);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: "Invalid credentials" });
        }

        // Status is only revealed to someone who already knows the password
        if (user.status === "BLOCKED") {
            return res.status(403).json({ success: false, message: "Account is blocked. Contact support." });
        }

        if (user.status === "INACTIVE") {
            return res.status(403).json({ success: false, message: "Account is not active. Contact support." });
        }

        // Accounts created before this flag existed still use the phone number as password
        if (user.userType === "EMPLOYEE" && !user.passwordChangedAt && password === String(user.phone)) {
            user.mustChangePassword = true;
        }

        const { accessToken, refreshToken } = issueSession(res, user);
        await user.save();

        const userData = {
            id: user._id,
            userType: user.userType,
            name: user.name,
            email: user.email,
            phone: user.phone,
            ...(user.employeeId && { employeeId: user.employeeId }),
            ...(user.department && { department: user.department }),
            ...(user.designation && { designation: user.designation }),
            ...(user.profilePhoto?.url && { profilePhoto: user.profilePhoto }),
            mustChangePassword: Boolean(user.mustChangePassword),
        };

        res.status(200).json({
            success: true,
            message: "Login successful",
            data: {
                user: userData,
                accessToken,
                refreshToken,
                mustChangePassword: Boolean(user.mustChangePassword),
            },
        });
    } catch (error) {
        next(error);
    }
};

const refreshToken = async (req, res, next) => {
    try {
        const raw = req.cookies?.refreshToken || req.body?.refreshToken;
        const token = typeof raw === "string" ? raw : "";
        if (!token) {
            return res.status(401).json({ success: false, message: "No refresh token provided" });
        }

        let decoded;
        try {
            decoded = verifyRefreshToken(token);
        } catch (err) {
            if (err.name === "TokenExpiredError") {
                return res.status(401).json({
                    success: false,
                    message: "Refresh token expired — please login again",
                    code: "REFRESH_TOKEN_EXPIRED",
                });
            }
            return res.status(401).json({ success: false, message: "Invalid refresh token" });
        }

        const user = await User.findById(decoded.id);
        const presented = hashToken(token);

        if (!user || !user.refreshToken || !timingSafeCompare(user.refreshToken, presented)) {
            if (user) {
                user.refreshToken = null;
                await user.save();
            }
            return res.status(401).json({
                success: false,
                message: "Invalid refresh token — please login again",
                code: "TOKEN_REUSE_DETECTED",
            });
        }

        if (user.status !== "ACTIVE" || issuedBeforePasswordChange(decoded, user)) {
            user.refreshToken = null;
            await user.save();
            clearAuthCookies(res);
            return res.status(401).json({
                success: false,
                message: "Session ended — please login again",
                code: "SESSION_REVOKED",
            });
        }

        const { accessToken: newAccessToken, refreshToken: newRefreshToken } = issueSession(res, user);
        await user.save();

        res.status(200).json({
            success: true,
            message: "Token refreshed",
            data: {
                accessToken: newAccessToken,
                refreshToken: newRefreshToken,
            },
        });
    } catch (error) {
        next(error);
    }
};

const logout = async (req, res, next) => {
    try {
        await User.updateOne({ _id: req.user._id }, { $unset: { refreshToken: "" } });
        clearAuthUser(req.user._id);
        clearAuthCookies(res);

        res.status(200).json({ success: true, message: "Logged out successfully" });
    } catch (error) {
        next(error);
    }
};

const getMe = async (req, res, next) => {
    try {
        const user = await User.findById(req.user.id)
            .select("-password -refreshToken")
            .populate("department", "name")
            .populate("designation", "name");

        if (!user) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        res.status(200).json({ success: true, data: user });
    } catch (error) {
        next(error);
    }
};

const getMyProfile = async (req, res, next) => {
    try {
        const profile = await loadUserProfile(req.user._id || req.user.id);
        if (!profile) {
            return res.status(404).json({ success: false, message: "Profile not found" });
        }

        const user = profile.data?.toObject ? profile.data.toObject() : { ...profile.data };
        const isAdmin = user.userType === "ADMIN";
        const canEditOwn = isAdmin
            ? ["name", "email", "phone", "password", "address", "profilePhoto"]
            : ["profilePhoto"];

        res.status(200).json({
            success: true,
            data: user,
            meta: {
                canEditOwnFields: canEditOwn,
                note: isAdmin
                    ? "Admins can update all of their profile details."
                    : "You can only change your profile photo. Admins can edit other employee details.",
            },
        });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

const parseAddressBody = (raw) => {
    if (raw == null || raw === "") return null;
    if (typeof raw === "object") return raw;
    if (typeof raw === "string") {
        try {
            return JSON.parse(raw);
        } catch {
            const error = new Error("Address is not valid JSON");
            error.status = 400;
            throw error;
        }
    }
    return null;
};

const updateMyProfile = async (req, res, next) => {
    try {
        const user = await User.findById(req.user._id || req.user.id);
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const isAdmin = user.userType === "ADMIN";
        let session = null;
        const removePhoto = String(req.body.removeProfilePhoto || "") === "1"
            || String(req.body.removeProfilePhoto || "").toLowerCase() === "true";

        // Employees: photo-only (existing rule)
        if (!isAdmin) {
            const blocked = ["name", "email", "phone", "password", "address", "department", "designation", "salary", "joiningDate", "dob", "responsibility", "status", "employeeId"];
            const attempted = blocked.filter((key) => Object.prototype.hasOwnProperty.call(req.body, key) && req.body[key] !== undefined && req.body[key] !== "");
            if (attempted.length) {
                return res.status(400).json({
                    success: false,
                    message: `You cannot change these fields on your own profile: ${attempted.join(", ")}. Only profile photo is allowed.`,
                });
            }
            if (!req.file && !removePhoto) {
                return res.status(400).json({
                    success: false,
                    message: "Send a profile photo (profilePhoto) or set removeProfilePhoto=true",
                });
            }
        }

        // Admin: full self-update (except role/status/employee fields)
        if (isAdmin) {
            const forbidden = ["userType", "status", "employeeId", "department", "designation", "salary", "joiningDate", "dob", "responsibility", "documents"];
            const triedForbidden = forbidden.filter((key) => Object.prototype.hasOwnProperty.call(req.body, key) && req.body[key] !== undefined && req.body[key] !== "");
            if (triedForbidden.length) {
                return res.status(400).json({
                    success: false,
                    message: `These fields cannot be updated: ${triedForbidden.join(", ")}`,
                });
            }

            if (req.body.name !== undefined && String(req.body.name).trim() !== "") {
                const name = String(req.body.name).trim();
                if (name.length < 2) {
                    return res.status(400).json({ success: false, message: "Name must be at least 2 characters" });
                }
                user.name = name;
            }

            if (req.body.email !== undefined && String(req.body.email).trim() !== "") {
                const emailNorm = String(req.body.email).trim().toLowerCase();
                const emailTaken = await User.findOne({ email: emailNorm, _id: { $ne: user._id } }).select("_id");
                if (emailTaken) {
                    return res.status(409).json({ success: false, message: "Email already in use" });
                }
                user.email = emailNorm;
            }

            if (req.body.phone !== undefined && String(req.body.phone).trim() !== "") {
                try {
                    assertPhone(req.body.phone);
                } catch (error) {
                    return res.status(error.status || 400).json({ success: false, message: error.message });
                }
                const phoneTaken = await User.findOne({ phone: String(req.body.phone).trim(), _id: { $ne: user._id } }).select("_id");
                if (phoneTaken) {
                    return res.status(409).json({ success: false, message: "Phone already in use" });
                }
                user.phone = String(req.body.phone).trim();
            }

            if (Object.prototype.hasOwnProperty.call(req.body, "address") && req.body.address !== undefined && req.body.address !== "") {
                let address;
                try {
                    address = parseAddressBody(req.body.address);
                    user.address = normalizeAddress(address);
                } catch (error) {
                    return res.status(error.status || 400).json({ success: false, message: error.message });
                }
            }

            const newPassword = req.body.newPassword || req.body.password;
            const currentPassword = req.body.currentPassword;
            if (newPassword !== undefined && String(newPassword).trim() !== "") {
                if (!currentPassword) {
                    return res.status(400).json({ success: false, message: "Current password is required to set a new password" });
                }
                const ok = await user.matchPassword(String(currentPassword));
                if (!ok) {
                    return res.status(400).json({ success: false, message: "Current password is incorrect" });
                }
                try {
                    assertStrongPassword(String(newPassword), user);
                } catch (error) {
                    return res.status(error.status || 400).json({ success: false, message: error.message });
                }
                session = applyNewPassword(res, user, String(newPassword));
            }
        }

        const oldPhotoPublicId = user.profilePhoto?.publicId;
        let nextPhoto = null;
        let photoChanged = false;

        if (req.file) {
            try {
                nextPhoto = await saveProfilePhoto(req.file);
            } catch (error) {
                return res.status(error.status || 500).json({ success: false, message: error.message || "Could not save profile photo" });
            }
            user.profilePhoto = nextPhoto;
            photoChanged = true;
        } else if (removePhoto) {
            user.profilePhoto = undefined;
            photoChanged = true;
        }

        if (isAdmin) {
            const hasFieldUpdate = ["name", "email", "phone", "address", "newPassword", "password", "currentPassword"]
                .some((key) => Object.prototype.hasOwnProperty.call(req.body, key) && req.body[key] !== undefined && req.body[key] !== "");
            if (!hasFieldUpdate && !photoChanged) {
                return res.status(400).json({
                    success: false,
                    message: "No update fields provided. Send name, email, phone, address, password, or a profile photo.",
                });
            }
        }

        try {
            await user.save();
        } catch (error) {
            if (nextPhoto?.publicId) await destroyCloudinaryFile(nextPhoto.publicId);
            throw error;
        }

        if (photoChanged && oldPhotoPublicId) {
            await destroyCloudinaryFile(oldPhotoPublicId);
        }

        clearAuthUser(user._id);

        const saved = user.toObject();
        delete saved.password;
        delete saved.refreshToken;

        res.status(200).json({
            success: true,
            message: isAdmin ? "Profile updated successfully" : "Profile photo updated successfully",
            data: saved,
            ...(session ? { tokens: session } : {}),
        });
    } catch (error) {
        next(error);
    }
};

// @desc    Change my own password (employee or admin). Other devices are signed out.
// @route   POST /api/v1/employee/change-password, POST /api/v1/auth/change-password
// @access  Private
const changeMyPassword = async (req, res, next) => {
    try {
        const { currentPassword, newPassword } = req.body || {};
        const user = await User.findById(req.user._id || req.user.id);
        if (!user) return res.status(404).json({ success: false, message: "User not found" });

        if (typeof currentPassword !== "string" || !currentPassword) {
            return res.status(400).json({ success: false, message: "Current password is required" });
        }
        if (!(await user.matchPassword(currentPassword))) {
            return res.status(400).json({ success: false, message: "Current password is incorrect" });
        }
        try {
            assertStrongPassword(newPassword, user);
        } catch (error) {
            return res.status(error.status || 400).json({ success: false, message: error.message });
        }
        if (newPassword === currentPassword) {
            return res.status(400).json({ success: false, message: "New password must be different from the current one" });
        }

        const tokens = applyNewPassword(res, user, newPassword);
        await user.save();
        clearAuthUser(user._id);

        res.status(200).json({
            success: true,
            message: "Password updated successfully",
            data: { ...tokens, mustChangePassword: false },
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    changeMyPassword,
    parseRegisterPayload,
    registerAdmin,
    login,
    refreshToken,
    logout,
    getMe,
    getMyProfile,
    updateMyProfile,
};
