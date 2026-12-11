const { Readable } = require("stream");
const cloudinary = require("cloudinary").v2;
const multer = require("multer");

cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
});

const imageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
const employeeDocTypes = new Set([...imageTypes, "application/pdf"]);

/** Reads the real file type from its first bytes; the client-sent mimetype alone cannot be trusted. */
const sniffMimetype = (buffer) => {
    if (!buffer || buffer.length < 12) return null;
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
    if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
    if (buffer.toString("latin1", 0, 4) === "RIFF" && buffer.toString("latin1", 8, 12) === "WEBP") return "image/webp";
    if (buffer.toString("latin1", 4, 8) === "ftyp" && /^avi[fs]$/.test(buffer.toString("latin1", 8, 12))) return "image/avif";
    if (buffer.toString("latin1", 0, 5) === "%PDF-") return "application/pdf";
    return null;
};

const uploadedFiles = (req) => {
    if (req.file) return [req.file];
    if (Array.isArray(req.files)) return req.files;
    if (req.files && typeof req.files === "object") return Object.values(req.files).flat();
    return [];
};

/** Rejects any uploaded file whose content does not match an allowed type, and normalises its mimetype. */
const assertUploadContent = (req) => {
    for (const file of uploadedFiles(req)) {
        const actual = sniffMimetype(file.buffer);
        const allowed = file.mimetype === "application/pdf" ? employeeDocTypes : imageTypes;
        if (!actual || !allowed.has(actual) || (actual === "application/pdf") !== (file.mimetype === "application/pdf")) {
            return `${file.originalname || "File"} is not a valid ${file.mimetype === "application/pdf" ? "PDF" : "image"} file`;
        }
        file.mimetype = actual;
    }
    return null;
};

/** Wraps a multer handler so every accepted upload is also content-checked. */
const withContentCheck = (handler, describeError) => (req, res, next) => {
    handler(req, res, (error) => {
        if (error) return res.status(400).json({ success: false, message: describeError(error) });
        const problem = assertUploadContent(req);
        if (problem) return res.status(400).json({ success: false, message: problem });
        return next();
    });
};

const uploadProfilePhotoFile = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 3 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
        if (!imageTypes.has(file.mimetype)) {
            const error = new Error("Profile photo must be a jpg, png, webp, or avif image");
            error.status = 400;
            return cb(error);
        }
        cb(null, true);
    },
});

const receiveProfilePhoto = withContentCheck(
    uploadProfilePhotoFile.single("profilePhoto"),
    (error) => (error.code === "LIMIT_FILE_SIZE"
        ? "Profile photo must be 3 MB or smaller"
        : error.message || "Could not read the profile photo"),
);

const uploadCompanyLogoFile = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 3 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
        if (!imageTypes.has(file.mimetype)) {
            const error = new Error("Company logo must be a jpg, png, webp, or avif image");
            error.status = 400;
            return cb(error);
        }
        cb(null, true);
    },
});

const receiveCompanyLogo = withContentCheck(
    uploadCompanyLogoFile.single("logo"),
    (error) => (error.code === "LIMIT_FILE_SIZE"
        ? "Company logo must be 3 MB or smaller"
        : error.message || "Could not read the company logo"),
);

const uploadCompanyLogo = (file) => new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
        {
            folder: "crm/company-logos",
            resource_type: "image",
            transformation: [{ width: 512, height: 512, crop: "limit" }],
        },
        (error, result) => (error ? reject(error) : resolve(result))
    );
    Readable.from(file.buffer).pipe(stream);
});

const uploadEmployeePayload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: 9 },
    fileFilter: (req, file, cb) => {
        if (file.fieldname === "profilePhoto") {
            if (!imageTypes.has(file.mimetype)) {
                const error = new Error("Profile photo must be a jpg, png, webp, or avif image");
                error.status = 400;
                return cb(error);
            }
            return cb(null, true);
        }
        if (file.fieldname === "documents") {
            if (!employeeDocTypes.has(file.mimetype)) {
                const error = new Error("Document must be a PDF, jpg, png, webp, or avif file");
                error.status = 400;
                return cb(error);
            }
            return cb(null, true);
        }
        const error = new Error("Unknown upload field");
        error.status = 400;
        return cb(error);
    },
});

const receiveEmployeeFiles = withContentCheck(
    uploadEmployeePayload.fields([
        { name: "documents", maxCount: 8 },
        { name: "profilePhoto", maxCount: 1 },
    ]),
    (error) => (error.code === "LIMIT_FILE_SIZE"
        ? "Each file must be within the size limit (photo 3 MB / document 8 MB)"
        : error.message || "Could not read the upload"),
);

const uploadEmployeeFile = (file) => new Promise((resolve, reject) => {
    const resourceType = file.mimetype === "application/pdf" ? "raw" : "image";
    const stream = cloudinary.uploader.upload_stream(
        { folder: "crm/employee-documents", resource_type: resourceType },
        (error, result) => (error ? reject(error) : resolve(result))
    );
    Readable.from(file.buffer).pipe(stream);
});

const uploadProfilePhoto = (file) => new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
        {
            folder: "crm/profile-photos",
            resource_type: "image",
            transformation: [{ width: 512, height: 512, crop: "fill", gravity: "face" }],
        },
        (error, result) => (error ? reject(error) : resolve(result))
    );
    Readable.from(file.buffer).pipe(stream);
});

const uploadAttendancePhotoFile = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 3 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
        if (!imageTypes.has(file.mimetype)) {
            const error = new Error("Attendance photo must be a jpg, png, webp, or avif image");
            error.status = 400;
            return cb(error);
        }
        cb(null, true);
    },
});

const receiveAttendancePhoto = withContentCheck(
    uploadAttendancePhotoFile.single("photo"),
    (error) => (error.code === "LIMIT_FILE_SIZE"
        ? "Attendance photo must be 3 MB or smaller"
        : error.message || "Could not read the attendance photo"),
);

const uploadAdminAttendancePayload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 3 * 1024 * 1024, files: 2 },
    fileFilter: (req, file, cb) => {
        if (!["punchInPhoto", "punchOutPhoto"].includes(file.fieldname)) {
            const error = new Error("Unknown upload field");
            error.status = 400;
            return cb(error);
        }
        if (!imageTypes.has(file.mimetype)) {
            const error = new Error("Attendance photo must be a jpg, png, webp, or avif image");
            error.status = 400;
            return cb(error);
        }
        cb(null, true);
    },
});

const receiveAdminAttendanceFiles = withContentCheck(
    uploadAdminAttendancePayload.fields([
        { name: "punchInPhoto", maxCount: 1 },
        { name: "punchOutPhoto", maxCount: 1 },
    ]),
    (error) => (error.code === "LIMIT_FILE_SIZE"
        ? "Attendance photo must be 3 MB or smaller"
        : error.message || "Could not read the attendance photo"),
);

const uploadAttendancePhoto = (file) => new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
        { folder: "crm/attendance", resource_type: "image" },
        (error, result) => (error ? reject(error) : resolve(result))
    );
    Readable.from(file.buffer).pipe(stream);
});

const uploadLeaveAttachmentFile = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
        if (file.fieldname !== "attachment") {
            const error = new Error("Unknown upload field");
            error.status = 400;
            return cb(error);
        }
        if (!employeeDocTypes.has(file.mimetype)) {
            const error = new Error("Leave attachment must be a PDF, jpg, png, webp, or avif file");
            error.status = 400;
            return cb(error);
        }
        cb(null, true);
    },
});

const receiveLeaveAttachment = withContentCheck(
    uploadLeaveAttachmentFile.single("attachment"),
    (error) => (error.code === "LIMIT_FILE_SIZE"
        ? "Leave attachment must be 5 MB or smaller"
        : error.message || "Could not read the leave attachment"),
);

const uploadLeaveAttachment = (file) => new Promise((resolve, reject) => {
    const resourceType = file.mimetype === "application/pdf" ? "raw" : "image";
    const stream = cloudinary.uploader.upload_stream(
        { folder: "crm/leave-attachments", resource_type: resourceType },
        (error, result) => (error ? reject(error) : resolve(result))
    );
    Readable.from(file.buffer).pipe(stream);
});

const destroyCloudinaryFile = (publicId, resourceType) => {
    if (!publicId) return Promise.resolve();
    return cloudinary.uploader.destroy(publicId, { resource_type: resourceType || "image" }).catch(() => {});
};

module.exports = {
    receiveProfilePhoto,
    receiveCompanyLogo,
    receiveEmployeeFiles,
    receiveAttendancePhoto,
    receiveAdminAttendanceFiles,
    receiveLeaveAttachment,
    uploadEmployeeFile,
    uploadLeaveAttachment,
    uploadProfilePhoto,
    uploadCompanyLogo,
    uploadAttendancePhoto,
    destroyCloudinaryFile,
};
