import test from 'node:test';
import assert from 'node:assert/strict';
import {saveWorkerOccupation} from './worker-occupation.mjs';
function fixture(){
    const root={companyPlatformAdmins:{platform:true},companyAccess:{
        boss:{companyId:'demo',employeeId:'sup',role:'supervizor'},
        manager:{companyId:'demo',employeeId:'lead',role:'voditelj'},
        foreign:{companyId:'other',role:'direktor'}
    },managedCompanies:{demo:{employees:{
        sup:{accessRoleId:'supervizor'},lead:{accessRoleId:'voditelj'},w:{accessRoleId:'radnik',position:'Old'},
        archived:{accessRoleId:'radnik'}
    },employeeArchive:{archived:true}}}};
    const writes=[];
    const get=path=>path.split('/').reduce((value,k)=>value?.[k],root);
    const db={ref(path){return {get:async()=>({val:()=>get(path)??null}),set:async value=>writes.push([path,value])};}};
    const act=(uid,overrides={})=>saveWorkerOccupation({db,token:{uid},data:{companyId:'demo',employeeId:'w',
        position:'  Electrical   installer  ',...overrides}});
    return {act,writes,root};
}
test('supervisor writes just the description; clearing old title stores an empty override',async()=>{
    const f=fixture();
    assert.deepEqual(await f.act('boss'),{position:'Electrical installer'});
    assert.deepEqual(await f.act('boss',{position:''}),{position:''});
    assert.deepEqual(f.writes,[['managedCompanies/demo/edits/employees/w/profile/position','Electrical installer'],
        ['managedCompanies/demo/edits/employees/w/profile/position','']]);
    assert.deepEqual(f.root.managedCompanies.demo.employees.w,{accessRoleId:'radnik',position:'Old'});
});
test('wrong company, manager, archived and non-worker targets cannot be edited',async()=>{
    const f=fixture();
    for(const [uid,args] of [['foreign',{}],['manager',{}],['boss',{employeeId:'archived'}],['boss',{employeeId:'lead'}]]) {
        await assert.rejects(f.act(uid,args),{code:'permission-denied'});
    }
    await assert.rejects(f.act('boss',{position:'x'.repeat(81)}),{code:'invalid-argument'});
    await assert.rejects(f.act('boss',{position:'first\nsecond'}),{code:'invalid-argument'});
    assert.deepEqual(f.writes,[]);
    assert.deepEqual(await f.act('platform',{position:'Monter'}),{position:'Monter'});
});
