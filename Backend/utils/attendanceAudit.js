const AttendanceAudit = require("../models/AttendanceAudit");

const snapshotAttendance = (row) => {
    if (!row) return null;
    const doc = row.toObject ? row.toObject() : row;
    return {
        id: doc._id,
        status: doc.status,
        dateKey: doc.dateKey,
        punchIn: doc.punchIn
            ? {
                time: doc.punchIn.time,
                hasPhoto: Boolean(doc.punchIn.photo?.url),
                distanceMeters: doc.punchIn.location?.distanceMeters ?? null,
            }
            : null,
        punchOut: doc.punchOut
            ? {
                time: doc.punchOut.time,
                hasPhoto: Boolean(doc.punchOut.photo?.url),
                distanceMeters: doc.punchOut.location?.distanceMeters ?? null,
            }
            : null,
        workMinutes: doc.workMinutes || 0,
        markedBy: doc.markedBy || null,
        remark: doc.remark || "",
    };
};

const writeAttendanceAudit = async ({
    attendance,
    employee,
    dateKey,
    action,
    actor,
    actorType,
    before = null,
    after = null,
    remark = "",
    req = null,
}) => {
    try {
        await AttendanceAudit.create({
            attendance: attendance || undefined,
            employee,
            dateKey,
            action,
            actor,
            actorType,
            before,
            after,
            remark: String(remark || "").slice(0, 500),
            ip: req ? String(req.ip || req.headers["x-forwarded-for"] || "").slice(0, 100) : "",
            userAgent: req ? String(req.headers["user-agent"] || "").slice(0, 300) : "",
        });
    } catch (error) {
        // Audit failure should not break attendance flow
        console.error(`[${new Date().toISOString()}] Attendance audit failed:`, error.message);
    }
};

module.exports = { snapshotAttendance, writeAttendanceAudit };
