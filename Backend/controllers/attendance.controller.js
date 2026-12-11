const mongoose = require("mongoose");
const Attendance = require("../models/Attendance");
const AttendanceAudit = require("../models/AttendanceAudit");
const User = require("../models/User");
const { uploadAttendancePhoto, destroyCloudinaryFile } = require("../config/cloudinary");
const {
    TIME_ZONE,
    dateKeyNow,
    parseMonth,
    monthRangeKeys,
    elapsedDaysForMonth,
    formatDuration,
    workMinutesBetween,
} = require("../utils/attendanceTime");
const { snapshotAttendance, writeAttendanceAudit } = require("../utils/attendanceAudit");
const { assertPunchWithinCompanyRange } = require("../utils/attendanceGeo");
const Leave = require("../models/Leave");
const { approvedLeavesByDate, summarizeLeaveDays, escapeRegex } = require("../utils/leave");
const { getOfficeTimings, computeTiming, summarizeTimings } = require("../utils/officeTimings");

const employeeSelect = "name email phone employeeId department designation profilePhoto status";

const serializePunch = (punch) => {
    if (!punch) return null;
    const loc = punch.location;
    return {
        time: punch.time,
        photo: punch.photo?.url ? { url: punch.photo.url, publicId: punch.photo.publicId } : null,
        location: loc ? {
            latitude: loc.latitude,
            longitude: loc.longitude,
            distanceMeters: loc.distanceMeters,
            allowedRangeMeters: loc.allowedRangeMeters ?? null,
        } : null,
    };
};

const punchLocation = (geo) => ({
    latitude: geo.yourLocation.latitude,
    longitude: geo.yourLocation.longitude,
    distanceMeters: geo.distanceMeters,
    allowedRangeMeters: geo.allowedRangeMeters,
});

const serializeAttendance = (row, office = null) => {
    const doc = row.toObject ? row.toObject() : row;
    const duration = formatDuration(doc.workMinutes);
    const isPresent = doc.status === "OPEN" || doc.status === "COMPLETED";
    return {
        id: doc._id,
        employee: doc.employee,
        dateKey: doc.dateKey,
        status: doc.status,
        isPresent,
        isAbsent: doc.status === "ABSENT",
        punchIn: serializePunch(doc.punchIn),
        punchOut: serializePunch(doc.punchOut),
        workMinutes: duration.minutes,
        workHours: duration.hours,
        workDuration: duration.label,
        markedBy: doc.markedBy || "EMPLOYEE",
        remark: doc.remark || "",
        timing: computeTiming(doc, office),
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
    };
};

const savePunchPhoto = async (file, { required = true } = {}) => {
    if (!file) {
        if (required) {
            const error = new Error("Attendance photo is required");
            error.status = 400;
            throw error;
        }
        return null;
    }
    const result = await uploadAttendancePhoto(file);
    return { url: result.secure_url, publicId: result.public_id };
};

const destroyPunchPhotos = async (row) => {
    const ids = [row?.punchIn?.photo?.publicId, row?.punchOut?.photo?.publicId].filter(Boolean);
    await Promise.all(ids.map((id) => destroyCloudinaryFile(id)));
};

const dayKey = (year, month, day) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

const presentKeysOf = (rows) =>
    new Set(rows.filter((r) => r.status === "OPEN" || r.status === "COMPLETED").map((r) => r.dateKey));

const serializeLeaveDay = (info) => (info ? {
    leaveId: info.leaveId,
    leaveType: info.leaveType,
    durationType: info.durationType,
    halfDay: info.halfDay,
    halfDaySession: info.halfDaySession,
    days: info.days,
} : null);

const monthLeaveInfo = async (employeeId, year, month, from, to, elapsedDays, rows) => {
    const leaveByDate = await approvedLeavesByDate(employeeId, from, to);
    const lastElapsedKey = elapsedDays > 0 ? dayKey(year, month, elapsedDays) : null;
    const leaveTotals = summarizeLeaveDays(leaveByDate, presentKeysOf(rows), lastElapsedKey);
    return { leaveByDate, leaveTotals };
};

const buildSummary = (rows, daysInMonth, elapsedDays = daysInMonth, { leaveDays = 0, absentCovered = 0, office = null } = {}) => {
    let presentDays = 0;
    let completedDays = 0;
    let openDays = 0;
    let markedAbsentDays = 0;
    let totalWorkMinutes = 0;

    for (const row of rows) {
        if (row.status === "ABSENT") {
            markedAbsentDays += 1;
            continue;
        }
        presentDays += 1;
        totalWorkMinutes += Number(row.workMinutes) || 0;
        if (row.status === "COMPLETED") completedDays += 1;
        if (row.status === "OPEN") openDays += 1;
    }

    const duration = formatDuration(totalWorkMinutes);
    // Do not count future dates as absent in the current month
    const basis = Math.max(0, Math.min(Number(elapsedDays) || 0, daysInMonth));
    const absentDays = Math.max(basis - presentDays - absentCovered, 0);
    return {
        daysInMonth,
        elapsedDays: basis,
        presentDays,
        absentDays,
        leaveDays,
        markedAbsentDays,
        unmarkedAbsentDays: Math.max(absentDays - markedAbsentDays, 0),
        completedDays,
        openDays,
        totalWorkMinutes: duration.minutes,
        totalWorkHours: duration.hours,
        totalWorkDuration: duration.label,
        timing: summarizeTimings(rows, office),
    };
};

const loadEmployeeMap = async (ids) => {
    const employees = await User.find({ _id: { $in: ids }, userType: "EMPLOYEE" })
        .select(employeeSelect)
        .populate("department", "name")
        .populate("designation", "name")
        .lean();
    return new Map(employees.map((e) => [String(e._id), e]));
};

const parseDateTime = (value, label) => {
    if (value === undefined || value === null || String(value).trim() === "") {
        return null;
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        const error = new Error(`${label} is not a valid date/time`);
        error.status = 400;
        throw error;
    }
    return date;
};

// ─── Employee: Punch In ───────────────────────────────────────────────────────
const punchIn = async (req, res, next) => {
    try {
        if (req.user.userType !== "EMPLOYEE") {
            return res.status(403).json({ success: false, message: "Only employees can punch attendance" });
        }

        let geoMeta;
        try {
            geoMeta = await assertPunchWithinCompanyRange(req);
        } catch (error) {
            return res.status(error.status || 400).json({
                success: false,
                message: error.message,
                code: error.code,
                meta: error.meta,
            });
        }

        const dateKey = dateKeyNow();
        const existing = await Attendance.findOne({ employee: req.user._id, dateKey });
        if (existing && existing.status !== "ABSENT") {
            return res.status(409).json({
                success: false,
                message: "You already punched in today",
                data: serializeAttendance(existing),
            });
        }

        let photo;
        try {
            photo = await savePunchPhoto(req.file, { required: true });
        } catch (error) {
            return res.status(error.status || 500).json({ success: false, message: error.message || "Could not save photo" });
        }

        const now = new Date();
        try {
            if (existing && existing.status === "ABSENT") {
                const before = snapshotAttendance(existing);
                await destroyPunchPhotos(existing);
                existing.punchIn = { time: now, photo, location: punchLocation(geoMeta) };
                existing.punchOut = null;
                existing.status = "OPEN";
                existing.workMinutes = 0;
                existing.markedBy = "EMPLOYEE";
                existing.remark = "";
                await existing.save();

                await writeAttendanceAudit({
                    attendance: existing._id,
                    employee: req.user._id,
                    dateKey,
                    action: "PUNCH_IN",
                    actor: req.user._id,
                    actorType: "EMPLOYEE",
                    before,
                    after: snapshotAttendance(existing),
                    req,
                });

                return res.status(200).json({
                    success: true,
                    message: "Punch in successful. Attendance time started.",
                    data: serializeAttendance(existing),
                    meta: { timezone: TIME_ZONE, dateKey, geo: geoMeta },
                });
            }

            const row = await Attendance.create({
                employee: req.user._id,
                dateKey,
                punchIn: { time: now, photo, location: punchLocation(geoMeta) },
                punchOut: null,
                status: "OPEN",
                workMinutes: 0,
                markedBy: "EMPLOYEE",
            });

            await writeAttendanceAudit({
                attendance: row._id,
                employee: req.user._id,
                dateKey,
                action: "PUNCH_IN",
                actor: req.user._id,
                actorType: "EMPLOYEE",
                before: null,
                after: snapshotAttendance(row),
                req,
            });

            res.status(201).json({
                success: true,
                message: "Punch in successful. Attendance time started.",
                data: serializeAttendance(row),
                meta: { timezone: TIME_ZONE, dateKey, geo: geoMeta },
            });
        } catch (error) {
            await destroyCloudinaryFile(photo.publicId);
            if (error.code === 11000) {
                return res.status(409).json({ success: false, message: "You already punched in today" });
            }
            throw error;
        }
    } catch (error) {
        next(error);
    }
};

// ─── Employee: Punch Out ──────────────────────────────────────────────────────
const punchOut = async (req, res, next) => {
    try {
        if (req.user.userType !== "EMPLOYEE") {
            return res.status(403).json({ success: false, message: "Only employees can punch attendance" });
        }

        let geoMeta;
        try {
            geoMeta = await assertPunchWithinCompanyRange(req);
        } catch (error) {
            return res.status(error.status || 400).json({
                success: false,
                message: error.message,
                code: error.code,
                meta: error.meta,
            });
        }

        const dateKey = dateKeyNow();
        const row = await Attendance.findOne({ employee: req.user._id, dateKey });
        if (!row || row.status === "ABSENT" || !row.punchIn) {
            return res.status(404).json({ success: false, message: "No punch in found for today. Punch in first." });
        }
        if (row.status === "COMPLETED" || row.punchOut) {
            return res.status(409).json({
                success: false,
                message: "You already punched out today",
                data: serializeAttendance(row),
            });
        }

        let photo;
        try {
            photo = await savePunchPhoto(req.file, { required: true });
        } catch (error) {
            return res.status(error.status || 500).json({ success: false, message: error.message || "Could not save photo" });
        }

        const now = new Date();
        if (now.getTime() <= new Date(row.punchIn.time).getTime()) {
            await destroyCloudinaryFile(photo.publicId);
            return res.status(400).json({ success: false, message: "Punch out time must be after punch in" });
        }

        const before = snapshotAttendance(row);
        row.punchOut = { time: now, photo, location: punchLocation(geoMeta) };
        row.status = "COMPLETED";
        row.workMinutes = workMinutesBetween(row.punchIn.time, now);
        row.markedBy = "EMPLOYEE";

        try {
            await row.save();
        } catch (error) {
            await destroyCloudinaryFile(photo.publicId);
            throw error;
        }

        await writeAttendanceAudit({
            attendance: row._id,
            employee: req.user._id,
            dateKey,
            action: "PUNCH_OUT",
            actor: req.user._id,
            actorType: "EMPLOYEE",
            before,
            after: snapshotAttendance(row),
            req,
        });

        res.status(200).json({
            success: true,
            message: "Punch out successful",
            data: serializeAttendance(row, await getOfficeTimings()),
            meta: { timezone: TIME_ZONE, dateKey, geo: geoMeta },
        });
    } catch (error) {
        next(error);
    }
};

// ─── Employee: Today status ───────────────────────────────────────────────────
const getToday = async (req, res, next) => {
    try {
        if (req.user.userType !== "EMPLOYEE") {
            return res.status(403).json({ success: false, message: "Only employees can view this" });
        }
        const dateKey = dateKeyNow();
        const [row, leaveByDate, office] = await Promise.all([
            Attendance.findOne({ employee: req.user._id, dateKey }),
            approvedLeavesByDate(req.user._id, dateKey, dateKey),
            getOfficeTimings(),
        ]);
        const leave = serializeLeaveDay(leaveByDate.get(dateKey));
        const canPunchIn = !row || row.status === "ABSENT";
        const canPunchOut = Boolean(row && row.status === "OPEN" && row.punchIn);
        const isPresent = Boolean(row && row.status !== "ABSENT");
        res.status(200).json({
            success: true,
            data: row ? serializeAttendance(row, office) : null,
            meta: {
                timezone: TIME_ZONE,
                dateKey,
                officeTimings: office,
                canPunchIn,
                canPunchOut,
                isAbsent: !isPresent && !leave,
                onLeave: Boolean(leave),
                leave,
            },
        });
    } catch (error) {
        next(error);
    }
};

// ─── Employee: Month summary (default current month) ──────────────────────────
const getMySummary = async (req, res, next) => {
    try {
        if (req.user.userType !== "EMPLOYEE") {
            return res.status(403).json({ success: false, message: "Only employees can view this" });
        }

        let monthInfo;
        try {
            monthInfo = parseMonth(req.query.month);
        } catch (error) {
            return res.status(error.status || 400).json({ success: false, message: error.message });
        }

        const { from, to, daysInMonth } = monthRangeKeys(monthInfo.year, monthInfo.month);
        const elapsedDays = elapsedDaysForMonth(monthInfo.year, monthInfo.month, daysInMonth);
        const rows = await Attendance.find({
            employee: req.user._id,
            dateKey: { $gte: from, $lte: to },
        }).sort({ dateKey: 1 }).lean();

        const office = await getOfficeTimings();
        const records = rows.map((r) => serializeAttendance(r, office));
        const { leaveByDate, leaveTotals } = await monthLeaveInfo(
            req.user._id, monthInfo.year, monthInfo.month, from, to, elapsedDays, rows
        );
        const summary = buildSummary(rows, daysInMonth, elapsedDays, { ...leaveTotals, office });
        const leaves = [...leaveByDate.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, info]) => ({ dateKey: key, ...serializeLeaveDay(info) }));

        res.status(200).json({
            success: true,
            data: {
                employee: {
                    id: req.user._id,
                    name: req.user.name,
                    employeeId: req.user.employeeId,
                    email: req.user.email,
                },
                month: monthInfo.monthKey,
                summary,
                records,
                leaves,
            },
            meta: { timezone: TIME_ZONE, from, to, elapsedDays, officeTimings: office },
        });
    } catch (error) {
        next(error);
    }
};

// ─── Admin: Report with filters ───────────────────────────────────────────────
const getAdminReport = async (req, res, next) => {
    try {
        const {
            employee,
            employeeId,
            department,
            designation,
            status,
            from: fromQuery,
            to: toQuery,
            month,
            page = 1,
            limit = 31,
        } = req.query;

        let from;
        let to;
        let monthKey = null;
        let daysInMonth = null;
        let elapsedDays = null;

        if (fromQuery || toQuery) {
            from = String(fromQuery || "").trim();
            to = String(toQuery || "").trim();
            if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
                return res.status(400).json({ success: false, message: "from and to must be YYYY-MM-DD" });
            }
            if (from > to) {
                return res.status(400).json({ success: false, message: "from cannot be after to" });
            }
        } else {
            let monthInfo;
            try {
                monthInfo = parseMonth(month);
            } catch (error) {
                return res.status(error.status || 400).json({ success: false, message: error.message });
            }
            monthKey = monthInfo.monthKey;
            const range = monthRangeKeys(monthInfo.year, monthInfo.month);
            from = range.from;
            to = range.to;
            daysInMonth = range.daysInMonth;
            elapsedDays = elapsedDaysForMonth(monthInfo.year, monthInfo.month, daysInMonth);
        }

        const userFilter = { userType: "EMPLOYEE" };
        if (employee) {
            if (!mongoose.Types.ObjectId.isValid(employee)) {
                return res.status(400).json({ success: false, message: "Invalid employee id" });
            }
            userFilter._id = employee;
        }
        if (employeeId) {
            userFilter.employeeId = String(employeeId).trim().toLowerCase();
        }
        if (department) {
            if (!mongoose.Types.ObjectId.isValid(department)) {
                return res.status(400).json({ success: false, message: "Invalid department id" });
            }
            userFilter.department = department;
        }
        if (designation) {
            if (!mongoose.Types.ObjectId.isValid(designation)) {
                return res.status(400).json({ success: false, message: "Invalid designation id" });
            }
            userFilter.designation = designation;
        }

        const employees = await User.find(userFilter).select("_id").lean();
        const employeeIds = employees.map((e) => e._id);

        if (!employeeIds.length) {
            return res.status(200).json({
                success: true,
                data: {
                    month: monthKey,
                    summary: daysInMonth != null
                        ? buildSummary([], daysInMonth, elapsedDays ?? daysInMonth)
                        : {
                            presentDays: 0,
                            absentDays: 0,
                            markedAbsentDays: 0,
                            unmarkedAbsentDays: 0,
                            completedDays: 0,
                            openDays: 0,
                            totalWorkMinutes: 0,
                            totalWorkHours: 0,
                            totalWorkDuration: "0h 00m",
                        },
                    records: [],
                },
                pagination: { total: 0, page: 1, pages: 0, limit: Number(limit) || 31 },
                meta: { timezone: TIME_ZONE, from, to, elapsedDays },
            });
        }

        const filter = {
            employee: { $in: employeeIds },
            dateKey: { $gte: from, $lte: to },
        };
        if (status) {
            const st = String(status).toUpperCase();
            if (!["OPEN", "COMPLETED", "ABSENT"].includes(st)) {
                return res.status(400).json({ success: false, message: "status must be OPEN, COMPLETED, or ABSENT" });
            }
            filter.status = st;
        }

        const pageNum = Math.max(parseInt(page, 10) || 1, 1);
        const limitNum = Math.min(Math.max(parseInt(limit, 10) || 31, 1), 100);
        const skip = (pageNum - 1) * limitNum;

        const [total, rows] = await Promise.all([
            Attendance.countDocuments(filter),
            Attendance.find(filter).sort({ dateKey: -1, createdAt: -1 }).skip(skip).limit(limitNum).lean(),
        ]);

        const [allForSummary, office] = await Promise.all([
            daysInMonth != null
                ? Attendance.find(filter).select("status workMinutes punchIn.time punchOut.time").lean()
                : rows,
            getOfficeTimings(),
        ]);

        const map = await loadEmployeeMap(rows.map((r) => r.employee));
        const records = rows.map((row) => {
            const item = serializeAttendance(row, office);
            item.employee = map.get(String(row.employee)) || { id: row.employee };
            return item;
        });

        const summaryDays = daysInMonth != null ? daysInMonth : allForSummary.length;
        res.status(200).json({
            success: true,
            data: {
                month: monthKey,
                summary: buildSummary(
                    allForSummary,
                    summaryDays,
                    elapsedDays != null ? elapsedDays : summaryDays,
                    { office }
                ),
                records,
            },
            pagination: {
                total,
                page: pageNum,
                pages: Math.ceil(total / limitNum),
                limit: limitNum,
            },
            meta: { timezone: TIME_ZONE, from, to, elapsedDays, officeTimings: office },
        });
    } catch (error) {
        next(error);
    }
};

// ─── Admin: Daily report (every employee for one day) ─────────────────────────
const DAY_STATUSES = ["PRESENT", "WORKING", "COMPLETED", "ABSENT", "ON_LEAVE", "NOT_MARKED", "LATE", "SHORT"];

const resolveDayStatus = (record, leave, isToday) => {
    if (record?.status === "OPEN") return "WORKING";
    if (record?.status === "COMPLETED") return "COMPLETED";
    if (record?.status === "ABSENT") return "ABSENT";
    if (leave) return "ON_LEAVE";
    return isToday ? "NOT_MARKED" : "ABSENT";
};

const matchesDayStatus = (row, wanted) => {
    if (wanted === "PRESENT") return row.dayStatus === "WORKING" || row.dayStatus === "COMPLETED";
    if (wanted === "LATE") return Boolean(row.attendance?.timing?.isLate);
    if (wanted === "SHORT") return Boolean(row.attendance?.timing?.shortByMinutes);
    return row.dayStatus === wanted;
};

const getDailyReport = async (req, res, next) => {
    try {
        const today = dateKeyNow();
        const date = String(req.query.date || today).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            return res.status(400).json({ success: false, message: "date must be YYYY-MM-DD" });
        }
        if (date > today) {
            return res.status(400).json({ success: false, message: "Daily report is not available for future dates" });
        }

        const { department, designation, search, status, sortBy = "name", page = 1, limit = 25 } = req.query;
        const wantedStatus = status ? String(status).trim().toUpperCase() : "";
        if (wantedStatus && !DAY_STATUSES.includes(wantedStatus)) {
            return res.status(400).json({ success: false, message: `status must be one of ${DAY_STATUSES.join(", ")}` });
        }

        const userFilter = { userType: "EMPLOYEE" };
        for (const [key, value] of [["department", department], ["designation", designation]]) {
            if (!value) continue;
            if (!mongoose.Types.ObjectId.isValid(value)) {
                return res.status(400).json({ success: false, message: `Invalid ${key} id` });
            }
            userFilter[key] = value;
        }
        if (search && String(search).trim()) {
            const rx = { $regex: escapeRegex(String(search).trim()), $options: "i" };
            userFilter.$or = [{ name: rx }, { email: rx }, { employeeId: rx }, { phone: rx }];
        }

        const employees = await User.find(userFilter)
            .select(`${employeeSelect} joiningDate`)
            .populate("department", "name")
            .populate("designation", "name")
            .sort({ name: 1 })
            .lean();
        const ids = employees.map((e) => e._id);

        const [records, leaves, office] = await Promise.all([
            Attendance.find({ employee: { $in: ids }, dateKey: date }).lean(),
            Leave.find({
                employee: { $in: ids },
                status: "APPROVED",
                fromDate: { $lte: date },
                toDate: { $gte: date },
            }).populate("leaveType", "name code isPaid").lean(),
            getOfficeTimings(),
        ]);

        const recordBy = new Map(records.map((r) => [String(r.employee), r]));
        const leaveBy = new Map(leaves.map((l) => [String(l.employee), l]));
        const isToday = date === today;

        const rows = [];
        for (const employee of employees) {
            const key = String(employee._id);
            const record = recordBy.get(key) || null;
            const joinedAfter = employee.joiningDate && dateKeyNow(new Date(employee.joiningDate)) > date;
            // Inactive or not-yet-joined employees only appear if they actually have a record that day
            if (!record && (employee.status !== "ACTIVE" || joinedAfter)) continue;

            const leave = leaveBy.get(key);
            rows.push({
                employee,
                attendance: record ? serializeAttendance(record, office) : null,
                leave: leave ? {
                    leaveId: leave._id,
                    leaveType: leave.leaveType,
                    durationType: leave.durationType,
                    halfDaySession: leave.halfDaySession,
                    reason: leave.reason,
                } : null,
                dayStatus: resolveDayStatus(record, leave, isToday),
            });
        }

        const counts = {
            total: rows.length, present: 0, working: 0, completed: 0, absent: 0, onLeave: 0, notMarked: 0,
            late: 0, leftEarly: 0, short: 0,
        };
        let totalWorkMinutes = 0;
        let totalShortMinutes = 0;
        for (const row of rows) {
            const timing = row.attendance?.timing;
            if (timing?.isLate) counts.late += 1;
            if (timing?.leftEarly) counts.leftEarly += 1;
            if (timing?.shortByMinutes) {
                counts.short += 1;
                totalShortMinutes += timing.shortByMinutes;
            }
            if (row.dayStatus === "WORKING") counts.working += 1;
            if (row.dayStatus === "COMPLETED") counts.completed += 1;
            if (row.dayStatus === "ABSENT") counts.absent += 1;
            if (row.dayStatus === "ON_LEAVE") counts.onLeave += 1;
            if (row.dayStatus === "NOT_MARKED") counts.notMarked += 1;
            totalWorkMinutes += row.attendance?.workMinutes || 0;
        }
        counts.present = counts.working + counts.completed;

        let filtered = wantedStatus ? rows.filter((r) => matchesDayStatus(r, wantedStatus)) : rows;
        if (sortBy === "punchIn") {
            const time = (r) => (r.attendance?.punchIn?.time ? new Date(r.attendance.punchIn.time).getTime() : Infinity);
            filtered = [...filtered].sort((a, b) => time(a) - time(b));
        }

        const pageNum = Math.max(parseInt(page, 10) || 1, 1);
        const limitNum = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 200);
        const start = (pageNum - 1) * limitNum;

        res.status(200).json({
            success: true,
            data: filtered.slice(start, start + limitNum),
            counts: {
                ...counts,
                attendanceRate: counts.total ? Math.round((counts.present / counts.total) * 100) : 0,
                totalWorkDuration: formatDuration(totalWorkMinutes).label,
                totalShortDuration: formatDuration(totalShortMinutes).label,
            },
            pagination: {
                total: filtered.length,
                page: pageNum,
                pages: Math.ceil(filtered.length / limitNum),
                limit: limitNum,
            },
            meta: { date, today, isToday, timezone: TIME_ZONE, officeTimings: office },
        });
    } catch (error) {
        next(error);
    }
};

// ─── Admin: One employee full month detail ────────────────────────────────────
const getEmployeeMonthReport = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: "Invalid employee id" });
        }

        const employee = await User.findOne({ _id: id, userType: "EMPLOYEE" })
            .select(employeeSelect)
            .populate("department", "name")
            .populate("designation", "name")
            .lean();

        if (!employee) {
            return res.status(404).json({ success: false, message: "Employee not found" });
        }

        let monthInfo;
        try {
            monthInfo = parseMonth(req.query.month);
        } catch (error) {
            return res.status(error.status || 400).json({ success: false, message: error.message });
        }

        const { from, to, daysInMonth } = monthRangeKeys(monthInfo.year, monthInfo.month);
        const elapsedDays = elapsedDaysForMonth(monthInfo.year, monthInfo.month, daysInMonth);
        const rows = await Attendance.find({
            employee: employee._id,
            dateKey: { $gte: from, $lte: to },
        }).sort({ dateKey: 1 }).lean();

        const { leaveByDate, leaveTotals } = await monthLeaveInfo(
            employee._id, monthInfo.year, monthInfo.month, from, to, elapsedDays, rows
        );

        const office = await getOfficeTimings();
        const byDate = new Map(rows.map((r) => [r.dateKey, serializeAttendance({ ...r, employee }, office)]));
        const calendar = [];
        for (let day = 1; day <= daysInMonth; day += 1) {
            const key = dayKey(monthInfo.year, monthInfo.month, day);
            const record = byDate.get(key) || null;
            const present = Boolean(record && (record.status === "OPEN" || record.status === "COMPLETED"));
            const leave = serializeLeaveDay(leaveByDate.get(key));
            // Future dates in current month are not marked absent in calendar summary UX
            const isFuture = day > elapsedDays;
            const onLeave = Boolean(leave) && !present;
            const absent = !present && !onLeave && !isFuture;
            let status = record?.status || (isFuture ? "UPCOMING" : "ABSENT");
            if (onLeave) status = "ON_LEAVE";
            calendar.push({
                dateKey: key,
                present,
                absent,
                onLeave,
                status,
                record,
                leave,
            });
        }

        res.status(200).json({
            success: true,
            data: {
                employee,
                month: monthInfo.monthKey,
                summary: buildSummary(rows, daysInMonth, elapsedDays, { ...leaveTotals, office }),
                records: rows.map((r) => byDate.get(r.dateKey)),
                calendar,
            },
            meta: { timezone: TIME_ZONE, from, to, officeTimings: office },
        });
    } catch (error) {
        next(error);
    }
};

// ─── Admin: Single attendance detail ──────────────────────────────────────────
const getAttendanceDetails = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: "Invalid attendance id" });
        }

        const row = await Attendance.findById(id).lean();
        if (!row) {
            return res.status(404).json({ success: false, message: "Attendance record not found" });
        }

        const [map, office] = await Promise.all([loadEmployeeMap([row.employee]), getOfficeTimings()]);
        const data = serializeAttendance(row, office);
        data.employee = map.get(String(row.employee)) || { id: row.employee };

        const audits = await AttendanceAudit.find({ attendance: row._id })
            .sort({ createdAt: -1 })
            .limit(50)
            .populate("actor", "name email userType employeeId")
            .lean();

        res.status(200).json({
            success: true,
            data,
            audits,
            meta: { timezone: TIME_ZONE },
        });
    } catch (error) {
        next(error);
    }
};

// ─── Admin: Set / change attendance for any employee + day ────────────────────
const setAttendance = async (req, res, next) => {
    const uploadedPublicIds = [];
    try {
        const employeeId = req.body.employee || req.body.employeeId;
        const dateKey = String(req.body.dateKey || "").trim();
        let status = String(req.body.status || "").trim().toUpperCase();
        const remark = String(req.body.remark || "").trim().slice(0, 500);

        // PRESENT is alias for completed/open based on punchOut
        if (status === "PRESENT") status = "COMPLETED";

        if (!employeeId || !mongoose.Types.ObjectId.isValid(employeeId)) {
            return res.status(400).json({ success: false, message: "Valid employee id is required" });
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
            return res.status(400).json({ success: false, message: "dateKey must be YYYY-MM-DD" });
        }
        if (!["OPEN", "COMPLETED", "ABSENT"].includes(status)) {
            return res.status(400).json({
                success: false,
                message: "status must be ABSENT, OPEN, COMPLETED, or PRESENT",
            });
        }

        const employee = await User.findOne({ _id: employeeId, userType: "EMPLOYEE" }).select("_id name employeeId");
        if (!employee) {
            return res.status(404).json({ success: false, message: "Employee not found" });
        }

        const existing = await Attendance.findOne({ employee: employee._id, dateKey });

        // Mark absent
        if (status === "ABSENT") {
            if (existing) {
                const before = snapshotAttendance(existing);
                await destroyPunchPhotos(existing);
                existing.punchIn = null;
                existing.punchOut = null;
                existing.status = "ABSENT";
                existing.workMinutes = 0;
                existing.markedBy = "ADMIN";
                existing.remark = remark;
                await existing.save();
                await writeAttendanceAudit({
                    attendance: existing._id,
                    employee: employee._id,
                    dateKey,
                    action: "MARK_ABSENT",
                    actor: req.user._id,
                    actorType: "ADMIN",
                    before,
                    after: snapshotAttendance(existing),
                    remark,
                    req,
                });
                return res.status(200).json({
                    success: true,
                    message: "Employee marked absent",
                    data: serializeAttendance(existing),
                });
            }

            const row = await Attendance.create({
                employee: employee._id,
                dateKey,
                punchIn: null,
                punchOut: null,
                status: "ABSENT",
                workMinutes: 0,
                markedBy: "ADMIN",
                remark,
            });
            await writeAttendanceAudit({
                attendance: row._id,
                employee: employee._id,
                dateKey,
                action: "MARK_ABSENT",
                actor: req.user._id,
                actorType: "ADMIN",
                before: null,
                after: snapshotAttendance(row),
                remark,
                req,
            });
            return res.status(201).json({
                success: true,
                message: "Employee marked absent",
                data: serializeAttendance(row),
            });
        }

        // Present / open / completed — times required, photos optional
        let punchInTime;
        let punchOutTime;
        try {
            punchInTime = parseDateTime(req.body.punchInTime, "punchInTime");
            punchOutTime = parseDateTime(req.body.punchOutTime, "punchOutTime");
        } catch (error) {
            return res.status(error.status || 400).json({ success: false, message: error.message });
        }

        if (!punchInTime) {
            return res.status(400).json({ success: false, message: "punchInTime is required for present attendance" });
        }

        if (status === "COMPLETED" && !punchOutTime) {
            return res.status(400).json({ success: false, message: "punchOutTime is required when status is COMPLETED/PRESENT" });
        }
        if (status === "OPEN") {
            punchOutTime = null;
        }
        if (punchOutTime && punchOutTime.getTime() <= punchInTime.getTime()) {
            return res.status(400).json({ success: false, message: "punchOutTime must be after punchInTime" });
        }

        // Auto status if admin sends both times with OPEN/PRESENT ambiguity
        if (punchOutTime && status === "OPEN") {
            status = "COMPLETED";
        }

        const inFile = req.files?.punchInPhoto?.[0] || null;
        const outFile = req.files?.punchOutPhoto?.[0] || null;

        let punchInPhoto = null;
        let punchOutPhoto = null;
        try {
            punchInPhoto = await savePunchPhoto(inFile, { required: false });
            if (punchInPhoto?.publicId) uploadedPublicIds.push(punchInPhoto.publicId);
            if (punchOutTime) {
                punchOutPhoto = await savePunchPhoto(outFile, { required: false });
                if (punchOutPhoto?.publicId) uploadedPublicIds.push(punchOutPhoto.publicId);
            }
        } catch (error) {
            await Promise.all(uploadedPublicIds.map((id) => destroyCloudinaryFile(id)));
            return res.status(error.status || 500).json({ success: false, message: error.message || "Could not save photo" });
        }

        // Keep old photos if admin did not upload new ones
        if (!punchInPhoto && existing?.punchIn?.photo?.url) {
            punchInPhoto = existing.punchIn.photo;
        }
        if (punchOutTime && !punchOutPhoto && existing?.punchOut?.photo?.url) {
            punchOutPhoto = existing.punchOut.photo;
        }

        const nextPunchIn = {
            time: punchInTime,
            photo: punchInPhoto || null,
            location: existing?.punchIn?.location || null,
        };
        const nextPunchOut = punchOutTime ? {
            time: punchOutTime,
            photo: punchOutPhoto || null,
            location: existing?.punchOut?.location || null,
        } : null;
        const workMinutes = nextPunchOut
            ? workMinutesBetween(nextPunchIn.time, nextPunchOut.time)
            : 0;

        const oldInId = existing?.punchIn?.photo?.publicId;
        const oldOutId = existing?.punchOut?.photo?.publicId;

        try {
            const before = snapshotAttendance(existing);
            let row = existing;
            if (!row) {
                row = await Attendance.create({
                    employee: employee._id,
                    dateKey,
                    punchIn: nextPunchIn,
                    punchOut: nextPunchOut,
                    status,
                    workMinutes,
                    markedBy: "ADMIN",
                    remark,
                });
            } else {
                row.punchIn = nextPunchIn;
                row.punchOut = nextPunchOut;
                row.status = status;
                row.workMinutes = workMinutes;
                row.markedBy = "ADMIN";
                row.remark = remark;
                await row.save();
            }

            // Cleanup replaced photos
            if (oldInId && punchInPhoto?.publicId && oldInId !== punchInPhoto.publicId) {
                await destroyCloudinaryFile(oldInId);
            }
            if (oldOutId && (!nextPunchOut || (punchOutPhoto?.publicId && oldOutId !== punchOutPhoto.publicId))) {
                await destroyCloudinaryFile(oldOutId);
            }

            await writeAttendanceAudit({
                attendance: row._id,
                employee: employee._id,
                dateKey,
                action: existing ? "UPDATE" : "SET_PRESENT",
                actor: req.user._id,
                actorType: "ADMIN",
                before,
                after: snapshotAttendance(row),
                remark,
                req,
            });

            res.status(existing ? 200 : 201).json({
                success: true,
                message: "Attendance updated successfully",
                data: serializeAttendance(row),
            });
        } catch (error) {
            await Promise.all(uploadedPublicIds.map((id) => destroyCloudinaryFile(id)));
            throw error;
        }
    } catch (error) {
        next(error);
    }
};

// ─── Admin: Full attendance audit trail ───────────────────────────────────────
const getAttendanceAudits = async (req, res, next) => {
    try {
        const {
            employee,
            actor,
            dateKey,
            action,
            from,
            to,
            page = 1,
            limit = 50,
        } = req.query;

        const filter = {};
        if (employee) {
            if (!mongoose.Types.ObjectId.isValid(employee)) {
                return res.status(400).json({ success: false, message: "Invalid employee id" });
            }
            filter.employee = employee;
        }
        if (actor) {
            if (!mongoose.Types.ObjectId.isValid(actor)) {
                return res.status(400).json({ success: false, message: "Invalid actor id" });
            }
            filter.actor = actor;
        }
        if (dateKey) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey))) {
                return res.status(400).json({ success: false, message: "dateKey must be YYYY-MM-DD" });
            }
            filter.dateKey = dateKey;
        }
        if (action) {
            const act = String(action).toUpperCase();
            if (!["PUNCH_IN", "PUNCH_OUT", "MARK_ABSENT", "SET_PRESENT", "UPDATE"].includes(act)) {
                return res.status(400).json({ success: false, message: "Invalid action filter" });
            }
            filter.action = act;
        }
        if (from || to) {
            filter.dateKey = filter.dateKey || {};
            if (from) {
                if (!/^\d{4}-\d{2}-\d{2}$/.test(String(from))) {
                    return res.status(400).json({ success: false, message: "from must be YYYY-MM-DD" });
                }
                filter.dateKey.$gte = from;
            }
            if (to) {
                if (!/^\d{4}-\d{2}-\d{2}$/.test(String(to))) {
                    return res.status(400).json({ success: false, message: "to must be YYYY-MM-DD" });
                }
                filter.dateKey.$lte = to;
            }
        }

        const pageNum = Math.max(parseInt(page, 10) || 1, 1);
        const limitNum = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);
        const skip = (pageNum - 1) * limitNum;

        const [total, rows] = await Promise.all([
            AttendanceAudit.countDocuments(filter),
            AttendanceAudit.find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limitNum)
                .populate("actor", "name email userType employeeId")
                .populate("employee", "name email employeeId")
                .lean(),
        ]);

        res.status(200).json({
            success: true,
            data: rows,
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

module.exports = {
    punchIn,
    punchOut,
    getToday,
    getMySummary,
    getAdminReport,
    getDailyReport,
    getEmployeeMonthReport,
    getAttendanceDetails,
    setAttendance,
    getAttendanceAudits,
};
