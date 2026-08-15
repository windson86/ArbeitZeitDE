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

        authLoaderText: "Wird geladen...",
        closeTimeCalendarButton: "SCHLIESSEN",
        calendarTotalLabel: "Monat gesamt",
        calendarLoading: "Arbeitszeiten werden geladen...",
        calendarNoData: "Keine Arbeitszeiten in diesem Monat.",
        calendarLoadError: "Arbeitszeiten konnten nicht geladen werden.",
        loginChecking: "Anmeldung wird geprüft...",
        loginSuccess: "Anmeldung erfolgreich!",
        loginFailed: "Anmeldung fehlgeschlagen.",
        googleLoginRunning: "Google-Anmeldung läuft...",
        googleLoginFailed: "Google-Anmeldung fehlgeschlagen.",
        logoutFailed: "Abmeldung fehlgeschlagen.",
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

        authLoaderText: "Učitavanje...",
        closeTimeCalendarButton: "ZATVORI",
        calendarTotalLabel: "Ukupno mjesec",
        calendarLoading: "Učitavam radno vrijeme...",
        calendarNoData: "Nema radnog vremena u ovom mjesecu.",
        calendarLoadError: "Nije moguće učitati radno vrijeme.",
        loginChecking: "Provjera prijave...",
        loginSuccess: "Prijava uspješna!",
        loginFailed: "Prijava nije uspjela.",
        googleLoginRunning: "Google prijava u tijeku...",
        googleLoginFailed: "Google prijava nije uspjela.",
        logoutFailed: "Odjava nije uspjela.",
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

        authLoaderText: "Loading...",
        closeTimeCalendarButton: "CLOSE",
        calendarTotalLabel: "Month total",
        calendarLoading: "Loading work time...",
        calendarNoData: "No work time in this month.",
        calendarLoadError: "Work time could not be loaded.",
        loginChecking: "Checking sign-in...",
        loginSuccess: "Signed in successfully!",
        loginFailed: "Sign-in failed.",
        googleLoginRunning: "Google sign-in in progress...",
        googleLoginFailed: "Google sign-in failed.",
        logoutFailed: "Sign-out failed.",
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

    if (typeof window.refreshTimeCalendarLanguage === "function") {
        window.refreshTimeCalendarLanguage();
    }
}

async function changeLanguage(lang) {

    window.currentLanguage = lang;

    applyLanguage(lang);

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
