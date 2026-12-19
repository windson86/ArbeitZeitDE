// Start-time snapping and lateness analysis (pure functions, no database access).
// Times are local wall-clock "HH:MM" strings, as stored on events, so DST never matters.

const hm = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const minutesOf = value => +value.slice(0, 2) * 60 + +value.slice(3);
const pad = n => String(n).padStart(2, '0');
const timeOf = minutes => pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);

export const DEFAULT_WINDOW_MINUTES = 15;

/**
 * Compare the real start with the scheduled start.
 * deltaMinutes > 0 means late, < 0 means early.
 * status:
 *  - 'on-time'        exactly at the scheduled start, nothing to do
 *  - 'auto'           within the window: counted at the scheduled start automatically
 *  - 'needs-approval' later than the window: counted at the real time until someone above approves
 *  - 'early-outside'  earlier than the window: counted at the real time (the person did work)
 *  - 'no-schedule'    no valid scheduled start, nothing is changed
 * countedTime is what payroll should use. actualTime is always kept for the record.
 */
export function classifyStart({ actualTime, workStart, windowMinutes = DEFAULT_WINDOW_MINUTES }) {
    if (!hm(actualTime) || !hm(workStart) || !Number.isInteger(windowMinutes) || windowMinutes < 0) {
        return { status: 'no-schedule', actualTime: hm(actualTime) ? actualTime : null, countedTime: hm(actualTime) ? actualTime : null, deltaMinutes: 0 };
    }
    const deltaMinutes = minutesOf(actualTime) - minutesOf(workStart);
    if (deltaMinutes === 0) return { status: 'on-time', actualTime, countedTime: workStart, deltaMinutes };
    if (deltaMinutes > 0) return { status: deltaMinutes < windowMinutes ? 'auto' : 'needs-approval',
        actualTime, countedTime: workStart, deltaMinutes };
    if (Math.abs(deltaMinutes) <= windowMinutes) return { status: 'auto', actualTime, countedTime: workStart, deltaMinutes };
    return { status: 'early-outside', actualTime, countedTime: actualTime, deltaMinutes };
}

/** Only a person ranked above the worker may approve; nobody approves their own start. */
export function canApproveStart({ actorRole, actorId, workerRole, workerId, roles }) {
    const a = roles.indexOf(actorRole), w = roles.indexOf(workerRole);
    return a >= 0 && w >= 0 && a > w && actorId !== workerId;
}

export function approvedCountedTime(workStart) {
    if (!hm(workStart)) throw new Error('invalid-work-start');
    return timeOf(minutesOf(workStart));
}

/**
 * Pattern view for the company: is someone regularly late, or was it a one-off?
 * records: [{ employeeId, day, deltaMinutes }] (first start of each day, real minus scheduled).
 * Late means at least minLateMinutes after the scheduled start, so 1 minute does not count.
 */
export function summarizeLateness(records, { minLateMinutes = 3, habitualShare = 0.5, habitualMinDays = 3, habitualStreak = 3 } = {}) {
    const byEmployee = new Map();
    for (const r of records || []) {
        if (!r || typeof r.employeeId !== 'string' || typeof r.day !== 'string' || !Number.isFinite(r.deltaMinutes)) continue;
        if (!byEmployee.has(r.employeeId)) byEmployee.set(r.employeeId, new Map());
        byEmployee.get(r.employeeId).set(r.day, r.deltaMinutes); // one entry per day
    }
    const out = {};
    for (const [employeeId, days] of byEmployee) {
        const sorted = [...days.entries()].sort(([a], [b]) => a.localeCompare(b));
        const late = sorted.filter(([, d]) => d >= minLateMinutes);
        let streak = 0, longest = 0;
        for (const [, d] of sorted) { streak = d >= minLateMinutes ? streak + 1 : 0; longest = Math.max(longest, streak); }
        const lateShare = sorted.length ? late.length / sorted.length : 0;
        const pattern = (late.length >= habitualMinDays && lateShare >= habitualShare) || longest >= habitualStreak
            ? 'habitual' : late.length ? 'occasional' : 'none';
        out[employeeId] = {
            days: sorted.length, lateDays: late.length,
            lateShare: Math.round(lateShare * 100) / 100,
            averageLateMinutes: late.length ? Math.round(late.reduce((s, [, d]) => s + d, 0) / late.length) : 0,
            maxLateMinutes: late.length ? Math.max(...late.map(([, d]) => d)) : 0,
            longestLateStreak: longest, currentLateStreak: streak, pattern
        };
    }
    return out;
}
