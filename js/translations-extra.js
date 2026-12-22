/* Extra translations: complete expressions, one text per sentence.
   Loaded after languages.js. Each key exists once and has a text for every language.

   Write whole sentences, never pieces that the code glues together:
     "usageSummary": "Users: {users} · Sessions: {sessions}"       <- one text, values go into {placeholders}
     "lateDaysCount": { "one": "{count} day", "other": "{count} days" }   <- plural forms, picked by {count}
   Use them with:  t("usageSummary", { users: 4, sessions: 9 })   and   t("lateDaysCount", { count: 3 })
   Plural forms are the standard ones: zero, one, two, few, many, other (every text needs at least "other").

   To add a language, for example Polish ("pl"): add it to window.languages in languages.js, then copy the
   "en" block below, rename it "pl" and translate. Run `node tools/translations.test.cjs`: it lists every
   text that is still missing. Missing texts show up in German until they are translated. */
window.addTranslations({
    "de": {
        "choosePosition": "Position auswählen",
        "signedOutSuccess": "Erfolgreich abgemeldet.",
        "statsActiveDays": "Aktive Tage",
        "statsSessionsPerDay": "Sitzungen/Tag",
        "statsWorkStarts": "Arbeitsstarts",
        "statsBreaks": "Pausen",
        "dayArrival": "Arbeitsbeginn",
        "dayBreak": "Pause",
        "dayDeparture": "Arbeitsende",
        "dayCigarette": "Zigarette",
        "dayTravel": "Reisezeit",
        "dayToday": "HEUTE",
        "dayLoadError": "Tag konnte nicht geladen werden.",
        "usageProgrammerOnly": "Zugriff nur für den Programmierer.",
        "usageLoading": "Wird geladen...",
        "usageClose": "SCHLIESSEN",
        "usageSummary": "Benutzer: {users} · Sitzungen: {sessions} · START: {starts} · STOP: {stops} · PAUSE: {pauses}",
        "usageNoData": "Für diesen Monat liegen noch keine Daten vor.",
        "usageLastActivity": "Letzte Aktivität",
        "usageUser": "Benutzer",
        "usageCompany": "Firma",
        "usageTime": "Zeit",
        "usageLoadError": "Statistik konnte nicht geladen werden.",
        "lateTitle": "Verspätungen pro Monat",
        "lateYellow": "Gelb",
        "lateRed": "Rot",
        "lateProject": "Projekt",
        "lateMonth": "Monat",
        "lateOnTime": "Pünktlich",
        "lateByProject": "Pro Projekt (gewählter Monat)",
        "lateHistory": "Letzte 6 Monate",
        "lateNone": "Keine messbaren Ankünfte.",
        "lateDaysCount": {
            "one": "{count} Tag",
            "other": "{count} Tage"
        },
        "lateLine": "{label}: {duration} · {days}",
        "onTimeSummary": {
            "one": "Pünktlich: {onTime} / {count} Tag",
            "other": "Pünktlich: {onTime} / {count} Tage"
        }
    },
    "hr": {
        "choosePosition": "Odaberi poziciju",
        "signedOutSuccess": "Uspješno ste odjavljeni.",
        "statsActiveDays": "Aktivni dani",
        "statsSessionsPerDay": "Sesije/dan",
        "statsWorkStarts": "Pokretanja rada",
        "statsBreaks": "Pauze",
        "dayArrival": "Dolazak",
        "dayBreak": "Pauza",
        "dayDeparture": "Odlazak",
        "dayCigarette": "Cigareta",
        "dayTravel": "Putovanje",
        "dayToday": "DANAS",
        "dayLoadError": "Dan nije moguće učitati.",
        "usageProgrammerOnly": "Pristup je dozvoljen samo programeru.",
        "usageLoading": "Učitavam...",
        "usageClose": "ZATVORI",
        "usageSummary": "Korisnici: {users} · Sesije: {sessions} · START: {starts} · STOP: {stops} · PAUZA: {pauses}",
        "usageNoData": "Još nema podataka za ovaj mjesec.",
        "usageLastActivity": "Posljednja aktivnost",
        "usageUser": "Korisnik",
        "usageCompany": "Tvrtka",
        "usageTime": "Vrijeme",
        "usageLoadError": "Statistika se ne može učitati.",
        "lateTitle": "Kašnjenja po mjesecu",
        "lateYellow": "Žuto",
        "lateRed": "Crveno",
        "lateProject": "Projekt",
        "lateMonth": "Mjesec",
        "lateOnTime": "Na vrijeme",
        "lateByProject": "Po projektu (odabrani mjesec)",
        "lateHistory": "Zadnjih 6 mjeseci",
        "lateNone": "Nema mjerljivih dolazaka.",
        "lateDaysCount": {
            "one": "{count} dan",
            "few": "{count} dana",
            "other": "{count} dana"
        },
        "lateLine": "{label}: {duration} · {days}",
        "onTimeSummary": {
            "one": "Na vrijeme: {onTime} / {count} dan",
            "few": "Na vrijeme: {onTime} / {count} dana",
            "other": "Na vrijeme: {onTime} / {count} dana"
        }
    },
    "en": {
        "choosePosition": "Choose position",
        "signedOutSuccess": "Signed out successfully.",
        "statsActiveDays": "Active days",
        "statsSessionsPerDay": "Sessions/day",
        "statsWorkStarts": "Work starts",
        "statsBreaks": "Breaks",
        "dayArrival": "Arrival",
        "dayBreak": "Break",
        "dayDeparture": "Departure",
        "dayCigarette": "Cigarette",
        "dayTravel": "Travel time",
        "dayToday": "TODAY",
        "dayLoadError": "Day could not be loaded.",
        "usageProgrammerOnly": "Access is limited to the programmer.",
        "usageLoading": "Loading...",
        "usageClose": "CLOSE",
        "usageSummary": "Users: {users} · Sessions: {sessions} · START: {starts} · STOP: {stops} · PAUSE: {pauses}",
        "usageNoData": "No data for this month yet.",
        "usageLastActivity": "Last activity",
        "usageUser": "User",
        "usageCompany": "Company",
        "usageTime": "Time",
        "usageLoadError": "Statistics could not be loaded.",
        "lateTitle": "Monthly lateness",
        "lateYellow": "Yellow",
        "lateRed": "Red",
        "lateProject": "Project",
        "lateMonth": "Month",
        "lateOnTime": "On time",
        "lateByProject": "By project (selected month)",
        "lateHistory": "Last 6 months",
        "lateNone": "No measurable arrivals.",
        "lateDaysCount": {
            "one": "{count} day",
            "other": "{count} days"
        },
        "lateLine": "{label}: {duration} · {days}",
        "onTimeSummary": {
            "one": "On time: {onTime} / {count} day",
            "other": "On time: {onTime} / {count} days"
        }
    }
});
