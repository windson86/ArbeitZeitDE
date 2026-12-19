const test=require("node:test");
const assert=require("node:assert/strict");
const {canSwitch}=require("../js/view-switch.js");
test("only the site manager (voditelj) and the programmer account may switch views",()=>{
 assert.equal(canSwitch("voditelj",true),true);
 assert.equal(canSwitch("programer",false),true);
 assert.equal(canSwitch("programer",true),true);
 for(const role of ["radnik","grupovodja","supervizor","moderator","direktor","admin"]){
  assert.equal(canSwitch(role,true),false,role+" has one fixed view");
  assert.equal(canSwitch(role,false),false);
 }
});
test("a site manager whose login is not linked to an employee has no mobile data to switch to",()=>{
 assert.equal(canSwitch("voditelj",false),false);
 assert.equal(canSwitch("voditelj",undefined),false);
 assert.equal(canSwitch(null,true),false);
 assert.equal(canSwitch(undefined,true),false);
});
