import { ApprovalError, getActor } from './time-approvals.mjs';
import { roles } from './employee-credentials.mjs';

const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) &&
    !['__proto__','constructor','prototype'].includes(value);
const own = (map, key) => map && Object.hasOwn(map,key) ? map[key] : undefined;
const mapOf = map => Object.fromEntries(Object.entries(map || {}).filter(([id]) => validId(id)));
const allowedRoles = ['voditelj','supervizor','moderator','direktor','admin','programer'];
const targets = {radnik: 'workers', grupovodja: 'leads', voditelj: 'manager', supervizor: 'supervisor'};
function check(ok, code='permission-denied', message=code) {
    if (!ok) throw new ApprovalError(code,message);
}
export function updateProjectTeam({project, edit={}, people, archive, actor, employeeId, operation, leadId=''}) {
    check(project && (edit.projectActive ?? ((edit.details?.active ?? project.active)!==false &&
        !['inactive','closed','completed','archived'].includes(edit.details?.status ?? project.status))));
    check(actor.web && allowedRoles.includes(actor.role));
    const roleOf = id => own(people,id)?.accessRoleId;
    const active = id => own(edit.inactiveEmployees,id) !== true &&
        (own(edit.inactiveEmployees,id) === false || own(project.assignments,id)?.active !== false);
    const eligible = (id, role) => Boolean(id && roleOf(id)===role && active(id) && own(archive,id)!==true);
    const saved = edit.board || project.demoBoard || project.team;
    const baseIds = [...new Set([...Object.keys(project.assignments || {}), ...Object.keys(edit.inactiveEmployees || {})])]
        .filter(id => validId(id) && active(id));
    const board = {
        supervisor:saved?.supervisor || '',
        manager:saved?.manager || '',
        secondManager:saved?.secondManager || '',
        warehouseKeeper:saved?.warehouseKeeper || (!saved ? project.warehouseKeeperEmployeeId || '' : ''),
        leads:mapOf(saved?.leads), workers:mapOf(saved?.workers), ungroupedWorkers:mapOf(saved?.ungroupedWorkers)
    };
    if (!saved) {
        board.supervisor = baseIds.find(id=>eligible(id,'supervizor')) || '';
        [board.manager='',board.secondManager=''] = baseIds.filter(id=>eligible(id,'voditelj')).slice(0,2);
        for (const id of baseIds) {
            if (eligible(id,'grupovodja')) board.leads[id]=true;
            else if (eligible(id,'radnik')) {
                const lead=own(people,id)?.foremanEmployeeId;
                if (eligible(lead,'grupovodja')) {
                    board.leads[lead]=true;
                    board.workers[id]=lead;
                } else board.workers[id]='';
            } else if (![board.manager,board.secondManager,board.supervisor,board.warehouseKeeper].includes(id)) board.ungroupedWorkers[id]=true;
        }
    }
    check(actor.role!=='voditelj' || ([board.manager,board.secondManager].includes(actor.employeeId) && eligible(actor.employeeId,'voditelj')));
    check(actor.role!=='supervizor' || (board.supervisor===actor.employeeId && eligible(actor.employeeId,'supervizor')));
    const role=roleOf(employeeId), slot=own(targets,role);
    check(slot && employeeId!==actor.employeeId && roles.indexOf(role)<roles.indexOf(actor.role) &&
        own(archive,employeeId)!==true);
    const isMember = [board.manager,board.secondManager,board.supervisor,board.warehouseKeeper].includes(employeeId) ||
        [board.leads,board.workers,board.ungroupedWorkers].some(map=>Object.hasOwn(map,employeeId));
    check(operation==='assign' || operation==='remove','invalid-argument');
    check(!leadId || (operation==='assign' && role==='radnik' && own(board.leads,leadId)===true &&
        eligible(leadId,'grupovodja')),'failed-precondition','group-not-ready');
    // Keep an independent warehouse assignment intact. This editor is for project team roles.
    check(board.warehouseKeeper!==employeeId || operation!=='remove','failed-precondition','warehouse-assignment');
    if (operation==='remove') check(isMember && active(employeeId),'failed-precondition','assignment-not-found');
    const assignmentSlot = slot === 'manager' ?
        (['manager','secondManager'].find(key=>board[key]===employeeId) ||
            ['manager','secondManager'].find(key=>!eligible(board[key],role))) : slot;
    if (slot==='manager') check(assignmentSlot, 'failed-precondition','seat-occupied');
    if (slot==='manager' && operation==='remove') check(board[assignmentSlot]===employeeId,'failed-precondition','assignment-not-found');
    if (slot==='supervisor') {
        if (operation==='assign') check(!board[slot] || board[slot]===employeeId || !eligible(board[slot],role),
            'failed-precondition','seat-occupied');
        else check(board[slot]===employeeId,'failed-precondition','assignment-not-found');
    }
    // Preserve all unrelated slots, settings and history. Only the selected person's assignment can change.
    if (operation==='remove') {
        if (board.manager===employeeId) { board.manager=board.secondManager; board.secondManager=''; }
        else if (board.secondManager===employeeId) board.secondManager='';
        if (board.supervisor===employeeId) board.supervisor='';
        delete board.workers[employeeId];
        delete board.ungroupedWorkers[employeeId];
        if (Object.hasOwn(board.leads,employeeId)) {
            delete board.leads[employeeId];
            for (const [worker,lead] of Object.entries(board.workers)) if (lead===employeeId) {
                delete board.workers[worker];
                board.ungroupedWorkers[worker]=true;
            }
        }
    } else {
        delete board.ungroupedWorkers[employeeId];
        if (slot==='leads') board.leads[employeeId]=true;
        else if (slot==='workers') board.workers[employeeId]=leadId;
        else board[assignmentSlot]=employeeId;
    }
    return {...edit,board,inactiveEmployees:{...(edit.inactiveEmployees || {}),[employeeId]:operation==='remove'},
        assignmentHistory:{...(edit.assignmentHistory || {}),[employeeId]:true}};
}

export async function runProjectTeamAssignment({db,token,data}) {
    const {companyId,projectId,employeeId,operation,leadId=''}=data || {};
    check([companyId,projectId,employeeId].every(validId) && (leadId==='' || validId(leadId)),'invalid-argument');
    const read=async path=>(await db.ref(path).get()).val();
    const actor=await getActor(read,token,companyId);
    check(actor.web && allowedRoles.includes(actor.role));
    const root='managedCompanies/'+companyId;
    const [project,employees,edits,archive,policy]=await Promise.all([
        read(root+'/projects/'+projectId),read(root+'/employees'),read(root+'/edits/employees'),
        read(root+'/employeeArchive'),read(root+'/accessPolicy/'+actor.role)
    ]);
    check(employees && policy?.web!==false);
    const people=Object.fromEntries(Object.entries(employees).filter(([id])=>validId(id)).map(([id,person])=>
        [id,{accessRoleId:own(edits,id)?.accessRoleId || person.accessRoleId,foremanEmployeeId:person.foremanEmployeeId}]));
    const ref=db.ref(root+'/edits/projects/'+projectId);
    const initial=(await ref.get()).val() || {};
    const plan=edit=>updateProjectTeam({project,edit,people,archive,actor,employeeId,operation,leadId});
    plan(initial);
    const result=await ref.transaction(edit=>{
        try { return plan(edit || {}); } catch { return edit === null ? null : undefined; }
    },undefined,false);
    check(result.committed,'failed-precondition','assignment-changed');
    const saved=result.snapshot.val();
    check(saved?.board && saved.inactiveEmployees?.[employeeId]===(operation==='remove'),
        'failed-precondition','assignment-changed');
    return {board:saved.board,active:saved.inactiveEmployees[employeeId]===false};
}
