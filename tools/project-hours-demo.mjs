/* Synthetic isolated Firebase fixture and callable smoke test. Never targets production. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { initializeApp, deleteApp } from "../functions/node_modules/firebase-admin/lib/app/index.js";
import { getAuth } from "../functions/node_modules/firebase-admin/lib/auth/index.js";
import { getDatabase } from "../functions/node_modules/firebase-admin/lib/database/index.js";

const projectId="demo-werkregie-hours";
process.env.FIREBASE_AUTH_EMULATOR_HOST="127.0.0.1:9198";
process.env.FIREBASE_DATABASE_EMULATOR_HOST="127.0.0.1:9199";
const app=initializeApp({projectId,databaseURL:"http://127.0.0.1:9199/?ns="+projectId+"-default-rtdb"});
const auth=getAuth(app), db=getDatabase(app);
const password="LocalFixture-Only!42";
const companyId="test_werkregie", pid="project_demo", other="project_other";
const today=new Date(), nowUtc=Date.UTC(today.getFullYear(),today.getMonth(),today.getDate());
const weekStart=new Date(nowUtc-((new Date(nowUtc).getUTCDay()+6)%7+7)*86400000).toISOString().slice(0,10);
const nextDay=new Date(Date.parse(weekStart+"T00:00:00Z")+86400000).toISOString().slice(0,10);
const dateAt=(d,tm)=>Date.parse(d+"T"+tm+":00+01:00");
const ids={lead:"lead",lead2:"lead2",manager:"manager",supervisor:"supervisor",director:"director",worker:"worker",worker2:"worker2"};
const profiles={
 lead:{displayName:"Ana Grupovođa",accessRoleId:"grupovodja"},
 lead2:{displayName:"Ivan Grupovođa",accessRoleId:"grupovodja"},
 manager:{displayName:"Maja Voditelj",accessRoleId:"voditelj"},
 supervisor:{displayName:"Marko Supervizor",accessRoleId:"supervizor"},
 director:{displayName:"Iva Direktor",accessRoleId:"direktor"},
 worker:{displayName:"Petra Radnik",accessRoleId:"radnik"},
 worker2:{displayName:"Luka Radnik",accessRoleId:"radnik"}
};
const email=id=>id+"@hours.invalid";
const uid=id=>"wrk_hours_test_"+id;
const alias=id=>createHash("sha256").update(email(id)).digest("hex")+"@employee.werkregie.invalid";
const accountData={companyAccess:{},mobileAccess:{},mobileInvites:{},employeeCredentials:{},
    employeeCredentialOwners:{[companyId]:{}}};
async function ensureUser(id, emailAddress) {
    try {await auth.getUser(uid(id));} catch(e) {
        if(e.code!=="auth/user-not-found")throw e;
        await auth.createUser({uid:uid(id),email:emailAddress,password,emailVerified:true});
    }
}
async function seed() {
    for(const id of Object.keys(ids)){
        const role=profiles[id].accessRoleId;
        profiles[id].email=email(id);
        const mobile=["grupovodja","radnik"].includes(role);
        if(mobile){
            profiles[id].googleLogin=false;
            await ensureUser(id,alias(id));
            const emailKey=Buffer.from(email(id)).toString("hex");
            accountData.mobileAccess[uid(id)]={companyId,employeeId:id,emailKey,mode:"managed"};
            accountData.mobileInvites[emailKey]={companyId,employeeId:id,email:email(id)};
            accountData.employeeCredentials[uid(id)]={companyId,employeeId:id,email:email(id),alias:alias(id),pending:false,minAuthTime:1};
            accountData.employeeCredentialOwners[companyId][id]={uid:uid(id)};
        } else {
            await ensureUser(id,email(id));
            accountData.companyAccess[uid(id)]={companyId,employeeId:id,role,language:"hr"};
        }
    }
    const event=(day,time,type,projectId=pid)=>({type,time,projectId,timestamp:dateAt(day,time)});
    const source={managedCompanySettings:{schemaVersion:2,sampleMonth:weekStart.slice(0,7),
        accessRoles:Object.fromEntries(Object.values(profiles).map(p=>[p.accessRoleId,{id:p.accessRoleId}]))},
        managedCompanies:{[companyId]:{
            name:"Werkregie testna firma",employees:profiles,
            edits:{employees:Object.fromEntries(Object.entries(profiles).map(([id,p])=>[id,{profile:p}]))},
            projects:{[pid]:{name:"München - test",location:{city:"München"},team:{
                manager:"manager",supervisor:"supervisor",leads:{lead:true,lead2:true},workers:{worker:"lead",worker2:"lead2"}
            }},[other]:{name:"Drugi projekt",location:{city:"Dachau"}}},
            mobilePreferences:{lead:{activeProject:pid,preferredLanguage:"hr"},lead2:{activeProject:pid,preferredLanguage:"hr"}},
            worktime:{worker:{[weekStart.slice(0,7)]:{[weekStart]:{mobileEvents:{
                a:event(weekStart,"07:33","START"),p:event(weekStart,"10:00","PAUSE"),
                r:event(weekStart,"10:30","ENDE_PAUSE"),b:event(weekStart,"12:00","STOP"),
                c:event(weekStart,"12:00","START",other),d:event(weekStart,"13:00","STOP",other),
                e:event(weekStart,"13:00","START"),f:event(weekStart,"15:00","STOP")
            }}}},worker2:{[nextDay.slice(0,7)]:{[nextDay]:{mobileEvents:{
                a:event(nextDay,"08:00","START"),b:event(nextDay,"17:00","STOP")
            }}}}}
        }},...accountData};
    const changes={};
    for(const [key,value] of Object.entries(source)){
        if(key==="managedCompanySettings")changes[key]=value;
        else for(const [k,v] of Object.entries(value))changes[key+"/"+k]=v;
    }
    await db.ref().update(changes);
}
const tokens={};
async function tokenFor(id) {
    if(tokens[id])return tokens[id];
    const res=await fetch("http://127.0.0.1:9198/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-werkregie-hours-key",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({email:accountData.mobileAccess[uid(id)]?alias(id):email(id),password,returnSecureToken:true})
    });
    const data=await res.json();
    assert.ok(res.ok && data.idToken,"Could not sign into synthetic Auth emulator");
    return tokens[id]=data.idToken;
}
async function call(id,action,params={},expect) {
    const res=await fetch("http://127.0.0.1:5001/"+projectId+"/europe-west1/projectTimeApprovals",{
        method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+await tokenFor(id)},
        body:JSON.stringify({data:{companyId,projectId:pid,weekStart,action,...params}})
    });
    const data=await res.json();
    if(expect){assert.equal(data.error?.status,expect);return;}
    assert.ok(res.ok && data.result,JSON.stringify(data));
    return data.result;
}
async function perform(id,action,fields){
    const state=await call(id,"get");
    return await call(id,action,{...fields,revision:state.revision});
}
async function smoke(){
    assert.deepEqual((await call("lead","projects")).projects.map(p=>p.id),[pid]);
    assert.deepEqual((await call("lead","get")).groups.map(g=>g.id),["lead"]);
    await call("worker","get",{},"PERMISSION_DENIED");
    for(const groupId of ["lead","lead2"]){
        await perform(groupId,"submit",{groupId});
        await perform("manager","approve",{groupId});
    }
    const final=await perform("supervisor","finalize",{});
    assert.equal(final.finalStatus,"approved");
    const pending=await perform("lead","requestCorrection",{groupId:"lead",employeeId:"worker",
        day:weekStart,eventId:"a",source:"mobileEvents",toTimestamp:dateAt(weekStart,"07:00"),reason:"Synthetic run"});
    assert.equal(pending.corrections[0].status,"pending");
    const amended=await perform("manager","approveCorrection",{correctionId:pending.corrections[0].id});
    assert.equal(amended.groups.find(g=>g.id==="lead").status,"stale");
    assert.equal(amended.groups.find(g=>g.id==="lead2").status,"approved");
    assert.equal(amended.finalStatus,"stale");
    const raw=await db.ref("managedCompanies/"+companyId+"/worktime/worker/"+weekStart.slice(0,7)+"/"+weekStart+"/mobileEvents/a").get();
    assert.equal(raw.val().time,"07:33");
    assert.equal((await call("manager","report")).overrides[0].time,"07:00");
    await perform("lead","submit",{groupId:"lead"});
    await perform("manager","approve",{groupId:"lead"});
    assert.equal((await perform("supervisor","finalize",{})).finalStatus,"approved");
    console.log("Auth + callable + RTDB: group flow, final approval, correction, export overlay, and immutable original passed.");
}
try {
    await seed();
    if(process.argv.includes("--smoke") || process.argv.includes("--reset-approvals")) {
        await db.ref("projectTimeApprovalState/"+companyId+"/"+pid+"/"+weekStart).remove();
    }
    if(process.argv.includes("--smoke")) await smoke();
    console.log("Synthetic company seeded; sample week: "+weekStart);
} finally { await deleteApp(app); }
