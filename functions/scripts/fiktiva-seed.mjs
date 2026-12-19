// Plans and applies fake working-time data for ONE test company. Pure logic, no Firebase import.

export const SEED_TAG = 'fiktiva-2026-12';
const pad = n => String(n).padStart(2, '0');
const hm = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const toMin = v => +v.slice(0, 2) * 60 + +v.slice(3);
const toHm = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
const own = (map, key) => map && Object.hasOwn(map, key) ? map[key] : undefined;

export function mulberry32(seed) {
    let a = seed | 0;
    return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const between = (rand, lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
export const normalizeName = name => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const isFiktivaMont = name => normalizeName(name) === 'fiktivamont';

export function* weekdaysBetween(from, to) {
    for (let t = Date.parse(from + 'T00:00:00Z'); t <= Date.parse(to + 'T00:00:00Z'); t += 86400000) {
        const d = new Date(t); if (d.getUTCDay() >= 1 && d.getUTCDay() <= 5) yield d.toISOString().slice(0, 10);
    }
}

function startOffset(profile, rand) {
    const r = rand();
    if (profile === 'habitual') return r < 0.15 ? between(rand, -2, 2) : r < 0.70 ? between(rand, 5, 14) : between(rand, 16, 45);
    if (profile === 'earlybird') return r < 0.8 ? between(rand, -14, -5) : between(rand, -3, 3);
    return r < 0.62 ? between(rand, -4, 3) : r < 0.82 ? between(rand, 4, 12) : r < 0.90 ? between(rand, -14, -6)
        : r < 0.96 ? between(rand, 16, 35) : between(rand, -30, -17);
}

/** data: { employees, editEmployees, archive, projects, editProjects } as stored under managedCompanies/{id}. */
export function planSeed({ companyId, data, from, to, seed = 1, utcOffset = '+01:00', tag = SEED_TAG }) {
    const rand = mulberry32(seed), warnings = [];
    const stamp = (day, time) => Date.parse(`${day}T${time}:00${utcOffset}`);
    const roleOf = id => own(data.editEmployees, id)?.accessRoleId || own(data.employees, id)?.accessRoleId;
    const nameOf = id => own(data.editEmployees, id)?.profile?.displayName || own(data.employees, id)?.displayName || id;
    const active = id => own(data.employees, id) && own(data.archive, id) !== true;
    const taken = new Set(), assignments = [];
    for (const key of Object.keys(data.projects || {}).sort()) {
        const project = data.projects[key], patch = own(data.editProjects, key);
        if (!project || patch?.projectActive === false) continue;
        const schedule = patch?.schedule ?? project.schedule;
        if (schedule?.enabled !== true || !hm(schedule.workStart) || !hm(schedule.workEnd)) {
            warnings.push(`Project "${project.name || key}" has no enabled schedule with start and end - skipped.`); continue;
        }
        const board = patch?.board || project.demoBoard || project.team;
        const ids = board ? [...Object.keys(board.workers || {}), ...Object.keys(board.ungroupedWorkers || {}), ...Object.keys(board.leads || {})]
            : Object.entries(project.assignments || {}).filter(([, v]) => v?.active !== false).map(([k]) => k);
        const members = [...new Set(ids)].filter(id => active(id) && ['radnik', 'grupovodja'].includes(roleOf(id)) && !taken.has(id)).sort();
        members.forEach(id => taken.add(id));
        if (!members.length) { warnings.push(`Project "${project.name || key}" has no workers - skipped.`); continue; }
        assignments.push({ key, project, schedule, supervisor: board?.supervisor, members });
    }
    // Profiles go to ordinary workers first, so the group leaders are not the ones flagged as late.
    const ordered = assignments.flatMap(a => a.members).sort((a, b) =>
        (roleOf(a) === 'radnik' ? 0 : 1) - (roleOf(b) === 'radnik' ? 0 : 1) || a.localeCompare(b));
    const profileOf = id => ordered[0] === id ? 'habitual' : ordered[1] === id ? 'earlybird' : 'normal';
    const events = [], absences = [];
    for (const day of weekdaysBetween(from, to)) {
        for (const { key, project, schedule, supervisor, members } of assignments) {
            const ref = project.internalNumber != null ? `${companyId}.${project.internalNumber}` : key;
            for (const employeeId of members) {
                if (profileOf(employeeId) !== 'habitual' && rand() < 0.04) { absences.push({ employeeId, day }); continue; }
                const startMin = toMin(schedule.workStart) + startOffset(profileOf(employeeId), rand);
                const endMin = toMin(schedule.workEnd) + between(rand, -6, 12);
                const items = [['START', startMin, {}]];
                const lunch = schedule.breaks?.Midday;
                if (hm(lunch?.start) && hm(lunch?.end)) {
                    const pStart = Math.max(startMin + 30, toMin(lunch.start) + between(rand, -3, 5));
                    const pEnd = pStart + (toMin(lunch.end) - toMin(lunch.start)) + between(rand, -2, 4);
                    if (pEnd < endMin - 15) {
                        items.push(['PAUSE', pStart, { pauseKind: lunch.paid === true ? 'paidLunch' : 'lunch' }]);
                        items.push(['ENDE_PAUSE', pEnd, {}]);
                    }
                }
                items.push(['STOP', Math.max(endMin, items.at(-1)[1] + 30), {}]);
                items.forEach(([type, minutes, extra], index) => {
                    const time = toHm(Math.min(Math.max(minutes, 0), 1439));
                    const [y, m, d] = day.split('-');
                    events.push({ employeeId, day, eventId: `seed-${day}-${index}-${type.toLowerCase()}`, value: {
                        type, time, dateTime: `${d}/${m}/${y} ${time}`, timestamp: stamp(day, time), pauseMinutes: null,
                        location: null, address: null, locationSource: null, projectId: key, projectKey: key,
                        projectReference: ref, projectCompanyKey: companyId, seed: tag, ...extra } });
                });
                events.at(-1).supervisor = supervisor;
            }
        }
    }
    const supervisorOf = new Map(assignments.flatMap(a => a.members.map(id => [id, a.supervisor])));
    return { events, absences, warnings, supervisorOf, roleOf, nameOf, active, stamp, workers: ordered.length,
        profiles: Object.fromEntries(ordered.map(id => [id, profileOf(id)])) };
}

/** Writes the events of every planned day. Days that already contain data are left alone. */
export async function applyPlan({ db, plan, companyId }) {
    const root = 'managedCompanies/' + companyId, stats = { events: 0, skippedDays: 0 };
    const byDay = new Map();
    for (const e of plan.events) { const k = e.employeeId + '|' + e.day; (byDay.get(k) || byDay.set(k, []).get(k)).push(e); }
    for (const group of byDay.values()) {
        const { employeeId, day } = group[0], month = day.slice(0, 7);
        if ((await db.ref(`${root}/worktime/${employeeId}/${month}/${day}`).get()).val()) { stats.skippedDays++; continue; }
        for (const e of group) {
            await db.ref(`${root}/worktime/${employeeId}/${month}/${day}/mobileEvents/${e.eventId}`).set(e.value); stats.events++;
        }
    }
    return stats;
}

export async function removeSeed({ db, companyId, employeeIds, months, tag = SEED_TAG }) {
    const root = 'managedCompanies/' + companyId; let removed = 0;
    for (const employeeId of employeeIds) {
        for (const month of months) {
            const days = (await db.ref(`${root}/worktime/${employeeId}/${month}`).get()).val() || {};
            for (const [day, sources] of Object.entries(days)) for (const [source, evs] of Object.entries(sources || {}))
                for (const [id, ev] of Object.entries(evs || {})) if (ev?.seed === tag) {
                    await db.ref(`${root}/worktime/${employeeId}/${month}/${day}/${source}/${id}`).remove(); removed++; }
        }
        // Records written by an earlier version of this tool (tagged the same way).
        const adj = (await db.ref(`${root}/startAdjustments/${employeeId}`).get()).val() || {};
        for (const [day, items] of Object.entries(adj)) for (const [id, rec] of Object.entries(items || {}))
            if (rec?.seed === tag) { await db.ref(`${root}/startAdjustments/${employeeId}/${day}/${id}`).remove(); removed++; }
    }
    return removed;
}

export function createMemoryDb(root = {}) {
    const split = p => p.split('/').filter(Boolean), get = p => split(p).reduce((o, k) => o?.[k], root);
    const put = (path, value) => { const keys = split(path), last = keys.pop(); const parent = keys.reduce((o, k) => o[k] ??= {}, root);
        if (value == null) delete parent[last]; else parent[last] = value; };
    return { root, ref: path => ({
        async get() { return { val: () => structuredClone(get(path) ?? null) }; },
        async set(v) { put(path, structuredClone(v)); }, async remove() { put(path, null); },
        async update(v) { put(path, { ...(get(path) || {}), ...structuredClone(v) }); },
        async transaction(fn) { const cur = structuredClone(get(path) ?? null), next = fn(cur);
            if (next === undefined || next === cur) return { committed: false }; put(path, next); return { committed: true }; } }) };
}
