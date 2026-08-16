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

const APP_VERSION = "1.ea.20260816.1";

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
        if (typeof window.checkPauseState === "function") jobs.push(window.checkPauseState(user.uid));
        if (typeof window.checkWorkState === "function") jobs.push(window.checkWorkState(user.uid));
        if (typeof window.loadTodaySummary === "function") jobs.push(window.loadTodaySummary());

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
                position: "newUser"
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
        const records = document.getElementById("records");
        if (records) records.innerHTML = "";
    } catch (error) {
        console.error(error);
        alert(typeof t === "function" ? t("logoutFailed") : "Abmeldung fehlgeschlagen.");
    }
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
