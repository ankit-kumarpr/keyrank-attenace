const LeaveType = require("../models/LeaveType");
const LeaveAllocation = require("../models/LeaveAllocation");
const Leave = require("../models/Leave");
const {
    httpError,
    handleError,
    escapeRegex,
    parsePagination,
    buildPagination,
    parseSort,
    assertObjectId,
    toBool,
    parseDays,
} = require("../utils/leave");

const LEAVE_TYPE_SORT_FIELDS = ["createdAt", "name", "code", "defaultDays"];

const readLeaveTypeBody = (body, { partial }) => {
    const data = {};

    if (body.name !== undefined || !partial) {
        const name = String(body.name || "").trim();
        if (!name) throw httpError(400, "Leave type name is required");
        if (name.length > 60) throw httpError(400, "Leave type name must be 60 characters or fewer");
        data.name = name;
    }

    if (body.code !== undefined || !partial) {
        const code = String(body.code || "").trim().toUpperCase();
        if (!/^[A-Z0-9_-]{1,10}$/.test(code)) {
            throw httpError(400, "Leave type code is required (1-10 letters/numbers, e.g. CL, SL)");
        }
        data.code = code;
    }

    if (body.description !== undefined) {
        const description = String(body.description || "").trim();
        if (description.length > 500) throw httpError(400, "Description must be 500 characters or fewer");
        data.description = description;
    }

    if (body.defaultDays !== undefined && body.defaultDays !== "") {
        data.defaultDays = parseDays(body.defaultDays, "defaultDays");
    }

    const isPaid = toBool(body.isPaid);
    if (isPaid !== undefined) data.isPaid = isPaid;

    const allowHalfDay = toBool(body.allowHalfDay);
    if (allowHalfDay !== undefined) data.allowHalfDay = allowHalfDay;

    if (body.status !== undefined) {
        const status = String(body.status).toUpperCase();
        if (!["ACTIVE", "INACTIVE"].includes(status)) throw httpError(400, "Invalid status. Use ACTIVE or INACTIVE");
        data.status = status;
    }

    return data;
};

const assertUnique = async ({ name, code }, excludeId) => {
    const or = [];
    if (name) or.push({ name: { $regex: new RegExp(`^${escapeRegex(name)}$`, "i") } });
    if (code) or.push({ code });
    if (!or.length) return;

    const filter = { $or: or };
    if (excludeId) filter._id = { $ne: excludeId };
    const existing = await LeaveType.findOne(filter).select("name code").lean();
    if (existing) {
        const field = code && existing.code === code ? `code '${code}'` : `name '${existing.name}'`;
        throw httpError(409, `A leave type with ${field} already exists`);
    }
};

// @desc    Create a Leave Type
// @route   POST /api/v1/admin/leave-types/create
// @access  Private/Admin
const createLeaveType = async (req, res, next) => {
    try {
        const data = readLeaveTypeBody(req.body || {}, { partial: false });
        await assertUnique(data);

        const leaveType = await LeaveType.create({ ...data, createdBy: req.user._id });
        res.status(201).json({ success: true, data: leaveType, message: "Leave type created successfully" });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    List Leave Types
// @route   GET /api/v1/admin/leave-types/list
// @access  Private/Admin
const getLeaveTypes = async (req, res, next) => {
    try {
        const { search, status, isPaid, allowHalfDay, sortBy, sortOrder, page = 1, limit = 10 } = req.query;
        const { pageNum, limitNum, skip } = parsePagination(page, limit);

        const filter = {};
        if (status) {
            const st = String(status).toUpperCase();
            if (!["ACTIVE", "INACTIVE"].includes(st)) throw httpError(400, "Invalid status. Use ACTIVE or INACTIVE");
            filter.status = st;
        }
        const paid = toBool(isPaid);
        if (paid !== undefined) filter.isPaid = paid;
        const halfDay = toBool(allowHalfDay);
        if (halfDay !== undefined) filter.allowHalfDay = halfDay;

        if (search) {
            const safe = escapeRegex(search);
            filter.$or = [
                { name: { $regex: safe, $options: "i" } },
                { code: { $regex: safe, $options: "i" } },
            ];
        }

        const [total, leaveTypes] = await Promise.all([
            LeaveType.countDocuments(filter),
            LeaveType.find(filter)
                .sort(parseSort(sortBy, sortOrder, LEAVE_TYPE_SORT_FIELDS))
                .skip(skip)
                .limit(limitNum)
                .lean(),
        ]);

        res.status(200).json({
            success: true,
            data: leaveTypes,
            pagination: buildPagination(total, pageNum, limitNum),
        });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Get Leave Type by ID
// @route   GET /api/v1/admin/leave-types/details/:id
// @access  Private/Admin
const getLeaveTypeById = async (req, res, next) => {
    try {
        assertObjectId(req.params.id, "leave type");
        const leaveType = await LeaveType.findById(req.params.id).lean();
        if (!leaveType) throw httpError(404, "Leave type not found");

        const [allocationCount, leaveCount] = await Promise.all([
            LeaveAllocation.countDocuments({ leaveType: leaveType._id }),
            Leave.countDocuments({ leaveType: leaveType._id }),
        ]);

        res.status(200).json({ success: true, data: { ...leaveType, allocationCount, leaveCount } });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Update Leave Type
// @route   PATCH /api/v1/admin/leave-types/update/:id
// @access  Private/Admin
const updateLeaveType = async (req, res, next) => {
    try {
        assertObjectId(req.params.id, "leave type");
        const leaveType = await LeaveType.findById(req.params.id);
        if (!leaveType) throw httpError(404, "Leave type not found");

        const data = readLeaveTypeBody(req.body || {}, { partial: true });
        if (!Object.keys(data).length) throw httpError(400, "Nothing to update");
        await assertUnique(data, leaveType._id);

        Object.assign(leaveType, data);
        await leaveType.save();

        res.status(200).json({ success: true, data: leaveType, message: "Leave type updated successfully" });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Change Leave Type Status
// @route   PATCH /api/v1/admin/leave-types/status/:id
// @access  Private/Admin
const changeLeaveTypeStatus = async (req, res, next) => {
    try {
        assertObjectId(req.params.id, "leave type");
        const status = String(req.body?.status || "").toUpperCase();
        if (!["ACTIVE", "INACTIVE"].includes(status)) throw httpError(400, "Invalid status value. Use ACTIVE or INACTIVE");

        const leaveType = await LeaveType.findById(req.params.id);
        if (!leaveType) throw httpError(404, "Leave type not found");

        leaveType.status = status;
        await leaveType.save();

        res.status(200).json({ success: true, data: leaveType, message: `Leave type marked as ${status}` });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Delete Leave Type
// @route   DELETE /api/v1/admin/leave-types/:id
// @access  Private/Admin
const deleteLeaveType = async (req, res, next) => {
    try {
        assertObjectId(req.params.id, "leave type");
        const leaveType = await LeaveType.findById(req.params.id);
        if (!leaveType) throw httpError(404, "Leave type not found");

        const [allocationInUse, leaveInUse] = await Promise.all([
            LeaveAllocation.exists({ leaveType: leaveType._id }),
            Leave.exists({ leaveType: leaveType._id }),
        ]);
        if (allocationInUse || leaveInUse) {
            throw httpError(409, "Leave type is assigned to employees or used in leave requests. Remove those first, or mark it INACTIVE");
        }

        await leaveType.deleteOne();
        res.status(200).json({ success: true, message: "Leave type deleted successfully" });
    } catch (error) {
        handleError(error, res, next);
    }
};

module.exports = {
    createLeaveType,
    getLeaveTypes,
    getLeaveTypeById,
    updateLeaveType,
    changeLeaveTypeStatus,
    deleteLeaveType,
};
