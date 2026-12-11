const mongoose = require("mongoose");
const LeaveAllocation = require("../models/LeaveAllocation");
const Leave = require("../models/Leave");
const User = require("../models/User");
const {
    ACTIVE_LEAVE_STATUSES,
    httpError,
    handleError,
    parsePagination,
    buildPagination,
    parseSort,
    assertObjectId,
    toBool,
    parseDays,
    parseYear,
    currentYear,
    loadLeaveType,
    usageFor,
    attachUsage,
    getBalanceSummary,
    resolveEmployeeFilter,
} = require("../utils/leave");

const ALLOCATION_SORT_FIELDS = ["createdAt", "updatedAt", "allocated", "year"];
const MAX_BULK = 1000;

const populateAllocation = (query) => query
    .populate({
        path: "employee",
        select: "name email phone employeeId department designation status",
        populate: [
            { path: "department", select: "name" },
            { path: "designation", select: "name" },
        ],
    })
    .populate("leaveType", "name code isPaid allowHalfDay status");

const readNote = (value) => {
    if (value === undefined) return undefined;
    const note = String(value || "").trim();
    if (note.length > 300) throw httpError(400, "Note must be 300 characters or fewer");
    return note;
};

const loadEmployee = async (id) => {
    assertObjectId(id, "employee");
    const employee = await User.findOne({ _id: id, userType: "EMPLOYEE" }).select("_id name").lean();
    if (!employee) throw httpError(404, "Employee not found");
    return employee;
};

// @desc    Assign a leave quota to one employee
// @route   POST /api/v1/admin/leave-allocations/create
// @access  Private/Admin
const createAllocation = async (req, res, next) => {
    try {
        const body = req.body || {};
        const [employee, leaveType] = await Promise.all([
            loadEmployee(body.employee),
            loadLeaveType(body.leaveType, { requireActive: false }),
        ]);
        const year = parseYear(body.year, currentYear());
        const allocated = body.allocated === undefined || body.allocated === ""
            ? leaveType.defaultDays
            : parseDays(body.allocated, "allocated");

        const exists = await LeaveAllocation.exists({ employee: employee._id, leaveType: leaveType._id, year });
        if (exists) {
            throw httpError(409, `${leaveType.code} is already assigned to ${employee.name} for ${year}. Update the existing allocation instead`);
        }

        const allocation = await LeaveAllocation.create({
            employee: employee._id,
            leaveType: leaveType._id,
            year,
            allocated,
            note: readNote(body.note) || "",
            assignedBy: req.user._id,
        });

        const populated = await populateAllocation(LeaveAllocation.findById(allocation._id)).lean();
        const [data] = await attachUsage([populated]);
        res.status(201).json({ success: true, data, message: "Leave assigned successfully" });
    } catch (error) {
        handleError(error, res, next);
    }
};

const resolveBulkEmployees = async (body) => {
    let ids;
    if (Array.isArray(body.allocations) && body.allocations.length) {
        ids = body.allocations.map((a, i) => assertObjectId(a?.employee, `employee at row ${i + 1}`));
    } else if (Array.isArray(body.employees) && body.employees.length) {
        ids = body.employees.map((id, i) => assertObjectId(id, `employee at row ${i + 1}`));
    } else if (toBool(body.allEmployees)) {
        const userFilter = { userType: "EMPLOYEE", status: "ACTIVE" };
        if (body.department) userFilter.department = assertObjectId(body.department, "department");
        const users = await User.find(userFilter).select("_id").lean();
        ids = users.map((u) => String(u._id));
    } else {
        throw httpError(400, "Provide allocations[], employees[], or allEmployees: true");
    }
    ids = [...new Set(ids.map(String))];
    if (!ids.length) throw httpError(400, "No employees found to assign");
    if (ids.length > MAX_BULK) throw httpError(400, `You can assign at most ${MAX_BULK} employees at once`);

    const found = await User.find({ _id: { $in: ids }, userType: "EMPLOYEE" }).select("_id name").lean();
    const names = new Map(found.map((u) => [String(u._id), u.name]));
    const missing = ids.filter((id) => !names.has(id));
    if (missing.length) throw httpError(404, `Employee not found: ${missing.join(", ")}`);
    return { ids, names };
};

// @desc    Assign several leave types to employees in one go (upsert)
// Body:   { year, leaveTypes: [{ leaveType, allocated? }], note?,
//           allocations?: [{ employee, days?: { [leaveTypeId]: number } }] | employees?: [ids] | allEmployees + department? }
const bulkAssignManyTypes = async (req, res) => {
    const body = req.body || {};
    const year = parseYear(body.year, currentYear());
    const note = readNote(body.note);

    const typeIds = [...new Set(body.leaveTypes.map((t, i) => assertObjectId(t?.leaveType, `leave type at row ${i + 1}`)))];
    const types = await Promise.all(typeIds.map((id) => loadLeaveType(id, { requireActive: false })));
    const typeDays = new Map(body.leaveTypes.map((t) => [String(t.leaveType), t.allocated]));

    const { ids, names } = await resolveBulkEmployees(body);
    const perEmployee = new Map(
        (Array.isArray(body.allocations) ? body.allocations : []).map((a) => [String(a?.employee), a?.days || {}])
    );

    const usageRows = await Leave.aggregate([
        {
            $match: {
                employee: { $in: ids.map((id) => new mongoose.Types.ObjectId(id)) },
                leaveType: { $in: types.map((t) => t._id) },
                year,
                status: { $in: ACTIVE_LEAVE_STATUSES },
            },
        },
        { $group: { _id: { employee: "$employee", leaveType: "$leaveType" }, days: { $sum: "$totalDays" } } },
    ]);
    const usage = new Map(usageRows.map((r) => [`${r._id.employee}:${r._id.leaveType}`, r.days]));

    const ops = [];
    const tooLow = [];
    for (const type of types) {
        const typeKey = String(type._id);
        const rawTypeDays = typeDays.get(typeKey);
        const typeDefault = rawTypeDays === undefined || rawTypeDays === ""
            ? type.defaultDays
            : parseDays(rawTypeDays, `${type.code} days`);
        for (const employee of ids) {
            const raw = perEmployee.get(employee)?.[typeKey];
            const allocated = raw === undefined || raw === ""
                ? typeDefault
                : parseDays(raw, `${type.code} days for ${names.get(employee)}`);
            const used = usage.get(`${employee}:${typeKey}`) || 0;
            if (allocated < used) tooLow.push(`${names.get(employee)} ${type.code} (already used/pending ${used})`);
            ops.push({
                updateOne: {
                    filter: { employee, leaveType: type._id, year },
                    update: {
                        $set: { allocated, assignedBy: req.user._id, ...(note !== undefined ? { note } : {}) },
                        $setOnInsert: { employee, leaveType: type._id, year },
                    },
                    upsert: true,
                },
            });
        }
    }
    if (tooLow.length) {
        throw httpError(400, `Allocated days cannot be less than used + pending days for: ${tooLow.join(", ")}`);
    }

    const result = await LeaveAllocation.bulkWrite(ops, { ordered: false });
    res.status(200).json({
        success: true,
        message: `${types.map((t) => t.code).join(", ")} assigned for ${year}`,
        data: {
            leaveTypes: types.map((t) => ({ _id: t._id, name: t.name, code: t.code })),
            year,
            employees: ids.length,
            total: ops.length,
            created: result.upsertedCount || 0,
            updated: result.modifiedCount || 0,
        },
    });
};

// @desc    Assign / update leave quotas for many employees at once (upsert)
// @route   POST /api/v1/admin/leave-allocations/bulk
// @access  Private/Admin
// Body:   { leaveType, year, allocations: [{ employee, allocated }] }
//      or { leaveType, year, employees: [ids], allocated }
//      or { leaveType, year, allEmployees: true, department?, allocated? }
//      or { leaveTypes: [...] } for several types at once (see bulkAssignManyTypes)
const bulkAssignAllocations = async (req, res, next) => {
    try {
        const body = req.body || {};
        if (Array.isArray(body.leaveTypes)) {
            if (!body.leaveTypes.length) throw httpError(400, "Select at least one leave type");
            return await bulkAssignManyTypes(req, res);
        }
        const leaveType = await loadLeaveType(body.leaveType, { requireActive: false });
        const year = parseYear(body.year, currentYear());
        const fallbackDays = body.allocated === undefined || body.allocated === ""
            ? leaveType.defaultDays
            : parseDays(body.allocated, "allocated");
        const note = readNote(body.note);

        let entries = [];
        if (Array.isArray(body.allocations) && body.allocations.length) {
            entries = body.allocations.map((a, i) => ({
                employee: assertObjectId(a?.employee, `employee at row ${i + 1}`),
                allocated: a?.allocated === undefined || a?.allocated === ""
                    ? fallbackDays
                    : parseDays(a.allocated, `allocated at row ${i + 1}`),
            }));
        } else if (Array.isArray(body.employees) && body.employees.length) {
            entries = body.employees.map((id, i) => ({
                employee: assertObjectId(id, `employee at row ${i + 1}`),
                allocated: fallbackDays,
            }));
        } else if (toBool(body.allEmployees)) {
            const userFilter = { userType: "EMPLOYEE", status: "ACTIVE" };
            if (body.department) userFilter.department = assertObjectId(body.department, "department");
            const users = await User.find(userFilter).select("_id").lean();
            entries = users.map((u) => ({ employee: String(u._id), allocated: fallbackDays }));
        } else {
            throw httpError(400, "Provide allocations[], employees[], or allEmployees: true");
        }

        const unique = new Map(entries.map((e) => [e.employee, e]));
        entries = [...unique.values()];
        if (!entries.length) throw httpError(400, "No employees found to assign");
        if (entries.length > MAX_BULK) throw httpError(400, `You can assign at most ${MAX_BULK} employees at once`);

        const ids = entries.map((e) => e.employee);
        const found = await User.find({ _id: { $in: ids }, userType: "EMPLOYEE" }).select("_id name").lean();
        const names = new Map(found.map((u) => [String(u._id), u.name]));
        const missing = ids.filter((id) => !names.has(id));
        if (missing.length) throw httpError(404, `Employee not found: ${missing.join(", ")}`);

        // A quota cannot drop below what is already approved + pending
        const usageRows = await Leave.aggregate([
            {
                $match: {
                    employee: { $in: ids.map((id) => new mongoose.Types.ObjectId(id)) },
                    leaveType: leaveType._id,
                    year,
                    status: { $in: ACTIVE_LEAVE_STATUSES },
                },
            },
            { $group: { _id: "$employee", days: { $sum: "$totalDays" } } },
        ]);
        const usage = new Map(usageRows.map((r) => [String(r._id), r.days]));
        const tooLow = entries.filter((e) => e.allocated < (usage.get(e.employee) || 0));
        if (tooLow.length) {
            const list = tooLow.map((e) => `${names.get(e.employee)} (already used/pending ${usage.get(e.employee)})`).join(", ");
            throw httpError(400, `Allocated days cannot be less than used + pending days for: ${list}`);
        }

        const ops = entries.map((e) => ({
            updateOne: {
                filter: { employee: e.employee, leaveType: leaveType._id, year },
                update: {
                    $set: { allocated: e.allocated, assignedBy: req.user._id, ...(note !== undefined ? { note } : {}) },
                    $setOnInsert: { employee: e.employee, leaveType: leaveType._id, year },
                },
                upsert: true,
            },
        }));
        const result = await LeaveAllocation.bulkWrite(ops, { ordered: false });

        res.status(200).json({
            success: true,
            message: `Leave ${leaveType.code} assigned for ${year}`,
            data: {
                leaveType: { _id: leaveType._id, name: leaveType.name, code: leaveType.code },
                year,
                total: entries.length,
                created: result.upsertedCount || 0,
                updated: result.modifiedCount || 0,
            },
        });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    List leave allocations with usage
// @route   GET /api/v1/admin/leave-allocations/list
// @access  Private/Admin
const getAllocations = async (req, res, next) => {
    try {
        const { employee, department, search, leaveType, year, sortBy, sortOrder, page = 1, limit = 10 } = req.query;
        const { pageNum, limitNum, skip } = parsePagination(page, limit);

        const filter = {};
        if (year) filter.year = parseYear(year);
        if (leaveType) filter.leaveType = assertObjectId(leaveType, "leave type");
        const employeeFilter = await resolveEmployeeFilter({ employee, department, search });
        if (employeeFilter !== undefined) filter.employee = employeeFilter;

        const [total, rows] = await Promise.all([
            LeaveAllocation.countDocuments(filter),
            populateAllocation(
                LeaveAllocation.find(filter)
                    .sort(parseSort(sortBy, sortOrder, ALLOCATION_SORT_FIELDS))
                    .skip(skip)
                    .limit(limitNum)
            ).lean(),
        ]);

        res.status(200).json({
            success: true,
            data: await attachUsage(rows),
            pagination: buildPagination(total, pageNum, limitNum),
        });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Get one allocation with usage
// @route   GET /api/v1/admin/leave-allocations/details/:id
// @access  Private/Admin
const getAllocationById = async (req, res, next) => {
    try {
        assertObjectId(req.params.id, "allocation");
        const allocation = await populateAllocation(LeaveAllocation.findById(req.params.id)).lean();
        if (!allocation) throw httpError(404, "Leave allocation not found");

        const [data] = await attachUsage([allocation]);
        res.status(200).json({ success: true, data });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Leave balance of one employee for a year
// @route   GET /api/v1/admin/leave-allocations/employee/:id?year=2026
// @access  Private/Admin
const getEmployeeLeaveBalance = async (req, res, next) => {
    try {
        const employee = await loadEmployee(req.params.id);
        const year = parseYear(req.query.year, currentYear());
        const summary = await getBalanceSummary(employee._id, year);
        res.status(200).json({ success: true, data: { employee, ...summary } });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Update allocated days / note
// @route   PATCH /api/v1/admin/leave-allocations/update/:id
// @access  Private/Admin
const updateAllocation = async (req, res, next) => {
    try {
        assertObjectId(req.params.id, "allocation");
        const allocation = await LeaveAllocation.findById(req.params.id);
        if (!allocation) throw httpError(404, "Leave allocation not found");

        const body = req.body || {};
        if (body.allocated === undefined && body.note === undefined) throw httpError(400, "Nothing to update");

        if (body.allocated !== undefined) {
            const allocated = parseDays(body.allocated, "allocated");
            const { used, pending } = await usageFor({
                employee: allocation.employee,
                leaveType: allocation.leaveType,
                year: allocation.year,
            });
            if (allocated < used + pending) {
                throw httpError(400, `Allocated days cannot be less than used + pending days (${used + pending})`);
            }
            allocation.allocated = allocated;
        }
        const note = readNote(body.note);
        if (note !== undefined) allocation.note = note;
        allocation.assignedBy = req.user._id;
        await allocation.save();

        const populated = await populateAllocation(LeaveAllocation.findById(allocation._id)).lean();
        const [data] = await attachUsage([populated]);
        res.status(200).json({ success: true, data, message: "Leave allocation updated successfully" });
    } catch (error) {
        handleError(error, res, next);
    }
};

// @desc    Delete an allocation (only if no pending/approved leaves use it)
// @route   DELETE /api/v1/admin/leave-allocations/:id
// @access  Private/Admin
const deleteAllocation = async (req, res, next) => {
    try {
        assertObjectId(req.params.id, "allocation");
        const allocation = await LeaveAllocation.findById(req.params.id);
        if (!allocation) throw httpError(404, "Leave allocation not found");

        const inUse = await Leave.exists({
            employee: allocation.employee,
            leaveType: allocation.leaveType,
            year: allocation.year,
            status: { $in: ACTIVE_LEAVE_STATUSES },
        });
        if (inUse) {
            throw httpError(409, "This allocation has pending or approved leaves. Reject/delete those leaves first");
        }

        await allocation.deleteOne();
        res.status(200).json({ success: true, message: "Leave allocation deleted successfully" });
    } catch (error) {
        handleError(error, res, next);
    }
};

module.exports = {
    createAllocation,
    bulkAssignAllocations,
    getAllocations,
    getAllocationById,
    getEmployeeLeaveBalance,
    updateAllocation,
    deleteAllocation,
};
