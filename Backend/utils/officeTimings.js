const CompanyProfile = require("../models/CompanyProfile");
const { partsInTz, formatDuration } = require("./attendanceTime");

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

const toMinutes = (hhmm) => {
    const match = HHMM.exec(String(hhmm || ""));
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

const label = (minutes) => formatDuration(minutes).label;

/**
 * Validates office timing input. Both times empty = timings switched off (returns null).
 */
const parseOfficeTimings = ({ startTime, endTime, graceMinutes }) => {
    const start = String(startTime ?? "").trim();
    const end = String(endTime ?? "").trim();
    if (!start && !end) return null;

    const fail = (message) => {
        const error = new Error(message);
        error.status = 400;
        throw error;
    };
    if (!HHMM.test(start)) fail("Office start time must be HH:MM (24-hour), e.g. 09:30");
    if (!HHMM.test(end)) fail("Office end time must be HH:MM (24-hour), e.g. 18:30");
    if (toMinutes(end) <= toMinutes(start)) fail("Office end time must be after start time");

    const grace = graceMinutes === undefined || graceMinutes === "" ? 0 : Number(graceMinutes);
    if (!Number.isInteger(grace) || grace < 0 || grace > 180) fail("Grace minutes must be a whole number between 0 and 180");

    return { startTime: start, endTime: end, graceMinutes: grace };
};

const serializeOfficeTimings = (timings) => {
    if (!timings?.startTime || !timings?.endTime) return null;
    const expected = toMinutes(timings.endTime) - toMinutes(timings.startTime);
    return {
        startTime: timings.startTime,
        endTime: timings.endTime,
        graceMinutes: timings.graceMinutes || 0,
        expectedMinutes: expected,
        expectedLabel: label(expected),
    };
};

/** Office timings from the company profile, or null when not configured. */
const getOfficeTimings = async () => {
    const company = await CompanyProfile.findOne({ key: "default" }).select("officeTimings").lean();
    return serializeOfficeTimings(company?.officeTimings);
};

const minuteOfDay = (date) => {
    const p = partsInTz(new Date(date));
    return p.hour * 60 + p.minute;
};

/**
 * Compares one attendance record with office hours.
 * Short / overtime are only known once the employee has punched out.
 */
const computeTiming = (row, office) => {
    if (!office || !row?.punchIn?.time || row.status === "ABSENT") return null;

    const start = toMinutes(office.startTime);
    const end = toMinutes(office.endTime);
    const grace = office.graceMinutes || 0;

    const lateBy = Math.max(0, minuteOfDay(row.punchIn.time) - start);
    const timing = {
        expectedMinutes: office.expectedMinutes,
        expectedLabel: office.expectedLabel,
        lateByMinutes: lateBy,
        lateLabel: lateBy ? label(lateBy) : null,
        isLate: lateBy > grace,
        earlyByMinutes: 0,
        earlyLabel: null,
        leftEarly: false,
        shortByMinutes: null,
        shortLabel: null,
        overtimeMinutes: null,
        overtimeLabel: null,
    };

    if (row.status === "COMPLETED" && row.punchOut?.time) {
        const earlyBy = Math.max(0, end - minuteOfDay(row.punchOut.time));
        const worked = Number(row.workMinutes) || 0;
        const short = Math.max(0, office.expectedMinutes - worked);
        const overtime = Math.max(0, worked - office.expectedMinutes);
        Object.assign(timing, {
            earlyByMinutes: earlyBy,
            earlyLabel: earlyBy ? label(earlyBy) : null,
            leftEarly: earlyBy > grace,
            shortByMinutes: short,
            shortLabel: short ? label(short) : null,
            overtimeMinutes: overtime,
            overtimeLabel: overtime ? label(overtime) : null,
        });
    }
    return timing;
};

/** Month/day totals for late arrivals, early exits, short hours and overtime. */
const summarizeTimings = (rows, office) => {
    if (!office) return null;
    const totals = { lateDays: 0, earlyLeaveDays: 0, shortDays: 0, totalShortMinutes: 0, totalOvertimeMinutes: 0 };
    for (const row of rows) {
        const t = computeTiming(row, office);
        if (!t) continue;
        if (t.isLate) totals.lateDays += 1;
        if (t.leftEarly) totals.earlyLeaveDays += 1;
        if (t.shortByMinutes) {
            totals.shortDays += 1;
            totals.totalShortMinutes += t.shortByMinutes;
        }
        totals.totalOvertimeMinutes += t.overtimeMinutes || 0;
    }
    return {
        ...totals,
        totalShortDuration: label(totals.totalShortMinutes),
        totalOvertimeDuration: label(totals.totalOvertimeMinutes),
        office,
    };
};

module.exports = {
    parseOfficeTimings,
    serializeOfficeTimings,
    getOfficeTimings,
    computeTiming,
    summarizeTimings,
};
