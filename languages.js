const translations = {
    de: {
        start: "START",
        stop: "STOP",
        pause: "PAUSE"
    },

    hr: {
        start: "POČETAK",
        stop: "STOP",
        pause: "PAUZA"
    },

    en: {
        start: "START",
        stop: "STOP",
        pause: "BREAK"
    }
};


let currentLanguage = "de";

function t(key) {
    return translations[currentLanguage][key] || key;
}

async function changeLanguage(lang) {

    currentLanguage = lang;

    // Odmah promijeni tekst gumba
    document.getElementById("startButton").innerHTML =
        "🟢 " + t("start");

    document.getElementById("stopButton").innerHTML =
        "🔴 " + t("stop");

    document.getElementById("pauseButton").innerHTML =
        "🟠 " + t("pause");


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

            console.log(
                "Preferred language spremljen:",
                lang
            );

        } catch (error) {

            console.error(
                "Greška pri spremanju preferredLanguage:",
                error
            );
        }
    }
}