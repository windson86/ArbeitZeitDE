/* One place for "what time and which day is it" in Werkregie.
   All time records are kept in Central European time, whatever time zone the phone or laptop is set to.
   Europe/Berlin and Europe/Zagreb share the same rules (CET/CEST, switch on the same days), so one zone
   covers both. To change the zone for the whole app, change TIME_ZONE below.
   A "civil date" is { year, month (1-12), day }. Timestamps are milliseconds since 1970 (UTC). */
(function (root) {
    "use strict";
    const TIME_ZONE = "Europe/Berlin";
    const pad = n => String(n).padStart(2, "0");
    const formatter = new Intl.DateTimeFormat("en-GB", {
        timeZone: TIME_ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit"
    });

    function parts(timestamp) {
        const ms = Number(timestamp);
        if (!Number.isFinite(ms)) throw new Error("Invalid timestamp.");
        const p = {};
        for (const { type, value } of formatter.formatToParts(new Date(ms))) if (type !== "literal") p[type] = Number(value);
        const year = p.year, month = p.month, day = p.day;
        return { year, month, day, hour: p.hour % 24, minute: p.minute, second: p.second,
            weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay() };   // 0 = Sunday
    }
    const offsetMs = ms => {   // how far the zone is ahead of UTC at this moment
        const p = parts(ms);
        return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
    };
    // Local wall-clock time in the zone -> timestamp. A time that does not exist (clocks jump forward)
    // lands just after the jump; a time that happens twice (clocks go back) returns the first one.
    function toTimestamp(year, month, day, hour = 0, minute = 0) {
        const wall = Date.UTC(year, month - 1, day, hour, minute);
        let guess = wall - offsetMs(wall);
        guess = wall - offsetMs(guess);
        const earlier = guess - 3600000;
        return wall - offsetMs(earlier) === earlier ? earlier : guess;
    }
    const today = (now = Date.now()) => { const { year, month, day } = parts(now); return { year, month, day }; };
    const addDays = (date, days) => {
        const d = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
        return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
    };
    const startOfDay = date => toTimestamp(date.year, date.month, date.day, 0, 0);
    const dayKey = date => `${date.year}-${pad(date.month)}-${pad(date.day)}`;
    const dayKeyOf = timestamp => dayKey(today(timestamp));
    const api = {
        TIME_ZONE, parts, toTimestamp, today, addDays, startOfDay, dayKey, dayKeyOf,
        monthKeyOf: timestamp => dayKeyOf(timestamp).slice(0, 7),
        clock: timestamp => { const p = parts(timestamp); return `${pad(p.hour)}:${pad(p.minute)}`; },
        dateTime: timestamp => { const p = parts(timestamp); return `${pad(p.day)}/${pad(p.month)}/${p.year} ${pad(p.hour)}:${pad(p.minute)}`; },
        weekdayOf: timestamp => parts(timestamp).weekday
    };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.AppTime = api;
})(typeof window !== "undefined" ? window : globalThis);
