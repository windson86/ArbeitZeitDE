/*
 * ArbeitZeitDE EA - WorktimeStore
 *
 * New structure:
 * /worktime/{uid}/{YYYY}/{MM}/{DD}/{recordId}
 *
 * Existing /memory records are migrated per user, idempotently, and kept as
 * a safety copy. Existing worktime.js can continue to use /memory.json because
 * this file transparently bridges those legacy reads/writes to the new tree.
 */
(function () {
    "use strict";

    const nativeFetch = window.fetch.bind(window);
    const root = String(FIREBASE_URL || "").replace(/\/$/, "");
    const legacyMemoryUrl = `${root}/memory.json`;
    const migratedUsers = new Set();
    let legacyMemoryPromise = null;

    function encodeKey(value) {
        return encodeURIComponent(String(value));
    }

    function pad2(value) {
        return String(value).padStart(2, "0");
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
        const date = new Date(year, monthIndex, day, hours, minutes, 0, 0);
        return date.getTime();
    }

    async function readJson(url) {
        const response = await nativeFetch(url, { cache: "no-store" });
        if (!response.ok) {
            throw new Error(`Firebase GET failed (${response.status}).`);
        }
        return await response.json();
    }

    async function writeJson(url, method, body) {
        const response = await nativeFetch(url, {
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
        return await readJson(`${root}/users/${encodeKey(uid)}.json`);
    }

    async function getLegacyMemory() {
        if (!legacyMemoryPromise) {
            legacyMemoryPromise = readJson(legacyMemoryUrl);
        }
        return await legacyMemoryPromise;
    }

    async function ensureMigrated(uid) {
        if (!uid || migratedUsers.has(uid)) return;

        const flagUrl = `${root}/worktimeMigrations/${encodeKey(uid)}.json`;
        const alreadyMigrated = await readJson(flagUrl);

        if (alreadyMigrated === true) {
            migratedUsers.add(uid);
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

        // Avoid flooding Firebase with a very large number of parallel writes.
        for (let i = 0; i < writes.length; i += 40) {
            await Promise.all(writes.slice(i, i + 40).map(job => job()));
        }

        await writeJson(flagUrl, "PUT", true);
        migratedUsers.add(uid);
    }

    function flattenRecords(node, pathPrefix) {
        const records = [];

        function walk(value, path) {
            if (!value || typeof value !== "object") return;

            if (value.type && value.timestamp != null) {
                const parts = path.split("/").filter(Boolean);
                const id = decodeURIComponent(parts[parts.length - 1] || "");
                records.push({
                    ...value,
                    __id: id,
                    __path: path
                });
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
        const data = await readJson(`${root}/worktime/${encodeKey(uid)}.json`);
        return flattenRecords(data, `/worktime/${encodeKey(uid)}`)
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
        const path = `/worktime/${encodeKey(uid)}/${year}/${month}`;
        const data = await readJson(`${root}${path}.json`);
        return flattenRecords(data, path)
            .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
    }

    async function getDay(uid, year, monthIndex, day) {
        if (!uid) return [];
        await ensureMigrated(uid);
        const month = pad2(Number(monthIndex) + 1);
        const dayKey = pad2(day);
        const path = `/worktime/${encodeKey(uid)}/${year}/${month}/${dayKey}`;
        const data = await readJson(`${root}${path}.json`);
        return flattenRecords(data, path)
            .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
    }

    async function enrichWithCompany(uid, record) {
        if (Object.prototype.hasOwnProperty.call(record, "company")) {
            return record;
        }

        try {
            const profile = await getUserProfile(uid);
            return {
                ...record,
                company: profile?.company || null
            };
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
        const dayPath = `/worktime/${encodeKey(uid)}/${parts.year}/${parts.month}/${parts.day}`;
        const payload = await enrichWithCompany(uid, {
            ...record,
            userId: uid
        });

        const response = await writeJson(`${root}${dayPath}.json`, "POST", payload);
        const json = await response.json();
        const id = json?.name;

        if (!id) {
            throw new Error("Firebase did not return a worktime record id.");
        }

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
     * Compatibility bridge for existing worktime.js.
     * GET /memory.json returns only the logged-in user's new worktime tree.
     * POST /memory.json stores the record under /worktime/{uid}/{date}/...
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

                    if (!uid) {
                        return nativeFetch(input, init);
                    }

                    const saved = await addRecord(uid, record);
                    return jsonResponse({ name: saved.__id });
                } catch (error) {
                    console.error("Worktime compatibility write failed:", error);
                    return jsonResponse({ error: error.message }, 500);
                }
            }
        }

        return nativeFetch(input, init);
    };
})();
