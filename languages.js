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

function changeLanguage() {
    currentLanguage =
        document.getElementById("languageSelect").value;

    console.log("Odabrani jezik:", currentLanguage);
}