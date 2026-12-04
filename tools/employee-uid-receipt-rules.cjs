const assert = require('node:assert/strict');
const fs = require('node:fs');

// Add an isolated UID receipt only. This does not grant application access or edit existing rules.
function addEmployeeUidReceiptRules(doc, pilot) {
    const rules = doc.rules;
    assert(rules && rules['.read'] === false && rules['.write'] === false && !rules.employeeUidProvisioning,
        'Expected a fresh default-deny rules snapshot');
    assert(rules.employeeCredentialOwners && rules.employeeCredentials && rules.companyAccess);
    const platform = uid => `root.child('companyPlatformAdmins').child(${uid}).val() === true`;
    const access = uid => `root.child('companyAccess').child(${uid})`;
    const status = "root.child('employeeCredentials').child(auth.uid)";
    const company = "root.child('managedCompanies').child($companyId)";
    const active = `${company}.child('employees').child($employeeId).exists() && ${company}.child('employeeArchive').child($employeeId).val() !== true`;
    const baseRole = `${company}.child('employees').child($employeeId).child('accessRoleId')`;
    const edit = `${company}.child('edits').child('employees').child($employeeId)`;
    const currentRole = `(${edit}.child('accessRoleId').exists() ? ${edit}.child('accessRoleId').val() : ${baseRole}.val())`;
    const profile = `${edit}.child('profile')`;
    const unlinked = "!root.child('employeeCredentialOwners').child($companyId).child($employeeId).exists()";
    const member = access('auth.uid');
    const exactRoles = (expr, roles) => '(' + roles.map(x => `${expr} === '${x}'`).join(' || ') + ')';
    const targetRoles = ['radnik','grupovodja','voditelj','supervizor','moderator','direktor'];
    // Restrict this prototype to existing administrator sessions. Managed sessions retain their current trusted flow.
    const authorize = uid => {
        const m = access(uid), role = `${m}.child('role').val()`;
        const same = `${m}.child('companyId').val() === $companyId && ${company}.child('accessPolicy').child(${role}).child('web').val() !== false`;
        const platformAllowed = `(${platform(uid)} && ${exactRoles(currentRole,targetRoles)})`;
        const moderatorAllowed = `(${role} === 'moderator' && ${exactRoles(currentRole,targetRoles.slice(0,4))})`;
        const directorAllowed = `(${role} === 'direktor' && ${exactRoles(currentRole,targetRoles.slice(0,5))})`;
        return `(!root.child('employeeCredentials').child(${uid}).exists() && (${platformAllowed} || ((${same}) && (${moderatorAllowed} || ${directorAllowed}))))`;
    };

    const intent = "data.parent().child('intent')";
    const creator = `${intent}.child('operator').val()`;
    const nowValid = `${intent}.child('createdAt').isNumber() && ${intent}.child('createdAt').val() <= now && now < ${intent}.child('createdAt').val() + 120000`;
    const uidUnassigned = "!root.child('employeeCredentials').child(auth.uid).exists() && !root.child('mobileAccess').child(auth.uid).exists() && !root.child('companyAccess').child(auth.uid).exists() && !root.child('companyPlatformAdmins').child(auth.uid).exists() && !root.child('users').child(auth.uid).exists()";
    rules.employeeUidProvisioning = { $companyId: { $employeeId: {
        intent: {
            '.read': `auth != null && ${authorize('auth.uid')}`,
            '.write': `auth != null && ${authorize('auth.uid')} && ${active} && ${unlinked} && newData.exists() && newData.child('operator').val() === auth.uid && !data.parent().child('uid').exists() && (!data.exists() || data.child('createdAt').val() + 120000 <= now)`,
            '.validate': `newData.hasChildren(['operator','email','alias','createdAt']) && ${profile}.child('googleLogin').val() === false`,
            operator: { '.validate': 'newData.isString() && newData.val() === auth.uid' },
            email: { '.validate': `newData.isString() && newData.val() === ${profile}.child('email').val()` },
            alias: { '.validate': "newData.isString() && newData.val().matches(/^[0-9a-f]{64}@employee\\.werkregie\\.invalid$/)" },
            createdAt: { '.validate': 'newData.isNumber() && newData.val() <= now && newData.val() >= now - 1000' },
            '$other': { '.validate': false }
        },
        uid: {
            '.read': `auth != null && ${platform('auth.uid')}`,
            '.write': `auth != null && newData.isString() && newData.val() === auth.uid && (!data.exists() || data.val() === auth.uid) && ${intent}.exists() && ${nowValid} && auth.uid !== ${creator} && auth.token.firebase.sign_in_provider === 'password' && auth.token.email === ${intent}.child('alias').val() && auth.token.auth_time * 1000 >= ${intent}.child('createdAt').val() - 1000 && ${authorize(creator)} && ${active} && ${unlinked} && ${uidUnassigned} && ${profile}.child('googleLogin').val() === false && ${profile}.child('email').val() === ${intent}.child('email').val()`
        }
    } } };
    if (pilot) {
        const { companyId, employeeId, email, expiresAt } = pilot;
        assert(/^[\w-]{1,128}$/.test(companyId) && /^[\w-]{1,128}$/.test(employeeId));
        assert(/^[A-Za-z0-9._%+@-]{4,254}$/.test(email) && Number.isSafeInteger(expiresAt));
        assert(expiresAt > Date.now() && expiresAt < Date.now() + 3 * 60 * 60 * 1000);
        const alias = require('node:crypto').createHash('sha256').update(email).digest('hex') + '@employee.werkregie.invalid';
        const scope = `$companyId === '${companyId}' && $employeeId === '${employeeId}'`;
        const deadline = `now < ${expiresAt}`;
        const entry = rules.employeeUidProvisioning.$companyId.$employeeId;
        entry.intent['.read'] = `(${scope}) && (${entry.intent['.read']})`;
        entry.uid['.read'] = `(${scope}) && (${entry.uid['.read']})`;
        entry.intent['.write'] = `(${scope}) && ${deadline} && newData.child('email').val() === '${email}' && newData.child('alias').val() === '${alias}' && (${entry.intent['.write']})`;
        entry.uid['.write'] = `(${scope}) && ${deadline} && ${intent}.child('alias').val() === '${alias}' && (${entry.uid['.write']})`;
    }

    return doc;
}

module.exports = addEmployeeUidReceiptRules;
if (require.main === module) {
    const [source, dest, companyId, employeeId, email, expiry] = process.argv.slice(2);
    assert(source && dest && companyId && employeeId && email && expiry,
        'Release requires an explicit company, employee, email and expiration');
    const pilot = { companyId, employeeId, email, expiresAt:Number(expiry) };
    fs.writeFileSync(dest, JSON.stringify(addEmployeeUidReceiptRules(JSON.parse(fs.readFileSync(source, 'utf8')), pilot), null, 2) + '\n', { flag: 'wx' });
}
