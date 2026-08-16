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

    authDomain:
        "arbeitzeitde.firebaseapp.com",

    databaseURL:
        "https://arbeitzeitde-default-rtdb.europe-west1.firebasedatabase.app",

    projectId:
        "arbeitzeitde",

    storageBucket:
        "arbeitzeitde.firebasestorage.app",

    messagingSenderId:
        "186505142346",

    appId:
        "1:186505142346:web:9eb14ae93af3b93ac286b3"

};


const app =
    initializeApp(firebaseConfig);

const auth =
    getAuth(app);


const secondaryApp =
    initializeApp(
        firebaseConfig,
        "Secondary"
    );

const secondaryAuth =
    getAuth(secondaryApp);


const googleProvider =
    new GoogleAuthProvider();



/*
============================================================
FIREBASE TOKEN
============================================================
*/

window.getFirebaseIdToken =
async function(forceRefresh = false) {

    const user =
        auth.currentUser;

    if (!user) {

        return null;

    }

    return await user.getIdToken(
        forceRefresh
    );

};



/*
============================================================
SIGURNI FIREBASE REST FETCH
============================================================

Sve REST pozive prema Firebase Realtime Database
radimo kroz firebaseFetch().

Token se može poslati samo prema FIREBASE_URL.
Na taj način ga ne možemo slučajno poslati
OpenStreetMapu ili nekom drugom serveru.
*/

window.firebaseFetch =
async function(
    url,
    options = {}
) {

    const rawUrl =
        String(url || "");


    if (
        typeof FIREBASE_URL !== "string" ||
        !rawUrl.startsWith(
            FIREBASE_URL
        )
    ) {

        throw new Error(
            "firebaseFetch smije se koristiti samo za FIREBASE_URL."
        );

    }


    const user =
        auth.currentUser;


    if (!user) {

        throw new Error(
            "Firebase korisnik nije prijavljen."
        );

    }


    async function sendRequest(
        forceRefresh = false
    ) {

        const token =
            await user.getIdToken(
                forceRefresh
            );


        const requestUrl =
            new URL(rawUrl);


        requestUrl.searchParams.set(
            "auth",
            token
        );


        return await fetch(
            requestUrl.toString(),
            options
        );

    }


    let response =
        await sendRequest(false);


    /*
    Ako je token istekao,
    osvježi ga i pokušaj još jednom.
    */

    if (
        response.status === 401
    ) {

        response =
            await sendRequest(true);

    }


    return response;

};



/*
============================================================
RUČNO KREIRANJE FIREBASE KORISNIKA
============================================================
*/

window.createManualFirebaseUser =
async function(
    email,
    password
) {

    return await createUserWithEmailAndPassword(
        secondaryAuth,
        email,
        password
    );

};


window.logoutManualFirebaseUser =
async function() {

    await signOut(
        secondaryAuth
    );

};



/*
============================================================
LOGIN / APP DISPLAY
============================================================
*/

function showAuthenticatedApp() {

    const loader =
        document.getElementById(
            "authLoader"
        );

    const loginScreen =
        document.getElementById(
            "loginScreen"
        );

    const appScreen =
        document.querySelector(
            ".app"
        );


    if (loader) {

        loader.style.display =
            "none";

    }


    if (loginScreen) {

        loginScreen.style.display =
            "none";

    }


    if (appScreen) {

        appScreen.style.display =
            "block";

    }

}



function showLoginScreen() {

    const loader =
        document.getElementById(
            "authLoader"
        );

    const loginScreen =
        document.getElementById(
            "loginScreen"
        );

    const appScreen =
        document.querySelector(
            ".app"
        );


    if (loader) {

        loader.style.display =
            "none";

    }


    if (appScreen) {

        appScreen.style.display =
            "none";

    }


    if (loginScreen) {

        loginScreen.style.display =
            "flex";

    }

}



/*
============================================================
ADMIN GUMBI
============================================================
*/

function hideAdminButtons() {

    document
        .querySelectorAll(
            ".admin[data-permission]"
        )
        .forEach(
            button => {

                button.style.display =
                    "none";

            }
        );

}



/*
============================================================
USER DATA / ROLE / PERMISSIONS
============================================================
*/

async function loadUserRole(
    userId
) {

    try {


        const response =
            await window.firebaseFetch(

                `${FIREBASE_URL}/users/${userId}.json`

            );


        if (!response.ok) {

            throw new Error(

                `Nije moguće dohvatiti korisnika (${response.status}).`

            );

        }


        const data =
            await response.json();


        window.currentUserData =
            data || null;


        applyLanguage(

            data?.preferredLanguage ||
            "de"

        );


        if (
            !data ||
            !data.role
        ) {

            window.currentUserRole =
                null;

            hideAdminButtons();

            return null;

        }


        window.currentUserRole =
            data.role;


        const permissionsResponse =
            await window.firebaseFetch(

                `${FIREBASE_URL}/permissions/${data.role}.json`

            );


        let permissions =
            {};


        if (
            permissionsResponse.ok
        ) {

            permissions =
                await permissionsResponse.json()
                || {};

        }


        const adminButtons =
            document.querySelectorAll(

                ".admin[data-permission]"

            );


        adminButtons.forEach(
            button => {


                const permission =
                    button.dataset.permission;


                button.style.display =

                    permissions[
                        permission
                    ] === true

                        ? "block"
                        : "none";

            }
        );


        return data;


    } catch (error) {


        console.error(

            "Greška pri dohvaćanju role/dozvola:",

            error

        );


        window.currentUserRole =
            null;


        window.currentUserData =
            null;


        hideAdminButtons();


        return null;

    }

}



/*
Omogućuje drugim fileovima
ponovno učitavanje aktualnog user profila.
*/

window.reloadCurrentUserData =
async function() {


    if (
        !auth.currentUser?.uid
    ) {

        window.currentUserData =
            null;

        window.currentUserRole =
            null;

        hideAdminButtons();

        return null;

    }


    return await loadUserRole(

        auth.currentUser.uid

    );

};



/*
============================================================
GOOGLE REDIRECT RESULT
============================================================
*/

getRedirectResult(auth)

    .then(
        result => {


            if (
                result &&
                result.user
            ) {

                showAuthenticatedApp();

            }

        }
    )

    .catch(
        error => {

            console.error(

                "Google Redirect Fehler:",

                error

            );

        }
    );



/*
============================================================
AUTH STATE
============================================================
*/

onAuthStateChanged(

    auth,

    async user => {


        if (user) {


            window.currentUser =
                user;


            const userInfo =
                document.getElementById(
                    "userInfo"
                );


            if (userInfo) {

                userInfo.textContent =

                    (
                        user.displayName ||
                        user.email ||
                        ""
                    )

                    +

                    " - provjera stanja...";

            }


            await loadUserRole(
                user.uid
            );


            /*
            Ove funkcije su u drugim JS fileovima.
            Njihove Firebase pozive ćemo također
            prebaciti na firebaseFetch().
            */


            if (
                typeof window.checkPauseState
                    === "function"
            ) {

                await window.checkPauseState(
                    user.uid
                );

            }
            else if (
                typeof checkPauseState
                    === "function"
            ) {

                await checkPauseState(
                    user.uid
                );

            }


            if (
                typeof window.checkWorkState
                    === "function"
            ) {

                await window.checkWorkState(
                    user.uid
                );

            }
            else if (
                typeof checkWorkState
                    === "function"
            ) {

                await checkWorkState(
                    user.uid
                );

            }


            if (
                typeof window.loadTodaySummary
                    === "function"
            ) {

                await window.loadTodaySummary();

            }
            else if (
                typeof loadTodaySummary
                    === "function"
            ) {

                await loadTodaySummary();

            }


            showAuthenticatedApp();


        } else {


            window.currentUser =
                null;


            window.currentUserData =
                null;


            window.currentUserRole =
                null;


            hideAdminButtons();


            showLoginScreen();

        }

    }

);



/*
============================================================
GOOGLE LOGIN
============================================================
*/

window.loginWithGoogle =
async function() {


    const status =
        document.getElementById(
            "loginStatus"
        );


    status.textContent =
        t(
            "googleLoginRunning"
        );


    try {


        const result =
            await signInWithPopup(

                auth,

                googleProvider

            );


        const user =
            result.user;


        const userRef =

            `${FIREBASE_URL}/users/${user.uid}.json`;


        const checkResponse =
            await window.firebaseFetch(
                userRef
            );


        if (
            !checkResponse.ok
        ) {

            throw new Error(

                `Korisnika nije moguće provjeriti (${checkResponse.status}).`

            );

        }


        const existingUser =
            await checkResponse.json();


        if (
            !existingUser
        ) {


            const newUser = {

                uid:
                    user.uid,

                email:
                    user.email,

                displayName:
                    user.displayName,

                role:
                    "user",

                position:
                    "newUser"

            };


            /*
            createdManually namjerno ne dodajemo.

            Samo korisnik kojeg firma napravi
            ima:

            createdManually === true

            Sve ostalo tretiramo kao
            nezavisnog korisnika.
            */


            const saveResponse =
                await window.firebaseFetch(

                    userRef,

                    {

                        method:
                            "PUT",

                        headers: {

                            "Content-Type":
                                "application/json"

                        },

                        body:
                            JSON.stringify(
                                newUser
                            )

                    }

                );


            if (
                !saveResponse.ok
            ) {

                throw new Error(

                    `Korisnika nije moguće spremiti (${saveResponse.status}).`

                );

            }

        }


        await loadUserRole(
            user.uid
        );


        status.textContent =
            t(
                "loginSuccess"
            );


        document
            .getElementById(
                "loginScreen"
            )
            .style.display =
                "none";


    } catch (error) {


        console.error(

            "Google Anmeldung Fehler:",

            error

        );


        status.textContent =
            t(
                "googleLoginFailed"
            );

    }

};



/*
============================================================
EMAIL / PASSWORD LOGIN
============================================================
*/

window.login =
async function() {


    const email =
        document.getElementById(
            "loginEmail"
        ).value;


    const password =
        document.getElementById(
            "loginPassword"
        ).value;


    const status =
        document.getElementById(
            "loginStatus"
        );


    status.textContent =
        t(
            "loginChecking"
        );


    try {


        await signInWithEmailAndPassword(

            auth,

            email,

            password

        );


        status.textContent =
            t(
                "loginSuccess"
            );


        document
            .getElementById(
                "loginScreen"
            )
            .style.display =
                "none";


    } catch (error) {


        console.error(
            error
        );


        status.textContent =
            error.code;

    }

};



/*
============================================================
LOGOUT
============================================================
*/

window.logout =
async function() {


    try {


        await signOut(
            auth
        );


        const records =
            document.getElementById(
                "records"
            );


        if (records) {

            records.innerHTML =
                "";

        }


    } catch (error) {


        console.error(
            error
        );


        alert(
            t(
                "logoutFailed"
            )
        );

    }

};