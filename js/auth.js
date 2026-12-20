import { initializeApp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js";
import {
    getAuth,
    connectAuthEmulator,
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    sendEmailVerification,
    EmailAuthProvider,
    reauthenticateWithCredential,
    updatePassword,
    signInWithPopup,
    getRedirectResult,
    GoogleAuthProvider,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";


const APP_VERSION = "1.ea.x";

const firebaseConfig = {
    apiKey: "AIzaSyBO_FIpSGEWdOJQB6uRm2cAszxO6weZ0P4",
    authDomain: "arbeitzeitde.firebaseapp.com",
    databaseURL: "https://arbeitzeitde-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "arbeitzeitde",
    storageBucket: "arbeitzeitde.firebasestorage.app",
    messagingSenderId: "186505142346",
    appId: "1:186505142346:web:9eb14ae93af3b93ac286b3"
};

const localHoursRun = window.WERKREGIE_LOCAL_HOURS === true;
const appConfig = localHoursRun ? { ...firebaseConfig, apiKey: "demo-werkregie-hours-key",
    authDomain: "localhost", projectId: window.WERKREGIE_HOURS_TEST_PROJECT, databaseURL: FIREBASE_URL } : firebaseConfig;
const app = initializeApp(appConfig);
const auth = getAuth(app);
const secondaryApp = initializeApp(appConfig, "Secondary");
const secondaryAuth = getAuth(secondaryApp);
if (localHoursRun) {
    connectAuthEmulator(auth, "http://127.0.0.1:9198", { disableWarnings: true });
    connectAuthEmulator(secondaryAuth, "http://127.0.0.1:9198", { disableWarnings: true });
}
const googleProvider = new GoogleAuthProvider();

const credentialRoles = ['radnik', 'grupovodja', 'voditelj', 'supervizor', 'moderator', 'direktor', 'admin', 'programer'];
const employeeLoginDomain = '@employee.werkregie.invalid';
let firstLoginSecret;
let firstChangeCleanup;
let freshPasswordChanged = false;
let manualPasswordChanged = false;


const assignableEmployeeRoles = ['radnik', 'grupovodja', 'voditelj', 'supervizor', 'moderator', 'direktor'];
window.canCreateCompanyEmployee = function (companyId) {
    return window.currentUserRole === 'programer' ||
        (['moderator', 'direktor'].includes(window.currentUserRole) && window.demoCompanySession?.companyId === companyId);
};

window.employeeRoleOptions = function () {
    return assignableEmployeeRoles.filter(role => window.canResetEmployeePassword(role));
};

window.canResetEmployeePassword = function (role) {
    return credentialRoles.includes(role) &&
        credentialRoles.indexOf(window.currentUserRole) > credentialRoles.indexOf(role);
};

async function employeeLoginAlias(email) {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email.toLowerCase()));
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('') + employeeLoginDomain;
}

async function employeeCredentialAction(data) {
    const current = auth.currentUser;
    if (!current) throw Object.assign(new Error('Sign-in required'), { code: 'functions/unauthenticated' });
    const token = await current.getIdToken();
    if (auth.currentUser?.uid !== current.uid) {
        throw Object.assign(new Error('Session changed'), { code: 'functions/unauthenticated' });
    }
    const target = localHoursRun
        ? "http://127.0.0.1:5001/" + window.WERKREGIE_HOURS_TEST_PROJECT + "/europe-west1/employeeCredentialsManaged"
        : "https://europe-west1-arbeitzeitde.cloudfunctions.net/employeeCredentialsManaged";
    const response = await fetch(target, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ data }), cache: 'no-store', credentials: 'omit',
        redirect: 'error', signal: AbortSignal.timeout(25000)
    });
    let body;
    try { body = await response.json(); } catch { body = null; }
    if (!response.ok || !body?.result || typeof body.result !== 'object') {
        const status = body?.error?.status;
        const code = typeof status === 'string' && /^[A-Z_]{1,32}$/.test(status)
            ? status.toLowerCase().replace(/_/g, '-') : 'unavailable';
        throw Object.assign(new Error('Credential request failed'), { code: 'functions/' + code });
    }
    return body.result;
}

function passwordActionError(error) {
    if (error?.code === 'functions/permission-denied') return 'credentialDenied';
    if (['functions/unauthenticated', 'auth/requires-recent-login'].includes(error?.code)) return 'credentialSignInAgain';
    if (['auth/wrong-password', 'auth/invalid-credential'].includes(error?.code)) return 'credentialCheck';
    if (error?.code === 'functions/resource-exhausted') return 'credentialTryLater';
    if (error?.code === 'functions/already-exists') return 'employeeUidDuplicate';
    if (error?.code === 'functions/failed-precondition') return 'credentialCheck';
    return 'credentialUnavailable';
}

window.openEmployeePasswordReset = function (companyId, employeeId, email) {
    const sessionCompany = window.demoCompanySession?.companyId || window.mobileCompanySession?.companyId;
    if (!window.canResetEmployeePassword('radnik') || !(companyId || sessionCompany)) return;
    const dialog = document.getElementById('employeeResetDialog');
    if (!dialog || dialog.open) return;
    const form = dialog.querySelector('form');
    const status = form.querySelector('[role=status]');
    const name = form.elements.username;
    const pass = form.elements.password;
    const confirm = form.elements.confirmation;
    const submit = form.querySelector('[type=submit]');
    const cancel = form.querySelector('[data-reset-cancel]');
    form.reset();
    name.value = email || '';
    name.readOnly = Boolean(employeeId);
    localizeText(status, 'credentialResetHint');
    let busy = false;
    cancel.onclick = () => dialog.close();
    dialog.oncancel = event => { if (busy) event.preventDefault(); };
    dialog.onclose = () => { form.reset(); form.onsubmit = null; };
    form.onsubmit = async event => {
        event.preventDefault();
        if (busy) return;
        if (pass.value !== confirm.value) return localizeText(status, 'credentialMismatch');
        busy = submit.disabled = cancel.disabled = true;
        try {
            await employeeCredentialAction({
                action: 'reset', companyId: companyId || sessionCompany, employeeId: employeeId || null,
                email: name.value.trim(), password: pass.value, confirmation: confirm.value
            });
            form.reset();
            localizeText(status, 'credentialResetDone');
        } catch (error) {
            localizeText(status, passwordActionError(error));
        } finally {
            busy = submit.disabled = cancel.disabled = false;
        }
    };
    dialog.showModal();
};

function updateEmployeeResetButton() {
    const button = document.getElementById('employeeAccountResetButton');
    if (!button) return;
    const eligible = window.canResetEmployeePassword('radnik') &&
        Boolean(window.demoCompanySession?.companyId || (window.mobileCompanySession?.companyId && !window.mobileCompanySession.preview));
    button.hidden = !eligible;
    if (!eligible) document.getElementById('employeeResetDialog')?.close();
}

function showEmployeeFirstPasswordChange(user, state) {
    const panel = document.getElementById('firstPasswordScreen');
    const form = panel.querySelector('form');
    const status = form.querySelector('[role=status]');
    const temporary = form.elements.temporary;
    const password = form.elements.password;
    const confirmation = form.elements.confirmation;
    const submit = form.querySelector('[type=submit]');
    let captured = firstLoginSecret?.email === state.email ? firstLoginSecret.password : '';
    firstLoginSecret = null;
    showLoginScreen();
    document.getElementById('loginScreen').style.display = 'none';
    panel.hidden = false;
    form.reset();
    temporary.closest('label').hidden = Boolean(captured);
    temporary.disabled = Boolean(captured);
    temporary.required = !captured;
    localizeText(status, 'credentialFirstHint');
    firstChangeCleanup = () => {
        captured = '';
        form.reset();
        form.onsubmit = null;
        submit.disabled = false;
        panel.hidden = true;
    };
    form.querySelector('[data-first-cancel]').onclick = () => signOut(auth);
    form.onsubmit = async event => {
        event.preventDefault();
        if (submit.disabled || auth.currentUser?.uid !== user.uid) return;
        if (password.value !== confirmation.value) return localizeText(status, 'credentialMismatch');
        const prior = captured || temporary.value;
        if (password.value === prior) return localizeText(status, 'credentialDifferent');
        submit.disabled = true;
        try {
            if (state.mode === 'manual') {
                await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, prior));
                await updatePassword(user, password.value);
                try {
                    sessionStorage.setItem('werkregie-password-review:' + user.uid, String(state.baselinePasswordUpdatedAt));
                } catch {}
                manualPasswordChanged = true;
            } else {
                await employeeCredentialAction({
                    action: 'change', temporary: prior, password: password.value, confirmation: confirmation.value
                });
            }
            if (auth.currentUser?.uid !== user.uid) return;
            freshPasswordChanged = true;
            await signOut(auth);
        } catch (error) {
            if (auth.currentUser?.uid === user.uid) localizeText(status, passwordActionError(error));
        } finally {
            submit.disabled = false;
        }
    };
    (temporary.disabled ? password : temporary).focus();
}


function applyStaticVersion() {
    document.querySelectorAll(".version").forEach(element => {
        element.textContent = element.closest("#loginScreen")
            ? `Version ${APP_VERSION}`
            : APP_VERSION;
    });
}

// ea-ui.js još pokušava dohvatiti broj commita preko javnog GitHub API-ja.
// Repo je sada private, zato ovdje držimo pouzdanu lokalnu verziju.
applyStaticVersion();
setTimeout(applyStaticVersion, 250);
setTimeout(applyStaticVersion, 1000);
setTimeout(applyStaticVersion, 3000);

window.getFirebaseIdToken = async function(forceRefresh = false) {
    const user = auth.currentUser;
    if (!user) return null;
    return await user.getIdToken(forceRefresh);
};

window.firebaseFetch = async function(url, options = {}) {
    const rawUrl = String(url || "");

    if (typeof FIREBASE_URL !== "string") {
        throw new Error("FIREBASE_URL nije definiran.");
    }

    const requestUrl = new URL(rawUrl, window.location.href);
    const firebaseRoot = new URL(FIREBASE_URL);
    if (localHoursRun) requestUrl.searchParams.set("ns", window.WERKREGIE_HOURS_TEST_PROJECT + "-default-rtdb");

    if (requestUrl.origin !== firebaseRoot.origin) {
        throw new Error("firebaseFetch smije se koristiti samo za Firebase Realtime Database.");
    }

    const user = auth.currentUser;
    if (!user) {
        throw new Error("Firebase korisnik nije prijavljen.");
    }

    async function sendRequest(forceRefresh = false) {
        const token = await user.getIdToken(forceRefresh);
        const tokenUrl = new URL(requestUrl.toString());
        tokenUrl.searchParams.set("auth", token);
        return await fetch(tokenUrl.toString(), options);
    }

    let response = await sendRequest(false);
    if (response.status === 401) {
        response = await sendRequest(true);
    }
    return response;
};



/*
============================================================
APP USAGE / PROGRAMER STATISTIKA
============================================================

Bilježimo samo minimalne tehničke događaje:
SESSION, START, STOP, PAUSE, ENDE_PAUSE.
Ne spremamo GPS, adresu, email niti ime korisnika.
*/

(function setupUsageTracker() {
    function pad2(value) {
        return String(value).padStart(2, "0");
    }

    function usageParts(timestamp = Date.now()) {
        const date = new Date(timestamp);
        return {
            year: String(date.getFullYear()),
            month: pad2(date.getMonth() + 1),
            day: pad2(date.getDate())
        };
    }

    function usageText(hr, de, en) {
        const language = window.currentLanguage || "de";
        if (language === "hr") return hr;
        if (language === "en") return en;
        return de;
    }

    function createUsageUi() {
        let button = document.getElementById("usageButton");

        if (!button) {
            const grid = document.querySelector(".admin-grid");
            if (grid) {
                button = document.createElement("button");
                button.type = "button";
                button.id = "usageButton";
                button.className = "admin";
                button.setAttribute("aria-controls", "usageModal");
                button.style.display = "none";
                button.textContent = "APP STATISTIK";
                button.onclick = () => window.UsageTracker.openStats();
                grid.appendChild(button);
            }
        }

        if (!document.getElementById("usageModal")) {
            const modal = document.createElement("div");
            modal.id = "usageModal";
            modal.className = "reports-modal";
            modal.innerHTML = `
                <div class="reports-content">
                    <h2 id="usageTitle">APP STATISTIK</h2>
                    <div id="usageMonth" class="reports-company"></div>
                    <div id="usageSummary" class="reports-message"></div>
                    <div id="usageList" class="reports-list"></div>
                    <button type="button" class="reports-close" id="usageCloseButton">SCHLIESSEN</button>
                </div>
            `;

            modal.querySelector("#usageCloseButton").onclick = () => {
                modal.style.display = "none";
            };

            document.body.appendChild(modal);
        }
    }

    async function writeEvent(type) {
        const user = window.currentUser;
        if (!user?.uid || !window.currentUserRole || window.currentUserRole === "programer" ||
            window.mobileCompanySession?.preview || typeof window.firebaseFetch !== "function") return;

        const parts = usageParts();
        const payload = {
            timestamp: Date.now(),
            type: String(type || "UNKNOWN"),
            role: window.currentUserRole || null,
            company: window.currentUserData?.company || null
        };

        const response = await window.firebaseFetch(
            `${FIREBASE_URL}/usage/${parts.year}/${parts.month}/${parts.day}/${encodeURIComponent(user.uid)}.json`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            }
        );

        if (!response.ok) {
            throw new Error(`Usage write failed (${response.status}).`);
        }
    }

    async function logSession() {
        const uid = window.currentUser?.uid;
        if (!uid || !window.currentUserRole || window.currentUserRole === "programer" ||
            window.mobileCompanySession?.preview) return;

        const key = `arbeitzeit_usage_session_${uid}`;
        if (sessionStorage.getItem(key) === "1") return;

        try {
            await writeEvent("SESSION");
            sessionStorage.setItem(key, "1");
        } catch (error) {
            // Statistika nikada ne smije blokirati rad aplikacije.
            console.warn("Usage SESSION nije spremljen:", error);
        }
    }

    async function logAction(type) {
        try {
            await writeEvent(type);
        } catch (error) {
            // Worktime zapis je važniji od statistike.
            console.warn("Usage action nije spremljen:", error);
        }
    }

    function collectEvents(monthNode) {
        const events = [];

        Object.entries(monthNode || {}).forEach(([day, users]) => {
            Object.entries(users || {}).forEach(([uid, userEvents]) => {
                Object.values(userEvents || {}).forEach(event => {
                    if (!event || typeof event !== "object") return;
                    if (event.role === "programer") return;
                    events.push({ ...event, day, uid });
                });
            });
        });

        return events;
    }

    function aggregateByDay(events) {
        const result = {};

        events.forEach(event => {
            if (!result[event.day]) {
                result[event.day] = {
                    users: new Set(),
                    sessions: 0,
                    start: 0,
                    stop: 0,
                    pause: 0
                };
            }

            const day = result[event.day];
            day.users.add(event.uid);

            if (event.type === "SESSION") day.sessions += 1;
            if (event.type === "START") day.start += 1;
            if (event.type === "STOP") day.stop += 1;
            if (event.type === "PAUSE") day.pause += 1;
        });

        return result;
    }

    async function openStats() {
        if (window.currentUserRole !== "programer") {
            alert(usageText(
                "Pristup je dozvoljen samo programeru.",
                "Zugriff nur für den Programmierer.",
                "Access is limited to the programmer."
            ));
            return;
        }

        createUsageUi();

        const modal = document.getElementById("usageModal");
        const monthElement = document.getElementById("usageMonth");
        const summaryElement = document.getElementById("usageSummary");
        const listElement = document.getElementById("usageList");
        const closeButton = document.getElementById("usageCloseButton");

        modal.style.display = "flex";
        listElement.textContent = usageText("Učitavam...", "Wird geladen...", "Loading...");
        summaryElement.textContent = "";

        const now = new Date();
        const parts = usageParts(now.getTime());
        monthElement.textContent = `${parts.month}/${parts.year}`;
        closeButton.textContent = usageText("ZATVORI", "SCHLIESSEN", "CLOSE");

        try {
            const response = await window.firebaseFetch(
                `${FIREBASE_URL}/usage/${parts.year}/${parts.month}.json`,
                { cache: "no-store" }
            );

            if (!response.ok) {
                throw new Error(`Usage read failed (${response.status}).`);
            }

            const monthNode = (await response.json()) || {};
            const events = collectEvents(monthNode);
            const byDay = aggregateByDay(events);
            const allUsers = new Set(events.map(event => event.uid));

            const sessions = events.filter(event => event.type === "SESSION").length;
            const starts = events.filter(event => event.type === "START").length;
            const stops = events.filter(event => event.type === "STOP").length;
            const pauses = events.filter(event => event.type === "PAUSE").length;

            summaryElement.textContent = usageText(
                `Korisnici: ${allUsers.size} · Sesije: ${sessions} · START: ${starts} · STOP: ${stops} · PAUZA: ${pauses}`,
                `Benutzer: ${allUsers.size} · Sitzungen: ${sessions} · START: ${starts} · STOP: ${stops} · PAUSE: ${pauses}`,
                `Users: ${allUsers.size} · Sessions: ${sessions} · START: ${starts} · STOP: ${stops} · PAUSE: ${pauses}`
            );

            const days = Object.keys(byDay).sort((a, b) => Number(b) - Number(a));

            if (!days.length) {
                listElement.textContent = usageText(
                    "Još nema podataka za ovaj mjesec.",
                    "Für diesen Monat liegen noch keine Daten vor.",
                    "No data for this month yet."
                );
                return;
            }

            const table = document.createElement("table");
            table.style.width = "100%";
            table.style.borderCollapse = "collapse";
            table.innerHTML = `
                <thead>
                    <tr>
                        <th>Tag</th>
                        <th>User</th>
                        <th>Sessions</th>
                        <th>START</th>
                        <th>STOP</th>
                        <th>PAUSE</th>
                    </tr>
                </thead>
                <tbody></tbody>
            `;

            const tbody = table.querySelector("tbody");

            days.forEach(dayKey => {
                const day = byDay[dayKey];
                const row = document.createElement("tr");
                [
                    `${dayKey}.${parts.month}.`,
                    day.users.size,
                    day.sessions,
                    day.start,
                    day.stop,
                    day.pause
                ].forEach(value => {
                    const cell = document.createElement("td");
                    cell.textContent = String(value);
                    row.appendChild(cell);
                });
                tbody.appendChild(row);
            });

            listElement.innerHTML = "";
            listElement.appendChild(table);

            const activity = new Map();
            for (const event of events) {
                if (!Number.isFinite(event.timestamp)) continue;
                const previous = activity.get(event.uid);
                if (!previous || event.timestamp > previous.timestamp) {
                    activity.set(event.uid, event);
                }
            }
            if (activity.size) {
                const section = document.createElement("section");
                const heading = document.createElement("h3");
                heading.textContent = usageText("Posljednja aktivnost", "Letzte Aktivität", "Last activity");
                section.appendChild(heading);
                const activityTable = document.createElement("table");
                const header = activityTable.createTHead().insertRow();
                for (const label of [
                    usageText("Korisnik", "Benutzer", "User"),
                    usageText("Tvrtka", "Firma", "Company"),
                    usageText("Vrijeme", "Zeit", "Time")
                ]) {
                    const cell = document.createElement("th");
                    cell.scope = "col";
                    cell.textContent = label;
                    header.appendChild(cell);
                }
                const body = activityTable.createTBody();
                const locale = {hr:"hr-HR", de:"de-DE", en:"en-GB"}[window.currentLanguage] || "de-DE";
                const format = new Intl.DateTimeFormat(locale, {dateStyle:"short", timeStyle:"short"});
                for (const event of [...activity.values()].sort((a,b) => b.timestamp-a.timestamp)) {
                    const row = body.insertRow();
                    for (const value of [event.displayName || event.uid, event.company || "—", format.format(new Date(event.timestamp))]) {
                        row.insertCell().textContent = String(value);
                    }
                }
                section.appendChild(activityTable);
                listElement.appendChild(section);
            }

        } catch (error) {
            console.error("Usage statistics error:", error);
            listElement.textContent = usageText(
                "Statistika se ne može učitati.",
                "Statistik konnte nicht geladen werden.",
                "Statistics could not be loaded."
            );
        }
    }

    window.UsageTracker = {
        createUi: createUsageUi,
        logSession,
        logAction,
        openStats
    };

    createUsageUi();
})();


window.createManualFirebaseUser = async function(email, password) {
    return await createUserWithEmailAndPassword(secondaryAuth, email, password);
};

window.logoutManualFirebaseUser = async function() {
    await signOut(secondaryAuth);
};

function companyAccountName(profile, user) {
    const full=[profile?.firstName,profile?.lastName].filter(value=>typeof value==="string" && value.trim()).map(value=>value.trim()).join(" ");
    return [full,profile?.displayName,user?.displayName].find(value=>typeof value==="string" && value.trim() && !value.includes("@"))?.trim() || "";
}
function setAccountName(value) {
    const label=document.getElementById("accountName");
    label.textContent=value;
    label.hidden=!value;
}
function showAuthenticatedApp() {
    setAccountName(companyAccountName(window.demoCompanySession?.identity || window.currentUserData,window.currentUser));
    window.ProjectHoursUI?.syncEntry();
    updateEmployeeResetButton();
    const loader = document.getElementById("authLoader");
    const loginScreen = document.getElementById("loginScreen");
    const appScreen = document.querySelector(".app");

    if (loader) loader.style.display = "none";
    if (loginScreen) loginScreen.style.display = "none";
    if (appScreen) appScreen.style.display = "block";
    void window.UsageTracker?.logSession();
}

function showLoginScreen() {
    setAccountName("");
    window.ProjectHoursUI?.syncEntry();
    firstChangeCleanup?.();
    firstChangeCleanup = null;
    document.getElementById("employeeResetDialog")?.close();
    const loader = document.getElementById("authLoader");
    const loginScreen = document.getElementById("loginScreen");
    const appScreen = document.querySelector(".app");

    if (loader) loader.style.display = "none";
    if (appScreen) appScreen.style.display = "none";
    if (loginScreen) loginScreen.style.display = "flex";
}

const webWorkspace = document.getElementById("webWorkspace");
const webModuleIds = [
    "userManagementModal", "positionManagementModal", "projectManagementModal",
    "setupModal", "reportsModal", "usageModal", "demoModule", "accessModule", "companyWeekModule", "companyInboxModule"
];

document.addEventListener("click", event => {
    if (!document.documentElement.classList.contains("ea-web-view")) return;
    const targetId = event.target.closest("button[aria-controls]")?.getAttribute("aria-controls");
    if (!webModuleIds.includes(targetId)) return;

    for (const panel of webWorkspace.children) {
        if (panel.id !== targetId) panel.style.display = "none";
    }
}, { capture: true });

const companyWebRoles = ["direktor", "moderator", "supervizor", "voditelj", "admin"];

function updateWebView(role) {
    const isCompanyDirector = companyWebRoles.includes(role) && Boolean(window.demoCompanySession);
    const isPlatformAdmin = role === "programer";
    const isWebView = isCompanyDirector || (isPlatformAdmin && new URLSearchParams(location.search).get("view") !== "mobile");
    document.documentElement.classList.toggle("ea-web-view", isWebView);
    document.documentElement.classList.toggle("ea-company-director", isCompanyDirector);
    const canSwitchView = window.ViewSwitch.canSwitch(role || window.currentUserRole, window.linkedEmployeeWeb);
    if (localHoursRun) {
        for (const [id, view] of [["openWebView", "web"], ["openMobileView", "mobile"]]) {
            const next = new URL(location.href);
            next.searchParams.set("view", view);
            document.getElementById(id).href = next.href;
        }
    }
    document.getElementById("openWebView").hidden = !canSwitchView || isWebView;
    document.getElementById("openMobileView").hidden = !canSwitchView || !isWebView;

    for (const id of webModuleIds) {
        const panel = document.getElementById(id);
        if (isWebView && panel) {
            webWorkspace.appendChild(panel);
        } else if (panel?.parentElement === webWorkspace) {
            panel.style.display = "none";
            document.body.appendChild(panel);
        }
    }
}

async function readCompanyPath(path, options) {
    const response = await window.firebaseFetch(`${FIREBASE_URL}/${path}.json`, options);
    if (!response.ok) throw new Error(`Firebase company data: HTTP ${response.status}`);
    return response.json();
}

window.createManagedCompanyProject = async function (companyId, projectId, project) {
    const session = window.demoCompanySession;
    const canCreate = window.currentUserRole === "programer" ||
        (session?.companyId === companyId && ["direktor", "moderator"].includes(window.currentUserRole));
    if (!canCreate) throw new Error("Project creation denied.");

    const path = `managedCompanies/${encodeURIComponent(companyId)}/projects/${encodeURIComponent(projectId)}`;
    try {
        return await readCompanyPath(path, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(project)
        });
    } catch (error) {
        // A retry can reach Firebase after the original request succeeded.
        const saved = await readCompanyPath(path);
        if (saved?.name === project.name &&
            (!project.backgroundColor || saved.backgroundColor === project.backgroundColor) &&
            ["city", "region", "country"].every(key => saved.location?.[key] === project.location[key])) return saved;
        throw error;
    }
};

window.updateManagedCompanyProject = async function (companyId, projectId, changes) {
    const role = window.currentUserRole;
    const sameCompany = window.demoCompanySession?.companyId === companyId;
    const allowed = role === "programer" || (sameCompany && companyWebRoles.includes(role) &&
        (["direktor", "moderator"].includes(role) || Object.keys(changes).every(key => key === "schedule")));
    if (!allowed) throw new Error("Project update denied.");

    return readCompanyPath(`managedCompanies/${encodeURIComponent(companyId)}/edits/projects/${encodeURIComponent(projectId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes)
    });
};

// An explicit archive/restore decision takes precedence over legacy flags.
window.isWerkregieProjectActive = function (project, edit) {
    if (!project) return false;
    const active = edit?.projectActive ?? project.projectActive;
    if (typeof active === "boolean") return active;
    return project.active !== false && !["inactive", "closed", "completed", "archived"].includes(project.status);
};

window.applyManagedProjectStatus = function (project, edit) {
    if (typeof edit?.projectActive === "boolean") project.projectActive = edit.projectActive;
};

window.applyManagedProjectDetails = function (project, details) {
    if (!details) return;
    if (window.isManagedProjectColor?.(details.backgroundColor)) project.backgroundColor = details.backgroundColor;
    for (const key of ["name", "internalNumber", "description", "location", "plannedStart", "plannedEnd",
        "requiredWorkers", "weeklyHours", "cooperation"]) {
        if (Object.hasOwn(details, key)) project[key] = details[key];
        else delete project[key];
    }
};

function formatManagedCompanyData(settings, companies) {
    const records = {};
    const updates = {};
    for (const [id, company] of Object.entries(companies)) {
        const { edits, ...fields } = company;
        records[id] = fields;
        if (edits) updates[id] = edits;
    }
    return { ...settings, companies: records, edits: { companies: updates } };
}

window.loadManagedCompanyDirectory = async function () {
    if (window.currentUserRole !== "programer") return null;
    const response = await window.firebaseFetch(`${FIREBASE_URL}/managedCompanies.json`);
    if (!response.ok) return null;
    const companies = await response.json();
    if (!companies || !Object.keys(companies).length) return null;
    return formatManagedCompanyData(await readCompanyPath("managedCompanySettings"), companies);
};

window.loadCompanyWeekData = function () {
    return window.demoCompanySession?.load() || window.loadManagedCompanyDirectory();
};

async function callManagedCompanyFunction(functionName,data) {
    const uid=auth.currentUser?.uid;
    if (!uid) throw new Error("permission-denied");
    const token=await auth.currentUser.getIdToken();
    if (uid!==auth.currentUser?.uid) throw new Error("permission-denied");
    const url=localHoursRun
        ? "http://127.0.0.1:5001/"+window.WERKREGIE_HOURS_TEST_PROJECT+"/europe-west1/"+functionName
        : "https://europe-west1-arbeitzeitde.cloudfunctions.net/"+functionName;
    const response=await fetch(url,{method:"POST",cache:"no-store",credentials:"omit",redirect:"error",
        signal:AbortSignal.timeout(25000),headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
        body:JSON.stringify({data})});
    const result=await response.json();
    if (!response.ok || !result.result) throw new Error(result.error?.message || "unavailable");
    return result.result;
}
window.changeManagedProjectTeam = data => callManagedCompanyFunction("projectTeamAssignments",data);
window.changeWorkerOccupation = data => callManagedCompanyFunction("workerOccupation",data);

window.companyInboxRequest = function (companyId, path, value) {
    const url = `companyInbox/${encodeURIComponent(companyId)}/${path}`;
    return readCompanyPath(url, value === undefined ? undefined : {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value)
    });
};

window.loadCompanyInboxRecipients = async function (companyId) {
    const root = `managedCompanies/${encodeURIComponent(companyId)}`;
    const [employees, archive, edits] = await Promise.all([
        readCompanyPath(`${root}/employees`), readCompanyPath(`${root}/employeeArchive`), readCompanyPath(`${root}/edits/employees`)
    ]);
    return Object.fromEntries(Object.entries(employees || {}).filter(([id]) => archive?.[id] !== true)
        .map(([id, employee]) => [id, { displayName: edits?.[id]?.profile?.displayName || employee.displayName }]));
};

window.loadAccessOverviewCompanies = async function () {
    if (window.currentUserRole === "programer") {
        const directory = await window.loadManagedCompanyDirectory();
        return Object.fromEntries(Object.entries(directory?.companies || {}).map(([id, company]) => [id, company.name]));
    }
    const company = window.demoCompanySession || window.mobileCompanySession;
    return company ? { [company.companyId]: company.companyName || window.currentUserData?.companyDisplayName } : {};
};

window.loadCompanyAccessPolicy = async function (companyId) {
    return await readCompanyPath(`managedCompanies/${encodeURIComponent(companyId)}/accessPolicy`) || {};
};

window.saveCompanyAccessSetting = function (companyId, role, capability, allowed) {
    return readCompanyPath(`managedCompanies/${encodeURIComponent(companyId)}/accessPolicy/${encodeURIComponent(role)}/${encodeURIComponent(capability)}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(allowed)
    }).then(saved => {
        window.updateCachedCompanyAccessPolicy?.(companyId, role, capability, saved);
        return saved;
    });
};

window.saveCompanyWeekEntry = async function (companyId, day, id, fields) {
    const user = auth.currentUser;
    if (!user || (window.currentUserRole !== "programer" && window.demoCompanySession?.companyId !== companyId)) {
        throw new Error("Company week write denied.");
    }
    return readCompanyPath(`managedCompanies/${encodeURIComponent(companyId)}/weekNotes/${day}/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            ...fields, authorId: user.uid, authorName: user.displayName || user.email,
            createdAt: { ".sv": "timestamp" }
        })
    });
};

function saveManagedCompanyChanges(options, restrictedCompany, initialChanges = {}, writeMobileInvite = true) {
    const changes = Object.entries(JSON.parse(options.body));
    const rootChanges = { ...initialChanges };
    for (let [path, value] of changes) {
        const match = /^companies\/([\w-]+)\/(.+)$/.exec(path);
        if (!match) throw new Error("Invalid company update.");
        const [, companyId, editPath] = match;
        if (restrictedCompany && companyId !== restrictedCompany) throw new Error("Company mismatch.");
        const employee = /^employees\/([\w-]+)\/profile$/.exec(editPath);
        if (employee && value.email) {
            const email = value.email.trim().toLowerCase();
            const key = mobileEmailKey(email);
            if (writeMobileInvite && rootChanges[`mobileInvites/${key}`]) throw new Error("Duplicate employee email.");
            if (writeMobileInvite) rootChanges[`mobileInvites/${key}`] = { companyId, employeeId: employee[1], email };
            value = { ...value, email };
        }
        rootChanges[`managedCompanies/${companyId}/edits/${editPath}`] = value;
    }
    return window.firebaseFetch(`${FIREBASE_URL}/.json?print=silent`, {
        ...options,
        body: JSON.stringify(rootChanges)
    });
}


window.createCompanyEmployee = async function (companyId, employeeId, profile, accessRole = 'radnik', writeMobileInvite = false) {
    if (!window.canCreateCompanyEmployee(companyId) || !window.employeeRoleOptions().includes(accessRole)) throw Error("Employee creation denied.");
    const root = `companies/${companyId}/employees/${employeeId}`;
    const response = await saveManagedCompanyChanges({
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [`${root}/profile`]: profile, [`${root}/accessRoleId`]: accessRole })
    }, companyId, {
        [`managedCompanies/${companyId}/employees/${employeeId}`]: {
            displayName: profile.displayName, accessRoleId: "radnik"
        }
    }, writeMobileInvite);
    if (!response.ok) throw Error(`Employee creation HTTP ${response.status}`);
};


window.saveCompanyEmployeeLogin = async function (companyId, employeeId, profile, password, creating,
        profileAlreadyCreated = false, accessRole = null, previousUsername = '', shouldLink = Boolean(password), generated = false) {
    const canEdit = window.canCreateCompanyEmployee(companyId);
    if (creating ? !window.canCreateCompanyEmployee(companyId) : !canEdit) throw Error("Employee save denied.");
    if (accessRole && !window.employeeRoleOptions().includes(accessRole)) throw Error("Employee role selection denied.");
    if (password && !shouldLink) throw Error("Employee credential change denied.");
    const username = profile.email?.trim().toLowerCase() || '';
    const prior = previousUsername?.trim().toLowerCase() || '';
    if (password && (profile.googleLogin || !username || password.length < 6)) throw Error("Invalid employee credentials.");

    async function sync(target, includePassword = true) {
        try {
            return await employeeCredentialAction({
                action: 'sync', companyId, employeeId, username: target,
                ...(includePassword && password ? { password, confirmation:password } : {})
            });
        } catch (error) {
            const credentialError = new Error('Employee credential was not set');
            credentialError.key = error?.key || passwordActionError(error);
            throw credentialError;
        }
    }

    let result;
    // Do not write a changed username over an existing login before the trusted binding is updated.
    if (!creating && shouldLink && !profile.googleLogin && username && prior && prior !== username) {
        result = await sync(username, false);
        if (!result?.linked && !result?.needsProfileUpdate && !result?.needsTemporaryPassword) {
            throw Object.assign(new Error('Username was not changed'), { key:'credentialCheck' });
        }
    }

    if (creating && !profileAlreadyCreated) {
        await window.createCompanyEmployee(companyId, employeeId, profile, accessRole || 'radnik', shouldLink || profile.googleLogin === true);
    } else if (canEdit) {
        const path = `companies/${companyId}/employees/${employeeId}`;
        const changes = { [`${path}/profile`]: profile };
        if (accessRole) changes[`${path}/accessRoleId`] = accessRole;
        const response = await saveManagedCompanyChanges({
            method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes)
        }, companyId, {}, shouldLink || profile.googleLogin === true);
        if (!response.ok) throw Error(`Employee update HTTP ${response.status}`);
    }

    if (shouldLink && !profile.googleLogin && username && (!result?.linked || Boolean(accessRole))) {
        try {
            const sendPassword = !result?.linked;
            result = await sync(username, sendPassword);
            if (generated && sendPassword && result?.linked && result.pending && !result.unchangedPassword) {
                result = { ...result, issuedGeneratedPassword: true };
            }
        } catch (error) {
            error.profileSaved = true;
            error.profileAlreadyCreated = creating;
            throw error;
        }
    }
    return result;
};

window.readCompanyEmployeeLogin = async function (companyId, employeeId) {
    if (window.currentUserRole !== 'programer') return null;
    const path = `${encodeURIComponent(companyId)}/${encodeURIComponent(employeeId)}`;
    const binding = await readCompanyPath(`employeeCredentialOwners/${path}`);
    if (binding?.uid) return binding;
    try {
        const uid = await readCompanyPath(`employeeUidProvisioning/${path}/uid`);
        return typeof uid === 'string' && uid ? { uid, pendingReceipt: true } : binding;
    } catch (error) {
        if (/HTTP (401|403|404)$/.test(error.message)) return binding;
        throw error;
    }
};

window.setCompanyEmployeeArchive = function (companyId, employeeId, archived) {
    return readCompanyPath(`managedCompanies/${encodeURIComponent(companyId)}/employeeArchive/${encodeURIComponent(employeeId)}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(archived)
    });
};

window.saveManagedCompanyDirectory = function (options) {
    if (window.currentUserRole !== "programer") throw new Error("Company administration denied.");
    return saveManagedCompanyChanges(options);
};

function mobileEmailKey(email) {
    return Array.from(new TextEncoder().encode(email), byte => byte.toString(16).padStart(2, "0")).join("");
}


async function openMobileAccount(user) {
    if (!user.email) return false;
    const uid = encodeURIComponent(user.uid);
    let account;
    const stateResponse = await window.firebaseFetch(`${FIREBASE_URL}/employeeCredentials/${uid}.json`);
    if (!stateResponse.ok && ![401, 403].includes(stateResponse.status)) throw new Error('Employee credential lookup failed.');
    const state = stateResponse.ok ? await stateResponse.json() : null;
    if (state || user.email.endsWith(employeeLoginDomain)) {
        if (!state || state.alias !== user.email || auth.currentUser?.uid !== user.uid) return false;
        const token = await user.getIdTokenResult();
        if (token.signInProvider !== 'password') return false;
        if (state.pending) {
            let awaitingReview = false;
            if (state.mode === 'manual' && Number.isSafeInteger(state.baselinePasswordUpdatedAt)) {
                try {
                    awaitingReview = sessionStorage.getItem('werkregie-password-review:' + user.uid) === String(state.baselinePasswordUpdatedAt);
                } catch {}
            }
            if (awaitingReview) {
                manualPasswordChanged = freshPasswordChanged = true;
                await signOut(auth);
                return true;
            }
            try {
                const preference = localStorage.getItem('language');
                if (['hr', 'en', 'de'].includes(preference)) applyLanguage(preference);
            } catch {}
            showEmployeeFirstPasswordChange(user, state);
            return true;
        }
        if (state.lock || Number(token.claims.auth_time) < state.minAuthTime) {
            await signOut(auth);
            showLoginScreen();
            localizeText(document.getElementById('loginStatus'), 'credentialSignInAgain');
            return true;
        }
        account = state;
    } else {
        if (!user.emailVerified) return false;
        const emailKey = mobileEmailKey(user.email.toLowerCase());
        const response = await window.firebaseFetch(`${FIREBASE_URL}/mobileInvites/${emailKey}.json`);
        if ([401, 403].includes(response.status)) return false;
        if (!response.ok) throw new Error("Mobile invitation could not be loaded.");
        account = await response.json();
        if (!account) return false;
        await readCompanyPath(`mobileAccess/${uid}`, {
            method: "PUT", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ emailKey, companyId: account.companyId, employeeId: account.employeeId })
        });
    }
    firstLoginSecret = null;
    const { companyId, employeeId } = account;
    const companyPath = `managedCompanies/${encodeURIComponent(companyId)}`;
    const employee = encodeURIComponent(employeeId);
    const [profile, edit, name, preference] = await Promise.all([
        readCompanyPath(`${companyPath}/employees/${employee}`),
        readCompanyPath(`${companyPath}/edits/employees/${employee}`),
        readCompanyPath(`${companyPath}/name`),
        readCompanyPath(`${companyPath}/mobilePreferences/${employee}`)
    ]);
    if (auth.currentUser?.uid !== user.uid) return true;
    window.currentUser = user;
    window.currentUserRole = edit?.accessRoleId || profile.accessRoleId;
    window.mobileCompanySession = { companyId, employeeId, companyPath };
    document.documentElement.classList.add("ea-company-mobile");
    document.documentElement.classList.toggle("ea-worker-mobile", window.currentUserRole === "radnik");
    document.documentElement.classList.toggle("ea-leader-mobile", window.currentUserRole === "grupovodja");
    window.currentUserData = {
        ...profile, ...edit?.profile, ...preference, company: companyId, companyDisplayName: name
    };
    if (preference?.preferredLanguage) applyLanguage(preference.preferredLanguage);
    updateWebView(null);
    hideAdminButtons();
    document.getElementById("companyName").textContent = name;
    window.renderCompanyPersonLabel(document.getElementById("accountRole"),
        {...window.currentUserData,accessRoleId:window.currentUserRole});
    const status = document.getElementById("status");
    delete status.dataset.i18n;
    status.textContent = "";
    showAuthenticatedApp();
    applyStaticVersion();
    await window.refreshGpsModeFromUserData?.();
    await window.refreshMainAppState?.();
    return true;
}

async function loadCompanyAccess(user) {
    const response = await window.firebaseFetch(`${FIREBASE_URL}/companyAccess/${encodeURIComponent(user.uid)}.json`);
    // Installations without company access rules keep the existing sign-in flow.
    if ([401, 403].includes(response.status)) return null;
    if (!response.ok) throw new Error(`Company access: HTTP ${response.status}`);
    return response.json();
}

async function showCompanyAccount(user, access) {
    if (!companyWebRoles.includes(access.role) || typeof access.companyId !== "string") {
        throw new Error("Company access is not configured for this role.");
    }

    const companyId = access.companyId;
    const companyPath = `managedCompanies/${encodeURIComponent(companyId)}`;
    const identityPath=access.employeeId ? encodeURIComponent(access.employeeId) : "";
    const [companyName, settings, policy, identity, identityEdit] = await Promise.all([
        readCompanyPath(`${companyPath}/name`),
        readCompanyPath("managedCompanySettings"),
        window.loadCompanyAccessPolicy(companyId),
        identityPath ? readCompanyPath(companyPath+"/employees/"+identityPath).catch(()=>null) : null,
        identityPath ? readCompanyPath(companyPath+"/edits/employees/"+identityPath+"/profile").catch(()=>null) : null
    ]);
    if (!companyName || !settings) throw new Error("Assigned company data is missing.");
    if (auth.currentUser?.uid !== user.uid) return;

    window.currentUser = user;
    window.currentUserRole = access.role;
    window.demoCompanySession = {
        companyId, companyName, employeeId: access.employeeId || null,
        identity:{...access,...identity,...identityEdit},
        async load() {
            const profile = await readCompanyPath(companyPath);
            if (!profile) throw new Error("Assigned company data is missing.");
            return formatManagedCompanyData(settings, { [companyId]: profile });
        },
        save(options) {
            if (auth.currentUser?.uid !== user.uid) throw new Error("Company session expired.");
            if (access.role !== "direktor") throw new Error("Company edit access denied.");
            return saveManagedCompanyChanges(options, companyId);
        }
    };
    applyLanguage(access.language || "hr");
    document.getElementById("companyName").textContent = companyName;
    localizeText(document.getElementById("accountRole"), `demoRole_${access.role}`);
    updateWebView(access.role);
    applyStaticVersion();
    showAuthenticatedApp();
    if (!window.companyAccessAllows(policy, access.role, "web")) {
        document.documentElement.classList.add("ea-access-only");
        await window.webWorkspaceState.restore();
        return;
    }
    await window.webWorkspaceState.restore();
}

function hideAdminButtons() {
    document
        .querySelectorAll(".admin[data-permission]")
        .forEach(button => {
            button.style.display = "none";
        });

    const reportsButton = document.getElementById("reportsButton");
    if (reportsButton) reportsButton.style.display = "none";

    const usageButton = document.getElementById("usageButton");
    if (usageButton) usageButton.style.display = "none";
}

async function loadUserRole(userId) {
    try {
        const response = await window.firebaseFetch(
            `${FIREBASE_URL}/users/${encodeURIComponent(userId)}.json`
        );

        if (!response.ok) {
            throw new Error(`Nije moguće dohvatiti korisnika (${response.status}).`);
        }

        const data = await response.json();
        window.currentUserData = data || null;

        if (typeof applyLanguage === "function") {
            applyLanguage(data?.preferredLanguage || "de");
        }

        if (!data || !data.role) {
            window.currentUserRole = null;
            hideAdminButtons();
            return null;
        }

        window.currentUserRole = data.role;

        const permissionsResponse = await window.firebaseFetch(
            `${FIREBASE_URL}/permissions/${encodeURIComponent(data.role)}.json`
        );

        let permissions = {};
        if (permissionsResponse.ok) {
            permissions = (await permissionsResponse.json()) || {};
        }

        document
            .querySelectorAll(".admin[data-permission]")
            .forEach(button => {
                const permission = button.dataset.permission;
                button.style.display = permissions[permission] === true ? "block" : "none";
            });

        const reportsButton = document.getElementById("reportsButton");
        if (reportsButton) {
            reportsButton.style.display = ["programer", "editor"].includes(data.role)
                ? "block"
                : "none";
        }

        const usageButton = document.getElementById("usageButton");
        if (usageButton) {
            usageButton.style.display = data.role === "programer"
                ? "block"
                : "none";
        }

        return data;
    } catch (error) {
        console.error("Greška pri dohvaćanju role/dozvola:", error);
        window.currentUserRole = null;
        window.currentUserData = null;
        hideAdminButtons();
        return null;
    }
}

window.reloadCurrentUserData = async function() {
    if (!auth.currentUser?.uid) {
        window.currentUserData = null;
        window.currentUserRole = null;
        hideAdminButtons();
        return null;
    }
    return await loadUserRole(auth.currentUser.uid);
};


getRedirectResult(auth).catch(error => {
    console.error("Google Redirect Fehler:", error);
});

onAuthStateChanged(auth, async user => {
    if (user) {
        try {
            const access = await loadCompanyAccess(user);
            if (auth.currentUser?.uid !== user.uid) return;
            window.linkedEmployeeWeb = Boolean(access?.employeeId);
            const explicitMobile = new URLSearchParams(location.search).get("view") === "mobile";
            if (access?.employeeId && explicitMobile && window.ViewSwitch.canSwitch(access.role, true) && await openMobileAccount(user)) return;
            if (access) await showCompanyAccount(user, access);
            else {
                const isProgrammer = await readCompanyPath(`companyPlatformAdmins/${encodeURIComponent(user.uid)}`);
                if (auth.currentUser?.uid !== user.uid) return;
                if (isProgrammer === true) await showProgrammerAccount(user);
                else if (!(await openMobileAccount(user)) && auth.currentUser?.uid === user.uid) {
                    await signOut(auth);
                    showLoginScreen();
                    document.getElementById("loginStatus").textContent = t(user.email?.endsWith(employeeLoginDomain) || user.emailVerified ? "mobileAccessMissing" : "mobileEmailUnverified");
                }
            }
        } catch (error) {
            if (auth.currentUser?.uid !== user.uid) return;
            console.error("Firebase access initialization:", error);
            showLoginScreen();
            document.getElementById("loginStatus").textContent = t("companyAccessLoadError");
        }
    } else {
        firstLoginSecret = null;
        window.currentUser = null;
        window.currentUserData = null;
        window.currentUserRole = null;
        window.demoCompanySession = null;
        window.mobileCompanySession = null;
        window.linkedEmployeeWeb = false;
        document.documentElement.classList.remove("ea-company-mobile", "ea-worker-mobile", "ea-leader-mobile");
        document.documentElement.classList.remove("ea-access-only");
        window.closeAccessOverview?.();
        window.closeCompanyInbox?.();
        window.clearDemoWorktime?.();
        updateWebView(null);
        hideAdminButtons();
        showLoginScreen();
        if (freshPasswordChanged) {
            freshPasswordChanged = false;
            localizeText(document.getElementById("loginStatus"), manualPasswordChanged ? "credentialManualReview" : "credentialChanged");
            manualPasswordChanged = false;
        }
        applyStaticVersion();
    }
});

async function showProgrammerAccount(user) {
    const profile = await readCompanyPath(`users/${encodeURIComponent(user.uid)}`);
    if (auth.currentUser?.uid !== user.uid) return;
    window.currentUser = user;
    window.currentUserRole = "programer";
    window.currentUserData = profile || {};
    applyLanguage(profile?.preferredLanguage || "de");
    const preview = new URLSearchParams(location.search).get("view") === "mobile";
    hideAdminButtons();
    const usageButton = document.getElementById("usageButton");
    if (usageButton) usageButton.style.display = preview ? "none" : "block";
    updateWebView("programer");
    localizeText(document.getElementById("accountRole"), "demoRole_programer");
    if (preview) {
        const directory = await window.loadManagedCompanyDirectory();
        if (auth.currentUser?.uid !== user.uid) return;
        const entry = Object.entries(directory.companies).find(([, company]) =>
            Object.values(company.employees || {}).some(employee => employee.accessRoleId === "radnik"));
        if (!entry) throw new Error("Missing demonstration employee.");
        const [companyId, company] = entry;
        const [employeeId, employee] = Object.entries(company.employees).find(([, value]) => value.accessRoleId === "radnik");
        window.mobileCompanySession = { companyId, employeeId, companyPath: `managedCompanies/${encodeURIComponent(companyId)}`, preview: true };
        window.currentUserData = {
            ...employee, ...directory.edits?.companies?.[companyId]?.employees?.[employeeId]?.profile,
            company: companyId, companyDisplayName: company.name
        };
        document.getElementById("companyName").textContent = company.name;
        localizeText(document.getElementById("status"), "mobilePreviewOnly");
    }
    showAuthenticatedApp();
    applyStaticVersion();
    if (preview) {
        await window.refreshMainAppState?.();
        localizeText(document.getElementById("status"), "mobilePreviewOnly");
    } else {
        document.getElementById("companyName").textContent = "";
        await window.webWorkspaceState.restore();
    }
}

window.loginWithGoogle = async function() {
    const status = document.getElementById("loginStatus");
    const button = document.getElementById("googleLoginButton");

    if (status) localizeText(status, "googleLoginRunning");
    if (button) button.disabled = true;

    try {
        await signInWithPopup(auth, googleProvider);
    } catch (error) {
        console.error("Google Anmeldung Fehler:", error);
        if (status) localizeText(status, "googleLoginFailed");
    } finally {
        if (button) button.disabled = false;
    }
};

window.activateMobileAccount = async function (button) {
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    const status = document.getElementById("loginStatus");
    if (!email || password.length < 6) {
        localizeText(status, "mobileActivationInput");
        return;
    }
    button.disabled = true;
    try {
        let user;
        try {
            ({ user } = await createUserWithEmailAndPassword(secondaryAuth, email, password));
        } catch (error) {
            if (error.code !== "auth/email-already-in-use") throw error;
            ({ user } = await signInWithEmailAndPassword(secondaryAuth, email, password));
        }
        if (!user.emailVerified) await sendEmailVerification(user);
        localizeText(status, user.emailVerified ? "mobileReadyToSignIn" : "mobileEmailUnverified");
    } catch (error) {
        localizeText(status, loginErrorKey(error));
    } finally {
        await signOut(secondaryAuth).catch(console.error);
        button.disabled = false;
    }
};

function loginErrorKey(error) {
    const code = String(error?.code || "");

    if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
        return "loginInvalidCredentials";
    }
    if (code === "auth/too-many-requests") {
        return "loginRateLimited";
    }
    if (code === "auth/network-request-failed") {
        return "loginNetworkFailed";
    }
    return "loginFailed";
}

window.login = async function() {
    const emailInput = document.getElementById("loginEmail");
    const passwordInput = document.getElementById("loginPassword");
    const status = document.getElementById("loginStatus");
    const button = document.getElementById("loginButton");

    const email = String(emailInput?.value || "").trim();
    const password = String(passwordInput?.value || "");

    if (!email || !password) {
        if (status) localizeText(status, "loginRequiredFields");
        return;
    }

    if (status) localizeText(status, "loginChecking");
    if (button) button.disabled = true;

    try {
        if (email.toLowerCase().endsWith(employeeLoginDomain)) throw { code: "auth/invalid-credential" };
        if (crypto.subtle) {
            const canonical = email.toLowerCase();
            firstLoginSecret = { email: canonical, password };
            try {
                await signInWithEmailAndPassword(auth, await employeeLoginAlias(canonical), password);
                return;
            } catch (error) {
                firstLoginSecret = null;
                if (!["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found"].includes(error.code)) throw error;
            }
        }
        firstLoginSecret = { email: email.toLowerCase(), password };
        await signInWithEmailAndPassword(auth, email, password);

    } catch (error) {
        firstLoginSecret = null;
        console.error("Email/Passwort Anmeldung Fehler:", error);
        if (status) localizeText(status, loginErrorKey(error));
        showLoginScreen();
    } finally {
        if (auth.currentUser && passwordInput) passwordInput.value = "";
        if (button) button.disabled = false;
    }
};

window.logout = async function() {
    try {
        await signOut(auth);
    } catch (error) {
        console.error("Firebase signOut error:", error);

        if (auth.currentUser) {
            alert(typeof t === "function" ? t("logoutFailed") : "Abmeldung fehlgeschlagen.");
            return;
        }
    }

    const records = document.getElementById("records");
    if (records) records.innerHTML = "";

    showLoginScreen();
};

const passwordInput = document.getElementById("loginPassword");
if (passwordInput) {
    passwordInput.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            window.login();
        }
    });
}
