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
RU