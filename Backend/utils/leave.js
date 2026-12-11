const mongoose = require("mongoose");
const Leave = require("../models/Leave");
const LeaveType = require("../models/LeaveType");
const LeaveAllocation = require("../models/LeaveAllocation");
const User = require("../models/User");
const { parseMonth, monthRangeKeys, dateKeyNow } = require("./attendanceTime");

const DURATION_TYPES = ["FULL_DAY", "HALF_DAY", "MULTI_DAY"];
const HALF_DAY_SESSIONS = ["FIRST_HALF", "SECOND_HALF"];
const LEAVE_STATUSES = ["PENDING", "APPROVED", "REJECTED"];
const ACTIVE_LEAVE_STATUSES = ["PENDING", "APPROVED"];
const MAX_LEAVE_SPAN_DAYS = 90;
const LEAVE_SORT_FIELDS = ["createdAt", "updatedAt", "fromDate", "toDate", "totalDays", "status"];

const { ObjectId } = mongoose.Types;

const httpError = (status, message) => {
    const error = new Error(message);
    error.status = status;
    return error;
};

// Client errors (4xx) keep their message; everything else goes to the global handler
const handleError = (error, res, next) => {
    if (error && error.status >= 400 && error.status < 500) {
        return res.status(error.status).json({ success: false, message: error.message });
    }
    return next(error);
};

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parsePagination = (page, limit) => {
    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 100);
    const skip = (pageNum - 1) * limitNum;
    return { pageNum, limitNum, skip };
};

const buildPagination = (total, pageNum, limitNum) => ({
    total,
    page: pageNum,
    pages: Math.ceil(total / limitNum),
    limit: limitNum,
});

const parseSort = (sortBy, sortOrder, allowed, fallback = "createdAt") => {
    const field = allowed.includes(sortBy) ? sortBy : fallback;
    const order = String(sortOrder || "desc").toLowerCase() === "asc" ? 1 : -1;
    return field === "createdAt" ? { createdAt: order } : { [field]: order, createdAt: -1 };
};

const assertObjectId = (value, label) => {
    if (!value || !ObjectId.isValid(String(value))) throw httpError(400, `Invalid ${label} ID format`);
    return String(value);
};

const toBool = (value) => {
    if (value === undefined || value === null || value === "") return undefined;
    if (typeof value === "boolean") return value;
    const raw = String(value).trim().toLowerCase();
    if (["true", "1", "yes"].includes(raw)) return true;
    if (["false", "0", "no"].includes(raw)) return false;
    return undefined;
};

const parseDays = (value, label) => {
    const num = Number(value);
    if (value === "" || value === null || value === undefined || !Number.isFinite(num)) {
        throw httpError(400, `${label} must be a number`);
    }
    if (num < 0 || num > 365) throw httpError(400, `${label} must be between 0 and 365`);
    if (!Number.isInteger(num * 2)) throw httpError(400, `${label} must be a multiple of 0.5`);
    return num;
};

const parseYear = (value, fallback) => {
    if (value === undefined || value === null || value === "") {
        if (fallback !== undefined) return fallback;
        throw httpError(400, "Year is required");
    }
    const year = Number(value);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
        throw httpError(400, "Year must be a 4-digit year between 2000 and 2100");
    }
    return year;
};

const currentYear = () => Number(dateKeyNow().slice(0, 4));

const parseDateKey = (value, label) => {
    const raw = String(value || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw httpError(400, `${label} must be in YYYY-MM-DD format`);
    const [y, m, d] = raw.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
        throw httpError(400, `${label} is not a valid date`);
    }
    return raw;
};

const daysBetweenInclusive = (from, to) =>
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;

const parseStatusList = (value, allowed) => {
    const list = String(value).split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
    const invalid = list.filter((s) => !allowed.includes(s));
    if (invalid.length) throw httpError(400, `Invalid status '${invalid.join(", ")}'. Use ${allowed.join(", ")}`);
    return list;
};

/**
 * Normalises duration fields. Calendar days are counted for MULTI_DAY (weekends included).
 */
const buildLeaveDates = (input) => {
    const durationType = String(input.durationType || "").trim().toUpperCase();
    if (!DURATION_TYPES.includes(durationType)) {
        throw httpError(400, "durationType must be FULL_DAY, HALF_DAY or MULTI_DAY");
    }

    const fromDate = parseDateKey(input.fromDate, "fromDate");
    let toDate = fromDate;
    let totalDays = 1;
    let halfDaySession = null;

    if (durationType === "HALF_DAY") {
        halfDaySession = String(input.halfDaySession || "").trim().toUpperCase();
        if (!HALF_DAY_SESSIONS.includes(halfDaySession)) {
            throw httpError(400, "halfDaySession must be FIRST_HALF or SECOND_HALF for a half-day leave");
        }
        totalDays = 0.5;
    } else if (durationType === "MULTI_DAY") {
        toDate = parseDateKey(input.toDate, "toDate");
        if (toDate <= fromDate) throw httpError(400, "toDate must be after fromDate for a multi-day leave");
        if (toDate.slice(0, 4) !== fromDate.slice(0, 4)) {
            throw httpError(400, "A leave cannot span two calendar years. Please split it into two requests");
        }
        totalDays = daysBetweenInclusive(fromDate, toDate);
        if (totalDays > MAX_LEAVE_SPAN_DAYS) {
            throw httpError(400, `A single leave cannot be longer than ${MAX_LEAVE_SPAN_DAYS} days`);
        }
    }

    return { durationType, halfDaySession, fromDate, toDate, totalDays, year: Number(fromDate.slice(0, 4)) };
};

const parseReason = (value) => {
    const reason = String(value || "").trim();
    if (reason.length < 3) throw httpError(400, "Reason is required (minimum 3 characters)");
    if (reason.length > 1000) throw httpError(400, "Reason must be 1000 characters or fewer");
    return reason;
};

const loadLeaveType = async (id, { requireActive = true } = {}) => {
    assertObjectId(id, "leave type");
    const leaveType = await LeaveType.findById(id).lean();
    if (!leaveType) throw httpError(404, "Leave type not found");
    if (requireActive && leaveType.status !== "ACTIVE") throw httpError(400, "This leave type is inactive");
    return leaveType;
};

// Two half-days on the same date in different sessions do not clash
const assertNoOverlap = async ({ employee, fromDate, toDate, durationType, halfDaySession, excludeId }) => {
    const filter = {
        employee,
        status: { $in: ACTIVE_LEAVE_STATUSES },
        fromDate: { $lte: toDate },
        toDate: { $gte: fromDate },
    };
    if (excludeId) filter._id = { $ne: excludeId };

    const clashes = await Leave.find(filter).select("fromDate toDate durationType halfDaySession status").lean();
    const clash = clashes.find((c) => !(
        durationType === "HALF_DAY"
        && c.durationType === "HALF_DAY"
        && c.halfDaySession !== halfDaySession
    ));
    if (clash) {
        const range = clash.fromDate === clash.toDate ? clash.fromDate : `${clash.fromDate} to ${clash.toDate}`;
        throw httpError(409, `A ${clash.status.toLowerCase()} leave already exists for ${range}`);
    }
};

const usageFor = async ({ employee, leaveType, year, excludeId }) => {
    const match = {
        employee: new ObjectId(String(employee)),
        leaveType: new ObjectId(String(leaveType)),
        year,
        status: { $in: ACTIVE_LEAVE_STATUSES },
    };
    if (excludeId) match._id = { $ne: new ObjectId(String(excludeId)) };

    const rows = await Leave.aggregate([
        { $match: match },
        { $group: { _id: "$status", days: { $sum: "$totalDays" } } },
    ]);
    const used = rows.find((r) => r._id === "APPROVED")?.days || 0;
    const pending = rows.find((r) => r._id === "PENDING")?.days || 0;
    return { used, pending };
};

const assertBalance = async ({ employee, leaveType, year, totalDays, excludeId }) => {
    const allocation = await LeaveAllocation.findOne({ employee, leaveType, year }).lean();
    if (!allocation) throw httpError(400, `This leave type is not assigned to the employee for ${year}`);

    const { used, pending } = await usageFor({ employee, leaveType, year, excludeId });
    const available = allocation.allocated - used - pending;
    if (totalDays > available) {
        throw httpError(400, `Insufficient leave balance. Available: ${Math.max(available, 0)} day(s), requested: ${totalDays} day(s)`);
    }
};

/**
 * Adds used / pending / remaining to each allocation using one aggregate query.
 */
const attachUsage = async (allocations) => {
    if (!allocations.length) return allocations;

    const idOf = (v) => (v && v._id ? v._id : v);
    const rows = await Leave.aggregate([
        {
            $match: {
                status: { $in: ACTIVE_LEAVE_STATUSES },
                $or: allocations.map((a) => ({
                    employee: idOf(a.employee),
                    leaveType: idOf(a.leaveType),
                    year: a.year,
                })),
            },
        },
        {
            $group: {
                _id: { employee: "$employee", leaveType: "$leaveType", year: "$year", status: "$status" },
                days: { $sum: "$totalDays" },
            },
        },
    ]);

    const usage = new Map();
    for (const row of rows) {
        const key = `${row._id.employee}:${row._id.leaveType}:${row._id.year}`;
        const entry = usage.get(key) || { used: 0, pending: 0 };
        if (row._id.status === "APPROVED") entry.used += row.days;
        else entry.pending += row.days;
        usage.set(key, entry);
    }

    return allocations.map((a) => {
        const { used, pending } = usage.get(`${idOf(a.employee)}:${idOf(a.leaveType)}:${a.year}`) || { used: 0, pending: 0 };
        return { ...a, used, pending, remaining: a.allocated - used - pending };
    });
};

const getBalanceSummary = async (employeeId, year) => {
    const allocations = await LeaveAllocation.find({ employee: employeeId, year })
        .populate("leaveType", "name code isPaid allowHalfDay status description")
        .lean();
    const withUsage = await attachUsage(allocations);
    const items = withUsage
        .filter((a) => a.leaveType)
        .map((a) => ({
            allocationId: a._id,
            leaveType: a.leaveType,
            year: a.year,
            allocated: a.allocated,
            used: a.used,
            pending: a.pending,
            remaining: a.remaining,
        }))
        .sort((a, b) => a.leaveType.name.localeCompare(b.leaveType.name));

    const totals = items.reduce((acc, i) => ({
        allocated: acc.allocated + i.allocated,
        used: acc.used + i.used,
        pending: acc.pending + i.pending,
        remaining: acc.remaining + i.remaining,
    }), { allocated: 0, used: 0, pending: 0, remaining: 0 });

    return { year, items, totals };
};

/**
 * Shared query filters for leave lists. `employeeIds` restricts to a set of employees (admin search/department).
 */
const buildLeaveFilter = (query) => {
    const filter = {};
    const { status, leaveType, durationType, appliedBy, year, month, from, to } = query;

    if (status) {
        const list = parseStatusList(status, LEAVE_STATUSES);
        filter.status = list.length === 1 ? list[0] : { $in: list };
    }

    if (leaveType) filter.leaveType = assertObjectId(leaveType, "leave type");

    if (durationType) {
        const dt = String(durationType).trim().toUpperCase();
        if (!DURATION_TYPES.includes(dt)) throw httpError(400, "durationType must be FULL_DAY, HALF_DAY or MULTI_DAY");
        filter.durationType = dt;
    }

    if (appliedBy) {
        const by = String(appliedBy).trim().toUpperCase();
        if (!["EMPLOYEE", "ADMIN"].includes(by)) throw httpError(400, "appliedBy must be EMPLOYEE or ADMIN");
        filter.appliedBy = by;
    }

    if (year) filter.year = parseYear(year);

    // Date range: return leaves that overlap [rangeFrom, rangeTo]
    let rangeFrom = null;
    let rangeTo = null;
    if (month) {
        const { year: y, month: m } = parseMonth(month);
        const range = monthRangeKeys(y, m);
        rangeFrom = range.from;
        rangeTo = range.to;
    }
    if (from) rangeFrom = parseDateKey(from, "from");
    if (to) rangeTo = parseDateKey(to, "to");
    if (rangeFrom && rangeTo && rangeFrom > rangeTo) throw httpError(400, "'from' date must be on or before 'to' date");
    if (rangeTo) filter.fromDate = { $lte: rangeTo };
    if (rangeFrom) filter.toDate = { $gte: rangeFrom };

    return filter;
};

const statusCounts = async (filter) => {
    const { status, ...rest } = filter;
    const rows = await Leave.aggregate([
        { $match: toAggregateFilter(rest) },
        { $group: { _id: "$status", count: { $sum: 1 } } },
    ]);
    const counts = { PENDING: 0, APPROVED: 0, REJECTED: 0, total: 0 };
    for (const r of rows) {
        counts[r._id] = r.count;
        counts.total += r.count;
    }
    return counts;
};

/**
 * Resolves admin-side employee filters (employee id, department, free-text search) to a filter on `employee`.
 * Returns undefined when no employee filter was requested.
 */
const resolveEmployeeFilter = async ({ employee, department, search }) => {
    if (!employee && !department && !search) return undefined;

    const userFilter = { userType: "EMPLOYEE" };
    if (employee) userFilter._id = assertObjectId(employee, "employee");
    if (department) userFilter.department = assertObjectId(department, "department");
    if (search) {
        const safe = escapeRegex(String(search).trim());
        userFilter.$or = [
            { name: { $regex: safe, $options: "i" } },
            { email: { $regex: safe, $options: "i" } },
            { phone: { $regex: safe, $options: "i" } },
            { employeeId: { $regex: safe, $options: "i" } },
        ];
    }

    if (employee && !department && !search) return employee;

    const ids = await User.find(userFilter).select("_id").limit(5000).lean();
    return { $in: ids.map((u) => String(u._id)) };
};

/**
 * Approved leaves of one employee, expanded per calendar day within [from, to].
 * Returns Map<dateKey, { leaveId, leaveType, durationType, halfDaySession, days }>.
 */
const approvedLeavesByDate = async (employeeId, from, to) => {
    const leaves = await Leave.find({
        employee: employeeId,
        status: "APPROVED",
        fromDate: { $lte: to },
        toDate: { $gte: from },
    })
        .populate("leaveType", "name code isPaid")
        .select("leaveType durationType halfDaySession fromDate toDate")
        .lean();

    const byDate = new Map();
    for (const leave of leaves) {
        const start = leave.fromDate > from ? leave.fromDate : from;
        const end = leave.toDate < to ? leave.toDate : to;
        for (let t = Date.parse(`${start}T00:00:00Z`); t <= Date.parse(`${end}T00:00:00Z`); t += 86400000) {
            const key = new Date(t).toISOString().slice(0, 10);
            const halfDay = leave.durationType === "HALF_DAY";
            const existing = byDate.get(key);
            // Two approved half-days on one date add up to a full day
            if (existing && existing.halfDay && halfDay) {
                byDate.set(key, { ...existing, halfDay: false, halfDaySession: null, days: 1 });
                continue;
            }
            byDate.set(key, {
                leaveId: leave._id,
                leaveType: leave.leaveType,
                durationType: leave.durationType,
                halfDay,
                halfDaySession: leave.halfDaySession,
                days: halfDay ? 0.5 : 1,
            });
        }
    }
    return byDate;
};

/**
 * leaveDays: approved leave days in the range.
 * absentCovered: leave days up to `lastElapsedKey` on which the employee was not present
 * (these must not be counted as absent).
 */
const summarizeLeaveDays = (leaveByDate, presentKeys, lastElapsedKey) => {
    let leaveDays = 0;
    let absentCovered = 0;
    for (const [key, info] of leaveByDate) {
        leaveDays += info.days;
        if (lastElapsedKey && key <= lastElapsedKey && !presentKeys.has(key)) absentCovered += info.days;
    }
    return { leaveDays, absentCovered };
};

// Converts string ids in a filter to ObjectIds so it can be reused in aggregate()
const ID_FIELDS = ["employee", "leaveType", "_id"];

const castIds = (value) => {
    if (typeof value === "string") return /^[a-f\d]{24}$/i.test(value) ? new ObjectId(value) : value;
    if (Array.isArray(value)) return value.map(castIds);
    if (value && typeof value === "object" && !(value instanceof ObjectId) && !(value instanceof RegExp)) {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, castIds(v)]));
    }
    return value;
};

const toAggregateFilter = (filter) => Object.fromEntries(Object.entries(filter).map(([key, value]) => {
    if (key === "$or" || key === "$and") return [key, value.map(toAggregateFilter)];
    if (ID_FIELDS.includes(key)) return [key, castIds(value)];
    return [key, value];
}));

module.exports = {
    DURATION_TYPES,
    HALF_DAY_SESSIONS,
    LEAVE_STATUSES,
    ACTIVE_LEAVE_STATUSES,
    LEAVE_SORT_FIELDS,
    httpError,
    handleError,
    escapeRegex,
    parsePagination,
    buildPagination,
    parseSort,
    assertObjectId,
    toBool,
    parseDays,
    parseYear,
    currentYear,
    buildLeaveDates,
    parseReason,
    loadLeaveType,
    assertNoOverlap,
    usageFor,
    assertBalance,
    attachUsage,
    getBalanceSummary,
    buildLeaveFilter,
    statusCounts,
    resolveEmployeeFilter,
    approvedLeavesByDate,
    summarizeLeaveDays,
    toAggregateFilter,
};
