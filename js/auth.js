import { initializeApp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js";
import {
    getAuth,
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signInWithRedirect,
    signInWithPopup,
    getRedirectResult,
    GoogleAuthProvider,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";

    const firebaseConfig = {
        apiKey: "AIzaSyBO_FIpSGEWdOJQB6uRm2cAszxO6weZ0P4",
        authDomain: "arbeitzeitde.firebaseapp.com",
        databaseURL: "https://arbeitzeitde-default-rtdb.europe-west1.firebasedatabase.app",
        projectId: "arbeitzeitde",
        storageBucket: "arbeitzeitde.firebasestorage.app",
        messagingSenderId: "186505142346",
        appId:  "1:186505142346:web:9eb14ae93af3b93ac286b3",

    };

    const app = initializeApp(firebaseConfig);
    const auth = getAuth(app);

    

    window.getFirebaseIdToken = async function () {
    const user = auth.currentUser;

    if (!user) {
        return null;
    }

    return await user.getIdToken();
};

const secondaryApp = initializeApp(firebaseConfig, "Secondary");
const secondaryAuth = getAuth(secondaryApp);

window.createManualFirebaseUser = async function(email, password) {
    return await createUserWithEmailAndPassword(
        secondaryAuth,
        email,
        password
    );
};

window.logoutManualFirebaseUser = async function() {
    await signOut(secondaryAuth);
};

const googleProvider = new GoogleAuthProvider();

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

getRedirectResult(auth)
    .then((result) => {
        if (result && result.user) {
            showAuthenticatedApp();
        }
    })
    .catch((error) => {
        console.error("Google Redirect Fehler:", error);
    });

let authInitialized = false;

onAuthStateChanged(auth, (user) => {

async function loadUserRole(userId) {
    try {

        const response = await fetch(
            `${FIREBASE_URL}/users/${userId}.json`
        );

        if (!response.ok) {
            throw new Error("Nije moguće dohvatiti level korisnika.");
        }

        const data = await response.json();
        applyLanguage(data?.preferredLanguage || "de");

        if (!data || !data.role) {
            window.currentUserRole = null;
            return;
        }

        window.currentUserRole = data.role;

        const permissionsResponse = await fetch(
            `${FIREBASE_URL}/permissions/${data.role}.json`
        );

        let permissions = {};

        if (permissionsResponse.ok) {
            permissions =
                await permissionsResponse.json() || {};
        }

        const adminButtons =
            document.querySelectorAll(
                ".admin[data-permission]"
            );

        adminButtons.forEach(button => {

            const permission =
                button.dataset.permission;

            button.style.display =
                permissions[permission] === true
                    ? "block"
                    : "none";
        });

    } catch (error) {

        console.error(
            "Greška pri dohvaćanju role/dozvola:",
            error
        );

        window.currentUserRole = null;
    }
}

    if (user) {

document.getElementById("userInfo").textContent =
     user.displayName + " - provjera stanja...";

window.currentUser = user;
loadUserRole(user.uid);
checkPauseState(user.uid);
checkWorkState(user.uid);
loadTodaySummary();

showAuthenticatedApp();

    } else {

window.currentUser = null;
showLoginScreen();

    }

});

window.loginWithGoogle = async function() {

    const status = document.getElementById("loginStatus");

    status.textContent = t("googleLoginRunning");

    try {

        const result = await signInWithPopup(auth, googleProvider);

        const user = result.user;

        const userRef = `${FIREBASE_URL}/users/${user.uid}.json`;

        const checkResponse = await fetch(userRef);

        if (!checkResponse.ok) {
            throw new Error("Korisnika nije moguće provjeriti.");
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

            const saveResponse = await fetch(
                userRef,
                {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify(newUser)
                }
            );

            if (!saveResponse.ok) {
                throw new Error("Korisnika nije moguće spremiti.");
            }

        }

        status.textContent = t("loginSuccess");

        document.getElementById("loginScreen").style.display = "none";

    } catch (error) {

        console.error("Google Anmeldung Fehler:", error);

        status.textContent = t("googleLoginFailed");
    }
};

window.login = async function() {
    const email = document.getElementById("loginEmail").value;
    const password = document.getElementById("loginPassword").value;
    const status = document.getElementById("loginStatus");

    status.textContent = t("loginChecking");

    try {

        const userCredential =
            await signInWithEmailAndPassword(auth, email, password);

        const user = userCredential.user;

        status.textContent = t("loginSuccess");

        document.getElementById("loginScreen").style.display = "none";

    } catch (error) {

        console.error(error);

        status.textContent = error.code;

    }
};

window.logout = async function() {

    try {

        await signOut(auth);

        document.getElementById("records").innerHTML = "";

    } catch (error) {

        console.error(error);

        alert(t("logoutFailed"));
    }
};
