const assert=require("node:assert/strict");
const test=require("node:test");
const r=require("../js/project-report-data.js");
const day="2026-11-30", day2="2026-12-01", week="2026-12-02";
const at=(d,time)=>Date.parse(d+"T"+time+":00+01:00");
const ev=(d,time,type,projectId="p")=>({timestamp:at(d,time),time,type,projectId});
function fixture() {
 return {name:"Test",employees:{a:{displayName:"Ana"},b:{displayName:"Test B"},c:{displayName:"Missing STOP"}},
 worktime:{a:{"2026-11":{[day]:{mobileEvents:{
 in1:ev(day,"07:33","START"),p1:ev(day,"09:00","PAUSE"),r1:ev(day,"09:15","ENDE_PAUSE"),out1:ev(day,"10:00","STOP"),
 other:ev(day,"10:00","START","other"),otherEnd:ev(day,"11:00","STOP","other"),
 in2:ev(day,"11:00","START"),out2:ev(day,"15:00","STOP")
 }}}, "2026-12":{[day2]:{events:{in1:ev(day2,"07:00","START"),out1:ev(day2,"08:00","STOP")}}}},
 c:{"2026-12":{[day2]:{events:{in1:ev(day2,"07:00","START")}}}}}};
}
const build=(kind,value,overrides=[])=>r.build({kind,value,company:fixture(),projectId:"p",project:{name:"München"},overrides});
test("billing contains only finally approved project time; status contains unapproved actual time",()=>{
 const model={rows:[{employeeId:"a",name:"Ana",days:{
  "2026-12-01":{scheduledStart:"07:00",scheduledEnd:"17:00",start:"07:04",end:"16:55",netMinutes:600,actualMinutes:591},
  "2026-12-02":{scheduledStart:"07:00",scheduledEnd:"17:00",start:"07:30",end:"17:00",netMinutes:600,actualMinutes:570}
 }}]};
 const weeks=[{finalStatus:"approved",groups:[{status:"approved",workers:[{id:"a",days:[
  {day:"2026-12-01"},{day:"2026-12-02"}
 ]}]}],lateArrivals:[{employeeId:"a",day:"2026-12-02"}]}];
 const billing=r.prepareExport(model,weeks,"billing"), status=r.prepareExport(model,weeks,"status");
 assert.deepEqual(Object.keys(billing.rows[0].days),["2026-12-01"]);
 assert.equal(billing.rows[0].days["2026-12-01"].start,"07:00");
 assert.equal(billing.rows[0].netMinutes,600);
 assert.deepEqual(Object.keys(status.rows[0].days),["2026-12-02"]);
 assert.equal(status.rows[0].days["2026-12-02"].start,"07:30");
 assert.equal(status.rows[0].netMinutes,570);
 assert.equal(r.prepareExport(model,[],"billing").rows.length,0);
});
test("scheduled hours and monthly yellow/red lateness remain independent",()=>{
 const schedule={enabled:true,workStart:"07:00",workEnd:"17:00",breaks:{Midday:{start:"12:00",end:"12:30",paid:true}}};
 assert.deepEqual(r.scheduledDay(schedule,"2026-12-01"),{start:"07:00",end:"17:00",minutes:600});
 assert.deepEqual(r.lateness("07:14","07:00"),{offset:14,level:"yellow"});
 assert.deepEqual(r.lateness("07:15","07:00"),{offset:15,level:"red"});
 const company={employees:{a:{displayName:"Ana"}},projects:{p:{schedule}},worktime:{a:{"2026-12":{
  "2026-12-01":{events:{s:ev("2026-12-01","07:04","START"),e:ev("2026-12-01","16:55","STOP")}},
  "2026-12-02":{events:{s:ev("2026-12-02","07:15","START"),e:ev("2026-12-02","17:00","STOP")}}
 }}}};
 assert.deepEqual(r.monthlyLateness(company,"a","2026-12"),{yellowMinutes:4,redMinutes:15,yellowDays:1,redDays:1});
 const model=r.build({kind:"month",value:"2026-12",company,project:schedule && {schedule},projectId:"p"});
 assert.equal(model.rows[0].days["2026-12-01"].netMinutes,600);
 assert.equal(model.rows[0].days["2026-12-02"].netMinutes,600);
});
test("same recorded totals, split shifts, two projects and calendar boundary",()=>{
 const w=build("week",week), m=build("month","2026-11"), d=build("month","2026-12");
 assert.deepEqual(w.days,["2026-11-30","2026-12-01","2026-12-02","2026-12-03","2026-12-04","2026-12-05","2026-12-06"]);
 assert.equal(w.rows.length,1); assert.equal(w.rows[0].days[day].netMinutes,372);
 assert.equal(w.rows[0].days[day].pauseMinutes,15);
 assert.equal(w.rows[0].days[day].sessions.length,2);
 assert.equal(w.rows[0].netMinutes,m.rows[0].netMinutes+d.rows[0].netMinutes);
 assert.equal(w.incomplete,1); assert.equal(w.company.street,"");
});
test("approved correction affects only matching immutable original",()=>{
 const o={employeeId:"a",day,eventId:"in1",source:"mobileEvents",originalTimestamp:at(day,"07:33"),timestamp:at(day,"07:00")};
 assert.equal(build("week",week,[o]).rows[0].days[day].netMinutes,405);
 assert.equal(build("week",week,[{...o,originalTimestamp:1}]).rows[0].days[day].netMinutes,372);
});
test("month lengths and invalid dates",()=>{
 assert.equal(r.periodDays("month","2028-02").length,29);
 assert.equal(r.periodDays("month","2026-02").length,28);
 assert.equal(r.periodDays("month","2026-12").length,31);
 assert.deepEqual(r.periodDays("week","2026-02-31"),[]);
 assert.deepEqual(r.periodDays("month","2026-13"),[]);
});

test("only actual paid lunch counts in both paid working totals and visible pause totals",()=>{
 const company=fixture();
 const events=company.worktime.a["2026-11"][day].mobileEvents;
 for (const [kind,value] of [["week",week],["month","2026-11"]]) {
  const get=()=>r.build({kind,value,company,projectId:"p",project:{schedule:{enabled:true,breaks:{Midday:{paid:true}}}}}).rows[0].days[day];
  assert.equal(get().netMinutes,372);
  events.p1.pauseKind="cigarette"; assert.equal(get().netMinutes,372);
  events.p1.pauseKind="paidLunch"; assert.equal(get().netMinutes,387);
  assert.equal(get().pauseMinutes,15); delete events.p1.pauseKind;
 }
 assert.equal(r.lunchKind({enabled:true,breaks:{Midday:{paid:true}}},1),"paidLunch");
 assert.equal(r.lunchKind({enabled:true,breaks:{Midday:{paid:true}}},6),"lunch");
 assert.equal(r.lunchKind({enabled:true,workDays:{Tue:true},breaks:{Midday:{paid:true}}},1),"lunch");
 assert.equal(r.lunchKind({enabled:false,breaks:{Midday:{paid:true}}},1),"lunch");
});

test("lateness per project, on-time days and a month-by-month history",()=>{
 const sched=(start)=>({enabled:true,workStart:start,workEnd:"16:00",workDays:{Mon:true,Tue:true,Wed:true,Thu:true,Fri:true},breaks:{}});
 const e=(d,t,pid)=>({[d+t]:{timestamp:Date.parse(d+"T"+t+":00+01:00"),time:t,type:"START",projectId:pid}});
 const company={employees:{a:{displayName:"Ana"}},projects:{p:{name:"Hall A",schedule:sched("07:00")},q:{name:"Yard B",schedule:sched("08:00")},n:{name:"No plan"}},
  worktime:{a:{
   "2026-12":{"2026-12-01":{events:e("2026-12-01","07:00","p")},"2026-12-02":{events:e("2026-12-02","07:09","p")},
    "2026-12-03":{events:e("2026-12-03","06:55","p")},"2026-12-04":{events:e("2026-12-04","08:20","q")},
    "2026-12-07":{events:e("2026-12-07","08:00","q")},"2026-12-08":{events:e("2026-12-08","09:00","n")},
    "2026-12-05":{events:e("2026-12-05","07:30","p")}},
   "2026-11":{"2026-11-30":{events:e("2026-11-30","07:15","p")}}}}};
 const d=r.latenessDetail(company,"a","2026-12");
 assert.deepEqual([d.days,d.onTimeDays,d.yellowDays,d.yellowMinutes,d.redDays,d.redMinutes],[5,3,1,9,1,20]);
 assert.deepEqual(d.byProject.p,{name:"Hall A",days:3,onTimeDays:2,yellowMinutes:9,redMinutes:0,yellowDays:1,redDays:0});
 assert.deepEqual(d.byProject.q,{name:"Yard B",days:2,onTimeDays:1,yellowMinutes:0,redMinutes:20,yellowDays:0,redDays:1});
 assert.equal(d.byProject.n,undefined,"a project without schedule cannot be measured");
 assert.deepEqual(r.monthlyLateness(company,"a","2026-12"),{yellowMinutes:9,redMinutes:20,yellowDays:1,redDays:1},"old totals unchanged");
 const h=r.latenessHistory(company,"a","2026-12",3);
 assert.deepEqual(h.map(x=>x.month),["2026-12","2026-11","2026-10"]);
 assert.deepEqual([h[1].days,h[1].redDays,h[1].redMinutes,h[2].days],[1,1,15,0]);
 assert.equal(h[0].byProject,undefined);
 assert.deepEqual(r.latenessHistory(company,"a","2026-13",3),[]);
 assert.deepEqual(r.latenessHistory(company,"a","2026-01",2).map(x=>x.month),["2026-01","2025-12"]);
 assert.deepEqual(r.latenessDetail(company,"nobody","2026-12"),{yellowMinutes:0,redMinutes:0,yellowDays:0,redDays:0,days:0,onTimeDays:0,byProject:{}});
});
