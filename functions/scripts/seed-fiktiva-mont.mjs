#!/usr/bin/env node
// Test data for the company "Fiktiva Mont" only. Dry run unless --write is given.
//   node scripts/seed-fiktiva-mont.mjs --find
//   node scripts/seed-fiktiva-mont.mjs --company KEY                 (dry run, prints a summary)
//   node scripts/seed-fiktiva-mont.mjs --company KEY --write --live  (writes to the live database)
//   node scripts/seed-fiktiva-mont.mjs --company KEY --remove --live (removes only data tagged by this script)
// Against the emulator, set FIREBASE_DATABASE_EMULATOR_HOST and leave out --live.
import { initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { planSeed, applyPlan, removeSeed, createMemoryDb, isFiktivaMont, SEED_TAG } from './fiktiva-seed.mjs';

const args = process.argv.slice(2), flag = n => args.includes('--' + n);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const emulator = process.env.FIREBASE_DATABASE_EMULATOR_HOST, projectId = process.env.GCLOUD_PROJECT || 'arbeitzeitde';
if (!emulator && !flag('live')) { console.error('Refusing to touch a live database without --live (or set FIREBASE_DATABASE_EMULATOR_HOST).'); process.exit(2); }
const app = initializeApp({ projectId, databaseURL: emulator ? `http://${emulator}/?ns=${projectId}-default-rtdb`
    : 'https://arbeitzeitde-default-rtdb.europe-west1.firebasedatabase.app' });
const db = getDatabase(app), read = async p => (await db.ref(p).get()).val();
const from = opt('from', '2026-12-01'), to = opt('to', '2026-12-19'), seed = Number(opt('seed', 1));

if (flag('find')) {
    const all = await read('managedCompanies') || {};
    for (const [key, c] of Object.entries(all)) console.log(isFiktivaMont(c?.name) ? 'MATCH ' : '      ', key, '-', c?.name);
    process.exit(0);
}
const companyId = opt('company');
if (!companyId || !/^[A-Za-z0-9_-]{1,128}$/.test(companyId)) { console.error('Pass --company KEY (use --find to list keys).'); process.exit(2); }
const root = 'managedCompanies/' + companyId;
const name = await read(root + '/name');
if (!isFiktivaMont(name)) { console.error(`Company ${companyId} is named "${name}", not "Fiktiva Mont". Nothing was done.`); process.exit(3); }

const [employees, editEmployees, archive, projects, editProjects, startPolicy] = await Promise.all(
    ['employees', 'edits/employees', 'employeeArchive', 'projects', 'edits/projects', 'startPolicy'].map(p => read(root + '/' + p)));
const data = { employees, editEmployees, archive, projects, editProjects };
const plan = planSeed({ companyId, data, from, to, seed });
plan.warnings.forEach(w => console.warn('WARNING:', w));
if (flag('remove')) {
    const months = [...new Set([from.slice(0, 7), to.slice(0, 7)])];
    console.log('Removed', await removeSeed({ db, companyId, employeeIds: Object.keys(employees || {}), months }), `items tagged ${SEED_TAG}.`);
    process.exit(0);
}
const target = flag('write') ? db : createMemoryDb({ managedCompanies: { [companyId]: { projects, edits: { projects: editProjects },
    ...(startPolicy ? { startPolicy } : {}), worktime: {} } } });
const stats = await applyPlan({ db: target, plan, data, companyId, seed });
console.log(flag('write') ? 'WRITTEN to ' + (emulator ? 'emulator' : 'LIVE database') : 'DRY RUN (nothing written, add --write)');
console.log({ company: name, workers: plan.workers, profiles: plan.profiles, ...stats, absences: plan.absences.length });
process.exit(0);
