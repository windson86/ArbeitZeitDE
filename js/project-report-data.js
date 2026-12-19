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
    function clockMinutes(time) {
        return /^([01]\d|2[0-3]):[0-5]\d$/.test(time || "") ? Number(time.slice(0,2))*60+Number(time.slice(3)) : null;
    }
    function scheduledDay(schedule, day) {
        if (schedule?.enabled !== true || parseDay(day) === null) return null;
        const key = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][new Date(day+"T00:00:00Z").getUTCDay()];
        const weekend = key === "Sat" || key === "Sun";
        if (schedule.workDays ? schedule.workDays[key] !== true : weekend) return null;
        const period = weekend ? schedule.weekend?.[key] : {start:schedule.workStart,end:schedule.workEnd,breaks:schedule.breaks};
        const start = clockMinutes(period?.start), end = clockMinutes(period?.end);
        if (start === null || end === null || end <= start) return null;
        let net = end-start;
        for (const pause of Object.values(period.breaks || {})) {
            const a=clockMinutes(pause?.start), b=clockMinutes(pause?.end);
            if (pause?.paid !== true && a !== null && b !== null && a >= start && b <= end && b > a) net -= b-a;
        }
        return {start:period.start, end:period.end, minutes:Math.max(0,net)};
    }
    function lateness(actual, planned) {
        const a=clockMinutes(actual), p=clockMinutes(planned);
        const offset=a===null || p===null ? null : a-p;
        return {offset, level:offset===null || offset<=0 ? "neutral" : offset<15 ? "yellow" : "red"};
    }
    // One entry per day with a START on a known project: how late the first start was (offset is null when
    // the project has no schedule for that day, so the day cannot be measured).
    function latenessDays(company, employeeId, month) {
        const out = [];
        if (!periodDays("month", month).length) return out;
        const projects = company.projects || {};
        for (const day of periodDays("month", month)) {
            const first = readEvents(company, employeeId, day, new Map()).find(e => e.type === "START");
            if (!first?.projectId) continue;
            const id = Object.keys(projects).find(key => key === first.projectId || projects[key]?.reference === first.projectId);
            if (!id) continue;
            const schedule = company.edits?.projects?.[id]?.schedule ?? projects[id].schedule;
            const planned = scheduledDay(schedule, day);
            const { offset, level } = lateness(fmtTime(first), planned?.start);
            out.push({ day, projectId: id, projectName: projects[id].name || id, offset, level });
        }
        return out;
    }
    const blankLateness = () => ({ yellowMinutes: 0, redMinutes: 0, yellowDays: 0, redDays: 0 });
    function addLateness(totals, entry) {
        if (entry.level === "yellow") { totals.yellowMinutes += entry.offset; totals.yellowDays++; }
        if (entry.level === "red") { totals.redMinutes += entry.offset; totals.redDays++; }
    }
    function monthlyLateness(company, employeeId, month) {
        const totals = blankLateness();
        for (const entry of latenessDays(company, employeeId, month)) addLateness(totals, entry);
        return totals;
    }
    // Same totals plus measurable days, on-time days and a split per project.
    function latenessDetail(company, employeeId, month) {
        const detail = { ...blankLateness(), days: 0, onTimeDays: 0, byProject: {} };
        for (const entry of latenessDays(company, employeeId, month)) {
            if (entry.offset === null) continue;
            const project = detail.byProject[entry.projectId] ||= { name: entry.projectName, ...blankLateness(), days: 0, onTimeDays: 0 };
            for (const bucket of [detail, project]) {
                bucket.days++;
                if (entry.level === "neutral") bucket.onTimeDays++;
                addLateness(bucket, entry);
            }
        }
        return detail;
    }
    // The last `count` months up to and including `endMonth`, newest first.
    function latenessHistory(company, employeeId, endMonth, count = 6) {
        const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(endMonth || "");
        if (!match || !Number.isInteger(count) || count < 1 || count > 24) return [];
        let year = Number(match[1]), month = Number(match[2]);
        const out = [];
        for (let i = 0; i < count; i++) {
            const key = year + "-" + String(month).padStart(2, "0");
            const { byProject, ...totals } = latenessDetail(company, employeeId, key);
            out.push({ month: key, ...totals });
            if (--month === 0) { month = 12; year--; }
        }
        return out;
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
                const rawEvents = readEvents(company, employeeId, day, new Map());
                const planned=scheduledDay(company.edits?.projects?.[projectId]?.schedule ?? project.schedule,day);
                const projectCount=new Set(rawEvents.filter(e=>e.type === "START" && e.projectId).map(e=>e.projectId)).size;
                const counted = Number.isSafeInteger(allocation?.approvedMinutes) ? allocation.approvedMinutes :
                    projectCount===1 ? planned?.minutes ?? m : m;
                const rawSummary = summarizeDay(rawEvents, projectId, project.reference || "");
                const rawStart = rawEvents.find(e =>
                    e.type === "START" && (e.projectId === projectId || e.projectId === project.reference));
                entries[day] = { start:s.sessions[0].start, end:s.sessions.at(-1).end, sessions:s.sessions,
                    rawSessions:rawSummary.sessions, actualStart:rawStart ? fmtTime(rawStart) : null,
                    scheduledStart:planned?.start || null, scheduledEnd:planned?.end || null,
                    lateness:lateness(rawStart ? fmtTime(rawStart) : null,planned?.start),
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
    function prepareExport(model, weeks, mode) {
        const approved=new Set(), pendingLate=new Set();
        const key=(employeeId,day)=>JSON.stringify([employeeId,day]);
        for(const week of weeks || []) {
            for(const late of week.lateArrivals || []) pendingLate.add(key(late.employeeId,late.day));
            for(const group of week.groups || []) if(group.status==="approved" && (group.direct || week.finalStatus==="approved")) {
                for(const worker of group.workers || []) for(const day of worker.days || []) {
                    if(!day.open) approved.add(key(worker.id,day.day));
                }
            }
        }
        const rows=[];
        for(const row of model.rows) {
            const days={};
            let netMinutes=0;
            for(const [day,data] of Object.entries(row.days)) {
                const id=key(row.employeeId,day);
                const isApproved=approved.has(id) && !pendingLate.has(id);
                if(mode==="billing" && (!isApproved || !data.scheduledStart || !data.scheduledEnd)) continue;
                if(mode==="status" && isApproved) continue;
                const start=mode==="billing"?data.scheduledStart:(data.rawSessions?.[0]?.start || data.start);
                const end=mode==="billing"?data.scheduledEnd:(data.rawSessions?.at(-1)?.end || data.end);
                const minutes=mode==="billing"?data.netMinutes:data.actualMinutes;
                days[day]={...data,start,end,sessions:[{start,end}],rawSessions:[],netMinutes:minutes};
                netMinutes+=minutes;
            }
            if(Object.keys(days).length) rows.push({...row,days,netMinutes});
        }
        return {...model,rows,exportMode:mode};
    }
    const api = {periodDays, monday, currentDay, lunchKind, scheduledDay, lateness, monthlyLateness, latenessDetail, latenessHistory, summarizeDay, build, prepareExport};
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.ProjectReportData = api;
})(typeof window !== "undefined" ? window : globalThis);
