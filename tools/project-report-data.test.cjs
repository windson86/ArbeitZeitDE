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
