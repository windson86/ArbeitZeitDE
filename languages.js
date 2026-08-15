window.translations = {

    de: {
        startButton: "🟢 START",
        stopButton: "🔴 STOP",
        pauseButton: "🟠 PAUSE",
        memoryButton: "🕒 MEINE ZEIT",
        logoutButton: "ABMELDEN",

        userManagementButton: "👥 BENUTZER",
        positionManagementButton: "🏢 POSITIONEN",
        setupButton: "⚙️ SETUP",

        loginButton: "ANMELDEN",
        googleLoginButton: "Mit Google anmelden",

        closeUserManagementButton: "SCHLIESSEN",

        savePositionsButton: "SPEICHERN",
        closePositionManagementButton: "SCHLIESSEN",

        saveSetupButton: "SPEICHERN",
        closeSetupButton: "SCHLIESSEN",

        closeUserEditButton: "SCHLIESSEN",
        saveUserEditButton: "SPEICHERN",

        todayTitle: "HEUTE",
        todayArrivalLabel: "Arbeitsbeginn",
        todayPauseLabel: "Pause",
        todayDepartureLabel: "Arbeitsende"
    },

    hr: {
        startButton: "🟢 POČETAK",
        stopButton: "🔴 STOP",
        pauseButton: "🟠 PAUZA",
        memoryButton: "🕒 MOJE VRIJEME",
        logoutButton: "ODJAVA",

        userManagementButton: "👥 KORISNICI",
        positionManagementButton: "🏢 POZICIJE",
        setupButton: "⚙️ POSTAVKE",

        loginButton: "PRIJAVA",
        googleLoginButton: "Prijava s Googleom",

        closeUserManagementButton: "ZATVORI",

        savePositionsButton: "SPREMI",
        closePositionManagementButton: "ZATVORI",

        saveSetupButton: "SPREMI",
        closeSetupButton: "ZATVORI",

        closeUserEditButton: "ZATVORI",
        saveUserEditButton: "SPREMI",

        todayTitle: "DANAS",
        todayArrivalLabel: "Dolazak",
        todayPauseLabel: "Pauza",
        todayDepartureLabel: "Odlazak"
    },

    en: {
        startButton: "🟢 START",
        stopButton: "🔴 STOP",
        pauseButton: "🟠 BREAK",
        memoryButton: "🕒 MY TIME",
        logoutButton: "LOG OUT",

        userManagementButton: "👥 USERS",
        positionManagementButton: "🏢 POSITIONS",
        setupButton: "⚙️ SETUP",

        loginButton: "SIGN IN",
        googleLoginButton: "Sign in with Google",

        closeUserManagementButton: "CLOSE",

        savePositionsButton: "SAVE",
        closePositionManagementButton: "CLOSE",

        saveSetupButton: "SAVE",
        closeSetupButton: "CLOSE",

        closeUserEditButton: "CLOSE",
        saveUserEditButton: "SAVE",

        todayTitle: "TODAY",
        todayArrivalLabel: "Arrival",
        todayPauseLabel: "Break",
        todayDepartureLabel: "Departure"
    }

};


window.currentLanguage = window.currentLanguage || "de";


function t(key) {
    return window.translations[window.currentLanguage]?.[key] || key;
}


function applyLanguage(lang) {

    const language = window.translations[lang];

    if (!language) {
        console.error("Nepoznat jezik:", lang);
        return;
    }

    window.currentLanguage = lang;

    Object.entries(language).forEach(([id, text]) => {

        const element = document.getElementById(id);

        if (element) {
            element.textContent = text;
        }

    });
}


async function changeLanguage(lang) {

    window.currentLanguage = lang;

    // Odmah promijeni tekst aplikacije
    applyLanguage(lang);

    // Ako je korisnik prijavljen, spremi jezik u Firebase
    if (window.currentUser) {

        try {

            const response = await fetch(
                `${FIREBASE_URL}/users/${window.currentUser.uid}.json`,
                {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        preferredLanguage: lang
                    })
                }
            );

            if (!response.ok) {
                throw new Error("Greška pri spremanju jezika.");
            }

        } catch (error) {

            console.error(
                "Greška pri spremanju preferredLanguage:",
                error
            );

        }

    }

}