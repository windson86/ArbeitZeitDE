import { createEmployeeCredentialsHandler } from './netlify-credential-transport.mjs';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canReset, employeeAlias, runCredentialAction } from './employee-credentials.mjs';

const email = 'employee@example.invalid';
const emailKey = Buffer.from(email).toString('hex');
const alias = employeeAlias(email);
const base = 'managedCompanies/firm_a';
const prior = 'temp1234';
const next = 'my new test passphrase';
function fixture() {
    const rows = new Map([
        ['companyAccess/director', { companyId: 'firm_a', role: 'direktor' }],
        ['companyAccess/other', { companyId: 'firm_b', role: 'direktor' }],
        ['companyAccess/peer', { companyId: 'firm_a', role: 'radnik' }],
        ['companyPlatformAdmins/platform', true],
        [`${base}/employees/worker`, { accessRoleId: 'radnik' }],
        [`${base}/edits/employees/worker`, { profile: { email, googleLogin: false } }],
        [`mobileInvites/${emailKey}`, { companyId: 'firm_a', employeeId: 'worker', email }]
    ]);
    const identities = new Map();
    const writes = [];
    let now = 5000;
    const value = path => structuredClone(rows.get(path) ?? null);
    const snapshot = val => ({ val: () => structuredClone(val) });
    const db = { ref(path) { return {
        update: async patch => { for(const [key,value] of Object.entries(patch)) {
            const m=key.match(/^(.*\/edits\/employees\/[^/]+)\/profile\/email$/);
            if(m) {
                rows.set(m[1],{...rows.get(m[1]),profile:{...rows.get(m[1]).profile,email:value}});
            } else if (key.endsWith('/email')) {
                const parent=key.slice(0,-6);
                rows.set(parent,{...rows.get(parent),email:value});
            } else if(value===null) rows.delete(key);
            else rows.set(key,structuredClone(value));
        } },
        get: async () => snapshot(value(path)),
        set: async x => { rows.set(path, structuredClone(x)); },
        transaction: async callback => {
            const x = callback(value(path));
            if (x === undefined) return { committed: false, snapshot: snapshot(value(path)) };
            rows.set(path, structuredClone(x));
            return { committed: true, snapshot: snapshot(x) };
        }
    }; }};
    const auth = {
        async getUser(uid) {
            if (!identities.has(uid)) throw Object.assign(new Error(), {code:'auth/user-not-found'});
            return identities.get(uid);
        },
        async createUser(record) {
            assert(!identities.has(record.uid));
            identities.set(record.uid, {...record, providerData:[{providerId:'password'}]});
            writes.push('create');
        },
        async updateUser(uid, data) {
            Object.assign(identities.get(uid), data); writes.push('update');
        },
        async revokeRefreshTokens(uid) { assert(identities.has(uid)); writes.push('revoke'); }
    };
    const resetData = { action:'reset', companyId:'firm_a', employeeId:'worker', password:prior, confirmation:prior };
    const run = (token, data=resetData) => runCredentialAction({
        auth, db, token, data, now:() => now,
        checkTemporaryPassword: async (a,p,uid) => a===alias && identities.get(uid)?.password===p
    });
    const owner = () => rows.get('employeeCredentialOwners/firm_a/worker')?.uid;
    const token = () => ({ uid:owner(), email:alias, auth_time:Math.floor(now/1000),
        firebase:{ sign_in_provider:'password' }, email_verified:false });
    return { rows, identities, writes, run, owner, token, resetData, auth, db, advance: () => { now += 2000; } };
}
const denied = { code:'permission-denied' };
test('real hierarchy only: equal, higher and unknown roles cannot be reset', () => {
    assert(canReset('grupovodja','radnik'));
    assert(canReset('admin','direktor'));
    assert(canReset('programer','admin'));
    for (const [a,b] of [['radnik','radnik'],['direktor','direktor'],['voditelj','moderator'],['unknown','radnik'],['direktor','unknown']]) {
        assert(!canReset(a,b));
    }
});
test('director provisions employee without an inbox, forces change, and can reset again', async () => {
    const f=fixture();
    const director={uid:'director'};
    assert.deepEqual(await f.run(director),{ reset:true });
    const uid=f.owner();
    assert.match(uid,/^werkregie_/);
    assert.equal(f.identities.get(uid).email,alias);
    assert.equal(f.rows.get('employeeCredentials/'+uid).pending,true);
    assert.equal(f.rows.get('mobileAccess/'+uid).employeeId,'worker');
    const change={action:'change',temporary:prior,password:next,confirmation:next};
    await assert.rejects(f.run(f.token(),{...change,confirmation:'different'}),{code:'invalid-argument'});
    await assert.rejects(f.run(f.token(),{...change,temporary:'wrong'}),{code:'failed-precondition'});
    await assert.rejects(f.run(f.token(),{...change,password:prior,confirmation:prior}),{code:'invalid-argument'});
    assert.deepEqual(await f.run(f.token(),change),{changed:true});
    assert.equal(f.identities.get(uid).password,next);
    const state=f.rows.get('employeeCredentials/'+uid);
    assert.equal(state.pending,false);
    assert(state.minAuthTime>f.token().auth_time);
    assert.deepEqual(await f.run(director),{ reset:true });
    assert.equal(f.owner(),uid);
    assert.equal(f.rows.get('employeeCredentials/'+uid).pending,true);
    assert.equal(f.writes.filter(x=>x==='create').length,1);
    assert.deepEqual(f.writes,['create','revoke','update','revoke','update','revoke']);
    assert(!JSON.stringify([...f.rows]).includes(next));
    assert(!JSON.stringify([...f.rows]).includes(prior));
});
test('rejects different companies, peer roles, Google and archived profiles', async () => {
    const f=fixture();
    await assert.rejects(f.run({uid:'other'}),denied);
    await assert.rejects(f.run({uid:'peer'}),denied);
    f.rows.set(`${base}/edits/employees/worker`,{accessRoleId:'direktor',profile:{email,googleLogin:false}});
    await assert.rejects(f.run({uid:'director'}),denied);
    f.rows.set(`${base}/edits/employees/worker`,{profile:{email,googleLogin:true}});
    await assert.rejects(f.run({uid:'director'}),{code:'failed-precondition'});
    f.rows.set(`${base}/employeeArchive/worker`,true);
    await assert.rejects(f.run({uid:'platform'}),denied);
    assert.deepEqual(f.writes,[]);
});
test('a same-company crew lead can reset a worker by username but not for a different company', async () => {
    const f=fixture();
    const actorEmail='lead@example.invalid', key=Buffer.from(actorEmail).toString('hex');
    f.rows.set(`${base}/employees/lead`,{accessRoleId:'grupovodja'});
    f.rows.set(`${base}/edits/employees/lead`,{profile:{email:actorEmail,googleLogin:true}});
    f.rows.set('mobileAccess/lead',{companyId:'firm_a',employeeId:'lead',emailKey:key});
    f.rows.set('mobileInvites/'+key,{companyId:'firm_a',employeeId:'lead',email:actorEmail});
    const actor={uid:'lead',email:actorEmail,email_verified:true,firebase:{sign_in_provider:'google.com'}};
    await assert.rejects(f.run(actor,{...f.resetData,companyId:'firm_b'}),denied);
    await assert.rejects(f.run(actor,{...f.resetData,action:'sync',employeeId:null,email}),denied);
    await f.run(actor,{...f.resetData,employeeId:null,email});
    assert(f.owner());
});
test('rules guard all 15 existing employee data operations, leave Google verification for legacy', () => {
    const rules=JSON.parse(readFileSync(new URL('../firebase.company.rules.json',import.meta.url),'utf8')).rules;
    const expressions=[];
    function walk(node) {
        for(const [key,val] of Object.entries(node)) {
            if(val && typeof val==='object') walk(val);
            else if(typeof val==='string' && val.includes('auth.token.email_verified')) expressions.push(val);
        }
    }
    walk(rules);
    assert.equal(expressions.length,17);
    for(const expression of expressions.filter(x=>x.includes('minAuthTime'))) {
        assert(expression.includes("child('pending').val() === false"));
        assert(expression.includes("child('lock').exists()"));
        assert(expression.includes("child('uid').val() === auth.uid"));
        assert(expression.includes("sign_in_provider === 'password'"));
        assert(expression.includes("auth.token.email_verified === true && !root.child('employeeCredentialOwners')"));
    }
    assert.equal(expressions.filter(x=>x.includes('minAuthTime')).length,15);
    assert.equal(rules.employeeCredentialOwners['.write'],false);
    assert(rules.employeeCredentials.$uid['.read'].includes('auth.uid === $uid'));
});

test('only the platform programmer receives the linked Firebase UID', async () => {
    const f=fixture();
    const result=await f.run({uid:'platform'});
    assert.equal(result.uid,f.owner());
    assert.match(result.uid,/^werkregie_/);
    assert.deepEqual(await f.run({uid:'director'}),{reset:true});
});

test('sync at employee save ties together the role, username, and UID without disclosing UID to director', async () => {
    const f=fixture(), d={uid:'director'};
    f.rows.get(base+'/edits/employees/worker').accessRoleId='supervizor';
    const result=await f.run(d,{...f.resetData,action:'sync',username:email});
    assert.deepEqual(result,{linked:true,pending:true});
    const uid=f.owner();
    assert.deepEqual(f.rows.get('companyAccess/'+uid),
        {companyId:'firm_a',employeeId:'worker',role:'supervizor',credentialManaged:true});
    const before=[...f.writes];
    const confirmed=await f.run({uid:'platform'},{action:'sync',companyId:'firm_a',employeeId:'worker',username:email});
    assert.equal(confirmed.uid,uid);
    assert.deepEqual(f.writes,before);
});
test('renaming a managed username preserves UID, removes the old invitation, and does not change the password', async () => {
    const f=fixture(), d={uid:'director'};
    await f.run(d,{...f.resetData,action:'sync',username:email});
    const uid=f.owner(), newUsername='new@example.invalid';
    await f.run(d,{action:'sync',companyId:'firm_a',employeeId:'worker',username:newUsername});
    assert.equal(f.owner(),uid);
    assert.equal(f.identities.get(uid).email,employeeAlias(newUsername));
    assert.equal(f.identities.get(uid).password,prior);
    assert.equal(f.rows.get(base+'/edits/employees/worker').profile.email,newUsername);
    assert(!f.rows.has('mobileInvites/'+emailKey));
    assert.equal(f.rows.get('employeeCredentials/'+uid).email,newUsername);
});
test('a different company cannot take over an already reserved username', async () => {
    const f=fixture(), d={uid:'director'};
    await f.run(d,{...f.resetData,action:'sync',username:email});
    const occupied='occupied@example.invalid';
    f.rows.set('mobileInvites/'+Buffer.from(occupied).toString('hex'),{companyId:'firm_b',employeeId:'different',email:occupied});
    await assert.rejects(f.run(d,{action:'sync',companyId:'firm_a',employeeId:'worker',username:occupied}),{code:'already-exists'});
    assert.equal(f.identities.get(f.owner()).email,alias);
});
test('an unlinked profile does not look like a functioning sign-in', async () => {
    const f=fixture();
    assert.deepEqual(await f.run({uid:'director'},{action:'sync',companyId:'firm_a',employeeId:'worker',username:email}),
        {linked:false,needsTemporaryPassword:true});
    assert(!f.owner());
});

test('Netlify callable transport opens and verifies employee access through the real credential core', async () => {
    const f = fixture();
    f.auth.verifyIdToken = async (bearer, checkRevoked) => {
        assert.equal(checkRevoked, true);
        return bearer === 'new-employee' ? f.token() : { uid: bearer };
    };
    const handler = createEmployeeCredentialsHandler({
        isEnabled: () => true,
        getDependencies: () => ({ auth: f.auth, db: f.db, key: 'synthetic-key' }),
        fetcher: async (_url, { body }) => {
            const input = JSON.parse(body);
            const account = f.identities.get(f.owner());
            return input.email === account.email && input.password === account.password
                ? Response.json({ localId: f.owner() })
                : new Response(null, { status: 400 });
        }
    });
    const send = (bearer, data) => handler(new Request('https://test.example/.netlify/functions/employee-credentials', {
        method: 'POST', headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
        body: JSON.stringify({ data })
    }));
    const setup = { ...f.resetData, action: 'sync', username: email };
    assert.equal((await send('other', setup)).status, 403);
    assert.deepEqual(f.writes, []);
    const response = await send('director', setup);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { result: { linked: true, pending: true } });
    const uid = f.owner();
    const change = await send('new-employee', { action: 'change', temporary: prior, password: next, confirmation: next });
    assert.equal(change.status, 200);
    assert.deepEqual(await change.json(), { result: { changed: true } });
    assert.equal(f.rows.get('employeeCredentials/' + uid).pending, false);
    assert.equal(f.rows.get('mobileAccess/' + uid).employeeId, 'worker');
    assert.equal(f.identities.get(uid).password, next);
    assert(!JSON.stringify([...f.rows]).includes(next));
    assert(!JSON.stringify([...f.rows]).includes(prior));
});

test('resaving the same linked username never resets the password or changes UID',async()=>{
    const f=fixture(), director={uid:'director'};
    await f.run(director,{...f.resetData,action:'sync',username:email});
    const uid=f.owner();
    const again=await f.run(director,{...f.resetData,action:'sync',username:email,password:'different123',confirmation:'different123'});
    assert.deepEqual(again,{linked:true,pending:true,unchangedPassword:true});
    assert.equal(f.owner(),uid);assert.equal(f.identities.get(uid).password,prior);
    assert.deepEqual(f.writes,['create','revoke']);
});

test('provider failure never exposes a UID as a completed employee binding',async()=>{
    const f=fixture();f.auth.createUser=async()=>{throw Object.assign(Error('provider duplicate'),{code:'auth/email-already-exists'});};
    await assert.rejects(f.run({uid:'director'},{...f.resetData,action:'sync',username:email}),{code:'already-exists'});
    assert.equal(f.owner(),undefined);
    assert.equal([...f.rows.keys()].filter(k=>k.startsWith('mobileAccess/')).length,0);
});
