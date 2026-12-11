const mongoose = require("mongoose");
const User = require("../models/User");
const Department = require("../models/Department");
const Designation = require("../models/Designation");
const Leave = require("../models/Leave");
const LeaveAllocation = require("../models/LeaveAllocation");
const generateEmployeeId = require("../utils/generateId");
const { clearAuthUser } = require("../middlewares/auth.middleware");
const { loadUserProfile } = require("../utils/userProfile");
const { uploadEmployeeFile, uploadProfilePhoto, destroyCloudinaryFile } = require("../config/cloudinary");
const { sendEmployeeWelcome } = require("../utils/mailer");
const { assertPhone, normalizeAddress } = require("../utils/fieldRules");

const getUploadedDocs = (req) => {
    if (Array.isArray(req.files)) return req.files;
    return req.files?.documents || [];
};

const getUploadedProfilePhoto = (req) => {
    if (req.file) return req.file;
    return req.files?.profilePhoto?.[0] || null;
};

const saveProfilePhoto = async (file) => {
    if (!file) return null;
    const result = await uploadProfilePhoto(file);
    return { url: result.secure_url, publicId: result.public_id };
};

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parsePagination = (page, limit) => {
    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 100);
    const skip = (pageNum - 1) * limitNum;
    return { pageNum, limitNum, skip };
};

const parseEmployeePayload = (req, res, next) => {
    if (typeof req.body.address === "string") {
        try {
            req.body.address = JSON.parse(req.body.address);
        } catch {
            return res.status(400).json({ success: false, message: "Address is not valid" });
        }
    }
    if (typeof req.body.documentNames === "string") {
        try {
            req.body.documentNames = JSON.parse(req.body.documentNames);
        } catch {
            return res.status(400).json({ success: false, message: "Document names are not valid" });
        }
    }
    if (typeof req.body.removeDocumentIds === "string") {
        try {
            req.body.removeDocumentIds = JSON.parse(req.body.removeDocumentIds);
        } catch {
            return res.status(400).json({ success: false, message: "Document removal list is not valid" });
        }
    }
    next();
};

const saveEmployeeDocuments = async (files, names) => {
    const uploads = files || [];
    const labels = Array.isArray(names) ? names.map((name) => String(name || "").trim()) : [];
    if (!uploads.length && !labels.length) return [];
    if (uploads.length !== labels.length || labels.some((name) => !name || name.length > 80)) {
        const error = new Error("Each document needs a name and a PDF or image");
        error.status = 400;
        throw error;
    }
    const saved = [];
    try {
        for (let index = 0; index < uploads.length; index += 1) {
            const file = uploads[index];
            const result = await uploadEmployeeFile(file);
            saved.push({
                name: labels[index],
                url: result.secure_url,
                publicId: result.public_id,
                resourceType: result.resource_type,
                format: result.format || (file.mimetype === "application/pdf" ? "pdf" : ""),
            });
        }
        return saved;
    } catch (error) {
        await Promise.all(saved.map((doc) => destroyCloudinaryFile(doc.publicId, doc.resourceType)));
        throw error;
    }
};

const parseAmount = (value, label, required) => {
    if (value === undefined || value === null || String(value).trim() === "") {
        if (!required) return undefined;
        const error = new Error(`${label} is required`);
        error.status = 400;
        throw error;
    }
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) {
        const error = new Error(`${label} must be a valid amount`);
        error.status = 400;
        throw error;
    }
    return amount;
};

const parseDateField = (value, label, required) => {
    if (value === undefined || value === null || String(value).trim() === "") {
        if (!required) return undefined;
        const error = new Error(`${label} is required`);
        error.status = 400;
        throw error;
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        const error = new Error(`${label} is not a valid date`);
        error.status = 400;
        throw error;
    }
    return date;
};

const parseResponsibility = (value, required) => {
    if (value === undefined || value === null || String(value).trim() === "") {
        if (!required) return undefined;
        const error = new Error("Responsibility is required");
        error.status = 400;
        throw error;
    }
    const text = String(value)
        .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
        .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "")
        .replace(/\son\w+=("[^"]*"|'[^']*')/gi, "")
        .trim();
    const plain = text.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!plain) {
        if (!required) return undefined;
        const error = new Error("Responsibility is required");
        error.status = 400;
        throw error;
    }
    if (text.length > 20000) {
        const error = new Error("Responsibility is too long");
        error.status = 400;
        throw error;
    }
    return text;
};

const createEmployee = async (req, res, next) => {
    try {
        const { name, email, phone, address, department, designation, salary, joiningDate, dob, responsibility } = req.body;

        if (!mongoose.Types.ObjectId.isValid(department)) {
            return res.status(400).json({ success: false, message: "Invalid department ID format" });
        }
        if (!mongoose.Types.ObjectId.isValid(designation)) {
            return res.status(400).json({ success: false, message: "Invalid designation ID format" });
        }

        const dept = await Department.findById(department);
        if (!dept) {
            return res.status(404).json({ success: false, message: "Department not found" });
        }
        if (dept.status !== "ACTIVE") {
            return res.status(400).json({ success: false, message: "Cannot assign an INACTIVE department" });
        }

        const desig = await Designation.findById(designation);
        if (!desig) {
            return res.status(404).json({ success: false, message: "Designation not found" });
        }
        if (desig.status !== "ACTIVE") {
            return res.status(400).json({ success: false, message: "Cannot assign an INACTIVE designation" });
        }

        if (desig.department.toString() !== dept._id.toString()) {
            return res.status(400).json({
                success: false,
                message: "Validation Error: The selected Designation does not belong to the selected Department",
            });
        }

        const existingUser = await User.findOne({ $or: [{ email }, { phone }] });
        if (existingUser) {
            return res.status(409).json({ success: false, message: "User with email or phone already exists" });
        }

        let salaryAmount;
        let joining;
        let dateOfBirth;
        let duty;
        let addressClean;
        try {
            assertPhone(phone);
            addressClean = normalizeAddress(address);
            salaryAmount = parseAmount(salary, "Salary", true);
            joining = parseDateField(joiningDate, "Joining date", true);
            dateOfBirth = parseDateField(dob, "Date of birth", true);
            if (dateOfBirth > new Date()) {
                const error = new Error("Date of birth cannot be in the future");
                error.status = 400;
                throw error;
            }
            duty = parseResponsibility(responsibility, true);
        } catch (error) {
            return res.status(error.status || 400).json({ success: false, message: error.message });
        }

        const employeeId = await generateEmployeeId();
        let documents = [];
        let profilePhoto = null;
        try {
            documents = await saveEmployeeDocuments(getUploadedDocs(req), req.body.documentNames);
            profilePhoto = await saveProfilePhoto(getUploadedProfilePhoto(req));
        } catch (error) {
            await Promise.all(documents.map((doc) => destroyCloudinaryFile(doc.publicId, doc.resourceType)));
            if (profilePhoto?.publicId) await destroyCloudinaryFile(profilePhoto.publicId);
            return res.status(error.status || 500).json({ success: false, message: error.message || "Could not save uploads" });
        }

        try {
            // Default password = phone number (not set by admin)
            const newEmployee = await User.create({
                name,
                email,
                phone,
                password: String(phone),
                mustChangePassword: true,
                address: addressClean,
                profilePhoto: profilePhoto || undefined,
                userType: "EMPLOYEE",
                employeeId,
                department: dept._id,
                designation: desig._id,
                documents,
                salary: salaryAmount,
                joiningDate: joining,
                dob: dateOfBirth,
                responsibility: duty,
            });

            let emailSent = false;
            try {
                const mail = await sendEmployeeWelcome({ name, email, employeeId, phone });
                emailSent = mail.sent;
                if (!emailSent) {
                    console.error("Welcome email skipped:", mail.reason);
                }
            } catch (mailError) {
                console.error("Welcome email failed:", mailError.message);
            }

            res.status(201).json({
                success: true,
                emailSent,
                message: emailSent
                    ? "Employee created and welcome email sent"
                    : "Employee created, but the welcome email could not be sent",
                data: {
                    id: newEmployee._id,
                    employeeId: newEmployee.employeeId,
                    name: newEmployee.name,
                    email: newEmployee.email,
                    phone: newEmployee.phone,
                    profilePhoto: newEmployee.profilePhoto,
                    salary: newEmployee.salary,
                    joiningDate: newEmployee.joiningDate,
                    dob: newEmployee.dob,
                    responsibility: newEmployee.responsibility,
                    documents: newEmployee.documents,
                },
            });
        } catch (error) {
            await Promise.all(documents.map((doc) => destroyCloudinaryFile(doc.publicId, doc.resourceType)));
            if (profilePhoto?.publicId) await destroyCloudinaryFile(profilePhoto.publicId);
            throw error;
        }
    } catch (error) {
        next(error);
    }
};

const getEmployees = async (req, res, next) => {
    try {
        const { department, designation, search, status, page = 1, limit = 10 } = req.query;
        const { pageNum, limitNum, skip } = parsePagination(page, limit);

        const filter = { userType: "EMPLOYEE" };

        if (status) {
            const st = String(status).toUpperCase();
            if (!["ACTIVE", "INACTIVE", "BLOCKED"].includes(st)) {
                return res.status(400).json({ success: false, message: "Invalid status. Use ACTIVE, INACTIVE, or BLOCKED" });
            }
            filter.status = st;
        }

        if (department) {
            if (mongoose.Types.ObjectId.isValid(department)) {
                filter.department = department;
            } else {
                const dept = await Department.findOne({
                    name: { $regex: new RegExp(`^${escapeRegex(department)}$`, "i") },
                });
                filter.department = dept ? dept._id : null;
            }
        }

        if (designation) {
            if (mongoose.Types.ObjectId.isValid(designation)) {
                filter.designation = designation;
            } else {
                const desig = await Designation.findOne({
                    name: { $regex: new RegExp(`^${escapeRegex(designation)}$`, "i") },
                });
                filter.designation = desig ? desig._id : null;
            }
        }

        if (search) {
            const safeSearch = escapeRegex(search);
            filter.$or = [
                { name: { $regex: safeSearch, $options: "i" } },
                { email: { $regex: safeSearch, $options: "i" } },
                { phone: { $regex: safeSearch, $options: "i" } },
                { employeeId: { $regex: safeSearch, $options: "i" } },
            ];
        }

        const [total, employees] = await Promise.all([
            User.countDocuments(filter),
            User.find(filter)
                .select("-password -refreshToken")
                .populate("department", "name")
                .populate("designation", "name")
                .skip(skip)
                .limit(limitNum)
                .sort({ createdAt: -1 })
                .lean(),
        ]);

        res.status(200).json({
            success: true,
            data: employees,
            pagination: {
                total,
                page: pageNum,
                pages: Math.ceil(total / limitNum),
                limit: limitNum,
            },
        });
    } catch (error) {
        next(error);
    }
};

const getEmployeeById = async (req, res, next) => {
    try {
        const profile = await loadUserProfile(req.params.id, { employeesOnly: true });
        if (!profile) {
            return res.status(404).json({ success: false, message: "Employee not found" });
        }
        res.status(200).json({ success: true, ...profile });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        next(error);
    }
};

const updateEmployee = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { name, email, phone, address, department, designation, removeDocumentIds, salary, joiningDate, dob, responsibility, status } = req.body;

        const employee = await User.findById(id);
        if (!employee || employee.userType !== "EMPLOYEE") {
            return res.status(404).json({ success: false, message: "Employee not found" });
        }

        if (department && !mongoose.Types.ObjectId.isValid(department)) {
            return res.status(400).json({ success: false, message: "Invalid department ID" });
        }
        if (designation && !mongoose.Types.ObjectId.isValid(designation)) {
            return res.status(400).json({ success: false, message: "Invalid designation ID" });
        }

        // Admin can change complete employee details
        if (name) employee.name = name;
        if (email) {
            const emailNorm = String(email).trim().toLowerCase();
            const emailTaken = await User.findOne({ email: emailNorm, _id: { $ne: employee._id } }).select("_id");
            if (emailTaken) {
                return res.status(409).json({ success: false, message: "Email already in use" });
            }
            employee.email = emailNorm;
        }
        if (phone && String(phone) !== String(employee.phone)) {
            assertPhone(phone);
            const phoneTaken = await User.findOne({ phone: String(phone), _id: { $ne: employee._id } }).select("_id");
            if (phoneTaken) {
                return res.status(409).json({ success: false, message: "Phone already in use" });
            }
            employee.phone = String(phone);
            // Only the default password follows the phone number; a password the employee chose is kept
            if (!employee.passwordChangedAt || employee.mustChangePassword) {
                employee.password = String(phone);
                employee.mustChangePassword = true;
            }
        }
        if (address) {
            try {
                employee.address = normalizeAddress(address);
            } catch (error) {
                return res.status(error.status || 400).json({ success: false, message: error.message });
            }
        }

        const nextDept = department || employee.department;
        const nextDesig = designation || employee.designation;
        if (department || designation) {
            const dept = await Department.findById(nextDept);
            if (!dept) {
                return res.status(404).json({ success: false, message: "Department not found" });
            }
            if (dept.status !== "ACTIVE" && department) {
                return res.status(400).json({ success: false, message: "Cannot assign an INACTIVE department" });
            }
            const desig = await Designation.findById(nextDesig);
            if (!desig) {
                return res.status(404).json({ success: false, message: "Designation not found" });
            }
            if (desig.status !== "ACTIVE" && designation) {
                return res.status(400).json({ success: false, message: "Cannot assign an INACTIVE designation" });
            }
            if (String(desig.department) !== String(dept._id)) {
                return res.status(400).json({
                    success: false,
                    message: "Designation does not belong to the selected department",
                });
            }
            if (department) employee.department = dept._id;
            if (designation) employee.designation = desig._id;
        }

        try {
            if (Object.prototype.hasOwnProperty.call(req.body, "salary")) {
                employee.salary = parseAmount(salary, "Salary", true);
            }
            if (Object.prototype.hasOwnProperty.call(req.body, "joiningDate")) {
                employee.joiningDate = parseDateField(joiningDate, "Joining date", true);
            }
            if (Object.prototype.hasOwnProperty.call(req.body, "dob")) {
                const dateOfBirth = parseDateField(dob, "Date of birth", true);
                if (dateOfBirth > new Date()) {
                    return res.status(400).json({ success: false, message: "Date of birth cannot be in the future" });
                }
                employee.dob = dateOfBirth;
            }
            if (Object.prototype.hasOwnProperty.call(req.body, "responsibility")) {
                employee.responsibility = parseResponsibility(responsibility, true);
            }
            if (status !== undefined && status !== null && String(status).trim() !== "") {
                const nextStatus = String(status).toUpperCase();
                if (!["ACTIVE", "INACTIVE", "BLOCKED"].includes(nextStatus)) {
                    return res.status(400).json({ success: false, message: "Invalid status" });
                }
                employee.status = nextStatus;
                if (nextStatus !== "ACTIVE") employee.refreshToken = null;
            }
        } catch (error) {
            return res.status(error.status || 400).json({ success: false, message: error.message });
        }

        const removeIds = Array.isArray(removeDocumentIds) ? removeDocumentIds.map(String) : [];
        const removed = (employee.documents || []).filter((doc) => removeIds.includes(String(doc._id)));
        if (removed.length) {
            employee.documents = employee.documents.filter((doc) => !removeIds.includes(String(doc._id)));
        }
        let added = [];
        let nextPhoto = null;
        const oldPhotoPublicId = employee.profilePhoto?.publicId;
        try {
            added = await saveEmployeeDocuments(getUploadedDocs(req), req.body.documentNames);
            nextPhoto = await saveProfilePhoto(getUploadedProfilePhoto(req));
        } catch (error) {
            await Promise.all(added.map((doc) => destroyCloudinaryFile(doc.publicId, doc.resourceType)));
            if (nextPhoto?.publicId) await destroyCloudinaryFile(nextPhoto.publicId);
            return res.status(error.status || 500).json({ success: false, message: error.message || "Could not save uploads" });
        }
        if ((employee.documents?.length || 0) + added.length > 8) {
            await Promise.all(added.map((doc) => destroyCloudinaryFile(doc.publicId, doc.resourceType)));
            if (nextPhoto?.publicId) await destroyCloudinaryFile(nextPhoto.publicId);
            return res.status(400).json({ success: false, message: "An employee can have up to 8 documents" });
        }
        employee.documents = [...(employee.documents || []), ...added];
        if (nextPhoto) employee.profilePhoto = nextPhoto;
        if (String(req.body.removeProfilePhoto || "") === "1" || String(req.body.removeProfilePhoto || "").toLowerCase() === "true") {
            employee.profilePhoto = undefined;
        }

        try {
            await employee.save();
        } catch (error) {
            await Promise.all(added.map((doc) => destroyCloudinaryFile(doc.publicId, doc.resourceType)));
            if (nextPhoto?.publicId) await destroyCloudinaryFile(nextPhoto.publicId);
            throw error;
        }
        await Promise.all(removed.map((doc) => destroyCloudinaryFile(doc.publicId, doc.resourceType)));
        if ((nextPhoto || String(req.body.removeProfilePhoto || "") === "1" || String(req.body.removeProfilePhoto || "").toLowerCase() === "true") && oldPhotoPublicId) {
            await destroyCloudinaryFile(oldPhotoPublicId);
        }

        clearAuthUser(employee._id);

        const saved = employee.toObject();
        delete saved.password;
        delete saved.refreshToken;

        res.status(200).json({
            success: true,
            message: "Employee updated successfully",
            data: saved,
        });
    } catch (error) {
        next(error);
    }
};

const changeEmployeeStatus = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        if (!["ACTIVE", "INACTIVE"].includes(status)) {
            return res.status(400).json({ success: false, message: "Invalid status" });
        }

        const employee = await User.findById(id);
        if (!employee || employee.userType !== "EMPLOYEE") {
            return res.status(404).json({ success: false, message: "Employee not found" });
        }

        employee.status = status;
        if (status !== "ACTIVE") employee.refreshToken = null;
        await employee.save();
        clearAuthUser(employee._id);

        res.status(200).json({
            success: true,
            message: "Employee status updated successfully",
        });
    } catch (error) {
        next(error);
    }
};

// @desc    Reset an employee's password back to their phone number; they must set a new one at next login
// @route   POST /api/v1/admin/employees/reset-password/:id
// @access  Private/Admin
const resetEmployeePassword = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: "Invalid employee ID format" });
        }
        const employee = await User.findOne({ _id: id, userType: "EMPLOYEE" });
        if (!employee) {
            return res.status(404).json({ success: false, message: "Employee not found" });
        }

        employee.password = String(employee.phone);
        employee.mustChangePassword = true;
        employee.passwordChangedAt = new Date();
        employee.refreshToken = null;
        await employee.save();
        clearAuthUser(employee._id);

        res.status(200).json({
            success: true,
            message: `Password reset. ${employee.name} can now login with their phone number and must set a new password.`,
        });
    } catch (error) {
        next(error);
    }
};

const deleteEmployee = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: "Invalid employee ID format" });
        }
        if (String(req.user._id) === String(id)) {
            return res.status(400).json({ success: false, message: "You cannot delete your own account" });
        }

        const employee = await User.findOne({ _id: id, userType: "EMPLOYEE" });
        if (!employee) {
            return res.status(404).json({ success: false, message: "Employee not found" });
        }

        const documents = employee.documents || [];
        const photoPublicId = employee.profilePhoto?.publicId;
        const leaveAttachments = await Leave.find({ employee: employee._id, "attachment.publicId": { $exists: true } })
            .select("attachment")
            .lean();
        clearAuthUser(employee._id);
        await employee.deleteOne();
        await Promise.all([
            Leave.deleteMany({ employee: employee._id }),
            LeaveAllocation.deleteMany({ employee: employee._id }),
        ]);
        await Promise.all(documents.map((doc) => destroyCloudinaryFile(doc.publicId, doc.resourceType)));
        await Promise.all(leaveAttachments.map((l) => destroyCloudinaryFile(l.attachment.publicId, l.attachment.resourceType)));
        if (photoPublicId) await destroyCloudinaryFile(photoPublicId);

        res.status(200).json({ success: true, message: "Employee deleted successfully" });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    createEmployee,
    getEmployees,
    getEmployeeById,
    updateEmployee,
    changeEmployeeStatus,
    resetEmployeePassword,
    deleteEmployee,
    parseEmployeePayload,
};
