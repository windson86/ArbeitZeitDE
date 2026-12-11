import test from 'node:test';
import assert from 'node:assert/strict';
import {updateProjectTeam,runProjectTeamAssignment} from './project-team-assignments.mjs';

const roles={worker:'radnik', other:'radnik', lead:'grupovodja', nextLead:'grupovodja',
    manager:'voditelj', peer:'voditelj', thirdManager:'voditelj', supervisor:'supervizor', moderator:'moderator'};
const people=Object.fromEntries(Object.entries(roles).map(([id,accessRoleId])=>[id,{accessRoleId}]));
const board={manager:'manager',supervisor:'supervisor',warehouseKeeper:'peer',leads:{lead:true},workers:{other:'lead'}};
const edit={board,schedule:{keep:true},assignmentHistory:{former:true}};
const actor={employeeId:'manager',role:'voditelj',web:true};
const args={project:{name:'Synthetic'},edit,people,actor,employeeId:'worker',operation:'assign'};

test('assigned manager can add, regroup and remove workers while preserving settings and history',()=>{
    const first=updateProjectTeam({...args});
    assert.equal(first.board.workers.worker,'');
    assert.equal(first.inactiveEmployees.worker,false);
    const grouped=updateProjectTeam({...args,edit:first,leadId:'lead'});
    assert.equal(grouped.board.workers.worker,'lead');
    const removed=updateProjectTeam({...args,edit:grouped,operation:'remove'});
    assert.equal(removed.board.workers.worker,undefined);
    assert.equal(removed.inactiveEmployees.worker,true);
    assert.deepEqual(removed.assignmentHistory,{former:true,worker:true});
    assert.equal(removed.board.manager,'manager');
    assert.equal(removed.board.supervisor,'supervisor');
    assert.equal(removed.board.warehouseKeeper,'peer');
    assert.deepEqual(removed.schedule,{keep:true});
    assert.deepEqual(board.workers,{other:'lead'});
});
test('manager can add a foreman and removal leaves workers assigned without a group',()=>{
    const assigned=updateProjectTeam({...args,employeeId:'nextLead'});
    assert.equal(assigned.board.leads.nextLead,true);
    const removed=updateProjectTeam({...args,edit:assigned,employeeId:'lead',operation:'remove'});
    assert.equal(removed.board.ungroupedWorkers.other,true);
    assert.equal(removed.board.workers.other,undefined);
    assert.equal(removed.board.leads.nextLead,true);
});
test('guardrails reject a different manager, equal or higher roles, wrong group, archived workers and non-web actor',()=>{
    const expect=(change,code)=>assert.throws(()=>updateProjectTeam({...args,...change}),{code});
    expect({actor:{...actor,employeeId:'peer'}},'permission-denied');
    expect({employeeId:'manager'},'permission-denied');
    expect({employeeId:'peer'},'permission-denied');
    expect({employeeId:'supervisor'},'permission-denied');
    expect({leadId:'nextLead'},'failed-precondition');
    expect({archive:{worker:true}},'permission-denied');
    expect({actor:{...actor,web:false}},'permission-denied');
    expect({project:{status:'closed'}},'permission-denied');
});
test('assigned supervisor can add two managers without replacing either; the second can manage workers',()=>{
    const boss={employeeId:'supervisor',role:'supervizor',web:true};
    const assigned=updateProjectTeam({...args,actor:boss,employeeId:'peer'});
    assert.equal(assigned.board.manager,'manager');
    assert.equal(assigned.board.secondManager,'peer');
    assert.throws(()=>updateProjectTeam({...args,actor:boss,edit:assigned,employeeId:'thirdManager'}),{message:'seat-occupied'});
    const manager2={employeeId:'peer',role:'voditelj',web:true};
    const team=updateProjectTeam({...args,actor:manager2,edit:assigned,employeeId:'worker'});
    assert.equal(team.board.workers.worker,'');
    assert.throws(()=>updateProjectTeam({...args,actor:manager2,edit:assigned,employeeId:'manager'}),{code:'permission-denied'});
    const removed=updateProjectTeam({...args,actor:boss,edit:team,employeeId:'manager',operation:'remove'});
    assert.equal(removed.board.manager,'peer');
    assert.equal(removed.board.secondManager,'');
    assert.equal(removed.assignmentHistory.manager,true);
    assert.throws(()=>updateProjectTeam({...args,actor:boss,employeeId:'supervisor',operation:'remove'}),{code:'permission-denied'});
});

test('stored company/project membership is rechecked and persistence only changes the selected project edit',async()=>{
    const root={companyAccess:{managerUid:{companyId:'demo',employeeId:'manager',role:'voditelj'}},
        managedCompanies:{demo:{employees:people,projects:{p:{team:board},other:{team:{manager:'peer'}}},
            edits:{projects:{p:{schedule:{keep:true}}}}}}};
    const get=p=>p.split('/').reduce((value,k)=>value?.[k],root);
    const writes=[];
    const snapshot=value=>({val:()=>structuredClone(value??null)});
    const db={ref(p){return {get:async()=>snapshot(get(p)),transaction:async f=>{
        const next=f(snapshot(get(p)).val()); if(!next)return {committed:false,snapshot:snapshot(null)};
        writes.push(p);root.managedCompanies.demo.edits.projects.p=next;return {committed:true,snapshot:snapshot(next)};
    }}}};
    const call=(fields={})=>runProjectTeamAssignment({db,token:{uid:'managerUid'}, data:{
        companyId:'demo',projectId:'p',employeeId:'worker',operation:'assign',...fields}});
    await assert.rejects(call({companyId:'foreign'}),{code:'permission-denied'});
    await assert.rejects(call({projectId:'other'}),{code:'permission-denied'});
    await assert.rejects(call({employeeId:'__proto__'}),{code:'invalid-argument'});
    assert.deepEqual(writes,[]);
    const saved=await call();
    assert.equal(saved.active,true);
    assert.equal(saved.board.workers.worker,'');
    assert.deepEqual(writes,['managedCompanies/demo/edits/projects/p']);
    assert.deepEqual(get(writes[0]).schedule,{keep:true});
});
