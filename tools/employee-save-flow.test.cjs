
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('js/auth.js','utf8');
const start = source.indexOf('function saveManagedCompanyChanges(');
const code = source.slice(start,source.indexOf('\nwindow.readCompanyEmployeeLogin =',start));
function fixture(handler, mode = {}) {
    const calls = [];
    const scope = {
        auth: {currentUser:{uid:'operator-uid'}}, secondaryAuth: {}, AbortSignal, URL,
        employeeLoginDomain:'@employee.werkregie.invalid',
        employeeLoginAlias: async () => 'synthetic-alias@employee.werkregie.invalid',
        signOut: async () => {},
        createUserWithEmailAndPassword: async (instance, alias) => {
            calls.push(['auth-create', alias]);
            if (mode.duplicate) throw Object.assign(Error('already exists'),{code:'auth/email-already-in-use'});
            return {user:{uid:'fresh-worker-uid', email:alias, getIdToken:async()=> 'synthetic-worker-token'}};
        },
        fetch: async (url, opts) => {
            calls.push(['uid-proof',JSON.parse(opts.body),url.searchParams.get('auth')]);
            return {ok:(mode.proof||200) === 200};
        },
        window: {
            currentUserRole:mode.role || 'direktor', demoCompanySession:{companyId:'firm'},
            employeeRoleOptions:()=>['radnik','voditelj'], canCreateCompanyEmployee:id=>id==='firm',
            firebaseFetch:async (url,options)=>{
                if (url.includes('/intent.json')) {
                    const status=mode.reservation || 403;
                    if (mode.reservation) calls.push(['intent',JSON.parse(options.body)]);
                    return {ok:status===200,status};
                }
                calls.push(['db',JSON.parse(options.body)]);return {ok:true};
            }
        },
        FIREBASE_URL:'https://example.test', mobileEmailKey:email=>Buffer.from(email).toString('hex'),
        employeeCredentialAction: async args => { calls.push(['link',args]); return handler(args); },
        passwordActionError: ()=> 'credentialUnavailable'
    };
    vm.createContext(scope);
    vm.runInContext(code,scope);
    return { calls, save:scope.window.saveCompanyEmployeeLogin };
}

const profile = {email:'worker@example.test',googleLogin:false,displayName:'Test Worker'};
const dbPath='managedCompanies/firm';
test('new demo employee saves the selected role and email with no login or invite', async()=>{
    const f=fixture(()=>assert.fail('never call credentials'));
    await f.save('firm','worker',profile,'',true,false,'voditelj');
    assert.deepEqual(f.calls.map(x=>x[0]),['db']);
    const body=f.calls[0][1];
    assert.equal(body[dbPath+'/edits/employees/worker/accessRoleId'],'voditelj');
    assert.equal(body[dbPath+'/edits/employees/worker/profile'].email,profile.email);
    assert(Object.hasOwn(body,dbPath+'/employees/worker'));
    assert(!Object.keys(body).some(k=>k.startsWith('mobileInvites/')||k.startsWith('employeeCredentialOwners/')));
});
test('editing profile and role without a password preserves the existing optional UID',async()=>{
    const f=fixture(()=>assert.fail('never call credentials'));
    await f.save('firm','worker',{...profile,displayName:'Edited'},'',false,false,'voditelj',profile.email);
    assert.deepEqual(f.calls.map(x=>x[0]),['db']);
    assert.deepEqual(Object.keys(f.calls[0][1]).sort(),[dbPath+'/edits/employees/worker/accessRoleId',dbPath+'/edits/employees/worker/profile']);
});
test('editing an unlinked demo username does not depend on credentials', async()=>{
    const f=fixture(()=>assert.fail('never call credentials'));
    await f.save('firm','worker',{...profile,email:'NEW@EXAMPLE.TEST'},'',false,false,null,profile.email);
    assert.equal(f.calls[0][1][dbPath+'/edits/employees/worker/profile'].email,'new@example.test');
    assert.equal(Object.keys(f.calls[0][1]).length,1);
});
test('temporary credential is used only for explicit setup after profile save', async()=>{
    const f=fixture(()=>({linked:true,pending:true}));
    assert.equal((await f.save('firm','worker',profile,'test-only!234',true,false,'radnik')).linked,true);
    assert.deepEqual(f.calls.map(x=>x[0]),['db','link']);
    assert(Object.keys(f.calls[0][1]).some(k=>k.startsWith('mobileInvites/')));
    assert(!JSON.stringify(f.calls[0]).includes('test-only!234'));
});
test('unavailable credential setup reports that the employee profile was saved', async()=>{
    const f=fixture(()=>{throw Error('offline');});
    await assert.rejects(f.save('firm','worker',profile,'test-only!234',true,false,'radnik'),e=>e.profileSaved&&e.profileAlreadyCreated);
});
test('another company is rejected before any profile change', async()=>{
    const f=fixture(()=>assert.fail('never call credentials'));
    await assert.rejects(f.save('other','worker',profile,'',false,false,'radnik'));
    assert.equal(f.calls.length,0);
});

test('setup never signs into or creates a browser Auth identity and preserves already-linked UID', async()=>{
    const f=fixture(()=>({linked:true,pending:false,uid:'stable-fixture-uid',unchangedPassword:true}),{role:'programer'});
    const result=await f.save('firm','worker',profile,'test-only!234',false,false,null,profile.email);
    assert.equal(result.uid,'stable-fixture-uid'); assert.equal(result.unchangedPassword,true);
    assert.deepEqual(f.calls.map(x=>x[0]),['db','link']);
});
test('Firebase callable transport includes only current Firebase ID token and refuses redirects',async()=>{
    const lo=source.indexOf('async function employeeCredentialAction(data) {');
    const hi=source.indexOf('\nfunction passwordActionError(',lo);
    const actor={uid:'test-actor',getIdToken:async()=> 'synthetic-id-token'};
    const context={auth:{currentUser:actor}, localHoursRun:false, AbortSignal, fetch:async(url,options)=>{
        assert.equal(url,'https://europe-west1-arbeitzeitde.cloudfunctions.net/employeeCredentialsManaged');
        assert.equal(options.headers.Authorization,'Bearer synthetic-id-token');
        assert.equal(options.credentials,'omit'); assert.equal(options.redirect,'error');
        assert.deepEqual(JSON.parse(options.body),{data:{action:'sync'}});
        return {ok:false,json:async()=>({error:{status:'ALREADY_EXISTS'}})};
    }};
    const call=vm.runInNewContext(source.slice(lo,hi)+'\nemployeeCredentialAction',context);
    await assert.rejects(call({action:'sync'}),{code:'functions/already-exists'});
    context.auth.currentUser=null;
    await assert.rejects(call({action:'sync'}),{code:'functions/unauthenticated'});
});
test('candidate rules add UID receipts without touching access grants or company rules', () => {
    const build = require('./employee-uid-receipt-rules.cjs');
    const before = JSON.parse(fs.readFileSync('firebase.company.rules.json','utf8'));
    const after = build(structuredClone(before));
    const { employeeUidProvisioning, ...rest } = after.rules;
    assert.deepEqual(rest,before.rules);
    const candidate = employeeUidProvisioning.$companyId.$employeeId;
    assert.match(candidate.intent['.write'],/companyId/);
    assert.match(candidate.uid['.write'],/auth\.uid/);
    assert.match(candidate.uid['.write'],/auth\.token\.email/);
    assert.match(candidate.uid['.read'],/companyPlatformAdmins/);
    assert.equal(candidate['.read'],undefined);
    assert.equal(candidate['.write'],undefined);
});

test('reports generated password only when an account was newly provisioned', async()=>{
    const fresh=fixture(()=>({linked:true,pending:true}));
    const save=fresh.save('firm','worker',profile,'generated-test!23',true,false,'radnik','',true,true);
    assert.equal((await save).issuedGeneratedPassword,true);
    assert(!JSON.stringify(fresh.calls[0]).includes('generated-test!23'));
    const linked=fixture(()=>({linked:true,pending:true,unchangedPassword:true}));
    assert.equal((await linked.save('firm','worker',profile,'generated-test!23',false,false,null,profile.email,true,true)).issuedGeneratedPassword,undefined);
});
test('renaming an already linked worker does not send an unnecessary password', async()=>{
    const f=fixture(()=>({linked:true,pending:true}));
    const result=await f.save('firm','worker',profile,'generated-test!23',false,false,null,'old@example.test',true,true);
    assert.deepEqual(f.calls.map(x=>x[0]),['link','db']);
    assert.equal(f.calls[0][1].password,undefined);
    assert.equal(result.issuedGeneratedPassword,undefined);
});
