import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyStart, canApproveStart, summarizeLateness, approvedCountedTime } from './start-snap.mjs';
import { roles } from './employee-credentials.mjs';

test('late within the window is counted at the scheduled start and keeps the real time', () => {
    assert.deepEqual(classifyStart({ actualTime: '07:08', workStart: '07:00' }),
        { status: 'auto', actualTime: '07:08', countedTime: '07:00', deltaMinutes: 8 });
});
test('early within the window is counted at the scheduled start', () => {
    assert.deepEqual(classifyStart({ actualTime: '06:52', workStart: '07:00' }),
        { status: 'auto', actualTime: '06:52', countedTime: '07:00', deltaMinutes: -8 });
});
test('window edges: 15 minutes needs approval and scheduled hours remain counted', () => {
    assert.equal(classifyStart({ actualTime: '07:14', workStart: '07:00' }).status, 'auto');
    assert.equal(classifyStart({ actualTime: '07:15', workStart: '07:00' }).status, 'needs-approval');
    assert.equal(classifyStart({ actualTime: '06:45', workStart: '07:00' }).status, 'auto');
    const late = classifyStart({ actualTime: '07:16', workStart: '07:00' });
    assert.equal(late.status, 'needs-approval');
    assert.equal(late.countedTime, '07:00');
});
test('early outside the window is counted as worked, not snapped', () => {
    const r = classifyStart({ actualTime: '06:30', workStart: '07:00' });
    assert.equal(r.status, 'early-outside'); assert.equal(r.countedTime, '06:30');
});
test('exact start and missing or bad schedule change nothing', () => {
    assert.equal(classifyStart({ actualTime: '07:00', workStart: '07:00' }).status, 'on-time');
    for (const workStart of [undefined, '', '7:00', '25:00', '07:60']) {
        const r = classifyStart({ actualTime: '07:08', workStart });
        assert.equal(r.status, 'no-schedule'); assert.equal(r.countedTime, '07:08');
    }
});
test('custom window is respected', () => {
    assert.equal(classifyStart({ actualTime: '07:08', workStart: '07:00', windowMinutes: 5 }).status, 'needs-approval');
});
test('only a higher role may approve, never oneself', () => {
    const base = { workerRole: 'radnik', workerId: 'w1', roles };
    assert.equal(canApproveStart({ ...base, actorRole: 'grupovodja', actorId: 'a' }), true);
    assert.equal(canApproveStart({ ...base, actorRole: 'radnik', actorId: 'a' }), false);
    assert.equal(canApproveStart({ ...base, actorRole: 'direktor', actorId: 'w1' }), false);
    assert.equal(canApproveStart({ ...base, actorRole: 'nonsense', actorId: 'a' }), false);
    assert.equal(canApproveStart({ workerRole: 'voditelj', workerId: 'w', actorRole: 'voditelj', actorId: 'a', roles }), false);
    assert.equal(approvedCountedTime('07:00'), '07:00');
    assert.throws(() => approvedCountedTime('7am'));
});
test('lateness pattern separates habitual from occasional', () => {
    const rec = (employeeId, deltas) => deltas.map((deltaMinutes, i) => ({ employeeId, day: `2026-12-${String(i + 1).padStart(2, '0')}`, deltaMinutes }));
    const s = summarizeLateness([...rec('every-day', [8, 12, 9, 14, 7]), ...rec('once', [0, 0, 20, 0, -3]), ...rec('never', [0, -5, 1, 2, 0])]);
    assert.equal(s['every-day'].pattern, 'habitual');
    assert.equal(s['every-day'].lateDays, 5);
    assert.equal(s['every-day'].averageLateMinutes, 10);
    assert.equal(s.once.pattern, 'occasional'); assert.equal(s.once.maxLateMinutes, 20);
    assert.equal(s.never.pattern, 'none');
});
test('streaks and duplicate days are handled', () => {
    const r = [['01', 10], ['02', 10], ['03', 10], ['04', 0], ['04', 0]].map(([d, deltaMinutes]) => ({ employeeId: 'e', day: `2026-12-${d}`, deltaMinutes }));
    const s = summarizeLateness(r).e;
    assert.equal(s.days, 4); assert.equal(s.longestLateStreak, 3); assert.equal(s.currentLateStreak, 0); assert.equal(s.pattern, 'habitual');
    assert.deepEqual(summarizeLateness([null, { employeeId: 1 }, { employeeId: 'x', day: 'd', deltaMinutes: NaN }]), {});
});
