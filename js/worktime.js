let pauseActive = false;
let activePauseKind = null;
let workActive = false;
let openMobileShift = null;
let workActionPending = false;
let reisezeitActive = false;
let reisezeitActionPending = false;
let currentWorkStateType = "";
let assignedProjectOptions = null;
let assignedProjectLoadPromise = null;
let assignedProjectUserId = null;
let workStateRevision = 0;

function isActiveWorkType(type) {
    return type === "START" || type === "PAUSE" || type === "ENDE_PAUSE";
}

function updateWorkButtons() {
    const startButton = document.getElementById("startButton");
    const stopButton = document.getElementById("stopButton");
    const pauseButton = document.getElementById("pauseButton");

    if (!startButton || !stopButton || !pauseButton) return;

    // worktime.js je jedini autoritet za stanje START/STOP/PAUSE.
    // EA CSS skriva cijeli blok dok stanje nije poznato; čim ovdje
    // postavimo stvarno stanje, blok mora biti vidljiv.
    document.documentElement.classList.add("ea-work-ready");

    if (workActive) {
        startButton.style.setProperty("display", "none", "important");
        stopButton.style.setProperty("display", "block", "important");
    } else {
        startButton.style.setProperty("display", "block", "important");
        stopButton.style.setProperty("display", "none", "important");
    }

    pauseButton.disabled = !workActive || workActionPending;
    pauseButton.classList.toggle("inactive", !workActive || workActionPending);

    const preview = window.mobileCompanySession?.preview;
    startButton.disabled = workActionPending || preview === true;
    stopButton.disabled = workActionPending || preview === true;
    if (preview) pauseButton.disabled = true;

    updateCigaretteButton();
    updateReisezeitButton();
}

function updateReisezeitButton() {
    const button = document.getElementById("reisezeitButton");
    if (!button) return;
    button.disabled = window.mobileCompanySession?.preview === true || reisezeitActionPending || !workActive || (pauseActive && !reisezeitActive);
    button.classList.toggle("active", reisezeitActive);
    button.textContent = reisezeitActive ? "🏁" : "🚗";
}

function updateCigaretteButton() {
    const button = document.getElementById("cigaretteButton");
    if (!button) return;

    const cigarettePauseActive = pauseActive && activePauseKind === "cigarette";
    const anotherPauseActive = pauseActive && !cigarettePauseActive;
    button.disabled = window.mobileCompanySession?.preview === true || workActionPending || !workActive || reisezeitActive || anotherPauseActive;
    button.classList.toggle("active", cigarettePauseActive);
    button.setAttribute("aria-pressed", cigarettePauseActive ? "true" : "false");
}

function updatePauseButtonText() {
    const pauseButton = document.getElementById("pauseButton");
    if (!pauseButton) return;
    const endPause = { de: "PAUSE BEENDEN", hr: "ZAVRŠI PAUZU", en: "END BREAK" };
    pauseButton.textContent = pauseActive ? (endPause[window.currentLanguage] || endPause.de) : t("pauseButton");
}

function normalizeProjectCompanyValue(value) {
    return String(value || "").trim().toLowerCase();
}

async function resolveCurrentUserCompanyKey() {
    const userData = window.currentUserData || {};
    if (userData.activeProjectCompanyKey) return userData.activeProjectCompanyKey;
    if (!userData.company) return null;

    const response = await fetch(`${FIREBASE_URL}/companies.json`);
    if (!response.ok) throw new Error("Companies could not be loaded.");

    const companies = await response.json() || {};
    const wanted = normalizeProjectCompanyValue(userData.company);
    const match = Object.entries(companies).find(([key, company]) =>
        [key, company?.name, company?.value, company?.companyId]
            .filter(Boolean)
            .some(value => normalizeProjectCompanyValue(value) === wanted)
    );

    return match?.[0] || null;
}

async function loadAssignedProjectOptions(force = false) {
    if (!window.currentUser?.uid) return [];

    const currentUid = window.currentUser.uid;
    if (assignedProjectUserId !== currentUid) {
        assignedProjectUserId = currentUid;
        assignedProjectOptions = null;
        assignedProjectLoadPromise = null;
    }

    if (!force && Array.isArray(assignedProjectOptions)) return assignedProjectOptions;
    if (!force && assignedProjectLoadPromise) return assignedProjectLoadPromise;

    assignedProjectLoadPromise = (async () => {
        const mobile = window.mobileCompanySession;
        if (mobile) {
            const read = async path => {
                const response = await window.firebaseFetch(`${FIREBASE_URL}/${mobile.companyPath}/${path}.json`);
                if (!response.ok) throw new Error("Projects could not be loaded.");
                return await response.json() || {};
            };
            const [projects, edits] = await Promise.all([read("projects"), read("edits/projects")]);
            const employeeId = mobile.employeeId;
            return Object.entries(projects).flatMap(([projectKey, project]) => {
                const edit = edits[projectKey];
                const team = edit?.board || project.team;
                const assignment = project.assignments?.[employeeId];
                const inactive = edit?.inactiveEmployees?.[employeeId];
                const assigned = team ? [team.supervisor, team.manager, team.secondManager, team.warehouseKeeper].includes(employeeId) ||
                    [team.leads, team.workers, team.ungroupedWorkers].some(group => Object.hasOwn(group || {}, employeeId))
                    : assignment || inactive === false;
                if (!assigned || (inactive === undefined ? assignment?.active === false : inactive !== false) ||
                    !window.isWerkregieProjectActive(project, edit)) return [];
                window.applyManagedProjectDetails(project, edit?.details);
                return [{
                    companyKey: mobile.companyId, projectKey, projectReference: projectKey,
                    projectName: project.name, location: project.location,
                    schedule: edit?.schedule ?? project.schedule,
                    positionKey: "", positionName: window.currentUserData?.position || ""
                }];
            }).sort((a, b) => a.projectName.localeCompare(b.projectName, window.currentLanguage));
        }
        const companyKey = await resolveCurrentUserCompanyKey();
        if (!companyKey) return [];

        const response = await fetch(`${FIREBASE_URL}/companies/${encodeURIComponent(companyKey)}/projects.json`);
        if (!response.ok) throw new Error("Projects could not be loaded.");

        const projects = await response.json() || {};
        const uid = window.currentUser.uid;

        return Object.entries(projects)
            .filter(([, project]) => window.isWerkregieProjectActive(project) && project?.assignments?.[uid])
            .map(([projectKey, project]) => {
                const assignment = project.assignments[uid] || {};
                return {
                    companyKey,
                    projectKey,
                    projectReference: project.projectReference || projectKey,
                    projectName: project.name || "",
                    location: project.location || "",
                    positionKey: assignment.positionKey || "",
                    positionName: assignment.positionName || assignment.positionKey || ""
                };
            })
            .sort((a, b) => String(a.projectReference).localeCompare(String(b.projectReference), undefined, { numeric: true }));
    })();

    try {
        assignedProjectOptions = await assignedProjectLoadPromise;
        if (window.mobileCompanySession && window.currentUser?.uid === currentUid) {
            const selected = assignedProjectOptions.find(option => option.projectKey === window.currentUserData?.activeProject) ||
                assignedProjectOptions[0];
            window.currentUserData = {
                ...window.currentUserData,
                activeProject: selected?.projectKey || "",
                activeProjectName: selected?.projectName || "",
                activeProjectCompanyKey: selected?.companyKey || ""
            };
        }
        return assignedProjectOptions;
    } finally {
        assignedProjectLoadPromise = null;
    }
}

function invalidateAssignedProjectOptions() {
    assignedProjectOptions = null;
    assignedProjectLoadPromise = null;
}

window.invalidateAssignedProjectOptions = invalidateAssignedProjectOptions;

async function getOpenMobileProjectSchedule(projectKey) {
    const mobile = window.mobileCompanySession;
    if (!mobile || !projectKey) return null;
    const project = encodeURIComponent(projectKey);
    const paths = [`edits/projects/${project}/schedule`, `projects/${project}/schedule`];
    for (const path of paths) {
        const response = await window.firebaseFetch(FIREBASE_URL + "/" + mobile.companyPath + "/" + path + ".json");
        if (!response.ok) continue;
        const schedule = await response.json();
        if (schedule) return schedule;
    }
    return null;
}

async function getActiveProjectSnapshot(force = false) {
    const options = await loadAssignedProjectOptions(force);
    const activeReference = window.currentUserData?.activeProject || "";
    const activeCompany = window.currentUserData?.activeProjectCompanyKey || "";

    return options.find(project =>
        project.projectReference === activeReference &&
        (!activeCompany || project.companyKey === activeCompany)
    ) || options.find(project => project.projectReference === activeReference) || null;
}

function useGpsForCurrentUser() {
    const userData = window.currentUserData || {};
    return userData.createdManually === true || userData.useGps === true;
}

async function changeActiveProject(projectKey) {
    const selected = (assignedProjectOptions || []).find(project => project.projectKey === projectKey);
    if (!selected || !window.currentUser?.uid) return;

    const updates = {
        activeProject: selected.projectReference,
        activeProjectName: selected.projectName,
        projectPosition: selected.positionKey,
        projectPositionName: selected.positionName,
        activeProjectCompanyKey: selected.companyKey
    };

    const mobile = window.mobileCompanySession;
    const path = mobile ? `${mobile.companyPath}/mobilePreferences/${encodeURIComponent(mobile.employeeId)}`
        : `users/${encodeURIComponent(window.currentUser.uid)}`;
    const savePreference = mobile ? window.firebaseFetch : fetch;
    const response = mobile?.preview ? null : await savePreference(`${FIREBASE_URL}/${path}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates)
    });

    if (response && !response.ok) throw new Error("Active project could not be saved.");

    window.currentUserData = {
        ...(window.currentUserData || {}),
        ...updates
    };

    updateUserStateText(currentWorkStateType);
}

function appendProjectDisplay(userInfo, projectReference, projectName) {
    const mobile = window.mobileCompanySession;
    const projectMain = mobile ? projectName : [projectReference, projectName].filter(Boolean).join(" · ");
    if (!projectMain && !mobile) return;

    const appendLocationLine = (container, location) => {
        if (!location) return;
        const label = typeof location === "string" ? location : [
            [location.street, location.houseNumber].filter(Boolean).join(" "),
            [location.postalCode, location.city].filter(Boolean).join(" ")
        ].filter(Boolean).join(", ");
        if (!label) return;
        const locationRow = document.createElement("div");
        locationRow.className = "user-project-location-row";

        const address = document.createElement("span");
        address.className = "user-project-location";
        address.textContent = label;

        const gpsStatus = document.createElement("span");
        gpsStatus.id = "gpsStatus";
        gpsStatus.className = "user-project-gps-status";
        const gpsEnabled = useGpsForCurrentUser();
        gpsStatus.textContent = gpsEnabled ? "📍 🟢" : "📍 🔴";
        gpsStatus.setAttribute("aria-label", gpsEnabled ? "GPS on" : "GPS off");

        locationRow.append(address, gpsStatus);
        container.appendChild(locationRow);
    };

    const project = document.createElement("div");
    project.className = "user-project-info";

    const options = assignedProjectOptions;
    if (!Array.isArray(options)) {
        project.textContent = projectMain;
        userInfo.appendChild(project);
        void loadAssignedProjectOptions()
            .then(() => updateUserStateText(currentWorkStateType))
            .catch(error => console.error("Assigned projects load failed:", error));
        return;
    }

    if (!options.length || (!mobile && options.length === 1)) {
        project.textContent = projectMain || (mobile ? t("mobileNoProjects") : "");
        appendLocationLine(project, options[0]?.location || "");
        userInfo.appendChild(project);
        return;
    }

    const select = document.createElement("select");
    select.className = "user-project-select";
    select.setAttribute("aria-label", t("demoLabelProject"));
    select.disabled = options.length === 1;
    if (mobile) {
        const label = document.createElement("label");
        select.id = "workerAssignedProject";
        label.htmlFor = select.id;
        label.className = "user-project-label";
        localizeText(label, "demoLabelProject");
        project.appendChild(label);
    }

    options.forEach(optionData => {
        const option = document.createElement("option");
        option.value = optionData.projectKey;
        option.textContent = mobile ? optionData.projectName :
            [optionData.projectReference, optionData.projectName].filter(Boolean).join(" · ");
        if (optionData.projectReference === projectReference) option.selected = true;
        select.appendChild(option);
    });

    select.onchange = async () => {
        select.disabled = true;
        try {
            await changeActiveProject(select.value);
        } catch (error) {
            console.error("Active project change failed:", error);
            alert(t("mobileProjectChangeError"));
            updateUserStateText(currentWorkStateType);
        }
    };

    const selectedProject = options.find(option => option.projectReference === projectReference) || options[0];

    project.appendChild(select);
    appendLocationLine(project, selectedProject?.location || "");
    userInfo.appendChild(project);
}

function updateUserStateText(type) {
    const userInfo = document.getElementById("userInfo");
    const user = window.currentUser;
    if (!userInfo || !user) return;

    currentWorkStateType = type || currentWorkStateType || "";

    const name =
        window.currentUserData?.displayName ||
        [
            window.currentUserData?.firstName,
            window.currentUserData?.lastName
        ].filter(Boolean).join(" ") ||
        user.displayName ||
        user.email ||
        "";

    const projectReference = window.currentUserData?.activeProject || "";
    const projectName = window.currentUserData?.activeProjectName || "";

    let stateText = "";
    if (currentWorkStateType === "START" || currentWorkStateType === "ENDE_PAUSE") stateText = "● Arbeitszeit";
    else if (currentWorkStateType === "PAUSE") stateText = "● Pause";
    // STOP is already represented by the main START/STOP controls; keep the header clean.

    userInfo.replaceChildren();
    const identity = document.createElement("div");
    identity.className = "worker-name";
    identity.textContent = name;
    userInfo.appendChild(identity);

    appendProjectDisplay(userInfo, projectReference, projectName);

    if (stateText) {
        const state = document.createElement("div");
        state.className = "user-work-state";
        state.textContent = stateText;
        userInfo.appendChild(state);
    }
}



function getCurrentWorkerName() {
    const user = window.currentUser;

    return (
        window.currentUserData?.displayName ||
        [
            window.currentUserData?.firstName,
            window.currentUserData?.lastName
        ].filter(Boolean).join(" ") ||
        user?.displayName ||
        "-"
    );
}

function showStartConfirmation(record) {
    const address = record.address;
    let locationText = typeof address === "string" ? address.trim() : "";
    if (!locationText && address && typeof address === "object") {
        locationText = [
            [address.street, address.houseNumber].filter(Boolean).join(" "),
            [address.postalCode, address.city].filter(Boolean).join(" ")
        ].filter(Boolean).join(", ");
    }
    const { latitude, longitude } = record.location || {};
    if (!locationText && Number.isFinite(latitude) && Number.isFinite(longitude)) {
        locationText = `${t("workStartGpsRecorded")} (${latitude.toFixed(5)}, ${longitude.toFixed(5)})`;
    }
    window.showWerkregieNotice({
        title: t("workStartTitle"),
        message: t("workStartVerify"),
        details: [
            [t("demoLabelEmployee"), getCurrentWorkerName()],
            [t("workStartTime"), record.dateTime],
            [t("workStartLocation"), locationText || t("workStartLocationUnavailable")]
        ]
    });
}

async function getUserRecords(userId) {
    if (!userId) return [];

    let records;

    if (window.WorktimeStore && typeof window.WorktimeStore.getAll === "function") {
        records = await window.WorktimeStore.getAll(userId);
    } else {
        const response = await fetch(`${FIREBASE_URL}/memory.json`);
        if (!response.ok) throw new Error("Firebase nije vratio podatke.");
        const data = await response.json();
        records = Object.values(data || {}).filter(record => record.userId === userId);
    }

    return records
        .filter(record => record && record.timestamp != null)
        .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
}

async function getRecentStateRecords(userId) {
    if (!userId) return [];

    if (window.WorktimeStore && typeof window.WorktimeStore.getDay === "function") {
        const today = new Date();
        const yesterday = new Date(today);
        yesterday.setDate(today.getDate() - 1);

        const [yesterdayRecords, todayRecords] = await Promise.all([
            window.WorktimeStore.getDay(
                userId,
                yesterday.getFullYear(),
                yesterday.getMonth(),
                yesterday.getDate()
            ),
            window.WorktimeStore.getDay(
                userId,
                today.getFullYear(),
                today.getMonth(),
                today.getDate()
            )
        ]);

        return [...yesterdayRecords, ...todayRecords]
            .filter(record => record && record.timestamp != null)
            .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
    }

    return getUserRecords(userId);
}

function latestRecord(records) {
    return records.length ? records[records.length - 1] : null;
}

function latestSession(records) {
    if (!records.length) return { start: null, stop: null, records: [] };

    const sorted = [...records].sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
    let startIndex = -1;

    for (let i = sorted.length - 1; i >= 0; i -= 1) {
        if (sorted[i].type === "START") {
            startIndex = i;
            break;
        }
    }

    if (startIndex < 0) return { start: null, stop: null, records: [] };

    const sessionStart = sorted[startIndex];
    const stop = sorted.slice(startIndex + 1).find(record => record.type === "STOP") || null;
    const endTimestamp = stop ? Number(stop.timestamp) : Infinity;
    const sessionRecords = sorted.filter(record =>
        Number(record.timestamp) >= Number(sessionStart.timestamp) &&
        Number(record.timestamp) <= endTimestamp
    );

    return { start: sessionStart, stop, records: sessionRecords };
}

async function syncStateFromServer(userId) {
    const revisionAtStart = workStateRevision;
    const records = await getUserRecords(userId);

    // A newer local action (or an action still being saved) wins over an in-flight read.
    if (
        revisionAtStart !== workStateRevision ||
        workActionPending ||
        reisezeitActionPending
    ) return records;

    const lastWork = [...records].reverse().find(record =>
        ["START", "STOP", "PAUSE", "ENDE_PAUSE"].includes(record.type)
    ) || null;

    workActive = !!lastWork && isActiveWorkType(lastWork.type);
    openMobileShift = workActive && window.mobileCompanySession ? latestSession(records).start : null;
    pauseActive = !!lastWork && lastWork.type === "PAUSE";
    activePauseKind = pauseActive ? (lastWork.pauseKind || null) : null;

    const lastReiseStart = [...records].reverse().find(record => record.type === "REISE_START");
    const lastReiseStop = [...records].reverse().find(record => record.type === "REISE_STOP");
    reisezeitActive = !!lastReiseStart && (!lastReiseStop || Number(lastReiseStart.timestamp) > Number(lastReiseStop.timestamp));

    if (lastWork) updateUserStateText(lastWork.type);
    updateWorkButtons();
    updatePauseButtonText();
    updateReisezeitButton();

    return records;
}

async function refreshMainAppState() {
    const userId = window.currentUser?.uid;
    if (!userId) return;

    const revisionAtStart = workStateRevision;
    try {
        const records = await syncStateFromServer(userId);
        if (
            revisionAtStart === workStateRevision &&
            !workActionPending &&
            !reisezeitActionPending
        ) {
            if (typeof window.refreshTodaySummaryFromRecords === "function") {
                window.refreshTodaySummaryFromRecords(records);
            } else if (typeof window.loadTodaySummary === "function") {
                // Early-login fallback before the richer renderer is installed.
                await window.loadTodaySummary();
            }
        }
    } catch (error) {
        console.error("Main app state refresh failed:", error);
    }
}

window.refreshMainAppState = refreshMainAppState;

async function checkPauseState(userId) {
    try {
        await syncStateFromServer(userId);
    } catch (error) {
        console.error("Greška pri provjeri pauze:", error);
    }
}

async function checkWorkState(userId) {
    try {
        await syncStateFromServer(userId);
    } catch (error) {
        console.error("Greška pri provjeri rada:", error);
        workActive = false;
        pauseActive = false;
        activePauseKind = null;
        updateWorkButtons();
        updatePauseButtonText();
        updateCigaretteButton();
    }
}

function formatTodayTime(timestamp) {
    const date = new Date(Number(timestamp));
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

async function loadTodaySummary() {
    const arrivalElement = document.getElementById("todayArrival");
    const pauseElement = document.getElementById("todayPause");
    const departureElement = document.getElementById("todayDeparture");
    const reisezeitElement = document.getElementById("todayReisezeit");

    if (!arrivalElement || !pauseElement || !departureElement || !reisezeitElement) return;

    arrivalElement.textContent = "—";
    pauseElement.textContent = "—";
    departureElement.textContent = "—";
    reisezeitElement.textContent = "—";

    const user = window.currentUser;
    if (!user) return;

    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const tomorrow = new Date(today);
        tomorrow.setDate(today.getDate() + 1);

        const todayRecords = (await getUserRecords(user.uid))
            .filter(record =>
                Number(record.timestamp) >= today.getTime() &&
                Number(record.timestamp) < tomorrow.getTime()
            )
            .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));

        const arrivals = [];
        const departures = [];
        const pauses = [];
        const reisezeiten = [];

        let sessionActive = false;
        let reiseStart = null;
        let pauseStart = null;

        for (const record of todayRecords) {
            if (record.type === "REISE_START") {
                reiseStart = record;
                continue;
            }

            if (record.type === "REISE_STOP" && reiseStart) {
                const durationMinutes = Math.round((Number(record.timestamp) - Number(reiseStart.timestamp)) / 60000);
                reisezeiten.push(`${formatTodayTime(reiseStart.timestamp)} (${durationMinutes} min)`);
                reiseStart = null;
                continue;
            }

            if (record.type === "START") {
                arrivals.push(formatTodayTime(record.timestamp));
                sessionActive = true;
                pauseStart = null;
                continue;
            }

            if (record.type === "PAUSE" && sessionActive) {
                pauseStart = record;
                continue;
            }

            if (record.type === "ENDE_PAUSE" && sessionActive && pauseStart) {
                const durationMinutes = Math.round(
                    (Number(record.timestamp) - Number(pauseStart.timestamp)) / 60000
                );

                pauses.push(
                    `${formatTodayTime(pauseStart.timestamp)} (${durationMinutes} min)`
                );

                pauseStart = null;
                continue;
            }

            if (record.type === "STOP" && sessionActive) {
                if (pauseStart) {
                    const durationMinutes = Math.round(
                        (Number(record.timestamp) - Number(pauseStart.timestamp)) / 60000
                    );

                    pauses.push(
                        `${formatTodayTime(pauseStart.timestamp)} (${durationMinutes} min)`
                    );

                    pauseStart = null;
                }

                departures.push(formatTodayTime(record.timestamp));
                sessionActive = false;
            }
        }

        if (pauseStart) {
            pauses.push(`${formatTodayTime(pauseStart.timestamp)} (…)`);
        }
        if (reiseStart) {
            reisezeiten.push(`${formatTodayTime(reiseStart.timestamp)} (…)`);
        }

        if (arrivals.length) {
            arrivalElement.textContent = arrivals.join(", ");
        }

        if (pauses.length) {
            pauseElement.textContent = pauses.join(", ");
        }

        if (reisezeiten.length) {
            reisezeitElement.textContent = reisezeiten.join(", ");
        }

        if (departures.length) {
            departureElement.textContent = departures.join(", ");
        }

    } catch (error) {
        console.error("Greška pri učitavanju današnjeg pregleda:", error);
    }
}



async function getAddressFromCoordinates(latitude, longitude) {
    const url =
        `https://nominatim.openstreetmap.org/reverse` +
        `?format=jsonv2` +
        `&lat=${latitude}` +
        `&lon=${longitude}` +
        `&zoom=18` +
        `&addressdetails=1` +
        `&accept-language=de`;

    const response = await fetch(url);
    if (!response.ok) throw new Error("Greška pri dohvaćanju adrese.");

    const data = await response.json();
    const a = data.address || {};
    return `${a.road || ""} ${a.house_number || ""}, ${a.city || a.town || a.village || ""}, ${a.postcode || ""}`;
}

function setStatus(message, error = false) {
    const status = document.getElementById("status");
    if (!status) return;
    status.textContent = message;
    status.style.color = error ? "#d62828" : "#555";
}

async function saveWorktimeRecord(userId, record) {
    if (window.WorktimeStore && typeof window.WorktimeStore.addRecord === "function") {
        return await window.WorktimeStore.addRecord(userId, record);
    }

    const response = await fetch(`${FIREBASE_URL}/memory.json`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record)
    });

    if (!response.ok) throw new Error("Firebase nije prihvatio zapis.");
    return await response.json();
}

async function refreshWorktimeDisplay(userId) {
    const results = await Promise.allSettled([
        loadMemory(),
        loadTodaySummary()
    ]);

    results.forEach(result => {
        if (result.status === "rejected") {
            console.error("Greška pri osvježavanju prikaza:", result.reason);
        }
    });
}

async function addRecord(type, pauseMinutes = null, metadata = null) {
    const user = window.currentUser;

    if (!user) {
        alert(t("workSignInRequired"));
        return;
    }

    // Zaštita od dvoklika / double-tapa.
    if (workActionPending) {
        return;
    }

    // Vraćamo provjerenu lokalnu logiku.
    // Server se više NE čita prije spremanja zapisa.
    if (type === "START" && workActive) {
        setStatus("Rad je već pokrenut.", true);
        return;
    }

    if (type === "STOP" && !workActive) {
        setStatus("Rad nije pokrenut.", true);
        return;
    }

    if (
        (type === "PAUSE" || type === "ENDE_PAUSE") &&
        !workActive
    ) {
        setStatus("Rad nije pokrenut.", true);
        return;
    }

    const stopClickedAt = type === "STOP" ? Date.now() : null;
    let workDiary = null;
    if (type === "STOP") {
        workDiary = await window.WorkDiaryForm.open();
        if (!workDiary) return;
        if (workActionPending || !workActive || window.currentUser?.uid !== user.uid) return;
    }

    workActionPending = true;
    workStateRevision += 1;
    updateWorkButtons();

    const userId = user.uid;

    const processingText =
        type === "START" ? "Pokretanje rada..." :
        type === "STOP" ? "Zaustavljanje rada..." :
        "Spremanje...";

    try {
        await processing(processingText, async () => {
            let startProject = null;
            if (type === "START" && window.mobileCompanySession) {
                const previousProject = window.currentUserData?.activeProject;
                startProject = await getActiveProjectSnapshot(true);
                if (!startProject || (previousProject && startProject.projectKey !== previousProject)) {
                    updateUserStateText(currentWorkStateType);
                    setStatus(t(startProject ? "projectChooseActive" : "mobileNoProjects"), true);
                    return;
                }
            }
            const now = new Date(stopClickedAt ?? Date.now());

            const day = String(now.getDate()).padStart(2, "0");
            const month = String(now.getMonth() + 1).padStart(2, "0");
            const year = now.getFullYear();

            const hours = String(now.getHours()).padStart(2, "0");
            const minutes = String(now.getMinutes()).padStart(2, "0");

            const dateTime =
                `${day}/${month}/${year} ${hours}:${minutes}`;

            let location = null;
            let address = null;
            let locationSource = null;
            const shift = window.mobileCompanySession && (type === "START" ? startProject : openMobileShift);
            let projectKey = shift?.projectKey || shift?.projectId || null;
            let projectReference = shift?.projectReference || projectKey || window.currentUserData?.activeProject || null;
            let projectCompanyKey = shift?.companyKey || shift?.projectCompanyKey || window.currentUserData?.activeProjectCompanyKey || null;

            if (type === "START" || type === "STOP") {
                if (useGpsForCurrentUser()) {
                    locationSource = "gps";
                    try {
                        const position = await new Promise((resolve, reject) => {
                            navigator.geolocation.getCurrentPosition(
                                resolve,
                                reject,
                                {
                                    enableHighAccuracy: true,
                                    timeout: 10000,
                                    maximumAge: 0
                                }
                            );
                        });

                        location = {
                            latitude: position.coords.latitude,
                            longitude: position.coords.longitude,
                            accuracy: position.coords.accuracy
                        };

                        // If reverse geocoding fails, the mandatory GPS measurement is still valid.
                        try {
                            address = await getAddressFromCoordinates(
                                location.latitude,
                                location.longitude
                            );
                        } catch (addressError) {
                            console.warn("Address lookup failed; storing GPS measurement without address:", addressError);
                            address = null;
                        }
                    } catch (error) {
                        console.error("GPS error:", error);
                        setStatus("Nije moguće dobiti GPS lokaciju.", true);
                        alert(t("workGpsUnavailable"));
                        return;
                    }
                } else {
                    locationSource = "project";
                    const project = startProject || await getActiveProjectSnapshot();
                    projectKey ||= project?.projectKey || null;
                    projectReference ||= project?.projectReference || null;
                    projectCompanyKey ||= project?.companyKey || null;
                    address = type === "STOP" && shift
                        ? shift.address || (project?.projectKey === projectKey ? project.location : null)
                        : project?.location || null;

                    if (!address && !(type === "STOP" && window.mobileCompanySession && projectKey)) {
                        const message = typeof t === "function"
                            ? t("projectAddressMissingForWork")
                            : "Active project has no address.";
                        setStatus(message, true);
                        alert(message);
                        return;
                    }
                }
            }

            let pauseKind = metadata?.pauseKind;
            if (type === "PAUSE" && pauseKind === "lunch" && window.mobileCompanySession) {
                const active = await getActiveProjectSnapshot(true);
                projectKey ||= active?.projectKey || null;
                projectReference ||= active?.projectReference || null;
                projectCompanyKey ||= active?.companyKey || null;
                const schedule = active?.projectKey === projectKey ? active.schedule : (shift?.schedule ?? await getOpenMobileProjectSchedule(projectKey));
                pauseKind = window.ProjectReportData?.lunchKind(schedule, now.getDay()) || "lunch";
            }
            const timestamp = now.getTime();

const record = {
    userId,
    dateTime,
    type,
    pauseMinutes,
    timestamp,
    location,
    address,
    locationSource,
    projectKey,
    projectReference,
    projectCompanyKey,
    ...(workDiary ? { workDiary } : {}),
    ...(type === "PAUSE" && pauseKind ? { pauseKind } : {})
};

setStatus("Spremam na server...");

if (type === "STOP") {

    // Ako je pauza aktivna, zatvori je na isti timestamp kao STOP.
    if (pauseActive) {
        await saveWorktimeRecord(userId, {
            userId,
            dateTime,
            type: "ENDE_PAUSE",
            pauseMinutes: null,
            timestamp,
            location: null,
            address: null
        });
    }

    // Ako je Reisezeit aktivan, zatvori ga na isti timestamp kao STOP.
    if (reisezeitActive) {
        await saveWorktimeRecord(userId, {
            userId,
            dateTime,
            type: "REISE_STOP",
            pauseMinutes: null,
            timestamp,
            location: null,
            address: null
        });
    }
}

// STOP se sprema zadnji.
await saveWorktimeRecord(userId, record);

            // Tek nakon potvrđenog spremanja mijenjamo lokalno stanje.
            if (type === "START") {
                if (window.mobileCompanySession) openMobileShift = { ...record, schedule: startProject?.schedule };
                workActive = true;
                pauseActive = false;
                activePauseKind = null;
            } else if (type === "STOP") {
                openMobileShift = null;
                workActive = false;
                pauseActive = false;
                activePauseKind = null;
                reisezeitActive = false;
            } else if (type === "PAUSE") {
                workActive = true;
                pauseActive = true;
                activePauseKind = pauseKind || null;
            } else if (type === "ENDE_PAUSE") {
                workActive = true;
                pauseActive = false;
                activePauseKind = null;
            }

            updateUserStateText(type);
            updateWorkButtons();
            updatePauseButtonText();
            updateCigaretteButton();
            updateReisezeitButton();

            // Prikaz gumba je već promijenjen lokalno i ne ovisi o refreshu.
            document.documentElement.classList.add("ea-work-ready");

            setStatus("✓ Spremljeno na server.");

            // Statistika nikada ne blokira worktime spremanje.
            if (window.UsageTracker) {
                void window.UsageTracker.logAction(type);
            }

            // Potvrda se prikazuje samo za uspješan START i pokazuje
            // upravo one podatke koji su spremljeni u Firebase.
            if (type === "START") {
                showStartConfirmation(record);
            }

            // Refresh ne smije pretvoriti uspješno spremanje u lažnu grešku.
            try {
                await refreshWorktimeDisplay(userId);
            } catch (refreshError) {
                console.error(
                    "Zapis je spremljen, ali prikaz nije osvježen:",
                    refreshError
                );
            }
        });

    } catch (error) {
        console.error("Greška pri spremanju zapisa:", error);
        setStatus("Greška pri spremanju na server.", true);
        alert(t("workSaveError"));

    } finally {
        workActionPending = false;
        updateWorkButtons();
        updatePauseButtonText();
        updateCigaretteButton();
        updateReisezeitButton();
    }
}

async function toggleReisezeit() {
    const user = window.currentUser;
    
    if (!user || reisezeitActionPending) return;

if (!workActive) {
    setStatus("Rad nije pokrenut.", true);
    alert(t("workTravelRequiresStart"));
    return;
}

if (!reisezeitActive && pauseActive) {
    setStatus("Prvo završite pauzu.", true);
    alert(t("workTravelDuringBreak"));
    return;
}

reisezeitActionPending = true;
    workStateRevision += 1;

    updateReisezeitButton();
    const type = reisezeitActive ? "REISE_STOP" : "REISE_START";

    try {
        const now = new Date();
        const record = {
            userId: user.uid,
            dateTime: `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
            type,
            pauseMinutes: null,
            timestamp: now.getTime(),
            location: null,
            address: null
        };

        const saveAction = async () => saveWorktimeRecord(user.uid, record);
        if (typeof processing === "function") await processing(type === "REISE_START" ? "Reisezeit starten..." : "Reisezeit beenden...", saveAction);
        else await saveAction();

        reisezeitActive = type === "REISE_START";
        updateReisezeitButton();
        updateCigaretteButton();
        await loadTodaySummary();
        if (typeof loadMemory === "function") await loadMemory();
    } catch (error) {
        console.error("Reisezeit error:", error);
        alert(t("workTravelSaveError"));
    } finally {
        reisezeitActionPending = false;
        updateReisezeitButton();
        updateCigaretteButton();
    }
}

function toggleCigarettePause() {
    if (workActionPending) return;

    if (!workActive) {
        setStatus("Rad nije pokrenut.", true);
        return;
    }

    const cigarettePauseActive = pauseActive && activePauseKind === "cigarette";

    // A second click on the cigarette icon closes the cigarette pause
    // through the same ENDE_PAUSE event used by the normal pause button.
    if (cigarettePauseActive) {
        addRecord("ENDE_PAUSE");
        return;
    }

    if (pauseActive) {
        setStatus("Pauza je već aktivna.", true);
        return;
    }

    if (reisezeitActive) {
        setStatus("Prvo završite Reisezeit.", true);
        alert(t("workBreakDuringTravel"));
        return;
    }

    addRecord("PAUSE", null, { pauseKind: "cigarette" });
}

function togglePause() {
    if (workActionPending) return;

    if (!workActive) {
        setStatus("Rad nije pokrenut.", true);
        return;
    }

    // Ne dopuštamo pokretanje pauze dok traje Reisezeit.
    // Aktivna pauza se i dalje može normalno završiti.
    if (!pauseActive && reisezeitActive) {
        setStatus("Prvo završite Reisezeit.", true);
        alert(t("workBreakDuringTravel"));
        return;
    }

    addRecord(
        pauseActive
            ? "ENDE_PAUSE"
            : "PAUSE", null, pauseActive ? null : { pauseKind: "lunch" }
    );
}

async function loadMemory() {
    try {
        const user = window.currentUser;
        if (!user) {
            setStatus("Niste prijavljeni.", true);
            return;
        }

        const entries = await getUserRecords(user.uid);
        const table = document.getElementById("records");
        if (!table) return;

        table.innerHTML = "";

        if (!entries.length) {
            setStatus("Memorija je prazna.");
            return;
        }

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const fourDaysAgo = new Date(today);
        fourDaysAgo.setDate(today.getDate() - 3);

        const filteredByDate = entries
            .filter(record => new Date(Number(record.timestamp)) >= fourDaysAgo)
            .sort((a, b) => Number(b.timestamp) - Number(a.timestamp));

        filteredByDate.forEach(record => {
            if (record.userId && record.dateTime && record.type) {
                appendRecord(record, entries);
            }
        });

        setStatus(`✓ Učitano ${filteredByDate.length} zapisa sa servera.`);
    } catch (error) {
        console.error("Greška pri učitavanju memorije:", error);
        setStatus("Greška pri učitavanju prikaza.", true);
    }
}

function appendRecord(record, allRecords) {
    const table = document.getElementById("records");
    if (!table) return;

    const row = document.createElement("tr");
    const dateCell = document.createElement("td");
    const typeCell = document.createElement("td");
    const locationCell = document.createElement("td");

    dateCell.textContent = record.dateTime || "";
    typeCell.textContent =
        record.type === "START" ? "🟢 START" :
        record.type === "STOP" ? "🔴 STOP" :
        record.type || "";

    if (record.type === "PAUSE") {
        typeCell.textContent = record.pauseKind === "cigarette" ? `🚬 ${t("workCigarette")}` : `🟠 ${t("demoLabelPause")}`;
    }

    if (record.type === "REISE_START") typeCell.textContent = "🚗 Reisezeit Start";
    if (record.type === "REISE_STOP") {
        const startRecord = allRecords
            .filter(r => r.type === "REISE_START" && Number(r.timestamp) < Number(record.timestamp))
            .sort((a, b) => Number(b.timestamp) - Number(a.timestamp))[0];

        if (startRecord) {
            const totalMinutes = Math.floor((Number(record.timestamp) - Number(startRecord.timestamp)) / 60000);
            typeCell.textContent = `🚗 Reisezeit ${Math.floor(totalMinutes / 60)}:${String(totalMinutes % 60).padStart(2, "0")}`;
        }
    }

    if (record.type === "ENDE_PAUSE") {
        const pauseRecord = allRecords
            .filter(r => r.type === "PAUSE" && Number(r.timestamp) < Number(record.timestamp))
            .sort((a, b) => Number(b.timestamp) - Number(a.timestamp))[0];

        if (pauseRecord) {
            const difference = Number(record.timestamp) - Number(pauseRecord.timestamp);
            const totalMinutes = Math.floor(difference / 60000);
            const pauseHours = Math.floor(totalMinutes / 60);
            const pauseMins = totalMinutes % 60;
            const pauseIcon = pauseRecord.pauseKind === "cigarette" ? "🚬" : "🟠";
            const pauseLabel = pauseRecord.pauseKind === "cigarette" ? t("workCigarette") : t("demoLabelPause");
            typeCell.textContent = `${pauseIcon} ${pauseLabel} ${String(pauseHours).padStart(2, "0")}:${String(pauseMins).padStart(2, "0")}`;
        }
    }

    if (record.type === "START") typeCell.className = "start-text";
    if (record.type === "STOP") typeCell.className = "stop-text";

    locationCell.textContent = record.address ? `📍 ${record.address}` : "-";

    row.appendChild(dateCell);
    row.appendChild(typeCell);
    row.appendChild(locationCell);
    table.appendChild(row);
}
