/* Reports use the existing managed-company day buckets and recorded events. */
(function (root) {
    "use strict";
    const dayMs = 86400000;
    const isoDay = ms => new Date(ms).toISOString().slice(0, 10);
    function parseDay(key) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(key || "")) return null;
        const ms = Date.parse(key + "T00:00:00Z");
        return Number.isFinite(ms) && isoDay(ms) === key ? ms : null;
    }
    function monday(key) {
        const ms = parseDay(key);
        if (ms === null) return "";
        return isoDay(ms - ((new Date(ms).getUTCDay() + 6) % 7) * dayMs);
    }
    function periodDays(kind, value) {
        if (kind === "week") {
            const start = parseDay(monday(value));
            return start === null ? [] : Array.from({length: 7}, (_, i) => isoDay(start + i * dayMs));
        }
        if (kind !== "month" || !/^\d{4}-\d{2}$/.test(value || "")) return [];
        const start = parseDay(value + "-01");
        if (start === null) return [];
        const days = [];
        for (let ms = start; isoDay(ms).slice(0, 7) === value; ms += dayMs) days.push(isoDay(ms));
        return days;
    }
    function currentDay() {
        const d = new Date();
        return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
    }
    const orderOf = { ENDE_PAUSE:0, REISE_STOP:1, STOP:2, START:3, PAUSE:4, REISE_START:5 };
    const eventTypes = new Set(["START", "STOP", "PAUSE", "ENDE_PAUSE", "REISE_START", "REISE_STOP"]);
    const keyOf = (employeeId, day, source, eventId) => JSON.stringify([employeeId, day, source, eventId]);
    function readEvents(company, employeeId, day, corrections) {
        const bucket = company.worktime?.[employeeId]?.[day.slice(0, 7)]?.[day] || {};
        return ["events", "mobileEvents"].flatMap(source =>
            Object.entries(bucket[source] || {}).flatMap(([eventId, event]) => {
                if (!eventTypes.has(event?.type) || !Number.isSafeInteger(event.timestamp) || event.timestamp <= 0) return [];
                const at = Number(event.timestamp);
                const override = corrections.get(keyOf(employeeId, day, source, eventId));
                const updated = override && Number(override.originalTimestamp) === at && Number(override.timestamp) > 0;
                return [{ ...event, source, eventId, projectId: event.projectId || event.projectKey || event.projectReference || null,
                    time: updated ? override.time : (event.time || event.dateTime?.slice?.(-5)),
                    timestamp: updated ? Number(override.timestamp) : at }];
            })
        ).sort((a, b) => a.timestamp - b.timestamp || orderOf[a.type] - orderOf[b.type] || a.source.localeCompare(b.source) || a.eventId.localeCompare(b.eventId));
    }
    const fmtTime = record => {
        if (/^\d{2}:\d{2}$/.test(record.time || "")) return record.time;
        const date = new Date(record.timestamp);
        return new Intl.DateTimeFormat("en-GB", {hour: "2-digit", minute: "2-digit", hourCycle: "h23",
            timeZone: "Europe/Zagreb"}).format(date);
    };
    function lunchKind(schedule, weekday) {
        const day = [null, "Mon", "Tue", "Wed", "Thu", "Fri", null][weekday];
        return day && schedule?.enabled === true && (!schedule.workDays || schedule.workDays[day] === true) &&
            schedule.breaks?.Midday?.paid === true ? "paidLunch" : "lunch";
    }
    function summarizeDay(events, projectId, projectReference) {
        const matches = event => event.projectId === projectId ||
            (projectReference && event.projectId === projectReference);
        let work = 0, pause = 0;
        const sessions = [];
        let active = null;
        for (let i = 1; i < events.length; i++) {
            const s = events[i - 1], e = events[i];
            const elapsed = e.timestamp - s.timestamp;
            if (elapsed <= 0) continue;
            const kind = {START: "work", ENDE_PAUSE: "work", PAUSE: "pause"}[s.type];
            if (!matches(s) || !kind) {
                if (active) sessions.push(active);
                active = null;
                continue;
            }
            if (kind === "work") work += elapsed;
            else {
                pause += elapsed;
                if (s.pauseKind === "paidLunch") work += elapsed;
            }
            if (!active) active = {start: fmtTime(s), end: ""};
            active.end = fmtTime(e);
            if (e.type === "STOP" || e.type === "REISE_START" ||
                (e.type === "START" && !matches(e))) {
                sessions.push(active);
                active = null;
            }
        }
        if (active) sessions.push(active);
        const last = events.at(-1);
        const incomplete = Boolean(last && matches(last) && ["START", "PAUSE", "ENDE_PAUSE", "REISE_START"].includes(last.type));
        return { work, pause, sessions, incomplete };
    }
    function build({kind, value, company, project, projectId, overrides = [], hourAllocations = [], language = "hr"}) {
        const days = periodDays(kind, value);
        const corrections = new Map(overrides.map(o => [keyOf(o.employeeId, o.day, o.source, o.eventId), o]));
        let incomplete = 0;
        const rows = [];
        for (const [employeeId, raw] of Object.entries(company.employees || {})) {
            const profile = company.edits?.employees?.[employeeId]?.profile || {};
            const person = {...raw, ...profile};
            const entries = {};
            let pauseMinutes = 0, netMinutes = 0;
            for (const day of days) {
                const s = summarizeDay(readEvents(company, employeeId, day, corrections), projectId, project.reference || "");
                if (s.incomplete) incomplete += 1;
                // Don't show an unfinished day as an approved/final number.
                if (!s.work || s.incomplete) continue;
                const m = Math.round(s.work / 60000), p = Math.round(s.pause / 60000);
                const allocation = hourAllocations.find(a => a.employeeId === employeeId && a.day === day);
                const counted = Number.isSafeInteger(allocation?.approvedMinutes) ? allocation.approvedMinutes : m;
                const rawEvents = readEvents(company, employeeId, day, new Map());
                const rawSummary = summarizeDay(rawEvents, projectId, project.reference || "");
                const rawStart = rawEvents.find(e =>
                    e.type === "START" && (e.projectId === projectId || e.projectId === project.reference));
                entries[day] = { start:s.sessions[0].start, end:s.sessions.at(-1).end, sessions:s.sessions,
                    rawSessions:rawSummary.sessions, actualStart:rawStart ? fmtTime(rawStart) : null,
                    actualMinutes:rawSummary.sessions.length ? Math.round(rawSummary.work/60000) : m,
                    netMinutes:counted, pauseMinutes:p, allocation };
                netMinutes += counted;
                pauseMinutes += p;
            }
            if (Object.keys(entries).length) rows.push({
                employeeId,
                name: person.displayName || [person.firstName, person.lastName].filter(Boolean).join(" "),
                days:entries, pauseMinutes, netMinutes
            });
        }
        rows.sort((a,b) => a.name.localeCompare(b.name, ["hr","de","en"].includes(language) ? language : "hr"));
        const identity = company.companyDetails || company.legalDetails || company.details || {};
        const addr = identity.address || company.address || {};
        return {kind, days, rows, incomplete, projectName: project.name || "",
            company:{
                name: identity.legalName || identity.name || company.legalName || company.name || "",
                street: [addr.street || identity.street, addr.houseNumber || identity.houseNumber].filter(Boolean).join(" "),
                postalCode: addr.postalCode || identity.postalCode || "",
                city: addr.city || identity.city || "",
                address: typeof addr === "string" ? addr : ""
            }};
    }
    const api = {periodDays, monday, currentDay, lunchKind, summarizeDay, build};
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.ProjectReportData = api;
})(typeof window !== "undefined" ? window : globalThis);
