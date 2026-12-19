// Records, for every new START event, how it compares with the project's scheduled start.
// Runs on the server from a database trigger, so it cannot be skipped or edited by a client.
// The raw event is never changed. The result is stored next to it, per company:
//   managedCompanies/{companyId}/startAdjustments/{employeeId}/{day}/{eventId}
import { classifyStart, DEFAULT_WINDOW_MINUTES } from './start-snap.mjs';

const sources = ['events', 'mobileEvents'];
const safeId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) &&
    !['__proto__', 'prototype', 'constructor'].includes(value);
const own = (map, key) => map && Object.hasOwn(map, key) ? map[key] : undefined;
const hm = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const CLOCK_SKEW_LIMIT_SECONDS = 120;

function actualTimeOf(event) {
    if (hm(event.time)) return event.time;
    const match = /^\d{2}\/\d{2}\/\d{4} (\d{2}:\d{2})$/.exec(event.dateTime || '');
    return match && hm(match[1]) ? match[1] : null;
}

function findProject(companyId, projects, projectRef) {
    if (own(projects, projectRef)) return projectRef;
    return Object.entries(projects || {}).find(([, project]) =>
        project && project.internalNumber != null &&
        [String(project.internalNumber), companyId + '.' + project.internalNumber].includes(String(projectRef)))?.[0] ?? null;
}

export async function recordStartAdjustment({ db, params, event, now = Date.now }) {
    const { companyId, employeeId, month, day, source, eventId } = params || {};
    if (![companyId, employeeId, eventId].every(safeId) || !sources.includes(source) ||
        !/^20\d\d-\d\d-\d\d$/.test(day || '') || month !== String(day).slice(0, 7)) return { skipped: 'bad-path' };
    if (!event || event.type !== 'START' || !Number.isFinite(event.timestamp)) return { skipped: 'not-start' };

    const read = async path => (await db.ref(path).get()).val();
    const root = 'managedCompanies/' + companyId;
    const policy = await read(root + '/startPolicy');
    if (policy?.enabled === false) return { skipped: 'disabled' };
    const windowMinutes = Number.isInteger(policy?.windowMinutes) && policy.windowMinutes >= 0 && policy.windowMinutes <= 60
        ? policy.windowMinutes : DEFAULT_WINDOW_MINUTES;

    const projectRef = event.projectId ?? event.projectKey ?? event.projectReference;
    if (!projectRef) return { skipped: 'no-project' };
    const [projects, patches, dayEvents] = await Promise.all([
        read(root + '/projects'), read(root + '/edits/projects'),
        read(root + '/worktime/' + employeeId + '/' + month + '/' + day)
    ]);
    const projectKey = findProject(companyId, projects, projectRef);
    if (!projectKey) return { skipped: 'unknown-project' };
    const schedule = own(patches, projectKey)?.schedule ?? projects[projectKey].schedule;
    if (schedule?.enabled !== true || !hm(schedule.workStart)) return { skipped: 'no-schedule' };

    // Only the first START of the day on this project is compared with the scheduled start.
    const sameProject = other => [other?.projectId, other?.projectKey, other?.projectReference]
        .some(value => value != null && (value === projectRef || findProject(companyId, projects, value) === projectKey));
    for (const src of sources) {
        for (const [otherId, other] of Object.entries(dayEvents?.[src] || {})) {
            if (src === source && otherId === eventId) continue;
            if (other?.type === 'START' && sameProject(other) && Number.isFinite(other.timestamp) &&
                (other.timestamp < event.timestamp || (other.timestamp === event.timestamp && otherId < eventId))) {
                return { skipped: 'not-first-start' };
            }
        }
    }

    const actualTime = actualTimeOf(event);
    const result = classifyStart({ actualTime, workStart: schedule.workStart, windowMinutes });
    if (result.status === 'no-schedule') return { skipped: 'no-time' };
    const skewSeconds = Math.round((now() - event.timestamp) / 1000);
    const record = {
        employeeId, day, projectId: projectKey, source, eventId,
        scheduledStart: schedule.workStart, startSource: 'project', windowMinutes,
        actualTime: result.actualTime, countedTime: result.countedTime,
        deltaMinutes: result.deltaMinutes, status: result.status, approval: null,
        createdAt: now(), clockSkewSeconds: skewSeconds,
        ...(Math.abs(skewSeconds) > CLOCK_SKEW_LIMIT_SECONDS ? { clockSuspect: true } : {})
    };
    // At-least-once triggers: never overwrite an existing (possibly approved) record.
    const path = root + '/startAdjustments/' + employeeId + '/' + day + '/' + eventId;
    const tx = await db.ref(path).transaction(current => current ?? record);
    return { written: tx.committed, record };
}
