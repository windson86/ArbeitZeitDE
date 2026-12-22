// Run on its own and again under other device time zones: the results must be identical.
const test=require("node:test"),assert=require("node:assert/strict"),{spawnSync}=require("node:child_process");
const A=require("../js/app-time.js");
const iso=ts=>new Date(ts).toISOString();
test("clock, day and date follow Berlin/Zagreb time, not the device",()=>{
 const ts=Date.UTC(2026,5,15,22,30);                       // 22:30 UTC in summer = 00:30 next day (UTC+2)
 assert.equal(A.clock(ts),"00:30"); assert.equal(A.dayKeyOf(ts),"2026-06-16"); assert.equal(A.monthKeyOf(ts),"2026-06");
 assert.equal(A.dateTime(ts),"16/06/2026 00:30");
 const w=Date.UTC(2026,11,7,6,5);                          // winter = UTC+1
 assert.equal(A.clock(w),"07:05"); assert.equal(A.dateTime(w),"07/12/2026 07:05");
 assert.equal(A.parts(Date.UTC(2026,11,6,23,0)).weekday,1,"Monday 7 Dec 2026 starts 23:00 UTC the evening before");
});
test("local wall time converts back to the right moment, also around the clock changes",()=>{
 assert.equal(iso(A.toTimestamp(2026,12,7,7,0)),"2026-12-07T06:00:00.000Z");
 assert.equal(iso(A.toTimestamp(2026,7,1,7,0)),"2026-07-01T05:00:00.000Z");
 assert.equal(iso(A.toTimestamp(2026,3,29,1,30)),"2026-03-29T00:30:00.000Z");   // before the jump
 assert.equal(iso(A.toTimestamp(2026,3,29,3,30)),"2026-03-29T01:30:00.000Z");   // after the jump
 assert.equal(A.clock(A.toTimestamp(2026,3,29,2,30)),"03:30","a time that does not exist lands after the jump");
 assert.equal(iso(A.toTimestamp(2026,10,25,2,30)),"2026-10-25T00:30:00.000Z","a repeated time returns the first one");
 assert.equal(iso(A.toTimestamp(2026,10,25,3,30)),"2026-10-25T02:30:00.000Z");
});
test("days are 24 hours, except the two clock-change days",()=>{
 const len=(y,m,d)=>{const s=A.today(A.toTimestamp(y,m,d,12));return A.startOfDay(A.addDays(s,1))-A.startOfDay(s);};
 assert.equal(len(2026,12,7)/3600000,24); assert.equal(len(2026,3,29)/3600000,23); assert.equal(len(2026,10,25)/3600000,25);
 assert.equal(iso(A.startOfDay({year:2026,month:10,day:25})),"2026-10-24T22:00:00.000Z");
});
test("civil date helpers",()=>{
 assert.deepEqual(A.addDays({year:2026,month:12,day:31},1),{year:2027,month:1,day:1});
 assert.deepEqual(A.addDays({year:2026,month:3,day:1},-1),{year:2026,month:2,day:28});
 assert.equal(A.dayKey({year:2026,month:2,day:3}),"2026-02-03");
 assert.deepEqual(A.today(Date.UTC(2026,11,31,23,30)),{year:2027,month:1,day:1});
 assert.throws(()=>A.parts(NaN));
});
test("the same results under other device time zones",()=>{
 if(process.env.APP_TIME_CHILD) return;
 for(const tz of ["UTC","America/Los_Angeles","Pacific/Auckland","Asia/Kolkata","Europe/London"]){
  const r=spawnSync(process.execPath,["--test",__filename],{env:{...process.env,TZ:tz,APP_TIME_CHILD:"1"},encoding:"utf8"});
  assert.equal(r.status,0,"fails with device zone "+tz+"\n"+r.stdout.slice(-600));
 }
});
