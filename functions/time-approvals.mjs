import { createHash, randomUUID } from 'node:crypto';
import { roles } from './employee-credentials.mjs';
import { scheduledDay } from './project-schedule.mjs';

export class ApprovalError extends Error {
    constructor(code, detail = code) { super(detail); this.code = code; }
}
const check = (condition, code = 'permission-denied', detail = code) => {
    if (!condition) throw new ApprovalError(code, detail);
};
const bad = 'invalid-argument';
const stale = 'failed-precondition';
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) &&
    !['__proto__', 'prototype', 'constructor'].includes(value);
const own = (map, key) => map && Object.hasOwn(map, key) ? map[key] : undefined;
const entries = obj => Object.entries(obj || {});
const level = role => roles.indexOf(role);
const higher = role => level(role) > level('voditelj');
const dayMs = 86400000;
const minuteMs = 60000;
const orderOf = { ENDE_PAUSE:0, REISE_STOP:1, STOP:2, START:3, PAUSE:4, REISE_START:5 };
const eventTypes = new Set(['START', 'STOP', 'PAUSE', 'ENDE_PAUSE', 'REISE_START', 'REISE_STOP']);
const typesForCorrection = new Set(['START', 'STOP']);
const sources = ['events', 'mobileEvents'];
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const pad = n => String(n).padStart(2, '0');
const hm = value => /^\d{2}:\d{2}$/.test(value ?? '') && +value.slice(0,2) < 24 && +value.slice(3) < 60;
const minutesOf = value => +value.slice(0,2) * 60 + +value.slice(3);
const timeOf = minutes => pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
function isoDate(day) {
    if (typeof day !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(day)) return null;
    const time = Date.parse(day + 'T00:00:00Z');
    return Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === day ? time : null;
}
function daysOfWeek(day) {
    const start = isoDate(day);
    check(start != null && new Date(start).getUTCDay() === 1, bad);
    return Array.from({ length: 7 }, (_, index) => new Date(start + dayMs * index).toISOString().slice(0,10));
}
const noteText = (value, required) => {
    const note = typeof value === 'string' ? value.trim() : '';
    check(note.length <= 500 && (!required || note.length > 0), bad);
    return note;
};
const activeEmployee = (employees, archive, employeeId) =>
    id(employeeId) && own(archive, employeeId) !== true ? own(employees, employeeId) : undefined;

export async function getActor(read, token, companyId) {
    const uid = token?.uid;
    check(id(uid), 'unauthenticated');
    const [platform, web, mobile, state] = await Promise.all([
        read('companyPlatformAdmins/' + uid), read('companyAccess/' + uid),
        read('mobileAccess/' + uid), read('employeeCredentials/' + uid)
    ]);
    if (state) check(state.pending === false && !state.lock && Number.isFinite(state.minAuthTime) &&
        token.auth_time >= state.minAuthTime && token.email === state.alias &&
        token.firebase?.sign_in_provider === 'password');
    if (platform === true && !state) return { uid, role: 'programer', employeeId: null, web: true };
    // Never use a mobile fallback to bypass a disabled or cross-company web membership.
    const membership = web || mobile;
    check(membership?.companyId === companyId);
    if (!id(membership.employeeId)) {
        // Older company administrators may have a web membership without a personal employee row.
        check(web && !state && web.credentialManaged !== true &&
            ['moderator','direktor','admin'].includes(web.role));
        return { uid, role: web.role, employeeId: null, web: true };
    }
    const employeeId = membership.employeeId;
    const root = 'managedCompanies/' + companyId;
    const [profile, edit, archived, owner] = await Promise.all([
        read(root + '/employees/' + employeeId), read(root + '/edits/employees/' + employeeId),
        read(root + '/employeeArchive/' + employeeId), read('employeeCredentialOwners/' + companyId + '/' + employeeId)
    ]);
    check(profile && archived !== true);
    const role = edit?.accessRoleId || profile.accessRoleId;
    check(level(role) >= level('grupovodja') && role !== 'programer');
    const email = String(edit?.profile?.email || profile.email || '').trim().toLowerCase();
    const google = edit?.profile?.googleLogin ?? profile.googleLogin;
    if (state) check(owner?.uid === uid && state.companyId === companyId &&
        state.employeeId === employeeId && state.email === email && google === false);
    if (web) check(role === web.role && (!web.credentialManaged || state));
    else {
        const key = Buffer.from(email, 'utf8').toString('hex');
        check(email.includes('@') && email.length <= 254 && key === mobile.emailKey);
        const invite = await read('mobileInvites/' + key);
        check(invite?.email === email && invite.companyId === companyId && invite.employeeId === employeeId);
        if (!state) check(!owner && token.email_verified === true && token.email === email &&
            (google === true ? token.firebase?.sign_in_provider === 'google.com' :
                google === false ? token.firebase?.sign_in_provider === 'password' :
                    ['google.com', 'password'].includes(token.firebase?.sign_in_provider)));
    }
    return { uid, employeeId, role, web: Boolean(web) };
}

function teamOf(project, patch, employees, archive) {
    const eligible = (employeeId, role) => activeEmployee(employees, archive, employeeId)?.accessRoleId === role &&
        (own(patch?.inactiveEmployees, employeeId) === false ||
            (own(patch?.inactiveEmployees, employeeId) !== true && own(project.assignments, employeeId)?.active !== false));
    const board = patch?.board || project.demoBoard || project.team;
    const currentAssignments = entries(project.assignments).filter(([, value]) => value?.active !== false).map(([key]) => key);
    const managers = [...new Set(board ? [board.manager,board.secondManager] : currentAssignments)]
        .filter(key=>eligible(key,'voditelj')).slice(0,2);
    // Keep old single-manager approval fingerprints valid when adding an alternate.
    const manager = managers[0] || null;
    const supervisor = board ? board.supervisor : currentAssignments.find(key => eligible(key,'supervizor'));
    const leadIds = (board ? Object.keys(board.leads || {}) : currentAssignments).filter(key => eligible(key,'grupovodja')).sort();
    const groups = leadIds.map(key => ({ id:key, members:[key] }));
    const byId = new Map(groups.map(group => [group.id,group]));
    for (const [workerId, account] of entries(employees)) {
        if (!activeEmployee(employees,archive,workerId) || !eligible(workerId,account.accessRoleId)) continue;
        const leadId = board ? own(board.workers, workerId) :
            currentAssignments.includes(workerId) ? account.foremanEmployeeId : null;
        byId.get(leadId)?.members.push(workerId);
    }
    for (const group of groups) group.members.sort();
    const correctionMembers = new Set([
        ...groups.flatMap(group=>group.members),
        ...Object.keys(board?.workers || {}), ...Object.keys(board?.ungroupedWorkers || {}),
        ...currentAssignments
    ].filter(workerId=>own(employees,workerId) && eligible(workerId,own(employees,workerId).accessRoleId)));
    return { correctionMembers, manager, managers,
        supervisor: eligible(supervisor,'supervizor') ? supervisor : null, groups };
}
const visibleTo = (actor, team) => actor.role === 'grupovodja' ? team.groups.some(group => group.id === actor.employeeId) :
    actor.role === 'voditelj' ? team.managers.includes(actor.employeeId) :
    actor.role === 'supervizor' ? team.supervisor === actor.employeeId : higher(actor.role);
const canDirectCorrect = (actor, scope, employeeId, employees, archive) => {
    if (!actor.web || !visibleTo(actor,scope)) return false;
    if (['moderator','direktor'].includes(actor.role)) return Boolean(activeEmployee(employees,archive,employeeId));
    return actor.role==='voditelj' && employeeId!==actor.employeeId && scope.correctionMembers.has(employeeId) &&
        ['radnik','grupovodja'].includes(activeEmployee(employees,archive,employeeId)?.accessRoleId);
};
const canRequestWorker = (actor,groupId,employeeId,employees,archive) =>
    actor.role==='grupovodja' && actor.employeeId===groupId && employeeId!==actor.employeeId &&
    activeEmployee(employees,archive,employeeId)?.accessRoleId==='radnik';
const displayName = (profile, fallback) => String(profile?.displayName ||
    [profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || fallback).slice(0,150);

const directId = '@direct';
const canManageDirect = scope => Boolean(scope.manager && !scope.groups.length);
const eventProject = event => event?.projectId || event?.projectKey || event?.projectReference || null;

function dayEvents(raw) {
    const events = [];
    for (const source of sources) for (const [key, event] of entries(raw?.[source])) {
        if (!id(key) || !eventTypes.has(event?.type) ||
            !Number.isSafeInteger(event.timestamp) || event.timestamp <= 0) continue;
        const rawTime = hm(event.time) ? event.time : typeof event.dateTime === 'string' &&
            hm(event.dateTime.slice(-5)) ? event.dateTime.slice(-5) : null;
        events.push({ id: key, source, type: event.type, timestamp: event.timestamp, originalTimestamp: event.timestamp,
            projectId: eventProject(event), time: rawTime, pauseKind: event.pauseKind });
    }
    return events.sort(order);
}
const order = (a,b) => a.timestamp - b.timestamp || orderOf[a.type] - orderOf[b.type] || a.source.localeCompare(b.source) || a.id.localeCompare(b.id);
const eventKey = (day, event) => [day,event.source,event.id].join('/');
function getEffective(rawEvents, accepted, day) {
    return rawEvents.map(event => {
        const override = accepted?.[eventKey(day,event)];
        return override?.originalTimestamp === event.timestamp && override.type === event.type &&
            (override.sourceProjectId ?? null) === event.projectId
            ? { ...event, timestamp:override.timestamp, time:override.time }
            : event;
    }).sort(order);
}
function tracking(events, projectId) {
    let netMs=0, pauseMs=0;
    const matched = new Set();
    for(let i=1;i<events.length;i++){
        const a=events[i-1], b=events[i];
        if(a.projectId!==projectId || b.timestamp<=a.timestamp) continue;
        if(!['START','ENDE_PAUSE','PAUSE','REISE_START'].includes(a.type)) continue;
        matched.add(a); matched.add(b);
        if(a.type==='START' || a.type==='ENDE_PAUSE')netMs+=b.timestamp-a.timestamp;
        if(a.type==='PAUSE') {
            pauseMs+=b.timestamp-a.timestamp;
            if(a.pauseKind==='paidLunch')netMs+=b.timestamp-a.timestamp;
        }
    }
    for (const event of events) if (event.projectId===projectId) matched.add(event);
    const last=events.at(-1);
    const open=last?.projectId===projectId && ['START','ENDE_PAUSE','PAUSE','REISE_START'].includes(last.type);
    return { netMs, pauseMs, matched, open };
}
function correctionEvents(byDay,projectId) {
    return byDay ? [...byDay].flatMap(([day,data])=>[...data.matched].filter(event =>
        (event.projectId===projectId || event.type==='STOP') && typesForCorrection.has(event.type))
        .map(event=>({day,id:event.id,source:event.source,type:event.type,time:event.time,timestamp:event.timestamp,
            originalTimestamp:event.originalTimestamp,projectId:event.projectId}))) : [];
}
function materialize({ scope, schedules, state, days, projectId, projectSchedule, actor, policy, allowedProjectIds, archive }) {
    const acceptedByEmployee = new Map();
    for (const value of Object.values(state.corrections || {})) {
        if (value.status !== 'approved') continue;
        const accepted = acceptedByEmployee.get(value.employeeId) || {};
        accepted[eventKey(value.day, {source:value.source,id:value.eventId})] = {
            originalTimestamp:value.originalTimestamp,timestamp:value.toTimestamp,time:value.toTime,
            type:value.type,sourceProjectId:value.sourceProjectId
        };
        acceptedByEmployee.set(value.employeeId,accepted);
    }
    const byWorker = new Map();
    for (const [employeeId, rawByDay] of schedules) {
        const byDay = new Map();
        for (const day of days) {
            const events = getEffective(rawByDay.get(day) || [], acceptedByEmployee.get(employeeId), day);
            const summary = tracking(events, projectId);
            const planned=scheduledDay(projectSchedule,day);
            const projectCount=new Set(events.filter(e=>e.type==='START' && e.projectId).map(e=>e.projectId)).size;
            if(planned && projectCount===1 && summary.netMs>0 && !summary.open) summary.netMs=planned.minutes*minuteMs;
            const allocation=own(state.hourAllocations,employeeId+'_'+day);
            if(Number.isSafeInteger(allocation?.approvedMinutes)) summary.netMs=allocation.approvedMinutes*minuteMs;
            if (summary.matched.size) byDay.set(day,{ ...summary, events });
        }
        if (byDay.size) byWorker.set(employeeId,byDay);
    }
    const groups = canManageDirect(scope) && byWorker.size
        ? [{id:directId, direct:true, members:[...byWorker.keys()].sort()}] : scope.groups;
    const grouped = new Set(groups.flatMap(group => group.members));
    const ungroupedCount = [...byWorker.keys()].filter(key => !grouped.has(key)).length;
    const groupStates = groups.map(group => {
        const workers = group.members.map(workerId => {
            const byDay=byWorker.get(workerId);
            return {
                id:workerId,
                name:displayName(own(allowedProjectIds, workerId), workerId),
                canRequestCorrection:canRequestWorker(actor,group.id,workerId,allowedProjectIds,archive),
                events:correctionEvents(byDay,projectId),
                days: byDay ? [...byDay].map(([day, value])=>({day, netMs:value.netMs, pauseMs:value.pauseMs, open:value.open})) : []
            };
        });
        // Include neighboring raw event boundaries too; edits affecting interval endpoints invalidate stale approvals.
        const fingerprints = group.members.map(workerId=>[workerId,[...(byWorker.get(workerId) || new Map())]
            .map(([day,v])=>[day,[...v.matched].sort(order).map(e=>[e.id,e.source,e.type,e.timestamp,e.projectId,e.time,
                ...(e.pauseKind === "paidLunch" ? [e.pauseKind] : [])])])]);
        const corrections = Object.values(state.corrections || {})
            .filter(value=>value.groupId===group.id && value.status==='approved').map(value=>value.id).sort();
        const allocations=Object.values(state.hourAllocations || {}).filter(a=>group.members.includes(a.employeeId))
            .map(a=>[a.id,a.status]).sort();
        const fingerprint = digest([...(group.direct ? ['direct',scope.manager,scope.supervisor,fingerprints,corrections] :
            [scope.manager,fingerprints,corrections]),...(allocations.length ? [allocations] : [])]);
        const current = own(state.groups,group.id);
        const status = current?.fingerprint === fingerprint ? current.status :
            current && ['approved','submitted'].includes(current.status) ? 'stale' : current?.status || 'draft';
        const pending = Object.values(state.corrections || {}).some(v=>v.groupId===group.id && v.status==='pending');
        const open = workers.some(worker=>worker.days.some(d=>d.open));
        const hasWork = workers.some(worker=>worker.days.some(d=>d.netMs>0));
        const hasRecords = workers.some(worker=>worker.days.length>0);
        const includesOwnTime = workers.some(worker=>worker.id===actor.employeeId && worker.days.length>0);
        const canSubmit = actor.role==='grupovodja' && actor.employeeId===group.id &&
            scope.manager && hasWork && !pending && !open && !['approved','submitted'].includes(status);
        const canReview = !group.direct && actor.role==='voditelj' && actor.web && scope.managers.includes(actor.employeeId) &&
            status==='submitted' && current?.submittedBy!==actor.uid && !includesOwnTime && policy?.approveHours!==false && !pending && !open;
        const canRequest = workers.some(worker=>worker.canRequestCorrection);
        const directReady = group.direct && hasWork && !pending && !open;
        const manager = actor.role==='voditelj' && actor.web && scope.managers.includes(actor.employeeId);
        const canDirectSubmit = directReady && manager && !['approved','submitted'].includes(status);
        const canDirectApprove = canDirectSubmit && !includesOwnTime && policy?.approveHours!==false;
        const canDirectReview = directReady && higher(actor.role) && status==='submitted' &&
            current?.submittedBy!==actor.uid && !includesOwnTime && policy?.approveHours!==false;
        return { id:group.id,direct:group.direct===true,name:group.direct ? '' : displayName(own(allowedProjectIds,group.id),group.id),
            canDirectSubmit:Boolean(canDirectSubmit),canDirectApprove:Boolean(canDirectApprove),
            canDirectReview:Boolean(canDirectReview),status,workers,fingerprint,
            canEditDirectly:actor.web && ['moderator','direktor'].includes(actor.role),
            pending,open,hasWork,hasRecords,canSubmit:Boolean(canSubmit),canReview:Boolean(canReview),canRequest,
            note:current?.note||'',submittedAt:current?.submittedAt||null,reviewedAt:current?.reviewedAt||null,reviewedByName:current?.reviewedByName||null };
    });
    const finalFingerprint = digest([scope.manager,scope.supervisor,ungroupedCount,groupStates.map(g=>[
        g.id,g.fingerprint,g.status,g.pending])]);
    const currentFinal=state.final;
    const finalStatus = actor.role==='grupovodja' ? null : currentFinal?.fingerprint===finalFingerprint ? 'approved' : currentFinal ? 'stale' : 'draft';
    const relevant = groupStates.filter(g=>g.hasRecords);
    const canFinalize=!canManageDirect(scope) && higher(actor.role) && policy?.approveHours!==false && relevant.length>0 && ungroupedCount===0 &&
        finalStatus!=='approved' && relevant.every(g=>g.status==='approved' && !g.pending && !g.open &&
            state.groups[g.id]?.reviewedBy!==actor.uid && state.groups[g.id]?.submittedBy!==actor.uid &&
            !g.workers.some(w=>w.id===actor.employeeId && w.days.length>0));
    return { groupStates, byWorker, acceptedByEmployee, ungroupedCount, finalFingerprint, finalStatus, canFinalize };
}

export async function runTimeApprovalAction({ db,token,data,now=Date.now,generateId=randomUUID }) {
    const read=async p=>(await db.ref(p).get()).val();
    const {action, companyId, projectId, weekStart} = data || {};
    const validActions=['projects','get','version','report','submit','approve','return','finalize',
        'requestCorrection','saveCorrection','approveCorrection','returnCorrection',
        'directSubmit','directApprove','directAccept','directReturn','listWorkerNotes','addWorkerNote','listWorkerAdvances','addWorkerAdvance',
        'saveProjectHours','approveProjectHours'];
    check(validActions.includes(action) && id(companyId),bad);
    const actor=await getActor(read,token,companyId);
    const root='managedCompanies/'+companyId;
    const [baseEmployees,employeeEdits,archive,policy]=await Promise.all([
        read(root+'/employees'),read(root+'/edits/employees'),read(root+'/employeeArchive'),
        read(root+'/accessPolicy/'+actor.role)
    ]);
    check(baseEmployees && (actor.role==='grupovodja' || policy?.web!==false));
    const employees=Object.fromEntries(entries(baseEmployees).filter(([key])=>id(key)).map(([key,profile])=>{
        const edit=own(employeeEdits,key);
        return [key,{ ...profile,...edit?.profile,accessRoleId:edit?.accessRoleId || profile.accessRoleId }];
    }));
    if(action==='projects'){
        const [projects,patches]=await Promise.all([read(root+'/projects'),read(root+'/edits/projects')]);
        return {projects:entries(projects).filter(([key,project])=>id(key) && project &&
            visibleTo(actor,teamOf(project,own(patches,key),employees,archive))).map(([key,project])=>({
                id:key,name:displayName({displayName:own(patches,key)?.details?.name || project.name},key)
            })).sort((a,b)=>a.name.localeCompare(b.name))};
    }
    if (action==='listWorkerAdvances' || action==='addWorkerAdvance') {
        check(actor.web && ['direktor','moderator'].includes(actor.role));
        const {employeeId,month}=data;
        check(id(employeeId) && typeof month==='string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(month),bad);
        check(activeEmployee(employees,archive,employeeId));
        // Company-wide per employee/month; deliberately outside all client-readable and reporting paths.
        const ref=db.ref('workerMonthlyAdvances/'+companyId+'/'+employeeId+'/'+month);
        function presentAdvances(value) {
            const advances=Object.values(value || {}).map(({amountCents,at,author})=>({amountCents,at,author}))
                .sort((a,b)=>b.at-a.at);
            return {advances,totalCents:advances.reduce((total,row)=>total+row.amountCents,0)};
        }
        if(action==='listWorkerAdvances')return presentAdvances((await ref.get()).val());
        const {amountCents,operationId}=data;
        check(Number.isSafeInteger(amountCents) && amountCents>0 && amountCents<=99999999 &&
            typeof operationId==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(operationId),bad);
        const entryId=operationId.toLowerCase();
        const author=displayName(own(employees,actor.employeeId),actor.role);
        const record={amountCents,at:now(),author,authorUid:actor.uid};
        const saved=await ref.transaction(current=>{
            const existing=own(current,entryId);
            if(existing)return existing.authorUid===actor.uid && existing.amountCents===amountCents ? current : undefined;
            if(Object.keys(current || {}).length>=50)return;
            return {...current,[entryId]:record};
        },undefined,false);
        check(saved.committed,stale,'worker-advance-conflict');
        return presentAdvances(saved.snapshot.val());
    }
    if (action==='listWorkerNotes' || action==='addWorkerNote') {
        check(actor.web && ['direktor','moderator'].includes(actor.role));
        const {employeeId}=data;
        check(id(employeeId),bad);
        check(activeEmployee(employees,archive,employeeId));
        const ref=db.ref('workerPrivateNotes/'+companyId+'/'+employeeId);
        const presentNotes = value => ({canAdd:true,notes:Object.values(value || {}).map(({kind,text,author,at})=>
            ({kind,text,author,at})).sort((a,b)=>b.at-a.at)});
        if(action==='listWorkerNotes') return presentNotes((await ref.get()).val());
        check(['note','praise'].includes(data.kind),bad);
        const text=noteText(data.text,true);
        const entryId=generateId();
        const author=displayName(own(employees,actor.employeeId),actor.role);
        const record={kind:data.kind,text,at:now(),author,authorUid:actor.uid};
        const saved=await ref.transaction(current=>{
            if(Object.keys(current || {}).length>=50 || own(current,entryId))return;
            return {...current,[entryId]:record};
        },undefined,false);
        check(saved.committed,stale,'worker-notes-limit');
        return presentNotes(saved.snapshot.val());
    }
    check(id(projectId),bad);
    const [project,patch]=await Promise.all([read(root+'/projects/'+projectId),read(root+'/edits/projects/'+projectId)]);
    check(project);
    const scope=teamOf(project,patch,employees,archive);
    const days=daysOfWeek(weekStart);
    const stateRef=db.ref('projectTimeApprovalState/'+companyId+'/'+projectId+'/'+weekStart);
    const before=(await stateRef.get()).val() || {};
    if(action==='version'){
        check(actor.web && actor.role==='voditelj' && visibleTo(actor,scope));
        return {approvalVersion:before.version||0};
    }
    if(action==='report'){
        check(actor.web && (actor.role==='programer' || (actor.role!=='grupovodja' && policy?.printReports!==false)));
        // Verify effective overrides still bind the immutable original. Never return free-text notes here.
        const overrides=await Promise.all(Object.values(before.corrections || {}).filter(v=>v.status==='approved').map(async v=>{
            const raw=await read(root+'/worktime/'+v.employeeId+'/'+v.day.slice(0,7)+'/'+v.day+'/'+v.source+'/'+v.eventId);
            return raw?.timestamp===v.originalTimestamp && raw.type===v.type && eventProject(raw)===(v.sourceProjectId??null)
                ? {employeeId:v.employeeId,day:v.day,eventId:v.eventId,
                source:v.source,originalTimestamp:v.originalTimestamp,timestamp:v.toTimestamp,time:v.toTime} : null;
        }));
        const directEditEmployeeIds=actor.role==='voditelj' ? [...scope.correctionMembers]
            .filter(employeeId=>canDirectCorrect(actor,scope,employeeId,employees,archive)) : null;
        const hourAllocations=Object.values(before.hourAllocations || {}).map(a=>
            actor.web && (actor.role==='programer' || canDirectCorrect(actor,scope,a.employeeId,employees,archive)) ? a :
                {employeeId:a.employeeId,day:a.day,approvedMinutes:a.approvedMinutes});
        return {overrides:overrides.filter(Boolean),...(before.hourAllocations ? {hourAllocations} : {}),
            canEditDirectly:actor.web && visibleTo(actor,scope) &&
            (['moderator','direktor'].includes(actor.role) || Boolean(directEditEmployeeIds?.length)),
            ...(directEditEmployeeIds ? {directEditEmployeeIds} : {})};
    }
    check(visibleTo(actor,scope));
    const visibleIds=new Set(actor.role==='grupovodja' ? [actor.employeeId] :
        canManageDirect(scope) ? [directId] : scope.groups.map(g=>g.id));
    const ids=actor.role==='grupovodja' ? scope.groups.find(g=>g.id===actor.employeeId).members : Object.keys(employees);
    const schedules=new Map();
    const months=[...new Set(days.map(day=>day.slice(0,7)))];
    for(let i=0;i<ids.length;i+=16){
        await Promise.all(ids.slice(i,i+16).map(async employeeId=>{
            const portions=await Promise.all(months.map(month=>read(root+'/worktime/'+employeeId+'/'+month)));
            schedules.set(employeeId,new Map(days.map(day=>[day,dayEvents(own(portions[months.indexOf(day.slice(0,7))],day))])));
        }));
    }
    const compute=state=>materialize({scope,schedules,state,days,projectId,projectSchedule:patch?.schedule ?? project.schedule,
        actor,policy,allowedProjectIds:employees,archive});
    const [managerWeb,supervisorWeb,moderatorWeb,managerApproval]=await Promise.all([
        ...['voditelj','supervizor','moderator'].map(role=>read(root+'/accessPolicy/'+role+'/web')),
        read(root+'/accessPolicy/voditelj/approveHours')
    ]);
    const hasModerator=moderatorWeb!==false && Object.keys(employees).some(workerId=>
        activeEmployee(employees,archive,workerId)?.accessRoleId==='moderator');
    const reviewer=scope.managers.length && managerWeb!==false && managerApproval!==false ? {role:'voditelj',employeeIds:scope.managers} :
        scope.supervisor && supervisorWeb!==false ? {role:'supervizor',employeeId:scope.supervisor} :
        {role:hasModerator ? 'moderator' : 'direktor'};
    const canReviewCorrection=(v,live)=>v.status==='pending' && v.requestedBy!==actor.uid && v.employeeId!==actor.employeeId && actor.web &&
        visibleIds.has(v.groupId) && live.groupStates.find(g=>g.id===v.groupId)?.workers.some(w=>w.id===v.employeeId) &&
        (v.requestedRole==='grupovodja'
            ? actor.role===reviewer.role && (!reviewer.employeeId || actor.employeeId===reviewer.employeeId) && (!reviewer.employeeIds || reviewer.employeeIds.includes(actor.employeeId))
            : higher(actor.role) && policy?.approveHours!==false);
    const present=(state, live=compute(state))=>{
        const groups=live.groupStates.filter(g=>visibleIds.has(g.id));
        const lateArrivals=[];
        const visibleWorkers=new Set(groups.flatMap(g=>g.workers.map(w=>w.id)));
        const approvedLateness=Object.values(state.hourAllocations || {}).filter(a=>
            visibleWorkers.has(a.employeeId) && days.includes(a.day) && Number.isFinite(a.approvedAt))
            .map(a=>({employeeId:a.employeeId,day:a.day,offset:a.offset,actualStart:a.actualStart,
                scheduledStart:a.scheduledStart,approvedAt:a.approvedAt,
                approvedByName:a.approvedByName || Object.values(a.history || {}).find(h=>h.action==='approveProjectHours')?.requestedByName || ''}));
        for(const [employeeId,byDay] of live.byWorker){
            if(!visibleWorkers.has(employeeId)) continue;
            for(const [day,value] of byDay){
                const start=schedules.get(employeeId)?.get(day)?.find(e=>e.type==='START' && e.projectId===projectId);
                const planned=scheduledDay(patch?.schedule ?? project.schedule,day);
                if(!start || !hm(start.time) || !planned) continue;
                const offset=minutesOf(start.time)-minutesOf(planned.start);
                const allocation=own(state.hourAllocations,employeeId+'_'+day);
                if(offset<15 || allocation?.approvedAt && allocation.actualStart===start.time && allocation.scheduledStart===planned.start) continue;
                lateArrivals.push({employeeId,day,actualStart:start.time,scheduledStart:planned.start,offset,
                    minutes:Math.round(value.netMs/minuteMs),allocationId:allocation?.id || null,
                    canApprove:actor.web && higher(actor.role) && actor.employeeId!==employeeId &&
                        (actor.role==='programer' || canDirectCorrect(actor,scope,employeeId,employees,archive))});
            }
        }
        const corrections=Object.values(state.corrections||{}).filter(v=>
            (visibleIds.has(v.groupId) || v.groupId==='@ungrouped' && ['direktor','moderator','voditelj'].includes(actor.role)) &&
            (v.requestedRole!=='grupovodja' || v.status!=='pending' || v.requestedBy===actor.uid || canReviewCorrection(v,live)));
        const editableWorkers=[...live.byWorker].filter(([employeeId])=>canDirectCorrect(actor,scope,employeeId,employees,archive))
            .map(([employeeId,byDay])=>({id:employeeId,groupId:live.groupStates.find(g=>g.workers.some(w=>w.id===employeeId))?.id || '@ungrouped',
                events:correctionEvents(byDay,projectId)}));
        const revision=digest([state.version||0,groups.map(g=>[g.id,g.fingerprint]),live.finalStatus,editableWorkers,
            reviewer.role,reviewer.employeeIds || reviewer.employeeId || null]);
        return {revision,editableWorkers,lateArrivals,approvedLateness,approvalVersion:state.version||0,
            ...(actor.role==='grupovodja' ? {correctionReviewerRole:reviewer.role} : {}),
            groups:groups.map(({fingerprint,...group})=>({...group,revision})),
            corrections:corrections.sort((a,b)=>b.requestedAt-a.requestedAt).map(({requestedBy,reviewedBy,...v})=>({
                ...v,canReview:canReviewCorrection({...v,requestedBy},live)
            })),
            ungroupedCount:actor.role==='grupovodja'?0:live.ungroupedCount,
            finalStatus:live.finalStatus,canFinalize:live.canFinalize,
            finalAt:actor.role==='grupovodja' ? null : state.final?.at || null
        };
    };
    const live=compute(before);
    const initial=present(before,live);
    if(action==='get')return initial;
    if(action==='saveProjectHours' || action==='approveProjectHours'){
        const {employeeId,day,minutes,allocationId}=data;
        check(actor.web && (actor.role==='programer' || canDirectCorrect(actor,scope,employeeId,employees,archive)));
        check(id(employeeId) && days.includes(day) && live.byWorker.get(employeeId)?.get(day)?.netMs>0,bad);
        check(Number.isSafeInteger(minutes) && minutes>=0 && minutes<=1440,bad);
        const dayData=live.byWorker.get(employeeId).get(day);
        const start=dayData.events.find(e=>e.type==='START' && e.projectId===projectId);
        const scheduled=scheduledDay(patch?.schedule ?? project.schedule,day)?.start;
        check(start,bad,'missing-start');
        const rawStart=await read(root+'/worktime/'+employeeId+'/'+day.slice(0,7)+'/'+day+'/'+start.source+'/'+start.id);
        const actual=hm(rawStart?.time)?rawStart.time:
            typeof rawStart?.dateTime==='string' && hm(rawStart.dateTime.slice(-5))?rawStart.dateTime.slice(-5):null;
        const offset=actual && hm(scheduled)?minutesOf(actual)-minutesOf(scheduled):null;
        const key=employeeId+'_'+day;
        const stamp=now(), entryId=generateId();
        const reason=noteText(data.reason,true);
        const result=await stateRef.transaction(current=>{
            const state=current || {};
            const value=own(state.hourAllocations,key) || {};
            const history=value.history || {};
            if(action==='approveProjectHours'){
                const validApproval=value.approvedAt && value.actualStart===actual && value.scheduledStart===scheduled;
                if(offset===null || offset<15 || !higher(actor.role) || actor.employeeId===employeeId || validApproval ||
                    (value.id && value.id!==allocationId)) return;
                const updated={...value,id:value.id || entryId,employeeId,day,minutes,
                    offset,actualStart:actual,scheduledStart:scheduled,status:'approved',approvedMinutes:minutes,
                    approvedBy:actor.uid,approvedAt:stamp,approvedByName:displayName(own(employees,actor.employeeId),actor.role),
                    history:{...history,[entryId]:{action,at:stamp,by:actor.uid,
                        requestedByName:displayName(own(employees,actor.employeeId),actor.role),reason,
                        minutes,previousMinutes:value.minutes??null,...(allocationId?{allocationId}:{})}}};
                return {...state,version:(state.version||0)+1,hourAllocations:{...state.hourAllocations,[key]:updated}};
            }
            const alreadyApproved=value.approvedAt && value.actualStart===actual && value.scheduledStart===scheduled;
            const status=offset!==null && offset>=15 && !alreadyApproved?'pending':'approved';
            const record={id:entryId,employeeId,day,minutes,offset,actualStart:actual,scheduledStart:hm(scheduled)?scheduled:null,
                status,approvedMinutes:minutes,
                ...(alreadyApproved?{approvedAt:value.approvedAt,approvedBy:value.approvedBy,approvedByName:value.approvedByName || ''}:{}),
                requestedBy:actor.uid,requestedByName:displayName(own(employees,actor.employeeId),actor.role),
                requestedAt:stamp,reason};
            const updated={...record,history:{...history,[entryId]:{...record,at:stamp,previousMinutes:value.minutes??null}}};
            return {...state,version:(state.version||0)+1,hourAllocations:{...state.hourAllocations,[key]:updated}};
        },undefined,false);
        check(result.committed,stale,'allocation-conflict');
        return {allocation:result.snapshot.val().hourAllocations[key]};
    }
    check(data.revision===initial.revision,stale,'stale-revision');
    const group=live.groupStates.find(g=>g.id===data.groupId);
    let groupId=group?.id;
    const prior=own(before.groups,groupId);
    const ver=before.version||0;
    const stamp=now();
    const auditId=generateId();
    const next=structuredClone(before);
    next.version=ver+1;
    next.groups??={}; next.corrections??={}; next.audit??={};
    const actorName=displayName(own(employees,actor.employeeId),actor.role);
    const audit={action,at:stamp,actorUid:actor.uid,role:actor.role,actorName};
    if(['directSubmit','directApprove','directAccept','directReturn'].includes(action)){
        check(group?.direct && canManageDirect(scope));
        const send=action==='directSubmit', immediate=action==='directApprove', returned=action==='directReturn';
        const managerAction=send || immediate;
        check(managerAction ? actor.role==='voditelj' && actor.web && scope.managers.includes(actor.employeeId) :
            higher(actor.role) && prior?.submittedBy!==actor.uid);
        if (!send) check(policy?.approveHours!==false);
        check(send ? group.canDirectSubmit : immediate ? group.canDirectApprove : group.canDirectReview,
            stale,'project-not-ready');
        const note=noteText(data.note,returned);
        const snapshot=group.workers.filter(w=>w.days.length).map(w=>({employeeId:w.id,days:w.days}));
        next.groups[groupId]={status:send ? 'submitted' : returned ? 'returned' : 'approved',
            fingerprint:group.fingerprint,
            ...(managerAction ? {submittedBy:actor.uid,submittedAt:stamp} :
                {submittedBy:prior.submittedBy,submittedAt:prior.submittedAt}),
            ...(!send ? {reviewedBy:actor.uid,reviewedByName:actorName,reviewedAt:stamp,note} : {})};
        if (!send && !returned) next.final={fingerprint:compute(next).finalFingerprint,by:actor.uid,at:stamp};
        Object.assign(audit,{groupId,fingerprint:group.fingerprint,note,snapshot});
    }else if(action==='submit'){
        check(group && actor.role==='grupovodja' && actor.employeeId===group.id);
        check(group.canSubmit,stale,'group-not-ready');
        const snapshot=group.workers.filter(w=>w.days.length).map(w=>({employeeId:w.id,days:w.days}));
        next.groups[groupId]={status:'submitted',fingerprint:group.fingerprint,submittedBy:actor.uid,submittedAt:stamp};
        Object.assign(audit,{groupId,fingerprint:group.fingerprint,snapshot});
    }else if(action==='approve' || action==='return'){
        check(group && actor.role==='voditelj' && actor.web && scope.managers.includes(actor.employeeId) && prior?.submittedBy!==actor.uid);
        check(group.canReview,stale,'group-not-ready');
        const note=noteText(data.note,action==='return');
        next.groups[groupId]={...prior,status:action==='approve'?'approved':'returned',
            reviewedBy:actor.uid,reviewedByName:actorName,reviewedAt:stamp,note};
        Object.assign(audit,{groupId,note,fingerprint:group.fingerprint});
    }else if(action==='finalize'){
        check(higher(actor.role));
        check(live.canFinalize,stale,'project-not-ready');
        next.final={fingerprint:live.finalFingerprint,by:actor.uid,at:stamp};
        audit.groups=live.groupStates.filter(g=>g.hasRecords).map(g=>({id:g.id,fingerprint:g.fingerprint}));
    }else if(action==='requestCorrection' || action==='saveCorrection'){
        const direct=action==='saveCorrection';
        const {day,employeeId,eventId,source,toTimestamp}=data;
        const assignedGroup=live.groupStates.find(g=>g.workers.some(w=>w.id===employeeId));
        if(direct){
            check(canDirectCorrect(actor,scope,employeeId,employees,archive));
            groupId=assignedGroup?.id || '@ungrouped';
            check(groupId===data.groupId);
        }else check(group?.workers.some(w=>w.id===employeeId) && canRequestWorker(actor,group.id,employeeId,employees,archive));
        const reason=noteText(data.reason,true);
        check(days.includes(day) && id(employeeId) && id(eventId) && sources.includes(source) &&
            Number.isSafeInteger(toTimestamp) && toTimestamp%minuteMs===0,bad);
        const event=correctionEvents(live.byWorker.get(employeeId),projectId).find(v=>v.day===day && v.id===eventId && v.source===source);
        check(event,'not-found');
        const original=own(next.corrections,auditId);
        check(!original,'already-exists');
        check(!Object.values(next.corrections).some(v=>v.employeeId===employeeId && v.day===day &&
            v.eventId===eventId && v.source===source && v.status==='pending'),stale,'correction-pending');
        const toTime=validCorrection(live,employeeId,day,event,toTimestamp,stamp,projectId);
        if (direct) for (const other of Object.values(next.corrections)){
            if(other.status==='approved' && other.employeeId===employeeId && other.day===day &&
                other.eventId===eventId && other.source===source)other.status='superseded';
        }
        next.corrections[auditId]={ id:auditId,groupId,employeeId,day,eventId,source,type:event.type,status:direct?'approved':'pending',
            fromTimestamp:event.timestamp,toTimestamp,originalTimestamp:event.originalTimestamp,sourceProjectId:event.projectId,
            fromTime:event.time,toTime,reason,
            requestedBy:actor.uid,requestedByName:actorName,requestedRole:actor.role,requestedAt:stamp,
            ...(direct ? {reviewedBy:actor.uid,reviewedByName:actorName,reviewedAt:stamp} : {}) };
        Object.assign(audit,{groupId,correctionId:auditId,...(direct ? {} : {recipientRole:reviewer.role})});
    }else{
        check(id(data.correctionId),bad);
        const c=own(next.corrections,data.correctionId);
        check(c && canReviewCorrection(c,live));
        const note=noteText(data.note,action==='returnCorrection');
        if(action==='approveCorrection'){
            const event=live.groupStates.find(g=>g.id===c.groupId)?.workers.find(w=>w.id===c.employeeId)
                ?.events.find(v=>v.day===c.day && v.id===c.eventId && v.source===c.source);
            check(event?.timestamp===c.fromTimestamp && event.originalTimestamp===c.originalTimestamp &&
                event.type===c.type && event.projectId===(c.sourceProjectId??null),stale,'original-changed');
            validCorrection(live,c.employeeId,c.day,event,c.toTimestamp,stamp,projectId);
            // Once approved, older approvals for the same event are retained as audit evidence.
            for(const other of Object.values(next.corrections)){
                if(other.status==='approved' && ['employeeId','day','eventId','source'].every(k=>other[k]===c[k])){
                    other.status='superseded'; other.supersededBy=c.id;
                }
            }
        }
        Object.assign(c,{status:action==='approveCorrection'?'approved':'returned',reviewedBy:actor.uid,reviewedByName:actorName,reviewedAt:stamp,note});
        Object.assign(audit,{groupId:c.groupId,correctionId:c.id,note});
    }
    next.audit[auditId]=audit;
    // The revision CAS serializes all project-week mutations. Raw worktime stays untouched and is
    // fingerprinted from current records on every review/refresh, so later edits cannot appear approved.
    const result=await stateRef.transaction(value=>{
        if((value?.version||0)!==ver)return value === null ? null : undefined;
        return next;
    },undefined,false);
    check(result.committed && result.snapshot.val()?.audit?.[auditId]?.action===action,stale,'stale-revision');
    return present(result.snapshot.val() || next);
}

function validCorrection(live, employeeId, day, event, toTimestamp, stamp, projectId) {
    const events=live.byWorker.get(employeeId)?.get(day)?.events || [];
    const index=events.findIndex(v=>v.id===event.id && v.source===event.source);
    const previous=events[index-1], following=events[index+1];
    check(!previous || !['START','ENDE_PAUSE','PAUSE','REISE_START'].includes(previous.type) || previous.projectId===projectId,
        bad,'correction-affects-other-project');
    const delta=Math.floor(toTimestamp/minuteMs)-Math.floor(event.timestamp/minuteMs);
    check(index>=0 && hm(event.time) && delta!==0 && toTimestamp<=stamp,bad);
    const toMinutes=minutesOf(event.time)+delta;
    check(toMinutes>=0 && toMinutes<1440 && (!previous || previous.timestamp<toTimestamp) &&
        (!following || following.timestamp>toTimestamp),bad,'correction-crosses-event-or-day');
    return timeOf(toMinutes);
}
