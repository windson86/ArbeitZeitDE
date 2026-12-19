import test from 'node:test';
import assert from 'node:assert/strict';
import { planSeed, applyPlan, removeSeed, createMemoryDb, isFiktivaMont, weekdaysBetween, SEED_TAG } from './fiktiva-seed.mjs';
import { roles } from '../employee-credentials.mjs';

const data = {
    employees: { lead: { accessRoleId: 'grupovodja', displayName: 'Lea Lead' }, w1: { accessRoleId: 'radnik', displayName: 'Worker One' },
        w2: { accessRoleId: 'radnik', displayName: 'Worker Two' }, w3: { accessRoleId: 'radnik', displayName: 'Worker Three' },
        w4: { accessRoleId: 'radnik', displayName: 'Archived' }, sup: { accessRoleId: 'supervizor', displayName: 'Sam Super' },
        dir: { accessRoleId: 'direktor', displayName: 'Dora Director' } },
    editEmployees: null, archive: { w4: true },
    projects: { p1: { name: 'Hall A', internalNumber: 'A7', team: { supervisor: 'sup', leads: { lead: true }, workers: { w1: 'lead', w2: 'lead', w3: 'lead', w4: 'lead' } },
        schedule: { enabled: true, workStart: '07:00', workEnd: '16:00', breaks: { Midday: { start: '12:00', end: '12:30' } } } },
        p2: { name: 'No schedule', team: { workers: { x: 'lead' } } } },
    editProjects: null
};
const root = () => ({ managedCompanies: { FM: { name: 'Fiktiva Mont', projects: data.projects, worktime: { w1: { '2026-12': { '2026-11-30': {} } } } } } });
const plan = () => planSeed({ companyId: 'FM', data, from: '2026-12-01', to: '2026-12-19', seed: 1 });

test('only the exact company name is accepted', () => {
    assert.equal(isFiktivaMont('Fiktiva Mont'), true); assert.equal(isFiktivaMont(' FIKTIVA-MONT '), true);
    assert.equal(isFiktivaMont('Fiktiva Montana'), false); assert.equal(isFiktivaMont(undefined), false);
});
test('weekdays only: 14 working days from 1 to 19 December 2026', () => {
    const days = [...weekdaysBetween('2026-12-01', '2026-12-19')];
    assert.equal(days.length, 14); assert.equal(days[0], '2026-12-01'); assert.equal(days.at(-1), '2026-12-18');
});
test('plan covers active workers on scheduled projects, skips archived and unscheduled', () => {
    const p = plan();
    assert.deepEqual(Object.keys(p.profiles).sort(), ['lead', 'w1', 'w2', 'w3']);
    assert.ok(p.warnings.some(w => w.includes('No schedule')));
    assert.ok(p.events.every(e => !['w4', 'x'].includes(e.employeeId) && e.value.seed === SEED_TAG));
    assert.deepEqual(plan().events, p.events, 'same seed gives the same data');
});
test('each worked day is ordered and complete with a lunch pause', () => {
    const p = plan(), days = new Map();
    for (const e of p.events) (days.get(e.employeeId + e.day) || days.set(e.employeeId + e.day, []).get(e.employeeId + e.day)).push(e.value);
    assert.ok(days.size > 40);
    for (const evs of days.values()) {
        assert.deepEqual(evs.map(e => e.type), ['START', 'PAUSE', 'ENDE_PAUSE', 'STOP']);
        assert.ok(evs.every((e, i) => i === 0 || e.timestamp > evs[i - 1].timestamp));
    }
});
test('apply writes adjustments with all statuses, approvals only by higher roles, and leaves existing days alone', async () => {
    const db = createMemoryDb(root()), p = planSeed({ companyId: 'FM', data, from: '2026-09-01', to: '2026-12-19', seed: 1 });
    const stats = await applyPlan({ db, plan: p, data, companyId: 'FM', seed: 1 });
    assert.ok(stats.events > 500 && stats.approved > 0 && stats.pending > 0);
    assert.ok(stats.adjustments.auto > 0 && stats.adjustments['needs-approval'] === stats.pending && stats.adjustments.approved === stats.approved);
    let checked = 0;
    for (const [emp, days] of Object.entries(db.root.managedCompanies.FM.startAdjustments)) for (const items of Object.values(days)) for (const r of Object.values(items)) {
        assert.equal(r.seed, SEED_TAG); assert.notEqual(r.clockSuspect, true);
        if (r.approval) { checked++;
            assert.ok(roles.indexOf(r.approval.role) > roles.indexOf(data.employees[emp].accessRoleId));
            assert.equal(r.countedTime, r.scheduledStart); assert.equal(r.actualTime > r.scheduledStart, true); }
    }
    assert.ok(checked > 0);
    assert.deepEqual(db.root.managedCompanies.FM.worktime.w1['2026-12']['2026-11-30'], {});
    const again = await applyPlan({ db, plan: p, data, companyId: 'FM', seed: 1 });
    assert.equal(again.events, 0, 'a second run adds nothing');
});
test('remove deletes only tagged items', async () => {
    const r = root(); r.managedCompanies.FM.worktime.w1['2026-12']['2026-12-30'] = { mobileEvents: { real: { type: 'START', time: '07:00' } } };
    const db = createMemoryDb(r); await applyPlan({ db, plan: plan(), data, companyId: 'FM', seed: 1 });
    const removed = await removeSeed({ db, companyId: 'FM', employeeIds: Object.keys(data.employees), months: ['2026-12'] });
    assert.ok(removed > 150);
    assert.deepEqual(db.root.managedCompanies.FM.worktime.w1['2026-12']['2026-12-30'].mobileEvents.real, { type: 'START', time: '07:00' });
    assert.deepEqual(Object.values(db.root.managedCompanies.FM.worktime.w1['2026-12']).flatMap(d => Object.values(d.mobileEvents || {})).filter(e => e.seed), []);
});
