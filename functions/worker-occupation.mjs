import { ApprovalError, getActor } from './time-approvals.mjs';

const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) &&
    !['__proto__','constructor','prototype'].includes(value);
const writers = new Set(['supervizor','moderator','direktor','admin','programer']);
function requireThat(ok, code='permission-denied') {
    if (!ok) throw new ApprovalError(code);
}

export async function saveWorkerOccupation({db,token,data}) {
    const {companyId,employeeId,position}=data || {};
    requireThat(validId(companyId) && validId(employeeId) && typeof position==='string' && position.length<=160 &&
        !/[\x00-\x1f\x7f]/.test(position),'invalid-argument');
    const value=position.trim().replace(/\s{2,}/g,' ');
    requireThat(value.length<=80,'invalid-argument');
    const read=async p=>(await db.ref(p).get()).val();
    const actor=await getActor(read,token,companyId);
    requireThat(actor.web && writers.has(actor.role));
    const root='managedCompanies/'+companyId;
    const [target,role,archived,policy]=await Promise.all([
        read(root+'/employees/'+employeeId),read(root+'/edits/employees/'+employeeId+'/accessRoleId'),
        read(root+'/employeeArchive/'+employeeId),read(root+'/accessPolicy/'+actor.role)
    ]);
    requireThat(target && (role || target.accessRoleId)==='radnik' && archived!==true && policy?.web!==false);
    // Keep an empty override when clearing a job title that exists in the original profile.
    await db.ref(root+'/edits/employees/'+employeeId+'/profile/position').set(value);
    return { position:value };
}
