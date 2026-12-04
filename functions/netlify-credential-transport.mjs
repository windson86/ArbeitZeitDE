import { CredentialError, runCredentialAction } from './employee-credentials.mjs';

const codes = {
    'invalid-argument': [400, 'INVALID_ARGUMENT'],
    'unauthenticated': [401, 'UNAUTHENTICATED'],
    'permission-denied': [403, 'PERMISSION_DENIED'],
    'failed-precondition': [400, 'FAILED_PRECONDITION'],
    'already-exists': [409, 'ALREADY_EXISTS'],
    'resource-exhausted': [429, 'RESOURCE_EXHAUSTED'],
    'internal': [500, 'INTERNAL'],
    'unavailable': [503, 'UNAVAILABLE']
};
const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };
const maxBytes = 8192;
function failure(code, overrides = {}) {
    const [status, canonical] = codes[code] || codes.internal;
    return new Response(JSON.stringify({ error: { status: canonical, message: codes[code] ? code : 'internal' } }),
        { status, headers, ...overrides });
}

async function parseBody(request) {
    if (!request.body) throw new Error('no body');
    const reader = request.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let text = '', size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
            await reader.cancel();
            throw new Error('body too large');
        }
        text += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(text + decoder.decode());
    if (!body?.data || typeof body.data !== 'object' || Array.isArray(body.data) ||
        Object.keys(body).length !== 1) throw new Error('invalid callable body');
    return body.data;
}

export function createEmployeeCredentialsHandler({
    getDependencies, action = runCredentialAction, fetcher = globalThis.fetch,
    isEnabled = () => process.env.WERKREGIE_EMPLOYEE_CREDENTIALS_ENABLED === 'true'
}) {
    return async request => {
        if (request.method !== 'POST') return failure('invalid-argument', { status: 405, headers: { ...headers, Allow: 'POST' } });
        const bearer = /^Bearer ([^\s,]+)$/i.exec(request.headers.get('authorization') || '');
        if (!bearer) return failure('unauthenticated');
        if (!isEnabled()) return failure('unavailable');
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
            return failure('invalid-argument');
        }
        let data;
        try { data = await parseBody(request); } catch { return failure('invalid-argument'); }
        let dependencies;
        try { dependencies = await getDependencies(); } catch { return failure('unavailable'); }
        const { auth, db, key } = dependencies;
        let token;
        try { token = await auth.verifyIdToken(bearer[1], true); } catch { return failure('unauthenticated'); }
        try {
            const result = await action({
                auth, db, token, data,
                async checkTemporaryPassword(email, password, uid) {
                    const url = new URL('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword');
                    url.searchParams.set('key', key);
                    const response = await fetcher(url, {
                        method: 'POST', headers: { 'Content-Type': 'application/json' },
                        redirect: 'error', signal: AbortSignal.timeout(8000),
                        body: JSON.stringify({ email, password, returnSecureToken: true })
                    });
                    if (response.status === 429) throw new CredentialError('resource-exhausted');
                    return response.ok && (await response.json()).localId === uid;
                }
            });
            return new Response(JSON.stringify({ result }), { headers });
        } catch (error) {
            return failure(error instanceof CredentialError && Object.hasOwn(codes, error.code) ? error.code : 'internal');
        }
    };
}
