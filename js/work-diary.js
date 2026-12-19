(function () {
    "use strict";

    const labels = {
        hr: {
            title: "Što si danas radio?",
            hint: "Opiši rad na svom jeziku. Kat, dio projekta i materijal su neobavezni.",
            description: "Opis posla",
            floor: "Kat",
            area: "Dio projekta",
            material: "Korišteni materijal",
            cancel: "Odustani",
            save: "Spremi i završi rad"
        },
        de: {
            title: "Was hast du heute gemacht?",
            hint: "Beschreibe die Arbeit in deiner Sprache. Stockwerk, Projektbereich und Material sind optional.",
            description: "Arbeitsbeschreibung",
            floor: "Stockwerk",
            area: "Projektbereich",
            material: "Verwendetes Material",
            cancel: "Abbrechen",
            save: "Speichern und Arbeit beenden"
        },
        en: {
            title: "What did you work on today?",
            hint: "Describe the work in your own language. Floor, project area and materials are optional.",
            description: "Work description",
            floor: "Floor",
            area: "Project area",
            material: "Materials used",
            cancel: "Cancel",
            save: "Save and finish work"
        }
    };

    function open() {
        const dialog = document.getElementById("workDiaryDialog");
        const form = document.getElementById("workDiaryForm");
        if (!dialog || !form) return Promise.reject(new Error("Work diary form is unavailable."));
        if (dialog.open) return Promise.resolve(null);

        const language = Object.hasOwn(labels, window.currentLanguage) ? window.currentLanguage : "de";
        const copy = labels[language];
        dialog.querySelector("h2").textContent = copy.title;
        dialog.querySelectorAll("[data-diary-text]").forEach(element => {
            element.textContent = copy[element.dataset.diaryText];
        });
        form.reset();

        return new Promise(resolve => {
            let result = null;
            const submit = event => {
                event.preventDefault();
                const fields = new FormData(form);
                const description = String(fields.get("description") || "").trim();
                if (!description) {
                    form.elements.description.setCustomValidity(copy.description);
                    form.elements.description.reportValidity();
                    form.elements.description.addEventListener("input", () => {
                        form.elements.description.setCustomValidity("");
                    }, { once: true });
                    return;
                }
                result = {
                    description,
                    floor: String(fields.get("floor") || "").trim(),
                    area: String(fields.get("area") || "").trim(),
                    material: String(fields.get("material") || "").trim(),
                    interfaceLanguage: language
                };
                dialog.close();
            };
            const cancel = () => dialog.close();
            const closed = () => {
                form.removeEventListener("submit", submit);
                form.querySelector("[data-diary-cancel]").removeEventListener("click", cancel);
                form.elements.description.setCustomValidity("");
                resolve(result);
            };
            form.addEventListener("submit", submit);
            form.querySelector("[data-diary-cancel]").addEventListener("click", cancel);
            dialog.addEventListener("close", closed, { once: true });
            dialog.showModal();
            form.elements.description.focus();
        });
    }

    window.WorkDiaryForm = { open };
})();
