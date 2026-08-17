import { initializeApp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js";
import {
    getAuth,
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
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

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const secondaryApp = initializeApp(firebaseConfig, "Secondary");
const secondaryAuth = getAuth(secondaryApp);
const googleProvider = new GoogleAuthProvider();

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
                button.style.display = "none";
                button.textContent = "📈 APP STATISTIK";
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
        if (!user?.uid || typeof window.firebaseFetch !== "function") return;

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
        if (!uid) return;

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
                row.innerHTML = `
                    <td>${dayKey}.${parts.month}.</td>
                    <td>${day.users.size}</td>
                    <td>${day.sessions}</td>
                    <td>${day.start}</td>
                    <td>${day.stop}</td>
                    <td>${day.pause}</td>
                `;
                tbody.appendChild(row);
            });

            listElement.innerHTML = "";
            listElement.appendChild(table);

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

function showAuthenticatedApp() {
    const loader = document.getElementById("authLoader");
    const loginScreen = document.getElementById("loginScreen");
    const appScreen = document.querySelector(".app");

    if (loader) loader.style.display = "none";
    if (loginScreen) loginScreen.style.display = "none";
    if (appScreen) appScreen.style.display = "block";
}

function showLoginScreen() {
    const loader = document.getElementById("authLoader");
    const loginScreen = document.getElementById("loginScreen");
    const appScreen = document.querySelector(".app");

    if (loader) loader.style.display = "none";
    if (appScreen) appScreen.style.display = "none";
    if (loginScreen) loginScreen.style.display = "flex";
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


async function enrichCurrentUserDisplayData() {
    const data = window.currentUserData;
    if (!data) return;

    data.companyDisplayName = "";
    const companyValue = data.company;
    if (!companyValue) return;

    try {
        const response = await window.firebaseFetch(`${FIREBASE_URL}/companies.json`);
        if (!response.ok) return;
        const companies = await response.json() || {};
        const normalized = String(companyValue).trim().toLowerCase();
        const match = Object.entries(companies).find(([key, company]) =>
            [key, company?.name, company?.value, company?.companyId]
                .filter(Boolean)
                .some(value => String(value).trim().toLowerCase() === normalized)
        );
        data.companyDisplayName = match?.[1]?.name || match?.[1]?.value || String(companyValue);
    } catch (error) {
        console.error("Company display name load failed:", error);
        data.companyDisplayName = String(companyValue);
    }
}

async function refreshAuthenticatedState(user) {
    window.currentUser = user;

    // Login je već uspio u Firebase Authentication.
    // Ne čekamo RTDB/role/worktime da bismo korisniku otvorili aplikaciju.
    showAuthenticatedApp();
    applyStaticVersion();

    const userInfo = document.getElementById("userInfo");
    if (userInfo) {
        userInfo.textContent = `${user.displayName || user.email || ""} - provjera stanja...`;
    }

    try {
        await loadUserRole(user.uid);
        await enrichCurrentUserDisplayData();

        if (typeof window.refreshGpsModeFromUserData === "function") {
            await window.refreshGpsModeFromUserData();
        }

        if (window.UsageTracker) {
            void window.UsageTracker.logSession();
        }

        const profileName =
            window.currentUserData?.displayName ||
            [
                window.currentUserData?.firstName,
                window.currentUserData?.lastName
            ].filter(Boolean).join(" ") ||
            user.displayName ||
            user.email ||
            "";

        if (userInfo) {
            userInfo.textContent = `${profileName} - provjera stanja...`;
        }

        const jobs = [];
        if (typeof window.refreshMainAppState === "function") {
            // One state read can also render TODAY from the same records.
            jobs.push(window.refreshMainAppState());
        } else {
            if (typeof window.checkWorkState === "function") jobs.push(window.checkWorkState(user.uid));
            if (typeof window.loadTodaySummary === "function") jobs.push(window.loadTodaySummary());
        }

        if (jobs.length) {
            const results = await Promise.allSettled(jobs);
            results.forEach(result => {
                if (result.status === "rejected") {
                    console.error("Greška pri inicijalnom osvježavanju:", result.reason);
                }
            });
        }
    } catch (error) {
        // Auth je uspio; greška u podacima ne vraća korisnika na login.
        console.error("Greška nakon uspješnog logina:", error);
        if (userInfo) {
            userInfo.textContent =
                `${user.displayName || user.email || ""} - podaci nisu potpuno učitani`;
        }
    }
}

getRedirectResult(auth).catch(error => {
    console.error("Google Redirect Fehler:", error);
});

onAuthStateChanged(auth, user => {
    if (user) {
        window.currentUser = user;
        showAuthenticatedApp();
        void refreshAuthenticatedState(user);
    } else {
        window.currentUser = null;
        window.currentUserData = null;
        window.currentUserRole = null;
        hideAdminButtons();
        showLoginScreen();
        applyStaticVersion();
    }
});

window.loginWithGoogle = async function() {
    const status = document.getElementById("loginStatus");
    const button = document.getElementById("googleLoginButton");

    if (status) status.textContent = typeof t === "function" ? t("googleLoginRunning") : "Google-Anmeldung läuft...";
    if (button) button.disabled = true;

    try {
        const result = await signInWithPopup(auth, googleProvider);
        const user = result.user;
        const userRef = `${FIREBASE_URL}/users/${encodeURIComponent(user.uid)}.json`;

        const checkResponse = await window.firebaseFetch(userRef);
        if (!checkResponse.ok) {
            throw new Error(`Korisnika nije moguće provjeriti (${checkResponse.status}).`);
        }

        const existingUser = await checkResponse.json();
        if (!existingUser) {
            const newUser = {
                uid: user.uid,
                email: user.email,
                displayName: user.displayName,
                role: "user",
                position: "newUser",
                useGps: false
            };

            const saveResponse = await window.firebaseFetch(userRef, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(newUser)
            });

            if (!saveResponse.ok) {
                throw new Error(`Korisnika nije moguće spremiti (${saveResponse.status}).`);
            }
        }

        if (status) status.textContent = typeof t === "function" ? t("loginSuccess") : "Anmeldung erfolgreich!";
        await refreshAuthenticatedState(user);
    } catch (error) {
        console.error("Google Anmeldung Fehler:", error);
        if (status) status.textContent = typeof t === "function" ? t("googleLoginFailed") : "Google-Anmeldung fehlgeschlagen.";
    } finally {
        if (button) button.disabled = false;
    }
};

function loginErrorText(error) {
    const code = String(error?.code || "");

    if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
        return "E-Mail oder Passwort falsch. Prüfe auch, ob der Benutzer unter Firebase Authentication > Users existiert.";
    }
    if (code === "auth/too-many-requests") {
        return "Zu viele Anmeldeversuche. Bitte kurz warten und erneut versuchen.";
    }
    if (code === "auth/network-request-failed") {
        return "Netzwerkfehler. Internetverbindung prüfen.";
    }
    return code || "Anmeldung fehlgeschlagen.";
}

window.login = async function() {
    const emailInput = document.getElementById("loginEmail");
    const passwordInput = document.getElementById("loginPassword");
    const status = document.getElementById("loginStatus");
    const button = document.getElementById("loginButton");

    const email = String(emailInput?.value || "").trim();
    const password = String(passwordInput?.value || "");

    if (!email || !password) {
        if (status) status.textContent = "E-Mail und Passwort eingeben.";
        return;
    }

    if (status) status.textContent = typeof t === "function" ? t("loginChecking") : "Anmeldung wird geprüft...";
    if (button) button.disabled = true;

    try {
        const credential = await signInWithEmailAndPassword(auth, email, password);

        // Firebase Authentication je uspješan -> odmah ulazimo u app.
        window.currentUser = credential.user;
        showAuthenticatedApp();

        if (status) {
            status.textContent =
                typeof t === "function"
                    ? t("loginSuccess")
                    : "Anmeldung erfolgreich!";
        }

        // onAuthStateChanged učitava profil/role/worktime u pozadini.
    } catch (error) {
        console.error("Email/Passwort Anmeldung Fehler:", error);
        if (status) status.textContent = loginErrorText(error);
        showLoginScreen();
    } finally {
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
