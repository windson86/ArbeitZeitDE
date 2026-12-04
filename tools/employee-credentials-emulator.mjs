
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { runInNewContext } from 'node:vm';

import { setTimeout as sleep } from 'node:timers/promises';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { employeeAlias } from '../functions/employee-credentials.mjs';


const projectId = 'demo-werkregie-credentials';
const namespace = projectId + '-default-rtdb';
const loopback = /^127\.0\.0\.1:\d+$/;
assert(loopback.test(process.env.FIREBASE_AUTH_EMULATOR_HOST || '') &&
    loopback.test(process.env.FIREBASE_DATABASE_EMULATOR_HOST || ''), 'Both loopback Firebase emulators are required');
assert(!process.env.GCLOUD_PROJECT || process.env.GCLOUD_PROJECT === projectId, 'Test project only');
const authBase = 'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST;
const dbBase = 'http://' + process.env.FIREBASE_DATABASE_EMULATOR_HOST;
const app = initializeApp({projectId, databaseURL:'https://' + namespace + '.firebaseio.com'});
const auth = getAuth(app);
const db = getDatabase(app);
const functionsHost = process.env.FUNCTIONS_EMULATOR_HOST || '127.0.0.1:5001';
assert(loopback.test(functionsHost), 'Local Functions emulator required');
const service = 'http://' + functionsHost + '/' + projectId + '/europe-west1/employeeCredentialsManaged';
const temp='synthetic-initial-639!';
const changed='synthetic-updated-413!';
const cid='fixture_a', other='fixture_b', newId='employee_d1011011-adac-4f3e-b588-a1001d000012', oldId='fixture_existing';
const base='managedCompanies/'+cid;
const signIn=async (email,password)=>{
    const r=await fetch(authBase+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator-key',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ email,password,returnSecureToken:true })
    });
    const data=await r.json(); return {ok:r.ok,...data};
};
const readAt = async (location, token, options={})=>{
    const url=new URL(dbBase+'/'+location+'.json');
    url.searchParams.set('ns',namespace);if(token)url.searchParams.set('auth',token);
    return fetch(url,options);
};
const source=readFileSync(new URL('../js/auth.js',import.meta.url),'utf8');
const clip=(first,last)=> source.slice(source.indexOf(first),source.indexOf(last,source.indexOf(first)));
const frontend=(session,role,company)=>{
    const ctx={ AbortSignal, FIREBASE_URL:dbBase,
      auth:{currentUser:{uid:session.localId,getIdToken:async()=>session.idToken}},
      fetch:(p,opts)=>{ assert.equal(p,'https://europe-west1-arbeitzeitde.cloudfunctions.net/employeeCredentialsManaged'); return fetch(service,opts); },
      passwordActionError:error=>error.code,
      mobileEmailKey:email=>Buffer.from(email).toString('hex'),
      window:{ currentUserRole:role, canCreateCompanyEmployee:id=>id===company,
        employeeRoleOptions:()=>['radnik','voditelj'],
        firebaseFetch:(url,opts)=>{
            const q=new URL(url);
            assert.equal(q.origin,dbBase);assert.equal(q.pathname,'/.json');
            q.searchParams.set('ns',namespace);q.searchParams.set('auth',session.idToken);
            return fetch(q,opts);
        }
      }
    };
    return runInNewContext(clip('async function employeeCredentialAction(data) {','\nfunction passwordActionError(')+
        clip('function saveManagedCompanyChanges(','\nwindow.readCompanyEmployeeLogin =')+
        '\n({save:window.saveCompanyEmployeeLogin,call:employeeCredentialAction})',ctx);
};
try {
    await db.ref().update({
        ['companyAccess/director_a']:{companyId:cid,role:'direktor'},
        ['companyAccess/director_b']:{companyId:other,role:'direktor'},
        ['companyPlatformAdmins/fixture_programmer']:true,
        [base+'/name']:'Synthetic company A',
        ['managedCompanies/'+other+'/name']:'Synthetic company B',
        [base+'/employees/'+oldId]:{displayName:'Synthetic existing',accessRoleId:'radnik'},
        [base+'/edits/employees/'+oldId+'/profile']:{displayName:'Synthetic existing',email:'existing@example.invalid',googleLogin:false}
    });
    for(const uid of ['director_a','director_b','fixture_programmer'])
        await auth.createUser({uid,email:uid+'@example.invalid',password:temp});
    const director=await signIn('director_a@example.invalid',temp);
    const outsider=await signIn('director_b@example.invalid',temp);
    const program=await signIn('fixture_programmer@example.invalid',temp);
    assert(director.ok&&outsider.ok&&program.ok);
    const setup=frontend(director,'direktor',cid);
    const profile={displayName:'Synthetic New',email:'new@example.invalid',googleLogin:false};
    const newResult=await setup.save(cid,newId,profile,temp,true,false,'radnik');
    assert(newResult.linked&&newResult.pending&&!newResult.uid);
    const owner=await db.ref('employeeCredentialOwners/'+cid+'/'+newId).get();
    const uid=owner.val().uid;
    const pending=await signIn(employeeAlias(profile.email),temp);
    assert(pending.ok&&pending.localId===uid&&director.localId==='director_a');
    assert.equal((await auth.getUser(uid)).emailVerified,false);
    const record=base+'/employees/'+newId;
    assert.equal((await readAt(record,pending.idToken)).status,401,'Account is blocked before its own password change');
    assert.equal((await readAt('employeeCredentialOwners/'+cid+'/'+newId,director.idToken)).status,401);
    assert.equal((await readAt('employeeCredentialOwners/'+cid+'/'+newId,program.idToken)).status,200);
    await assert.rejects(frontend(outsider,'direktor',other).call({action:'sync',companyId:cid,employeeId:newId,username:profile.email,password:temp,confirmation:temp}),{code:'functions/permission-denied'});
    const pendingClient=frontend(pending,'radnik',cid);
    await assert.rejects(pendingClient.call({action:'change',temporary:temp,password:changed,confirmation:'different-value'}),{code:'functions/invalid-argument'});
    assert.equal((await pendingClient.call({action:'change',temporary:temp,password:changed,confirmation:changed})).changed,true);
    await sleep(1200);
    assert.equal((await signIn(employeeAlias(profile.email),temp)).ok,false);
    const active=await signIn(employeeAlias(profile.email),changed); assert(active.ok&&active.localId===uid);
    assert.equal((await readAt(record,active.idToken)).status,200,'Worker can open own profile');
    assert.equal((await readAt(base+'/employees/'+oldId,active.idToken)).status,401,'Worker cannot open a colleague profile');
    assert.equal((await readAt('managedCompanies/'+other+'/name',active.idToken)).status,401,'Worker cannot open another company');
    const again=await setup.save(cid,newId,profile,'not-a-reset-948!',false,false,null,profile.email);
    assert(again.linked&&again.unchangedPassword);
    assert.equal((await signIn(employeeAlias(profile.email),changed)).ok,true);
    const old=await setup.save(cid,oldId,{displayName:'Synthetic existing',email:'existing@example.invalid',googleLogin:false},temp,false,false,null,'existing@example.invalid');
    assert(old.linked&&old.pending,'Existing profiles use same flow');
    assert.equal((await db.ref(base+'/employees/'+oldId).get()).val().displayName,'Synthetic existing');
    console.log('PASS: new and existing employees, real Firebase Auth + RTDB, no mail verification, first-password gating, same UID, role isolation.');
} finally {
    await deleteApp(app);
}
