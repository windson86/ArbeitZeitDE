/*
 * ArbeitZeitDE EA - WorktimeStore / Firebase REST security bridge
 *
 * New structure:
 * /worktime/{uid}/{YYYY}/{MM}/{DD}/{recordId}
 *
 * This file does two jobs:
 * 1) WorktimeStore + legacy /memory compatibility.
 * 2) Transparently adds the Firebase Auth ID token to ALL REST requests
 *    that still use ordinary fetch(FIREBASE_URL + ...).
 *
 * External requests (for example OpenStreetMap/Nominatim) remain untouched.
 */
(function () {
    "use strict";

    const nativeFetch = window.fetch.bind(window);
    const root = String(FIREBASE_URL || "").replace(/\/$/, "");
    const rootUrl = new URL(root);
    const legacyMemoryUrl = `${root}/memory.json`;
    const migrationFinished = new Set();
    const migrationSkipped = new Set();
    let legacyMemoryPromise = null;

    function encodeKey(value) {
        return encodeURIComponent(String(value));
    }

    function pad2(value) {
        return String(value).padStart(2, "0");
    }

    function isFirebaseUrl(value) {
        try {
            const url = new URL(String(value || ""), window.location.href);
            return url.origin === rootUrl.origin;
        } catch (_) {
            return false;
        }
    }

    function datePartsFromTimestamp(timestamp) {
        const date = new Date(Number(timestamp));
        if (Number.isNaN(date.getTime())) {
            throw new Error("Invalid worktime timestamp.");
        }
        return {
            year: String(date.getFullYear()),
            month: pad2(date.getMonth() + 1),
            day: pad2(date.getDate())
        };
    }

    function formatDateTime(timestamp) {
        const date = new Date(Number(timestamp));
        return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
    }

    function timestampForTime(year, monthIndex, day, timeValue) {
        if (!/^\d{2}:\d{2}$/.test(String(timeValue || ""))) return null;
        const [hours, minutes] = String(timeValue).split(":").map(Number);
        return new Date(year, monthIndex, day, hours, minutes, 0, 0).getTime();
    }

    async function waitForTokenProvider() {
        for (let i = 0; i < 60; i += 1) {
            if (typeof window.getFirebaseIdToken === "function") return true;
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        return false;
    }

    async function authenticatedFirebaseFetch(input, init = undefined, forceRefresh = false) {
        const rawUrl = typeof input === "string" ? input : input?.url;

        if (!isFirebaseUrl(rawUrl)) {
            return nativeFetch(input, init);
        }

        const requestUrl = new URL(String(rawUrl));
        if (window.WERKREGIE_LOCAL_HOURS) requestUrl.searchParams.set("ns", window.WERKREGIE_HOURS_TEST_PROJECT + "-default-rtdb");

        // firebaseFetch() from auth.js already attached a token.
        if (requestUrl.searchParams.has("auth")) {
            return nativeFetch(requestUrl.toString(), init);
        }

        if (typeof window.getFirebaseIdToken !== "function") {
            await waitForTokenProvider();
        }

        if (typeof window.getFirebaseIdToken !== "function") {
            return nativeFetch(input, init);
        }

        const token = await window.getFirebaseIdToken(forceRefresh);
        if (!token) {
            return nativeFetch(input, init);
        }

        requestUrl.searchParams.set("auth", token);
        let response = await nativeFetch(requestUrl.toString(), init);

        if (response.status === 401 && !forceRefresh) {
            return authenticatedFirebaseFetch(input, init, true);
        }

        return response;
    }

    async function readJson(url) {
        const response = await authenticatedFirebaseFetch(url, { cache: "no-store" });
        if (!response.ok) {
            throw new Error(`Firebase GET failed (${response.status}).`);
        }
        return await response.json();
    }

    async function writeJson(url, method, body) {
        const response = await authenticatedFirebaseFetch(url, {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });
        if (!response.ok) {
            throw new Error(`Firebase ${method} failed (${response.status}).`);
        }
        return response;
    }

    async function getUserProfile(uid) {
        if (!uid) return null;
        if (window.mobileCompanySession && uid === window.currentUser?.uid) return window.currentUserData;
        return await readJson(`${root}/users/${encodeKey(uid)}.json`);
    }

    function worktimePath(uid, year, month, day) {
        const mobile = window.mobileCompanySession;
        if (!mobile || uid !== window.currentUser?.uid) {
            return ["/worktime", encodeKey(uid), year, month, day].filter(Boolean).join("/");
        }
        const monthKey = year && month ? `${year}-${month}` : null;
        const dayKey = monthKey && day ? `${monthKey}-${day}` : null;
        return [`/${mobile.companyPath}/worktime`, encodeKey(mobile.employeeId), monthKey, dayKey].filter(Boolean).join("/");
    }

    function mayRunLegacyMigration() {
        return window.currentUserRole === "programer";
    }

    async function getLegacyMemory() {
        if (!legacyMemoryPromise) {
            legacyMemoryPromise = readJson(legacyMemoryUrl);
        }
        return await legacyMemoryPromise;
    }

    async function ensureMigrated(uid) {
        if (!uid || window.mobileCompanySession || migrationFinished.has(uid) || migrationSkipped.has(uid)) return;

        // Do not give ordinary users/editors a reason to read global /memory.
        if (!mayRunLegacyMigration()) {
            migrationSkipped.add(uid);
            return;
        }

        const flagUrl = `${root}/worktimeMigrations/${encodeKey(uid)}.json`;
        const alreadyMigrated = await readJson(flagUrl);

        if (alreadyMigrated === true) {
            migrationFinished.add(uid);
            return;
        }

        const legacyMemory = await getLegacyMemory();
        const records = Object.entries(legacyMemory || {})
            .filter(([, record]) => record?.userId === uid && record?.timestamp != null);

        const writes = records.map(([recordId, record]) => async () => {
            const parts = datePartsFromTimestamp(record.timestamp);
            const target = `${root}/worktime/${encodeKey(uid)}/${parts.year}/${parts.month}/${parts.day}/${encodeKey(recordId)}.json`;
            await writeJson(target, "PUT", record);
        });

        for (let i = 0; i < writes.length; i += 40) {
            await Promise.all(writes.slice(i, i + 40).map(job => job()));
        }

        await writeJson(flagUrl, "PUT", true);
        migrationFinished.add(uid);
    }

    function flattenRecords(node, pathPrefix) {
        const records = [];

        function walk(value, path) {
            if (!value || typeof value !== "object") return;

            if (value.type && value.timestamp != null) {
                const parts = path.split("/").filter(Boolean);
                const id = decodeURIComponent(parts[parts.length - 1] || "");
                records.push({ ...value, __id: id, __path: path });
                return;
            }

            Object.entries(value).forEach(([key, child]) => {
                walk(child, `${path}/${encodeKey(key)}`);
            });
        }

        walk(node, pathPrefix);
        return records;
    }

    function stripMeta(record) {
        const copy = { ...record };
        delete copy.__id;
        delete copy.__path;
        return copy;
    }

    async function getAll(uid) {
        if (!uid) return [];
        await ensureMigrated(uid);
        const path = worktimePath(uid);
        const data = await readJson(`${root}${path}.json`);
        return flattenRecords(data, path)
            .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
    }

    async function getAllAsObject(uid) {
        const records = await getAll(uid);
        if (!records.length) return null;
        const result = {};
        records.forEach(record => {
            result[record.__id] = stripMeta(record);
        });
        return result;
    }

    async function getMonth(uid, year, monthIndex) {
        if (!uid) return [];
        await ensureMigrated(uid);
        const month = pad2(Number(monthIndex) + 1);
        const path = worktimePath(uid, year, month);
        const data = await readJson(`${root}${path}.json`);
        return flattenRecords(data, path)
            .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
    }

    async function getDay(uid, year, monthIndex, day) {
        if (!uid) return [];
        await ensureMigrated(uid);
        const month = pad2(Number(monthIndex) + 1);
        const dayKey = pad2(day);
        const path = worktimePath(uid, year, month, dayKey);
        const data = await readJson(`${root}${path}.json`);
        return flattenRecords(data, path)
            .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
    }

    async function enrichWithCompany(uid, record) {
        if (Object.prototype.hasOwnProperty.call(record, "company")) return record;

        try {
            const profile = await getUserProfile(uid);
            return { ...record, company: profile?.company || null };
        } catch (error) {
            console.warn("Could not add company snapshot to worktime record:", error);
            return record;
        }
    }

    async function addRecord(uid, record) {
        if (!uid || !record?.timestamp) {
            throw new Error("User and timestamp are required for worktime record.");
        }

        await ensureMigrated(uid);
        const parts = datePartsFromTimestamp(record.timestamp);
        const path = worktimePath(uid, parts.year, parts.month, parts.day);
        const mobile = window.mobileCompanySession && uid === window.currentUser?.uid;
        if (mobile && window.mobileCompanySession.preview) throw new Error("Mobile preview is read-only.");
        const dayPath = mobile ? `${path}/mobileEvents` : path;
        const payload = await enrichWithCompany(uid, { ...record, userId: uid });
        if (mobile) {
            payload.projectId = record.projectKey || record.projectReference || window.currentUserData?.activeProject || null;
            payload.time = formatDateTime(record.timestamp).split(" ")[1];
        }
        const response = await writeJson(`${root}${dayPath}.json`, "POST", payload);
        const json = await response.json();
        const id = json?.name;

        if (!id) throw new Error("Firebase did not return a worktime record id.");

        return {
            ...payload,
            __id: id,
            __path: `${dayPath}/${encodeKey(id)}`
        };
    }

    async function updateRecord(record, updates) {
        if (!record?.__path) {
            throw new Error("Worktime record path is missing.");
        }
        await writeJson(`${root}${record.__path}.json`, "PATCH", updates);
        return { ...record, ...updates };
    }

    function jsonResponse(data, status = 200) {
        return new Response(JSON.stringify(data), {
            status,
            headers: { "Content-Type": "application/json" }
        });
    }

    window.WorktimeStore = {
        ensureMigrated,
        getUserProfile,
        getAll,
        getMonth,
        getDay,
        addRecord,
        updateRecord,
        formatDateTime,
        timestampForTime
    };

    /*
     * Global compatibility/security fetch bridge.
     *
     * - Legacy worktime.js GET/POST /memory.json is mapped to WorktimeStore.
     * - Every other naked Firebase REST fetch receives the Auth ID token.
     * - External requests remain native fetch calls.
     */
    window.fetch = async function (input, init = undefined) {
        const url = typeof input === "string" ? input : input?.url;
        const method = String(
            init?.method ||
            (typeof input !== "string" ? input?.method : "GET") ||
            "GET"
        ).toUpperCase();

        if (String(url || "") === legacyMemoryUrl) {
            if (method === "GET") {
                const uid = window.currentUser?.uid;
                if (!uid) return jsonResponse(null);

                try {
                    return jsonResponse(await getAllAsObject(uid));
                } catch (error) {
                    console.error("Worktime compatibility read failed:", error);
                    return jsonResponse({ error: error.message }, 500);
                }
            }

            if (method === "POST") {
                try {
                    let body = init?.body;
                    if (body == null && typeof input !== "string" && input?.clone) {
                        body = await input.clone().text();
                    }

                    const record = typeof body === "string" ? JSON.parse(body) : body;
                    const uid = record?.userId;
                    if (!uid) return jsonResponse({ error: "Missing userId." }, 400);

                    const saved = await addRecord(uid, record);
                    return jsonResponse({ name: saved.__id });
                } catch (error) {
                    console.error("Worktime compatibility write failed:", error);
                    return jsonResponse({ error: error.message }, 500);
                }
            }
        }

        if (isFirebaseUrl(url)) {
            return authenticatedFirebaseFetch(input, init);
        }

        return nativeFetch(input, init);
    };
})();
