/*
 * ArbeitZeitDE EA - WorktimeStore
 *
 * New structure:
 * /worktime/{uid}/{YYYY}/{MM}/{DD}/{recordId}
 *
 * All Firebase Realtime Database REST requests go through firebaseFetch(),
 * so Firebase Auth ID token is attached before Security Rules are enabled.
 *
 * Legacy /memory migration is intentionally available only to programer.
 * Normal users/editors read and write only the new /worktime tree.
 */
(function () {
    "use strict";

    const nativeFetch = window.fetch.bind(window);
    const root = String(FIREBASE_URL || "").replace(/\/$/, "");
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


    function datePartsFromTimestamp(timestamp) {

        const date =
            new Date(Number(timestamp));

        if (Number.isNaN(date.getTime())) {

            throw new Error(
                "Invalid worktime timestamp."
            );

        }

        return {
            year: String(date.getFullYear()),
            month: pad2(date.getMonth() + 1),
            day: pad2(date.getDate())
        };
    }


    function formatDateTime(timestamp) {

        const date =
            new Date(Number(timestamp));

        return (
            `${pad2(date.getDate())}/` +
            `${pad2(date.getMonth() + 1)}/` +
            `${date.getFullYear()} ` +
            `${pad2(date.getHours())}:` +
            `${pad2(date.getMinutes())}`
        );

    }


    function timestampForTime(
        year,
        monthIndex,
        day,
        timeValue
    ) {

        if (
            !/^\d{2}:\d{2}$/.test(
                String(timeValue || "")
            )
        ) {

            return null;

        }

        const [hours, minutes] =
            String(timeValue)
                .split(":")
                .map(Number);

        const date =
            new Date(
                year,
                monthIndex,
                day,
                hours,
                minutes,
                0,
                0
            );

        return date.getTime();
    }



    /*
    ============================================================
    FIREBASE AUTHENTICATED REQUEST
    ============================================================
    */

    async function secureFirebaseFetch(
        url,
        options = {}
    ) {

        if (
            typeof window.firebaseFetch !== "function"
        ) {

            throw new Error(
                "firebaseFetch još nije spreman."
            );

        }

        return await window.firebaseFetch(
            url,
            options
        );

    }



    async function readJson(url) {

        const response =
            await secureFirebaseFetch(
                url,
                {
                    cache: "no-store"
                }
            );

        if (!response.ok) {

            throw new Error(
                `Firebase GET failed (${response.status}).`
            );

        }

        return await response.json();

    }



    async function writeJson(
        url,
        method,
        body
    ) {

        const response =
            await secureFirebaseFetch(
                url,
                {
                    method,

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body:
                        JSON.stringify(body)
                }
            );

        if (!response.ok) {

            throw new Error(
                `Firebase ${method} failed (${response.status}).`
            );

        }

        return response;

    }



    /*
    ============================================================
    USER
    ============================================================
    */

    async function getUserProfile(uid) {

        if (!uid) {
            return null;
        }

        return await readJson(
            `${root}/users/${encodeKey(uid)}.json`
        );

    }



    /*
    ============================================================
    LEGACY MEMORY MIGRATION
    ============================================================

    /memory je stara globalna baza.

    Nakon Security Rules ne želimo da običan user
    može čitati cijeli /memory.

    Zato legacy migraciju smije pokretati samo
    PROGRAMER.

    User i editor rade direktno s novim /worktime.
    ============================================================
    */

    function mayRunLegacyMigration() {

        return (
            window.currentUserRole === "programer"
        );

    }



    async function getLegacyMemory() {

        if (!legacyMemoryPromise) {

            legacyMemoryPromise =
                readJson(
                    legacyMemoryUrl
                );

        }

        return await legacyMemoryPromise;

    }



    async function ensureMigrated(uid) {

        if (
            !uid ||
            migrationFinished.has(uid) ||
            migrationSkipped.has(uid)
        ) {

            return;

        }


        /*
         * Ordinary users/editors do not need
         * global /memory access.
         */

        if (!mayRunLegacyMigration()) {

            migrationSkipped.add(uid);

            return;

        }


        const flagUrl =
            `${root}/worktimeMigrations/` +
            `${encodeKey(uid)}.json`;


        const alreadyMigrated =
            await readJson(flagUrl);


        if (
            alreadyMigrated === true
        ) {

            migrationFinished.add(uid);

            return;

        }


        const legacyMemory =
            await getLegacyMemory();


        const records =
            Object.entries(
                legacyMemory || {}
            )
            .filter(
                ([, record]) =>
                    record?.userId === uid &&
                    record?.timestamp != null
            );


        const writes =
            records.map(
                ([recordId, record]) =>
                async () => {

                    const parts =
                        datePartsFromTimestamp(
                            record.timestamp
                        );


                    const target =
                        `${root}/worktime/` +
                        `${encodeKey(uid)}/` +
                        `${parts.year}/` +
                        `${parts.month}/` +
                        `${parts.day}/` +
                        `${encodeKey(recordId)}.json`;


                    await writeJson(
                        target,
                        "PUT",
                        record
                    );

                }
            );


        /*
         * Ne šaljemo stotine writeova
         * istovremeno.
         */

        for (
            let i = 0;
            i < writes.length;
            i += 40
        ) {

            await Promise.all(
                writes
                    .slice(i, i + 40)
                    .map(job => job())
            );

        }


        await writeJson(
            flagUrl,
            "PUT",
            true
        );


        migrationFinished.add(uid);

    }



    /*
    ============================================================
    RECORD HELPERS
    ============================================================
    */

    function flattenRecords(
        node,
        pathPrefix
    ) {

        const records = [];


        function walk(
            value,
            path
        ) {

            if (
                !value ||
                typeof value !== "object"
            ) {

                return;

            }


            if (
                value.type &&
                value.timestamp != null
            ) {

                const parts =
                    path
                        .split("/")
                        .filter(Boolean);


                const id =
                    decodeURIComponent(
                        parts[
                            parts.length - 1
                        ] || ""
                    );


                records.push({
                    ...value,

                    __id: id,

                    __path: path
                });


                return;

            }


            Object.entries(value)
                .forEach(
                    ([key, child]) => {

                        walk(
                            child,

                            `${path}/${encodeKey(key)}`
                        );

                    }
                );

        }


        walk(
            node,
            pathPrefix
        );


        return records;

    }



    function stripMeta(record) {

        const copy = {
            ...record
        };

        delete copy.__id;
        delete copy.__path;

        return copy;

    }



    /*
    ============================================================
    READ WORKTIME
    ============================================================
    */

    async function getAll(uid) {

        if (!uid) {
            return [];
        }


        await ensureMigrated(uid);


        const path =
            `/worktime/${encodeKey(uid)}`;


        const data =
            await readJson(
                `${root}${path}.json`
            );


        return flattenRecords(
            data,
            path
        )
        .sort(
            (a, b) =>
                Number(a.timestamp) -
                Number(b.timestamp)
        );

    }



    async function getAllAsObject(uid) {

        const records =
            await getAll(uid);


        if (!records.length) {

            return null;

        }


        const result = {};


        records.forEach(
            record => {

                result[
                    record.__id
                ] =
                    stripMeta(record);

            }
        );


        return result;

    }



    async function getMonth(
        uid,
        year,
        monthIndex
    ) {

        if (!uid) {
            return [];
        }


        await ensureMigrated(uid);


        const month =
            pad2(
                Number(monthIndex) + 1
            );


        const path =
            `/worktime/${encodeKey(uid)}/` +
            `${year}/${month}`;


        const data =
            await readJson(
                `${root}${path}.json`
            );


        return flattenRecords(
            data,
            path
        )
        .sort(
            (a, b) =>
                Number(a.timestamp) -
                Number(b.timestamp)
        );

    }



    async function getDay(
        uid,
        year,
        monthIndex,
        day
    ) {

        if (!uid) {
            return [];
        }


        await ensureMigrated(uid);


        const month =
            pad2(
                Number(monthIndex) + 1
            );


        const dayKey =
            pad2(day);


        const path =
            `/worktime/${encodeKey(uid)}/` +
            `${year}/${month}/${dayKey}`;


        const data =
            await readJson(
                `${root}${path}.json`
            );


        return flattenRecords(
            data,
            path
        )
        .sort(
            (a, b) =>
                Number(a.timestamp) -
                Number(b.timestamp)
        );

    }



    /*
    ============================================================
    COMPANY SNAPSHOT
    ============================================================
    */

    async function enrichWithCompany(
        uid,
        record
    ) {

        if (
            Object.prototype.hasOwnProperty.call(
                record,
                "company"
            )
        ) {

            return record;

        }


        try {

            const profile =
                await getUserProfile(uid);


            return {

                ...record,

                company:
                    profile?.company ||
                    null

            };


        } catch (error) {

            console.warn(
                "Could not add company snapshot to worktime record:",
                error
            );


            return record;

        }

    }



    /*
    ============================================================
    ADD RECORD
    ============================================================
    */

    async function addRecord(
        uid,
        record
    ) {

        if (
            !uid ||
            !record?.timestamp
        ) {

            throw new Error(
                "User and timestamp are required for worktime record."
            );

        }


        await ensureMigrated(uid);


        const parts =
            datePartsFromTimestamp(
                record.timestamp
            );


        const dayPath =
            `/worktime/${encodeKey(uid)}/` +
            `${parts.year}/` +
            `${parts.month}/` +
            `${parts.day}`;


        const payload =
            await enrichWithCompany(
                uid,
                {
                    ...record,
                    userId: uid
                }
            );


        const response =
            await writeJson(
                `${root}${dayPath}.json`,
                "POST",
                payload
            );


        const json =
            await response.json();


        const id =
            json?.name;


        if (!id) {

            throw new Error(
                "Firebase did not return a worktime record id."
            );

        }


        return {

            ...payload,

            __id: id,

            __path:
                `${dayPath}/${encodeKey(id)}`

        };

    }



    /*
    ============================================================
    UPDATE RECORD
    ============================================================
    */

    async function updateRecord(
        record,
        updates
    ) {

        if (!record?.__path) {

            throw new Error(
                "Worktime record path is missing."
            );

        }


        await writeJson(
            `${root}${record.__path}.json`,
            "PATCH",
            updates
        );


        return {

            ...record,

            ...updates

        };

    }



    /*
    ============================================================
    FAKE RESPONSE FOR LEGACY worktime.js
    ============================================================
    */

    function jsonResponse(
        data,
        status = 200
    ) {

        return new Response(
            JSON.stringify(data),

            {
                status,

                headers: {
                    "Content-Type":
                        "application/json"
                }
            }
        );

    }



    /*
    ============================================================
    PUBLIC API
    ============================================================
    */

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
    ============================================================
    LEGACY /memory COMPATIBILITY BRIDGE
    ============================================================

    worktime.js još uvijek koristi:

    GET  /memory.json
    POST /memory.json

    Te pozive ovdje presrećemo.

    Firebase request koji ide kroz firebaseFetch()
    dobije ?auth=TOKEN i zato se NE poklapa s
    čistim legacyMemoryUrl.

    Tako firebaseFetch može normalno doći
    do nativeFetch bez rekurzije.
    ============================================================
    */

    window.fetch =
    async function(
        input,
        init = undefined
    ) {

        const url =

            typeof input === "string"

                ? input

                : input?.url;


        const method =
            String(

                init?.method ||

                (
                    typeof input !== "string"
                        ? input?.method
                        : "GET"
                ) ||

                "GET"

            ).toUpperCase();



        if (
            String(url || "") ===
            legacyMemoryUrl
        ) {


            /*
            ========================
            GET /memory.json
            ========================
            */

            if (
                method === "GET"
            ) {

                const uid =
                    window.currentUser?.uid;


                if (!uid) {

                    return jsonResponse(
                        null
                    );

                }


                try {

                    return jsonResponse(

                        await getAllAsObject(
                            uid
                        )

                    );


                } catch (error) {

                    console.error(
                        "Worktime compatibility read failed:",
                        error
                    );


                    return jsonResponse(

                        {
                            error:
                                error.message
                        },

                        500

                    );

                }

            }



            /*
            ========================
            POST /memory.json
            ========================
            */

            if (
                method === "POST"
            ) {

                try {

                    let body =
                        init?.body;


                    if (
                        body == null &&
                        typeof input !== "string" &&
                        input?.clone
                    ) {

                        body =
                            await input
                                .clone()
                                .text();

                    }


                    const record =

                        typeof body === "string"

                            ? JSON.parse(body)

                            : body;


                    const uid =
                        record?.userId;


                    if (!uid) {

                        return jsonResponse(

                            {
                                error:
                                    "Missing userId."
                            },

                            400

                        );

                    }


                    const saved =
                        await addRecord(
                            uid,
                            record
                        );


                    return jsonResponse({

                        name:
                            saved.__id

                    });


                } catch (error) {

                    console.error(
                        "Worktime compatibility write failed:",
                        error
                    );


                    return jsonResponse(

                        {
                            error:
                                error.message
                        },

                        500

                    );

                }

            }

        }


        /*
         * Sve ostalo:
         * OpenStreetMap, slike, obični requestovi...
         */

        return nativeFetch(
            input,
            init
        );

    };

})();