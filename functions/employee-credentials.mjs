
import { createHash, randomUUID } from 'node:crypto';

export const roles = ['radnik', 'grupovodja', 'voditelj', 'supervizor', 'moderator', 'direktor', 'admin', 'programer'];
const LEASE_MS = 90000;
export const canReset = (a, b) => roles.includes(b) && roles.indexOf(a) > roles.indexOf(b);
const cleanEmail = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
export const employeeAlias = email =>
    createHash('sha256').update(cleanEmail(email)).digest('hex') + '@employee.werkregie.invalid';
const emailKey = email => Buffer.from(email, 'utf8').toString('hex');
const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
const validEmail = email => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
    !email.endsWith('@employee.werkregie.invalid');
const validPassword = (p, min) => typeof p === 'string' && p.length >= min && p.length <= 128 && /\S/.test(p);

export class CredentialError extends Error {
    constructor(code) { super(code); this.code = code; }
}
function requireThat(condition, code = 'permission-denied') {
    if (!condition) throw new CredentialError(code);
}

export async function runCredentialAction({ auth, db, token, data, checkTemporaryPassword, now = Date.now }) {
    const read = async path => (await db.ref(path).get()).val();
    const uid = token?.uid;
    requireThat(typeof uid === 'string' && !/[.#$\[\]/]/.test(uid), 'unauthenticated');
    requireThat(data && ['reset', 'change', 'sync'].includes(data.action), 'invalid-argument');
    const hasPassword = typeof data.password === 'string' && data.password.length > 0;
    if (data.action !== 'sync' || hasPassword) {
        requireThat(validPassword(data.password, data.action === 'change' ? 8 : 6) &&
            data.password === data.confirmation, 'invalid-argument');
    }

    async function activeEmployee(companyId, employeeId) {
        requireThat(validId(companyId) && validId(employeeId));
        const base = `managedCompanies/${companyId}`;
        const [employee, edit, archived] = await Promise.all([
            read(`${base}/employees/${employeeId}`), read(`${base}/edits/employees/${employeeId}`),
            read(`${base}/employeeArchive/${employeeId}`)
        ]);
        requireThat(employee && archived !== true);
        return { role: edit?.accessRoleId || employee.accessRoleId, profile: edit?.profile || {} };
    }

    async function actorRole(companyId) {
        const [platform, web, mobile, state] = await Promise.all([
            read(`companyPlatformAdmins/${uid}`), read(`companyAccess/${uid}`),
            read(`mobileAccess/${uid}`), read(`employeeCredentials/${uid}`)
        ]);
        if (state) {
            requireThat(!state.pending && !state.lock && token.auth_time >= state.minAuthTime &&
                token.firebase?.sign_in_provider === 'password' && token.email === state.alias);
        }
        if (platform === true) return 'programer';
        if (web) {
            if (web.companyId !== companyId || web.role === 'programer') return null;
            if (state) {
                requireThat(web.employeeId === state.employeeId && state.companyId === companyId);
                const actor = await activeEmployee(companyId, web.employeeId);
                const owner = await read(`employeeCredentialOwners/${companyId}/${web.employeeId}`);
                const policy = await read(`managedCompanies/${companyId}/accessPolicy/${actor.role}`);
                requireThat(owner?.uid === uid && actor.role === web.role && cleanEmail(actor.profile.email) === state.email &&
                    actor.profile.googleLogin === false && policy?.web !== false);
            }
            return web.role;
        }
        if (!mobile || mobile.companyId !== companyId) return null;
        const actor = await activeEmployee(companyId, mobile.employeeId);
        const actorEmail = cleanEmail(actor.profile.email);
        requireThat(validEmail(actorEmail) && mobile.emailKey === emailKey(actorEmail) && actor.role !== 'programer');
        const [owner, invite] = await Promise.all([
            read(`employeeCredentialOwners/${companyId}/${mobile.employeeId}`),
            read(`mobileInvites/${mobile.emailKey}`)
        ]);
        requireThat(invite?.email === actorEmail && invite.companyId === companyId && invite.employeeId === mobile.employeeId);
        if (state) requireThat(owner?.uid === uid && state.companyId === companyId && state.employeeId === mobile.employeeId &&
            state.email === actorEmail && actor.profile.googleLogin === false);
        else requireThat(!owner && token.email_verified === true && token.email === actorEmail &&
            (actor.profile.googleLogin === true ? token.firebase?.sign_in_provider === 'google.com' :
                actor.profile.googleLogin === false ? token.firebase?.sign_in_provider === 'password' :
                    ['google.com', 'password'].includes(token.firebase?.sign_in_provider)));
        return actor.role;
    }

    async function syncWebMembership(targetUid, employeeId, companyId, employeeRole) {
        const path = `companyAccess/${targetUid}`;
        const rolesWithWeb = ['voditelj','supervizor','moderator','direktor','admin'];
        const policy = await read(`managedCompanies/${companyId}/accessPolicy/${employeeRole}`);
        const web = rolesWithWeb.includes(employeeRole) && policy?.web !== false;
        const ref = db.ref(path);
        const prior = (await ref.get()).val();
        if (!web && !prior) return;
        // Never modify an independently provisioned account or a membership in another company.
        const existingMatches = current => current?.credentialManaged === true &&
            current.companyId === companyId && current.employeeId === employeeId;
        requireThat(!prior || existingMatches(prior), 'failed-precondition');
        const result = await ref.transaction(current => {
            if (current && !existingMatches(current)) return;
            return web ? { companyId, employeeId, role:employeeRole, credentialManaged:true } : null;
        });
        requireThat(result.committed, 'failed-precondition');
    }

    async function withLock(ref, predicate, work, statePath = null) {
        const lock = randomUUID();
        const acquired = await ref.transaction(current => {
            if (!predicate(current) || (current?.lock && current.lockUntil > now())) return current === null ? null : undefined;
            return { ...current, lock, lockUntil: now() + LEASE_MS };
        });
        requireThat(acquired.committed && acquired.snapshot.val()?.lock === lock, 'failed-precondition');
        const locked = acquired.snapshot.val();
        try {
            const result = await work(locked);
            if (statePath) {
                // Commit related rows together. The lease outlives the function's hard timeout.
                requireThat((await ref.get()).val()?.lock === lock && now() < locked.lockUntil, 'failed-precondition');
                const { writes, state } = result;
                await db.ref().update({ ...writes, [statePath]: { ...state, lock: null, lockUntil: null } });
            } else {
                let completed = false;
                const saved = await ref.transaction(current => {
                    completed = current?.lock === lock;
                    if (completed) return { ...result, lock: null, lockUntil: null };
                    // SDK transactions can initially receive an uncached null. A null compare-and-swap
                    // is a no-op on an absent node and retries with the actual row if it exists.
                    return current === null ? null : undefined;
                });
                requireThat(saved.committed && completed, 'failed-precondition');
            }
        } catch (e) {
            // Keep access blocked if an identity update may have succeeded but its final write did not.
            // A fresh reset can recover after the lease expires.
            throw e;
        }
    }

    if (data.action === 'change') {
        const ref = db.ref(`employeeCredentials/${uid}`);
        const state = (await ref.get()).val();
        requireThat(state?.pending === true && token.email === state.alias && token.firebase?.sign_in_provider === 'password');
        requireThat(typeof data.temporary === 'string' && data.temporary.length <= 128 && data.temporary !== data.password, 'invalid-argument');
        const record = await activeEmployee(state.companyId, state.employeeId);
        const owner = await read(`employeeCredentialOwners/${state.companyId}/${state.employeeId}`);
        requireThat(owner?.uid === uid && record.profile.googleLogin === false && cleanEmail(record.profile.email) === state.email);
        requireThat(await checkTemporaryPassword(state.alias, data.temporary, uid), 'failed-precondition');
        await withLock(ref, current => current?.pending === true &&
            current.generation === state.generation && (!current.lock || current.lockUntil <= now()), async current => {
            await auth.updateUser(uid, { password: data.password });
            await auth.revokeRefreshTokens(uid);
            return { ...current, pending: false, minAuthTime: Math.floor(now() / 1000) + 1 };
        });
        return { changed: true };
    }

    const companyId = data.companyId;
    requireThat(validId(companyId), 'invalid-argument');
    const role = await actorRole(companyId);
    if (data.action === 'sync') requireThat(['moderator', 'direktor', 'programer'].includes(role));
    requireThat(canReset(role, 'radnik'));
    let employeeId = data.employeeId;
    if (!employeeId) {
        const email = cleanEmail(data.email);
        requireThat(validEmail(email), 'invalid-argument');
        const invite = await read(`mobileInvites/${emailKey(email)}`);
        requireThat(invite?.companyId === companyId && invite.email === email);
        employeeId = invite.employeeId;
    }
    const employee = await activeEmployee(companyId, employeeId);
    requireThat(canReset(role, employee.role));
    const email = cleanEmail(employee.profile.email);
    if (data.action === 'sync' && !email && !hasPassword) return { linked: false, needsUsername: true };
    requireThat(validEmail(email) && employee.profile.googleLogin === false, 'failed-precondition');
    const invite = await read(`mobileInvites/${emailKey(email)}`);
    requireThat(invite?.companyId === companyId && invite.employeeId === employeeId && invite.email === email);
    const ownerRef = db.ref(`employeeCredentialOwners/${companyId}/${employeeId}`);
    const known = (await ownerRef.get()).val();
    const knownState = known?.uid ? await read(`employeeCredentials/${known.uid}`) : null;
    const manual = knownState?.mode === 'manual' && knownState.email === email &&
        knownState.companyId === companyId && knownState.employeeId === employeeId;
    const alias = manual ? knownState.alias : employeeAlias(email);
    const response = (targetUid, pending, extra = {}) => ({
        linked: true, pending, ...extra, ...(role === 'programer' ? { uid: targetUid } : {})
    });

    if (data.action === 'sync') {
        const requested = data.username === undefined ? email : cleanEmail(data.username);
        requireThat(validEmail(requested), 'invalid-argument');
        if (known) {
            requireThat(validId(known.uid) && known.uid !== uid && known.email === email, 'failed-precondition');
            const ref = db.ref(`employeeCredentials/${known.uid}`);
            const existing = (await ref.get()).val();
            if ((!existing || !existing.alias) && requested === email && hasPassword) {
                // A failed initial provisioning can leave a reserved UID without a complete binding.
                // Resume that same UID in the reset path after the lease expires.
            } else {
            const target = await auth.getUser(known.uid);
            requireThat(existing?.companyId === companyId && existing.employeeId === employeeId &&
                existing.email === email && !target.disabled &&
                target.providerData.some(p => p.providerId === 'password') &&
                target.providerData.every(p => p.providerId === 'password'), 'failed-precondition');
            if (requested === email) {
                requireThat(!existing.lock && target.email === existing.alias, 'failed-precondition');
                if (existing.mode !== 'manual') await syncWebMembership(known.uid, employeeId, companyId, employee.role);
                return response(known.uid, existing.pending === true, hasPassword ? { unchangedPassword: true } : {});
            }
            if (requested !== email) {
                const oldKey = emailKey(email), newKey = emailKey(requested), newAlias = employeeAlias(requested);
                const nextInvite = db.ref(`mobileInvites/${newKey}`);
                const reservation = await nextInvite.transaction(current => !current ||
                    (current.companyId === companyId && current.employeeId === employeeId && current.email === requested)
                    ? { companyId, employeeId, email: requested } : undefined);
                requireThat(reservation.committed, 'already-exists');
                await withLock(ref, current => current?.email === email && current.companyId === companyId &&
                    current.employeeId === employeeId && current.generation === existing.generation, async current => {
                    // After a partial previous attempt, the same reserved UID may already carry the new alias.
                    requireThat([existing.alias, newAlias].includes(target.email), 'failed-precondition');
                    await auth.updateUser(known.uid, { email: newAlias, ...(hasPassword ? {password:data.password} : {}) });
                    await auth.revokeRefreshTokens(known.uid);
                    return {
                        writes: {
                            [`managedCompanies/${companyId}/edits/employees/${employeeId}/profile/email`]: requested,
                            [`employeeCredentialOwners/${companyId}/${employeeId}/email`]: requested,
                            [`mobileAccess/${known.uid}`]: { companyId, employeeId, emailKey: newKey },
                            [`mobileInvites/${oldKey}`]: null
                        },
                        state: { ...current, email: requested, alias: newAlias,
                            mode: hasPassword ? 'managed' : (current.mode || 'managed'), pending: hasPassword || current.pending,
                            generation: randomUUID(), minAuthTime: Math.floor(now() / 1000) + 1 }
                    };
                }, `employeeCredentials/${known.uid}`);
                return response(known.uid, hasPassword || existing.pending === true);
            }
            }
        } else {
            if (!hasPassword) return { linked: false, needsTemporaryPassword: true };
            if (requested !== email) return { linked: false, needsProfileUpdate: true };
        }
    }

    requireThat(!manual, 'failed-precondition');
    const proposed = `werkregie_${randomUUID()}`;
    // A server-only reservation is not a visible/active binding until provisioning succeeds.
    const reservationPath = `employeeCredentialReservations/${companyId}/${employeeId}`;
    const reservation = db.ref(reservationPath);
    const reserved = await reservation.transaction(current => current
        ? (current.email === email && (!known || current.uid === known.uid) ? current : undefined)
        : { uid: known?.uid || proposed, email });
    requireThat(reserved.committed, 'failed-precondition');
    const targetUid = reserved.snapshot.val().uid;
    requireThat(targetUid !== uid && validId(targetUid));
    const ref = db.ref(`employeeCredentials/${targetUid}`);
    const base = { companyId, employeeId, email, alias, pending: true };
    await withLock(ref, current => !current || (!current.alias && !current.companyId) ||
        (current.alias === alias && current.companyId === companyId && current.employeeId === employeeId), async () => {
        let target;
        try {
            target = await auth.getUser(targetUid);
        } catch (e) {
            if (e.code !== 'auth/user-not-found') throw e;
        }
        if (target) {
            requireThat(target.email === alias && target.providerData.every(p => p.providerId === 'password'));
            await auth.updateUser(targetUid, { password: data.password });
        } else {
            // Never adopt an account by email. Only the server-reserved UID can receive access.
            try {
                await auth.createUser({ uid: targetUid, email: alias, password: data.password });
            } catch (error) {
                if (error?.code === 'auth/email-already-exists') throw new CredentialError('already-exists');
                throw error;
            }
        }
        await auth.revokeRefreshTokens(targetUid);
        const priorWeb = await read(`companyAccess/${targetUid}`);
        if (!manual && (!priorWeb || priorWeb.credentialManaged === true)) {
            await syncWebMembership(targetUid, employeeId, companyId, employee.role);
        }
        return {
            writes: {
                [`employeeCredentialOwners/${companyId}/${employeeId}`]: { uid: targetUid, email },
                [`mobileAccess/${targetUid}`]: { companyId, employeeId, emailKey: emailKey(email) },
                [reservationPath]: null
            },
            state: { ...base, mode: 'managed', generation: randomUUID(), minAuthTime: Math.floor(now() / 1000) + 1 }
        };
    }, `employeeCredentials/${targetUid}`);
    return data.action === 'sync' ? response(targetUid, true) :
        (role === 'programer' ? { reset: true, uid: targetUid } : { reset: true });
}
