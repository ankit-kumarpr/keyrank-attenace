const TIME_ZONE = process.env.ATTENDANCE_TZ || "Asia/Kolkata";

const pad = (n) => String(n).padStart(2, "0");

const partsInTz = (date = new Date(), timeZone = TIME_ZONE) => {
    const fmt = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
    });
    const parts = Object.fromEntries(fmt.formatToParts(date).filter((p) => p.type !== "literal").map((p) => [p.type, p.value]));
    return {
        year: Number(parts.year),
        month: Number(parts.month),
        day: Number(parts.day),
        hour: Number(parts.hour === "24" ? "0" : parts.hour),
        minute: Number(parts.minute),
        second: Number(parts.second),
    };
};

const dateKeyNow = (date = new Date()) => {
    const p = partsInTz(date);
    return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
};

const parseMonth = (value) => {
    const raw = String(value || "").trim();
    const now = partsInTz(new Date());
    if (!raw) {
        return { year: now.year, month: now.month, monthKey: `${now.year}-${pad(now.month)}` };
    }
    const match = raw.match(/^(\d{4})-(\d{2})$/);
    if (!match) {
        const error = new Error("Month must be in YYYY-MM format");
        error.status = 400;
        throw error;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month < 1 || month > 12) {
        const error = new Error("Month must be between 01 and 12");
        error.status = 400;
        throw error;
    }
    return { year, month, monthKey: `${year}-${pad(month)}` };
};

const monthRangeKeys = (year, month) => {
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const from = `${year}-${pad(month)}-01`;
    const to = `${year}-${pad(month)}-${pad(daysInMonth)}`;
    return { from, to, daysInMonth };
};

/**
 * Days to use for absent calculation.
 * Current month → up to today (inclusive). Past month → full month. Future → 0.
 */
const elapsedDaysForMonth = (year, month, daysInMonth) => {
    const now = partsInTz(new Date());
    if (year === now.year && month === now.month) {
        return Math.min(Math.max(now.day, 0), daysInMonth);
    }
    if (year > now.year || (year === now.year && month > now.month)) {
        return 0;
    }
    return daysInMonth;
};

const formatDuration = (minutes) => {
    const total = Math.max(0, Math.floor(Number(minutes) || 0));
    const h = Math.floor(total / 60);
    const m = total % 60;
    return {
        minutes: total,
        hours: Number((total / 60).toFixed(2)),
        label: `${h}h ${pad(m)}m`,
    };
};

const workMinutesBetween = (start, end) => {
    const ms = new Date(end).getTime() - new Date(start).getTime();
    if (!Number.isFinite(ms) || ms < 0) return 0;
    return Math.floor(ms / 60000);
};

module.exports = {
    TIME_ZONE,
    partsInTz,
    dateKeyNow,
    parseMonth,
    monthRangeKeys,
    elapsedDaysForMonth,
    formatDuration,
    workMinutesBetween,
};
