const Leave = require("../models/Leave");
const User = require("../models/User");
const { uploadLeaveAttachment, destroyCloudinaryFile } = require("../config/cloudinary");
const {
    LEAVE_STATUSES,
    LEAVE_SORT_FIELDS,
    httpError,
    handleError,
    escapeRegex,
    parsePagination,
    buildPagination,
    parseSort,
    assertObjectId,
    toBool,
    parseYear,
    currentYear,
    buildLeaveDates,
    parseReason,
    loadLeaveType,
    assertNoOverlap,
    assertBalance,
    getBalanceSummary,
    buildLeaveFilter,
    statusCounts,
    resolveEmployeeFilter,
} = require("../utils/leave");

// ─── Helpers ──────────────────────────────────────────────────────────────────
const populateLeave = (query) => query
    .populate({
        path: "employee",
        select: "name email phone employeeId department designation profilePhoto.url",
        populate: [
            { path: "department", select: "name" },
            { path: "designation", select: "name" },
        ],
    })
    .populate("leaveType", "name code isPaid allowHalfDay")
    .populate("actionBy", "name email");

const readRemark = (value, label) => {
    if (value === undefined) return undefined;
    const text = String(value || "").trim();
    if (text.length > 500) throw httpError(400, `${label} must be 500 characters or fewer`);
    return text;
};

/**
 * Merges request input over an existing leave (for edits) and validates type, dates and reason.
 */
const prepareLeave = async (input, existing) => {
    const pick = (key) => (input[key] !== undefined && input[key] !== "" ? input[key] : existing?.[key]);
    const leaveTypeId = String(pick("leaveType") || "");
    const typeChanged = !existing || leaveTypeId !== String(existing.leaveType);

    const leaveType = await loadLeaveType(leaveTypeId, { requireActive: typeChanged });
    const dates = buildLeaveDates({
        durationType: pick("durationType"),
        fromDate: pick("fromDate"),
        toDate: pick("toDate"),
        halfDaySession: pick("halfDaySession"),
    });
    if (dates.durationType === "HALF_DAY" && !leaveType.allowHalfDay) {
        throw httpError(400, `Half-day is not allowed for ${leaveType.name}`);
    }

    const reason = input.reason !== undefined || !existing ? parseReason(input.reason) : existing.reason;
    return { leaveType: leaveType._id, ...dates, reason };
};

const assertAvailable = async (employee, data, excludeId) => {
    await assertNoOverlap({ employee, ...data, excludeId });
    await assertBalance({
        employee,
        leaveType: data.leaveType,
        year: data.year,
        totalDays: data.totalDays,
        excludeId,
    });
};

const storeAttachment = async (file) => {
    const result = await uploadLeaveAttachment(file);
    return {
        name: String(file.originalname || "attachment").slice(0, 120),
        url: result.secure_url,
        publicId: result.public_id,
        resourceType: result.resource_type || "image",
        format: result.format || "",
    };
};

const dropAttachment = (attachment) =>
    (attachment?.publicId ? destroyCloudinaryFile(attachment.publicId, attachment.resourceType) : Promise.resolve());

/**
 * Applies validated fields + attachment changes to a leave document and saves it.
 * The old attachment is removed from Cloudinary only after the save succeeds.
 */
const saveLeaveWithAttachment = async (leave, { file, removeAttachment }) => {
    const previous = leave.attachment?.publicId
        ? { publicId: leave.attachment.publicId, resourceType: leave.attachment.resourceType }
        : null;
    let uploaded = null;

    if (file) {
        uploaded = await storeAttachment(file);
        leave.attachment = uploaded;
    } else if (removeAttachment) {
        leave.attachment = null;
    }

    try {
        await leave.save();
    } catch (error) {
        if (uploaded) await dropAttachment(uploaded);
        throw error;
    }

    if (previous && (uploaded || removeAttachment)) await dropAttachment(previous);
    return leave;
};

const listLeaves = async (filter, query) => {
    const { sortBy, sortOrder, page = 1, limit = 10 } = query;
    const { pageNum, limitNum, skip } = parsePagination(page, limit);

    const [total, leaves, counts] = await Promise.all([
        Leave.countDocuments(filter),
        populateLeave(
            Leave.find(filter)
                .sort(parseSort(sortBy, sortOrder, LEAVE_SORT_FIELDS))
                .skip(skip)
                .limit(limitNum)
        ).lean(),
        statusCounts(filter),
    ]);

    return { data: leaves, pagination: buildPagination(total, pageNum, limitNum), counts };
};

const findLeaveOr404 = async (filter) => {
    assertObjectId(filter._id, "leave");
    const leave = await Leave.findOne(filter);
    if (!leave) throw httpError(404, "Leave not found");
    return leave;
};

const respondWithLeave = async (res, status, id, message) => {
    const data = await populateLeave(Leave.findById(id)).lean();
    res.status(status).json({ success: true, data, ...(message ? { message } : {}) });
};

// ─── Employee ─────────────────────────────────────────────────────────────────

// @desc    My leave balance for a year
// @route   GET /api/v1/employee/leaves/balance?year=2026
// @access  Private/Employee
const getMyLeaveBalance = async (req, res, next) => {
    try {
        const year = parseYear(req.query.year, currentYear());
        const summary = await getBalanceSummary(req.user._id, year);
        res.status(200).json({ success: true, data: summary });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Apply for leave (multipart; optional file field "attachment")
// @route   POST /api/v1/employee/leaves/apply
// @access  Private/Employee
const applyLeave = async (req, res, next) => {
    try {
        const data = await prepareLeave(req.body || {});
        await assertAvailable(req.user._id, data);

        const attachment = req.file ? await storeAttachment(req.file) : null;
        let leave;
        try {
            leave = await Leave.create({
                ...data,
                employee: req.user._id,
                attachment,
                status: "PENDING",
                appliedBy: "EMPLOYEE",
            });
        } catch (error) {
            await dropAttachment(attachment);
            throw error;
        }

        await respondWithLeave(res, 201, leave._id, "Leave applied successfully");
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    My leaves (filters + pagination)
// @route   GET /api/v1/employee/leaves/list
// @access  Private/Employee
const getMyLeaves = async (req, res, next) => {
    try {
        const filter = buildLeaveFilter(req.query);
        filter.employee = String(req.user._id);
        if (req.query.search) {
            filter.reason = { $regex: escapeRegex(String(req.query.search).trim()), $options: "i" };
        }

        const result = await listLeaves(filter, req.query);
        res.status(200).json({ success: true, ...result });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    My leave details
// @route   GET /api/v1/employee/leaves/details/:id
// @access  Private/Employee
const getMyLeaveById = async (req, res, next) => {
    try {
        assertObjectId(req.params.id, "leave");
        const leave = await populateLeave(Leave.findOne({ _id: req.params.id, employee: req.user._id })).lean();
        if (!leave) throw httpError(404, "Leave not found");
        res.status(200).json({ success: true, data: leave });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Edit my leave (only while PENDING). Send removeAttachment=true to drop the file.
// @route   PATCH /api/v1/employee/leaves/update/:id
// @access  Private/Employee
const updateMyLeave = async (req, res, next) => {
    try {
        const leave = await findLeaveOr404({ _id: req.params.id, employee: req.user._id });
        if (leave.status !== "PENDING") {
            throw httpError(400, `You can only edit a pending leave. This leave is ${leave.status.toLowerCase()}`);
        }

        const body = req.body || {};
        const data = await prepareLeave(body, leave);
        await assertAvailable(req.user._id, data, leave._id);

        Object.assign(leave, data);
        await saveLeaveWithAttachment(leave, { file: req.file, removeAttachment: toBool(body.removeAttachment) });

        await respondWithLeave(res, 200, leave._id, "Leave updated successfully");
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Delete my leave (PENDING or REJECTED only)
// @route   DELETE /api/v1/employee/leaves/:id
// @access  Private/Employee
const deleteMyLeave = async (req, res, next) => {
    try {
        const leave = await findLeaveOr404({ _id: req.params.id, employee: req.user._id });
        if (leave.status === "APPROVED") {
            throw httpError(400, "An approved leave cannot be deleted. Please contact your admin");
        }

        const attachment = leave.attachment;
        await leave.deleteOne();
        await dropAttachment(attachment);

        res.status(200).json({ success: true, message: "Leave deleted successfully" });
    } catch (error) {
        handleError(error, res, next);
    }
};

// ─── Admin ────────────────────────────────────────────────────────────────────

// @desc    Create a leave on behalf of an employee (default status APPROVED)
// @route   POST /api/v1/admin/leaves/create
// @access  Private/Admin
const adminCreateLeave = async (req, res, next) => {
    try {
        const body = req.body || {};
        assertObjectId(body.employee, "employee");
        const employee = await User.findOne({ _id: body.employee, userType: "EMPLOYEE" }).select("_id").lean();
        if (!employee) throw httpError(404, "Employee not found");

        const status = String(body.status || "APPROVED").toUpperCase();
        if (!["PENDING", "APPROVED"].includes(status)) throw httpError(400, "status must be PENDING or APPROVED");

        const data = await prepareLeave(body);
        await assertAvailable(employee._id, data);

        const attachment = req.file ? await storeAttachment(req.file) : null;
        let leave;
        try {
            leave = await Leave.create({
                ...data,
                employee: employee._id,
                attachment,
                status,
                appliedBy: "ADMIN",
                adminRemark: readRemark(body.adminRemark, "Admin remark") || "",
                actionBy: status === "APPROVED" ? req.user._id : null,
                actionAt: status === "APPROVED" ? new Date() : null,
            });
        } catch (error) {
            await dropAttachment(attachment);
            throw error;
        }

        await respondWithLeave(res, 201, leave._id, "Leave created successfully");
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    All leaves (filters + pagination + status counts)
// @route   GET /api/v1/admin/leaves/list
// @access  Private/Admin
const getLeaves = async (req, res, next) => {
    try {
        const { employee, department, search } = req.query;
        const filter = buildLeaveFilter(req.query);

        const employeeFilter = await resolveEmployeeFilter({ employee, department });
        if (employeeFilter !== undefined) filter.employee = employeeFilter;

        if (search) {
            const term = String(search).trim();
            const matchedEmployees = await resolveEmployeeFilter({ search: term });
            filter.$or = [
                { employee: matchedEmployees },
                { reason: { $regex: escapeRegex(term), $options: "i" } },
            ];
        }

        const result = await listLeaves(filter, req.query);
        res.status(200).json({ success: true, ...result });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Leave details
// @route   GET /api/v1/admin/leaves/details/:id
// @access  Private/Admin
const getLeaveById = async (req, res, next) => {
    try {
        assertObjectId(req.params.id, "leave");
        const leave = await populateLeave(Leave.findById(req.params.id)).lean();
        if (!leave) throw httpError(404, "Leave not found");
        res.status(200).json({ success: true, data: leave });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Edit any leave (any status). Send removeAttachment=true to drop the file.
// @route   PATCH /api/v1/admin/leaves/update/:id
// @access  Private/Admin
const adminUpdateLeave = async (req, res, next) => {
    try {
        const leave = await findLeaveOr404({ _id: req.params.id });
        const body = req.body || {};

        const data = await prepareLeave(body, leave);
        if (leave.status !== "REJECTED") await assertAvailable(leave.employee, data, leave._id);

        Object.assign(leave, data);
        const adminRemark = readRemark(body.adminRemark, "Admin remark");
        if (adminRemark !== undefined) leave.adminRemark = adminRemark;
        if (leave.status === "REJECTED" && body.rejectionReason !== undefined) {
            const rejectionReason = readRemark(body.rejectionReason, "Rejection reason");
            if (!rejectionReason) throw httpError(400, "Rejection reason cannot be empty");
            leave.rejectionReason = rejectionReason;
        }

        await saveLeaveWithAttachment(leave, { file: req.file, removeAttachment: toBool(body.removeAttachment) });
        await respondWithLeave(res, 200, leave._id, "Leave updated successfully");
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Approve / reject / move back to pending. Rejection needs a reason.
// @route   PATCH /api/v1/admin/leaves/status/:id
// @access  Private/Admin
const changeLeaveStatus = async (req, res, next) => {
    try {
        const leave = await findLeaveOr404({ _id: req.params.id });
        const body = req.body || {};

        const status = String(body.status || "").toUpperCase();
        if (!LEAVE_STATUSES.includes(status)) throw httpError(400, `status must be ${LEAVE_STATUSES.join(", ")}`);
        if (status === leave.status) throw httpError(400, `Leave is already ${status.toLowerCase()}`);

        if (status === "REJECTED") {
            const rejectionReason = readRemark(body.rejectionReason, "Rejection reason");
            if (!rejectionReason || rejectionReason.length < 3) {
                throw httpError(400, "Rejection reason is required (minimum 3 characters)");
            }
            leave.rejectionReason = rejectionReason;
        } else {
            // Re-activating a leave must still fit the balance and not clash with other leaves
            if (leave.status === "REJECTED") {
                await assertAvailable(leave.employee, {
                    leaveType: leave.leaveType,
                    durationType: leave.durationType,
                    halfDaySession: leave.halfDaySession,
                    fromDate: leave.fromDate,
                    toDate: leave.toDate,
                    totalDays: leave.totalDays,
                    year: leave.year,
                }, leave._id);
            }
            leave.rejectionReason = "";
        }

        const adminRemark = readRemark(body.adminRemark, "Admin remark");
        if (adminRemark !== undefined) leave.adminRemark = adminRemark;

        leave.status = status;
        leave.actionBy = status === "PENDING" ? null : req.user._id;
        leave.actionAt = status === "PENDING" ? null : new Date();
        await leave.save();

        await respondWithLeave(res, 200, leave._id, `Leave ${status.toLowerCase()} successfully`);
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Delete any leave
// @route   DELETE /api/v1/admin/leaves/:id
// @access  Private/Admin
const adminDeleteLeave = async (req, res, next) => {
    try {
        const leave = await findLeaveOr404({ _id: req.params.id });
        const attachment = leave.attachment;
        await leave.deleteOne();
        await dropAttachment(attachment);
        res.status(200).json({ success: true, message: "Leave deleted successfully" });
    } catch (error) {
        handleError(error, res, next);
    }
};

module.exports = {
    getMyLeaveBalance,
    applyLeave,
    getMyLeaves,
    getMyLeaveById,
    updateMyLeave,
    deleteMyLeave,
    adminCreateLeave,
    getLeaves,
    getLeaveById,
    adminUpdateLeave,
    changeLeaveStatus,
    adminDeleteLeave,
};
