import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runTimeApprovalAction } from './time-approvals.mjs';

const MON='2026-11-30', TUE='2026-12-01', SAT='2026-12-05';
const at=(day,time)=>Date.parse(day+'T'+time+':00Z');
const companyId='demo', projectId='p', weekStart=MON;
function fixture(){
    let nextId=0;
    const employees={a:{accessRoleId:'grupovodja',displayName:'Foreman A'},b:{accessRoleId:'grupovodja'},
        m:{accessRoleId:'voditelj',displayName:'Mason Carter'}, m2:{accessRoleId:'voditelj',displayName:'Ethan Brooks'}, stranger:{accessRoleId:'voditelj'},sup:{accessRoleId:'supervizor'},director:{accessRoleId:'direktor'},
        w:{accessRoleId:'radnik'},x:{accessRoleId:'radnik'}};
    const proj={name:'Test project',team:{manager:'m',supervisor:'sup',leads:{a:true,b:true},workers:{w:'a',x:'b'}}};
    const tokens={};
    const web=(employeeId,role,company='demo')=>{
        tokens[employeeId]={uid:'uid_'+employeeId};
        return ['uid_'+employeeId,{companyId:company,employeeId,role}];
    };
    const companyAccess=Object.fromEntries([web('m','voditelj'),web('m2','voditelj'),web('stranger','voditelj'),web('sup','supervizor'),
        web('director','direktor'),web('foreign','direktor','other')]);
    const invites={},mobileAccess={},employeeCredentials={},owners={};
    for(const lead of ['a','b']){
        const uid='uid_'+lead, email=lead+'@corp.invalid', alias=lead+'@employee.invalid';
        employees[lead].email=email; employees[lead].googleLogin=false;
        const key=Buffer.from(email).toString('hex');
        invites[key]={email,companyId:'demo',employeeId:lead};
        mobileAccess[uid]={companyId:'demo',employeeId:lead,emailKey:key};
        employeeCredentials[uid]={companyId:'demo',employeeId:lead,email,alias,pending:false,minAuthTime:1};
        owners[lead]={uid};
        tokens[lead]={uid,email:alias,auth_time:2,firebase:{sign_in_provider:'password'}};
    }
    const root={managedCompanies:{demo:{employees,projects:{p:proj,hidden:{name:'Hidden',team:{manager:'stranger',leads:{}}}},
        worktime:{}}},companyAccess,mobileInvites:invites,mobileAccess,employeeCredentials,employeeCredentialOwners:{demo:owners}};
    const snapshot=value=>({val:()=>structuredClone(value??null)});
    const split=path=>path.split('/').filter(Boolean);
    const get=path=>split(path).reduce((obj,key)=>obj?.[key],root);
    const set=(path,value)=>{
        const keys=split(path);const last=keys.pop();
        const parent=keys.reduce((obj,key)=>obj[key]??={},root);
        if(value==null)delete parent[last];else parent[last]=value;
    };
    const writes=[];
    const db={ref(path){return {async get(){return snapshot(get(path))},async transaction(fn){
        const next=fn(structuredClone(get(path)??null));
        if(next===undefined)return {committed:false,snapshot:snapshot(get(path))};
        set(path,next);writes.push(path);return {committed:true,snapshot:snapshot(next)};
    }}}};
    function record(employee,day,source,id,type,time,projectId='p'){
        set('managedCompanies/demo/worktime/'+employee+'/'+day.slice(0,7)+'/'+day+'/'+source+'/'+id,
            {type,time,projectId,timestamp:at(day,time),location:{latitude:0,longitude:0}});
    }
    record('w',MON,'mobileEvents','start','START','07:33');
    record('w',MON,'mobileEvents','pause','PAUSE','09:00');
    record('w',MON,'mobileEvents','resume','ENDE_PAUSE','09:30');
    record('w',MON,'mobileEvents','stop','STOP','12:00');
    record('w',MON,'events','otherstart','START','13:00','hidden');
    record('w',MON,'events','otherstop','STOP','14:00','hidden');
    record('w',MON,'events','start2','START','15:00');
    record('w',MON,'events','stop2','STOP','16:00');
    record('x',TUE,'events','start','START','07:00');
    record('x',TUE,'events','stop','STOP','15:00');
    const call=(user,action,more={})=>runTimeApprovalAction({db,token:tokens[user],
        data:{companyId,projectId,weekStart,action,...more},now:()=>at(SAT,'20:00'),generateId:()=>('event'+ ++nextId)});
    async function act(user,action,more={}){
        const prior=await call(user,'get');
        return call(user,action,{revision:prior.revision,...more});
    }
    const state=()=>get('projectTimeApprovalState/demo/p/'+MON);
    return {call,act,get,set,state,record,writes,root};
}

test('red lateness is listed automatically and can be approved without changing project hours',async()=>{
    const f=fixture();
    f.set('managedCompanies/demo/projects/p/schedule',{enabled:true,workStart:'07:00',workEnd:'17:00'});
    const view=await f.call('director','get');
    const late=view.lateArrivals.find(v=>v.employeeId==='w' && v.day===MON);
    assert.equal(late.offset,33);
    assert.equal(late.minutes,297); // Multiple projects share the day.
    const result=await f.call('director','approveProjectHours',{employeeId:'w',day:MON,minutes:297,reason:'Reviewed'});
    assert.equal(result.allocation.approvedMinutes,297);
    const refreshed=await f.call('director','get');
    assert.ok(!refreshed.lateArrivals.some(v=>v.employeeId==='w' && v.day===MON));
    assert.ok(refreshed.approvedLateness.some(v=>v.employeeId==='w' && v.day===MON && v.approvedAt));
});

test('the editor can explicitly approve a worker’s lateness after saving hours',async()=>{
    const f=fixture();
    f.set('managedCompanies/demo/projects/p/schedule',{enabled:true,workStart:'07:00',workEnd:'17:00'});
    const input={employeeId:'w',day:MON,minutes:300,reason:'Project hours'};
    const saved=(await f.call('director','saveProjectHours',input)).allocation;
    assert.equal(saved.status,'pending');
    const approved=(await f.call('director','approveProjectHours',{...input,minutes:310,allocationId:saved.id})).allocation;
    assert.equal(approved.status,'approved');
    assert.equal(approved.approvedMinutes,310);
    assert.equal(approved.minutes,310);
    assert.ok(approved.approvedAt);
});

test('late project hours remain pending until approved and preserve raw attendance',async()=>{
    const f=fixture();
    f.set('managedCompanies/demo/projects/p/schedule',{enabled:true,workStart:'07:00',workEnd:'17:00'});
    const input={employeeId:'w',day:MON,minutes:600,reason:'Project allocation'};
    const saved=(await f.call('m','saveProjectHours',input)).allocation;
    assert.equal(saved.offset,33);
    assert.equal(saved.status,'pending');
    assert.equal(saved.approvedMinutes,600);
    const approved=(await f.call('director','approveProjectHours',{...input,allocationId:saved.id})).allocation;
    assert.equal(approved.approvedMinutes,600);
    assert.equal(approved.status,'approved');
    assert.equal(Object.keys(approved.history).length,2);
    assert.equal(f.get('managedCompanies/demo/worktime/w/2026-11/'+MON+'/mobileEvents/start').time,'07:33');
    const view=await f.call('m','get');
    assert.equal(view.groups[0].workers.find(w=>w.id==='w').days[0].netMs/60000,600);
});

test('foreman -> assigned manager -> scoped superior, exact daily data and no cross-project/member visibility',async()=>{
    const f=fixture();
    assert.deepEqual((await f.call('a','projects')).projects,[{id:'p',name:'Test project'}]);
    const view=await f.call('a','get');
    assert.equal(view.finalStatus,null);
    assert.deepEqual(view.groups.map(g=>g.id),['a']);
    const worker=view.groups[0].workers.find(w=>w.id==='w');
    assert.equal(worker.days[0].netMs/60000,297);
    assert.equal(worker.days[0].pauseMs/60000,30);
    assert.deepEqual(worker.events.map(e=>e.id),['start','stop','start2','stop2']);
    assert.ok(!JSON.stringify(view).includes('latitude'));
    await assert.rejects(f.call('a','get',{projectId:'hidden'}),{code:'permission-denied'});
    await assert.rejects(f.call('stranger','get'),{code:'permission-denied'});
    await assert.rejects(f.call('foreign','get'),{code:'permission-denied'});
    await assert.rejects(f.call('nonexistent','get'),{code:'unauthenticated'});
    await assert.rejects(f.act('a','submit',{groupId:'b'}),{code:'permission-denied'});
    await assert.rejects(f.act('m','finalize'),{code:'permission-denied'});
    await assert.rejects(f.act('director','finalize'),{code:'failed-precondition'});
    await f.act('a','submit',{groupId:'a'});
    await assert.rejects(f.act('a','approve',{groupId:'a'}),{code:'permission-denied'});
    await assert.rejects(f.act('m','return',{groupId:'a'}),{code:'invalid-argument'});
    let returned=await f.act('m','return',{groupId:'a',note:'Provjera pauze'});
    assert.equal(returned.groups[0].status,'returned');
    await f.act('a','submit',{groupId:'a'});
    await f.act('m','approve',{groupId:'a'});
    await f.act('b','submit',{groupId:'b'});
    await f.act('m','approve',{groupId:'b'});
    assert.equal((await f.act('sup','finalize')).finalStatus,'approved');
    const audits=Object.values(f.state().audit);
    assert.equal(audits.find(v=>v.action==='submit').snapshot.find(w=>w.employeeId==='w').days[0].netMs/60000,297);
    assert.equal(audits.filter(v=>v.action==='finalize').length,1);
});

test('approved correction overlays original START and invalidates only one already approved group',async()=>{
    const f=fixture();
    for(const emp of ['a','b']){
        await f.act(emp,'submit',{groupId:emp});
        await f.act('m','approve',{groupId:emp});
    }
    await f.act('sup','finalize');
    const req={groupId:'a',employeeId:'w',day:MON,eventId:'start',source:'mobileEvents',toTimestamp:at(MON,'07:00')};
    await assert.rejects(f.act('a','requestCorrection',req),{code:'invalid-argument'});
    await assert.rejects(f.act('b','requestCorrection',{...req,reason:'x'}),{code:'permission-denied'});
    await assert.rejects(f.act('a','requestCorrection',{...req,toTimestamp:at(MON,'10:00'),reason:'x'}),{code:'invalid-argument'});
    let view=await f.act('a','requestCorrection',{...req,reason:'Late clock-in'});
    const correctionId=view.corrections[0].id;
    assert.equal(view.groups[0].workers.find(w=>w.id==='w').days[0].netMs/60000,297);
    await assert.rejects(f.act('a','approveCorrection',{correctionId}),{code:'permission-denied'});
    await assert.rejects(f.act('sup','approveCorrection',{correctionId}),{code:'permission-denied'});
    view=await f.act('m','approveCorrection',{correctionId});
    assert.equal(view.groups[0].status,'stale');
    assert.equal(view.groups[1].status,'approved');
    assert.equal(view.finalStatus,'stale');
    assert.equal(view.groups[0].workers.find(w=>w.id==='w').days[0].netMs/60000,330);
    assert.equal((await f.call('m','report')).overrides[0].time,'07:00');
    assert.equal(f.get('managedCompanies/demo/worktime/w/2026-11/'+MON+'/mobileEvents/start').time,'07:33');
    assert.ok(f.writes.every(path=>path.startsWith('projectTimeApprovalState/')));
    await f.act('a','submit',{groupId:'a'});
    await f.act('m','approve',{groupId:'a'});
    assert.equal((await f.act('director','finalize')).finalStatus,'approved');
    assert.equal(f.state().corrections[correctionId].reason,'Late clock-in');
});

test('foreman corrections require independent approval, raw changes invalidate revisions, and open shifts cannot be approved',async()=>{
    const f=fixture();
    const before=await f.call('a','get');
    f.record('w',MON,'events','stop2','STOP','16:20');
    await assert.rejects(f.call('a','submit',{groupId:'a',revision:before.revision}),{code:'failed-precondition'});
    f.record('w',SAT,'events','unfinished','START','11:00');
    assert.equal((await f.call('a','get')).groups[0].open,true);
    await assert.rejects(f.act('a','submit',{groupId:'a'}),{code:'failed-precondition'});
    const req={groupId:'a',employeeId:'w',day:MON,eventId:'start',source:'mobileEvents',toTimestamp:at(MON,'07:00'),reason:'On site'};
    let view=await f.act('a','requestCorrection',req);
    const correctionId=view.corrections[0].id;
    await assert.rejects(f.act('a','approveCorrection',{correctionId}),{code:'permission-denied'});
    await assert.rejects(f.act('m','returnCorrection',{correctionId}),{code:'invalid-argument'});
    view=await f.act('m','returnCorrection',{correctionId,note:'Need confirmation'});
    assert.equal(view.corrections[0].status,'returned');
    assert.deepEqual((await f.call('m','report')).overrides,[]);
    f.root.employeeCredentials.uid_a.pending=true;
    await assert.rejects(f.call('a','get'),{code:'permission-denied'});
});

test('final approval blocks ungrouped workers and stale role links',async()=>{
    const f=fixture();
    for(const emp of ['a','b']){
        await f.act(emp,'submit',{groupId:emp});
        await f.act('m','approve',{groupId:emp});
    }
    f.set('managedCompanies/demo/employees/unassigned',{accessRoleId:'radnik'});
    f.record('unassigned',SAT,'events','st','START','08:00');
    f.record('unassigned',SAT,'events','sp','STOP','09:00');
    assert.equal((await f.call('sup','get')).ungroupedCount,1);
    await assert.rejects(f.act('sup','finalize'),{code:'failed-precondition'});
    f.set('managedCompanies/demo/edits/employees/m/accessRoleId','radnik');
    await assert.rejects(f.call('m','get'),{code:'permission-denied'});
});

test('STOP correction accepts a same-project interval and rejects changing a foreign project boundary',async()=>{
    const f=fixture();
    const req={groupId:'a',employeeId:'w',day:MON,eventId:'stop',source:'mobileEvents',
        toTimestamp:at(MON,'12:10'),reason:'Actual departure'};
    let view=await f.act('a','requestCorrection',req);
    assert.equal(view.corrections[0].toTime,'12:10');
    view=await f.act('m','approveCorrection',{correctionId:view.corrections[0].id});
    assert.equal(view.groups[0].workers.find(w=>w.id==='w').days[0].netMs/60000,307);
    f.record('w',SAT,'events','foreignstart','START','08:00','hidden');
    f.record('w',SAT,'events','mixedstop','STOP','10:00');
    await assert.rejects(f.act('a','requestCorrection',{...req,day:SAT,eventId:'mixedstop',source:'events',
        toTimestamp:at(SAT,'10:10')}),{code:'invalid-argument',message:'correction-affects-other-project'});
});

test('web report permission is separate from project approval scope',async()=>{
    const f=fixture();
    assert.deepEqual(await f.call('stranger','report'),{overrides:[],canEditDirectly:false,directEditEmployeeIds:[]});
    await assert.rejects(f.call('stranger','get'),{code:'permission-denied'});
    await assert.rejects(f.call('a','report'),{code:'permission-denied'});
    await assert.rejects(f.call('foreign','report'),{code:'permission-denied'});
    f.set('managedCompanies/demo/accessPolicy/voditelj/printReports',false);
    await assert.rejects(f.call('m','report'),{code:'permission-denied'});
});

function directFixture(){
    const f=fixture();
    f.set('managedCompanies/demo/projects/p/team/leads',{});
    return f;
}
test('without a foreman the assigned manager can directly approve the recorded project week',async()=>{
    const f=directFixture();
    const before=await f.call('m','get');
    const [team]=before.groups;
    assert.equal(before.ungroupedCount,0);
    assert.ok(team.direct && team.canDirectApprove && team.canDirectSubmit);
    assert.deepEqual(team.workers.map(w=>w.id),['w','x']);
    assert.equal(team.workers.find(w=>w.id==='w').days[0].netMs/60000,297);
    await assert.rejects(f.call('stranger','get'),{code:'permission-denied'});
    await assert.rejects(f.act('sup','directApprove',{groupId:team.id}),{code:'permission-denied'});
    const result=await f.act('m','directApprove',{groupId:team.id});
    assert.equal(result.groups[0].status,'approved');
    assert.equal(result.finalStatus,'approved');
    assert.equal(f.state().final.by,'uid_m');
    assert.equal(f.get('managedCompanies/demo/worktime/w/2026-11/'+MON+'/mobileEvents/start').time,'07:33');
    f.record('x',TUE,'events','stop','STOP','15:30');
    const changed=await f.call('m','get');
    assert.equal(changed.finalStatus,'stale');
    assert.ok(changed.groups[0].canDirectApprove);
});
test('manager can send week for independent approval, receive it back, and resubmit',async()=>{
    const f=directFixture();
    const team=(await f.call('m','get')).groups[0];
    const groupId=team.id;
    f.set('managedCompanies/demo/accessPolicy/voditelj/approveHours',false);
    assert.equal((await f.call('m','get')).groups[0].canDirectApprove,false);
    await assert.rejects(f.act('m','directApprove',{groupId}),{code:'permission-denied'});
    const sent=await f.act('m','directSubmit',{groupId});
    assert.equal(sent.groups[0].status,'submitted');
    assert.equal(sent.finalStatus,'draft');
    assert.equal(sent.groups[0].canDirectApprove,false);
    await assert.rejects(f.act('m','directAccept',{groupId}),{code:'permission-denied'});
    assert.ok((await f.call('sup','get')).groups[0].canDirectReview);
    const returned=await f.act('sup','directReturn',{groupId,note:'Check times'});
    assert.equal(returned.groups[0].status,'returned');
    assert.equal(returned.groups[0].note,'Check times');
    await f.act('m','directSubmit',{groupId});
    const result=await f.act('director','directAccept',{groupId});
    assert.equal(result.finalStatus,'approved');
    assert.equal(f.state().final.by,'uid_director');
});
test('weekly approval stays unavailable with a foreman or an open shift',async()=>{
    const grouped=fixture();
    assert.ok((await grouped.call('m','get')).groups.every(g=>!g.direct && !g.canDirectSubmit));
    const g=directFixture();
    const groupId=(await g.call('m','get')).groups[0].id;
    g.record('w',TUE,'events','open','START','07:00');
    await assert.rejects(g.act('m','directSubmit',{groupId}),{code:'failed-precondition'});
    g.record('w',TUE,'events','close','STOP','15:00');
    assert.ok((await g.call('m','get')).groups[0].canDirectApprove);
});

test("paid lunch is included in approval totals without hiding the pause",async()=>{
 const f=fixture();
 const path="managedCompanies/demo/worktime/w/2026-11/"+MON+"/mobileEvents/pause";
 f.set(path,{...f.get(path),pauseKind:"paidLunch"});
 let v=await f.call("a","get");
 let day=v.groups[0].workers.find(w=>w.id==="w").days[0];
 assert.equal(day.netMs/60000,327); assert.equal(day.pauseMs/60000,30);
 await f.act("a","submit",{groupId:"a"});
 f.set(path,{...f.get(path),pauseKind:"cigarette"});
 v=await f.call("a","get"); assert.equal(v.groups[0].status,"stale");
});

test('higher roles can save a scoped correction directly, preserving raw time and audit',async()=>{
    const f=fixture();
    const update={groupId:'a',employeeId:'w',day:MON,eventId:'start',source:'mobileEvents',
        toTimestamp:at(MON,'07:00'),reason:'Site verification'};
    assert.equal((await f.call('director','report')).canEditDirectly,true);
    assert.equal((await f.call('stranger','report')).canEditDirectly,false);
    await assert.rejects(f.act('m','requestCorrection',update),{code:'permission-denied'});
    assert.deepEqual((await f.call('m','report')).directEditEmployeeIds.sort(),['a','b','w','x']);
    const managerSaved=await f.act('m','saveCorrection',{...update,toTimestamp:at(MON,'07:20')});
    assert.equal(managerSaved.corrections[0].status,'approved');
    f.record('m',MON,'events','selfStart','START','07:00');
    f.record('m',MON,'events','selfStop','STOP','15:00');
    await assert.rejects(f.act('m','saveCorrection',{...update,groupId:'@ungrouped',employeeId:'m',source:'events',eventId:'selfStart'}),{code:'permission-denied'});
    await assert.rejects(f.act('a','saveCorrection',update),{code:'permission-denied'});
    await assert.rejects(f.act('foreign','saveCorrection',update),{code:'permission-denied'});
    await assert.rejects(f.act('director','saveCorrection',{...update,toTimestamp:at(MON,'10:00')}),{code:'invalid-argument'});
    f.set('managedCompanies/demo/accessPolicy/supervizor/approveHours',false);
    assert.equal((await f.call('sup','report')).canEditDirectly,false);
    await assert.rejects(f.act('sup','saveCorrection',update),{code:'permission-denied'});
    f.set('managedCompanies/demo/accessPolicy/direktor/approveHours',false);
    f.set('managedCompanies/demo/employees/mod',{accessRoleId:'moderator',displayName:'Moderator'});
    f.set('companyAccess/uid_stranger',{companyId:'demo',employeeId:'mod',role:'moderator'});
    f.set('managedCompanies/demo/accessPolicy/moderator/approveHours',false);
    assert.equal((await f.call('director','report')).canEditDirectly,true);
    const first=await f.act('stranger','saveCorrection',update);
    assert.equal(first.corrections.filter(x=>x.status==='approved').length,1);
    assert.equal((await f.call('m','report')).overrides[0].time,'07:00');
    await f.act('director','saveCorrection',{...update,toTimestamp:at(MON,'07:10')});
    assert.equal((await f.call('m','report')).overrides[0].time,'07:10');
    assert.equal(Object.values(f.state().corrections).filter(x=>x.status==='superseded').length,2);
    assert.equal(f.get('managedCompanies/demo/worktime/w/2026-11/'+MON+'/mobileEvents/start').time,'07:33');
    assert.equal(Object.values(f.state().audit)[0].action,'saveCorrection');
    assert.ok(f.writes.every(path=>path.startsWith('projectTimeApprovalState/')));
});

test('employee notes are private, dated and independent of month/project',async()=>{
    const f=fixture(), key={employeeId:'w'};
    f.set('managedCompanies/demo/employees/mod',{accessRoleId:'moderator',displayName:'Moderator'});
    f.set('companyAccess/uid_stranger',{companyId:'demo',employeeId:'mod',role:'moderator'});
    assert.deepEqual((await f.call('director','listWorkerNotes',key)).notes,[]);
    const written=await f.call('stranger','addWorkerNote',{...key,kind:'praise',text:'Good handover'});
    assert.deepEqual(written.notes,[{text:'Good handover',kind:'praise',author:'Moderator',at:at(SAT,'20:00')}]);
    assert.deepEqual((await f.call('director','listWorkerNotes',{...key,month:'2026-12',projectId:'hidden'})).notes,written.notes);
    for(const user of ['m','sup','foreign','a']) {
        await assert.rejects(f.call(user,'listWorkerNotes',key),{code:'permission-denied'});
        await assert.rejects(f.call(user,'addWorkerNote',{...key,kind:'note',text:'Private'}),{code:'permission-denied'});
    }
    await assert.rejects(f.call('director','addWorkerNote',{...key,kind:'advance',text:'100 EUR'}),{code:'invalid-argument'});
    await assert.rejects(f.call('director','addWorkerNote',{...key,kind:'note',text:'   '}),{code:'invalid-argument'});
    assert.deepEqual(f.writes,['workerPrivateNotes/demo/w']);
});

test('advances are company-wide by worker/month and unavailable to all other roles',async()=>{
    const f=fixture(), key={employeeId:'w',month:'2026-11'};
    f.set('managedCompanies/demo/employees/mod',{accessRoleId:'moderator',displayName:'Moderator'});
    f.set('companyAccess/uid_stranger',{companyId:'demo',employeeId:'mod',role:'moderator'});
    f.set('companyPlatformAdmins/uid_b',true);
    f.set('employeeCredentials/uid_b',null);
    const entry={...key,amountCents:12550,operationId:'00000000-0000-4000-8000-000000000001'};
    assert.deepEqual(await f.call('director','listWorkerAdvances',key),{advances:[],totalCents:0});
    assert.equal((await f.call('stranger','addWorkerAdvance',entry)).totalCents,12550);
    assert.equal((await f.call('stranger','addWorkerAdvance',entry)).totalCents,12550);
    const view=await f.call('director','listWorkerAdvances',{...key,projectId:'hidden'});
    assert.deepEqual(view.advances,[{amountCents:12550,at:at(SAT,'20:00'),author:'Moderator'}]);
    assert.deepEqual(await f.call('director','listWorkerAdvances',{...key,month:'2026-12'}),{advances:[],totalCents:0});
    for(const user of ['m','sup','a','b','foreign']){
        await assert.rejects(f.call(user,'listWorkerAdvances',key),{code:'permission-denied'});
        await assert.rejects(f.call(user,'addWorkerAdvance',entry),{code:'permission-denied'});
    }
    await assert.rejects(f.call('director','addWorkerAdvance',{...entry,amountCents:0}),{code:'invalid-argument'});
    await assert.rejects(f.call('director','addWorkerAdvance',{...entry,amountCents:1.5}),{code:'invalid-argument'});
    assert.deepEqual((await f.call('director','listWorkerNotes',key)).notes,[]);
    assert(!JSON.stringify(await f.call('director','report')).includes('12550'));
    assert(f.writes.every(path=>path==='workerMonthlyAdvances/demo/w/2026-11'));
});

test('foreman request routes to first available manager, supervisor, moderator or director',async()=>{
 for(const expected of ['voditelj','supervizor','moderator','direktor']){
    const f=fixture();
    f.set('managedCompanies/demo/employees/mod',{accessRoleId:'moderator'});
    f.set('companyAccess/uid_stranger',{companyId:'demo',employeeId:'mod',role:'moderator'});
    if(expected!=='voditelj')f.set('managedCompanies/demo/projects/p/team/manager',null);
    if(['moderator','direktor'].includes(expected))f.set('managedCompanies/demo/projects/p/team/supervisor',null);
    if(expected==='direktor')f.set('managedCompanies/demo/employeeArchive/mod',true);
    const req={groupId:'a',employeeId:'w',day:MON,eventId:'start',source:'mobileEvents',toTimestamp:at(MON,'07:00'),reason:'On site'};
    await assert.rejects(f.act('a','requestCorrection',{...req,employeeId:'a'}),{code:'permission-denied'});
    const pending=await f.act('a','requestCorrection',req);
    assert.equal(Object.values(f.state().audit)[0].recipientRole,expected);
    const correctionId=pending.corrections[0].id;
    const users={voditelj:'m',supervizor:'sup',moderator:'stranger',direktor:'director'};
    for(const [role,user] of Object.entries(users))if(role!==expected)
       await assert.rejects(f.act(user,'approveCorrection',{correctionId}),{code:'permission-denied'});
    assert.equal((await f.act(users[expected],'approveCorrection',{correctionId})).corrections[0].status,'approved');
 }
});


test('both managers see one submission; simultaneous approvals store just one reviewer and time',async()=>{
    const f=fixture();
    f.set('managedCompanies/demo/projects/p/team/secondManager','m2');
    assert.deepEqual((await f.call('m2','projects')).projects,[{id:'p',name:'Test project'}]);
    assert.deepEqual(await f.call('m2','version'),{approvalVersion:0});
    await f.act('a','submit',{groupId:'a'});
    const views=await Promise.all(['m','m2'].map(u=>f.call(u,'get')));
    assert.ok(views.every(v=>v.groups.find(g=>g.id==='a').canReview));
    const results=await Promise.allSettled(['m','m2'].map((u,i)=>f.call(u,'approve',{groupId:'a',revision:views[i].revision})));
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    assert.equal(results.find(r=>r.status==='rejected').reason.code,'failed-precondition');
    const idx=results.findIndex(r=>r.status==='fulfilled');
    const expected=idx===0?'Mason Carter':'Ethan Brooks';
    for (const u of ['m','m2','a']) {
        const view=await f.call(u,'get');
        const result=view.groups.find(g=>g.id==='a');
        assert.equal(result.status,'approved');
        assert.equal(result.canReview,false);
        assert.equal(result.reviewedByName,expected);
        assert.equal(result.reviewedAt,at(SAT,'20:00'));
        assert.ok(!JSON.stringify(result).includes(idx===0?'uid_m':'uid_m2'));
    }
    assert.equal(Object.values(f.state().audit).filter(a=>a.action==='approve').length,1);
    assert.deepEqual(await f.call('m','version'),{approvalVersion:2});
    await assert.rejects(f.call('stranger','version'),{code:'permission-denied'});
});

test('both managers can review the same correction without widening authorization',async()=>{
    const f=fixture();
    f.set('managedCompanies/demo/projects/p/team/secondManager','m2');
    const req={groupId:'a',employeeId:'w',day:MON,eventId:'start',source:'mobileEvents',toTimestamp:at(MON,'07:00'),reason:'Requested change'};
    const requested=await f.act('a','requestCorrection',req);
    const correctionId=requested.corrections[0].id;
    const views=await Promise.all(['m','m2'].map(u=>f.call(u,'get')));
    assert.ok(views.every(v=>v.corrections[0].canReview));
    await assert.rejects(f.act('a','approveCorrection',{correctionId}),{code:'permission-denied'});
    const result=await f.call('m2','approveCorrection',{correctionId,revision:views[1].revision});
    assert.equal(result.corrections[0].reviewedByName,'Ethan Brooks');
    await assert.rejects(f.call('m','approveCorrection',{correctionId,revision:views[0].revision}),{code:'failed-precondition'});
    f.set('managedCompanies/demo/employeeArchive/m2',true);
    await assert.rejects(f.call('m2','get'),{code:'permission-denied'});
    assert.equal(f.state().corrections[correctionId].reviewedByName,'Ethan Brooks');
    assert.equal(f.get('managedCompanies/demo/worktime/w/2026-11/'+MON+'/mobileEvents/start').time,'07:33');
});

test('adding a second manager does not reopen a previously approved week',async()=>{
    const f=fixture();
    await f.act('a','submit',{groupId:'a'});
    await f.act('m','approve',{groupId:'a'});
    f.set('managedCompanies/demo/projects/p/team/secondManager','m2');
    assert.equal((await f.call('m2','get')).groups.find(g=>g.id==='a').status,'approved');
});


test('direct approval never includes the approving manager’s own recorded hours',async()=>{
    const f=fixture();
    f.set('managedCompanies/demo/projects/p/team',{manager:'m',secondManager:'m2',supervisor:'sup',workers:{w:''}});
    f.record('m',MON,'events','start','START','07:00');
    f.record('m',MON,'events','stop','STOP','08:00');
    assert.equal((await f.call('m','get')).groups[0].canDirectApprove,false);
    await assert.rejects(f.act('m','directApprove',{groupId:'@direct'}),{code:'failed-precondition'});
    assert.equal((await f.call('m2','get')).groups[0].canDirectApprove,true);
    const approved=await f.act('m2','directApprove',{groupId:'@direct'});
    assert.equal(approved.groups[0].reviewedByName,'Ethan Brooks');
});
