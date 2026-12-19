import test from 'node:test';
import assert from 'node:assert/strict';
import { recordStartAdjustment } from './start-adjustments.mjs';

const DAY = '2026-12-01', MONTH = '2026-12';
const ts = time => Date.parse(DAY + 'T' + time + ':00Z');
function fixture({ schedule = { enabled: true, workStart: '07:00' }, extra = {}, patch, policy } = {}) {
    const root = { managedCompanies: { demo: {
        projects: { p1: { name: 'P', internalNumber: 'A7', schedule } },
        ...(patch ? { edits: { projects: { p1: patch } } } : {}),
        ...(policy ? { startPolicy: policy } : {}),
        worktime: { w: { [MONTH]: { [DAY]: { mobileEvents: extra } } } }
    } } };
    const split = p => p.split('/').filter(Boolean);
    const get = p => split(p).reduce((o, k) => o?.[k], root);
    const db = { ref: path => ({
        async get() { return { val: () => structuredClone(get(path) ?? null) }; },
        async transaction(fn) {
            const current = structuredClone(get(path) ?? null), next = fn(current);
            if (next === undefined || next === current) return { committed: false };
            const keys = split(path), last = keys.pop();
            keys.reduce((o, k) => o[k] ??= {}, root)[last] = next;
            return { committed: true };
        } }) };
    return { db, get };
}
const params = (over = {}) => ({ companyId: 'demo', employeeId: 'w', month: MONTH, day: DAY, source: 'mobileEvents', eventId: 'e1', ...over });
const start = (time, over = {}) => ({ type: 'START', time, timestamp: ts(time), projectId: 'p1', ...over });
const run = (f, event, p = params(), nowTime = null) =>
    recordStartAdjustment({ db: f.db, params: p, event, now: () => (nowTime ? ts(nowTime) : event.timestamp) });
const stored = (f, id = 'e1') => f.get(`managedCompanies/demo/startAdjustments/w/${DAY}/${id}`);

test('late within the window is stored as auto, counted at the scheduled start', async () => {
    const f = fixture(); const e = start('07:08');
    await run(f, e);
    const r = stored(f);
    assert.equal(r.status, 'auto'); assert.equal(r.countedTime, '07:00'); assert.equal(r.actualTime, '07:08');
    assert.equal(r.deltaMinutes, 8); assert.equal(r.approval, null); assert.equal(r.scheduledStart, '07:00');
});
test('over the window needs approval and is counted at the real time', async () => {
    const f = fixture(); await run(f, start('07:21'));
    assert.equal(stored(f).status, 'needs-approval'); assert.equal(stored(f).countedTime, '07:21'); assert.equal(stored(f).deltaMinutes, 21);
});
test('early within the window snaps, project can be found by internal number', async () => {
    const f = fixture(); await run(f, start('06:52', { projectId: 'demo.A7' }));
    assert.equal(stored(f).status, 'auto'); assert.equal(stored(f).deltaMinutes, -8); assert.equal(stored(f).projectId, 'p1');
});
test('a schedule edit overrides the base schedule, company policy changes the window', async () => {
    const f = fixture({ patch: { schedule: { enabled: true, workStart: '08:00' } }, policy: { windowMinutes: 5 } });
    await run(f, start('08:09'));
    assert.equal(stored(f).scheduledStart, '08:00'); assert.equal(stored(f).status, 'needs-approval'); assert.equal(stored(f).windowMinutes, 5);
});
test('only the first START of the day on the project is compared', async () => {
    const f = fixture({ extra: { e0: start('06:58') } });
    assert.deepEqual(await run(f, start('07:30')), { skipped: 'not-first-start' });
    assert.equal(stored(f, 'e1'), undefined);
    assert.equal((await run(f, start('06:58'), params({ eventId: 'e0' }))).written, true);
});
test('skips everything that is not a scheduled project START', async () => {
    assert.equal((await run(fixture(), { type: 'STOP', time: '16:00', timestamp: ts('16:00'), projectId: 'p1' })).skipped, 'not-start');
    assert.equal((await run(fixture(), { type: 'START', time: '07:00', timestamp: ts('07:00') })).skipped, 'no-project');
    assert.equal((await run(fixture(), start('07:00', { projectId: 'nope' }))).skipped, 'unknown-project');
    assert.equal((await run(fixture({ schedule: { enabled: false, workStart: '07:00' } }), start('07:05'))).skipped, 'no-schedule');
    assert.equal((await run(fixture({ schedule: { enabled: true } }), start('07:05'))).skipped, 'no-schedule');
    assert.equal((await run(fixture({ policy: { enabled: false } }), start('07:05'))).skipped, 'disabled');
    for (const bad of [params({ source: 'users' }), params({ eventId: '../x' }), params({ month: '2026-11' })])
        assert.equal((await run(fixture(), start('07:05'), bad)).skipped, 'bad-path');
});
test('a retry never overwrites an existing or approved record', async () => {
    const f = fixture(); await run(f, start('07:21'));
    const approved = { ...stored(f), approval: { by: 'sup', at: 1 } };
    f.get(`managedCompanies/demo/startAdjustments/w/${DAY}`).e1 = approved;
    assert.equal((await run(f, start('07:21'))).written, false);
    assert.deepEqual(stored(f).approval, { by: 'sup', at: 1 });
});
test('a large gap between phone and server clock is flagged', async () => {
    const f = fixture(); await run(f, start('07:08'), params(), '07:30');
    assert.equal(stored(f).clockSuspect, true);
    const g = fixture(); await run(g, start('07:08'));
    assert.equal(stored(g).clockSuspect, undefined);
});
test('older records with dateTime only still work', async () => {
    const f = fixture(); await run(f, { type: 'START', dateTime: '01/12/2026 07:04', timestamp: ts('07:04'), projectId: 'p1' });
    assert.equal(stored(f).actualTime, '07:04'); assert.equal(stored(f).status, 'auto');
});
