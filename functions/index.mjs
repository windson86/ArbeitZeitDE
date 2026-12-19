
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onValueCreated } from 'firebase-functions/v2/database';
import { runCredentialAction, CredentialError } from './employee-credentials.mjs';
import { runTimeApprovalAction, ApprovalError } from './time-approvals.mjs';

import { runProjectTeamAssignment } from './project-team-assignments.mjs';

import { saveWorkerOccupation } from './worker-occupation.mjs';

import { recordStartAdjustment } from './start-adjustments.mjs';

const projectId = process.env.GCLOUD_PROJECT || 'arbeitzeitde';
const app = initializeApp({
    projectId,
    databaseURL: process.env.FIREBASE_DATABASE_EMULATOR_HOST
        ? `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}/?ns=${projectId}-default-rtdb`
        : 'https://arbeitzeitde-default-rtdb.europe-west1.firebasedatabase.app'
});
const auth = getAuth(app);
const db = getDatabase(app);

export const employeeCredentialsManaged = onCall({
    region: 'europe-west1', timeoutSeconds: 30, minInstances: 0, maxInstances: 3,
    cors: ['https://werkregie.de', 'https://www.werkregie.de', /^http:\/\/localhost(?::\d+)?$/]
}, async request => {
    try {
        const bearer = /^Bearer (\S+)$/i.exec(request.rawRequest.get('authorization') || '');
        if (!request.auth || !bearer) throw new CredentialError('unauthenticated');
        let token;
        try {
            token = await auth.verifyIdToken(bearer[1], true);
        } catch {
            throw new CredentialError('unauthenticated');
        }
        return await runCredentialAction({ auth, db, token, data: request.data, checkTemporaryPassword });
    } catch (error) {
        if (error instanceof CredentialError) throw new HttpsError(error.code, error.code);
        // Never send or log provider errors, request data, or password material.
        throw new HttpsError('internal', 'credential-operation-failed');
    }
});

async function checkTemporaryPassword(alias, password, uid) {
    // Firebase web API key identifies the project; it is not an Admin credential.
    const key = 'AIzaSyBO_FIpSGEWdOJQB6uRm2cAszxO6weZ0P4';
    const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
    const url = host
        ? `http://${host}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${key}`
        : `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${key}`;
    const response = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: alias, password, returnSecureToken: true }),
        signal: AbortSignal.timeout(8000)
    });
    if (response.status === 429) throw new CredentialError('resource-exhausted');
    return response.ok && (await response.json()).localId === uid;
}

export const projectTimeApprovals = onCall({
    region: 'europe-west1', timeoutSeconds: 30, minInstances: 0, maxInstances: 3,
    cors: ['https://werkregie.de', 'https://www.werkregie.de', /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/]
}, async request => {
    try {
        const bearer = /^Bearer (\S+)$/i.exec(request.rawRequest.get('authorization') || '');
        if (!request.auth || !bearer) throw new ApprovalError('unauthenticated');
        let token;
        try {
            token = await auth.verifyIdToken(bearer[1], true);
        } catch {
            throw new ApprovalError('unauthenticated');
        }
        // The pilot is tenant-scoped on the server, not just in the web interface.
        if (!(projectId === "demo-werkregie-hours" && process.env.FIREBASE_DATABASE_EMULATOR_HOST) &&
            !["demo_firma_4","demo_firma_2"].includes(request.data?.companyId)) throw new ApprovalError("permission-denied");
        return await runTimeApprovalAction({ db, token, data: request.data });
    } catch (error) {
        if (error instanceof ApprovalError) throw new HttpsError(error.code, error.message);
        // Keep Auth claims, timesheets, corrections and free-text notes out of logs/errors.
        throw new HttpsError('internal', 'time-approval-operation-failed');
    }
});

export const projectTeamAssignments = onCall({
    region: 'europe-west1', timeoutSeconds: 30, minInstances: 0, maxInstances: 3,
    cors: ['https://werkregie.de', 'https://www.werkregie.de', /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/]
}, async request => {
    try {
        const bearer = /^Bearer (\S+)$/i.exec(request.rawRequest.get('authorization') || '');
        if (!request.auth || !bearer) throw new ApprovalError('unauthenticated');
        let token;
        try { token = await auth.verifyIdToken(bearer[1], true); }
        catch { throw new ApprovalError('unauthenticated'); }
        return await runProjectTeamAssignment({db,token,data:request.data});
    } catch (error) {
        if (error instanceof ApprovalError) throw new HttpsError(error.code,error.message);
        throw new HttpsError('internal','project-team-operation-failed');
    }
});

export const workerOccupation = onCall({
    region: 'europe-west1', timeoutSeconds: 30, minInstances: 0, maxInstances: 3,
    cors: ['https://werkregie.de', 'https://www.werkregie.de', /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/]
}, async request => {
    try {
        const bearer = /^Bearer (\S+)$/i.exec(request.rawRequest.get('authorization') || '');
        if (!request.auth || !bearer) throw new ApprovalError('unauthenticated');
        let token;
        try { token = await auth.verifyIdToken(bearer[1], true); }
        catch { throw new ApprovalError('unauthenticated'); }
        return await saveWorkerOccupation({db,token,data:request.data});
    } catch (error) {
        if (error instanceof ApprovalError) throw new HttpsError(error.code,error.message);
        throw new HttpsError('internal','worker-occupation-operation-failed');
    }
});

// Compares every new START with the project's scheduled start and stores the result per company.
export const startAdjustmentOnCreate = onValueCreated({
    ref: '/managedCompanies/{companyId}/worktime/{employeeId}/{month}/{day}/{source}/{eventId}',
    region: 'europe-west1', timeoutSeconds: 30, maxInstances: 5
}, async event => {
    try {
        await recordStartAdjustment({ db, params: event.params, event: event.data.val() });
    } catch (error) {
        // Never log event content. A failure here must not affect the worker's START.
        console.error('start-adjustment-failed', error?.code || error?.name || 'error');
    }
});
