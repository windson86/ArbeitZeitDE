(function () {
    "use strict";
    const copy = {
        hr:{title:"Bautagebuch",board:"Radna ploča voditelja",entries:"Opisi radnika",empty:"Za ovaj dan nema završenih zapisa. Knjige možeš popuniti ručno.",book:"Knjiga",draft:"Nacrt",date:"Datum",name:"Naziv knjige",location:"Kat / pozicija / lokacija",workers:"Radnici u dokumentu",description:"Službeni opis radova",material:"Materijal",add:"Dodaj u knjigu",choose:"Odaberi zapis",save:"Spremi nacrt",close:"Zatvori",saved:"Nacrt je spremljen u projekt.",local:"Nacrt je spremljen samo u ovom pregledniku. Zajedničko spremanje nije dostupno.",loading:"Učitavam zapise…",error:"Zapise nije moguće učitati.",retry:"Pokušaj ponovno",noDescription:"Bez opisa rada",sources:"Izvorni zapisi",duplicate:"Zapis je već dodan.",minutes:"min",unsaved:"Postoje nespremljene izmjene. Spremiti ih lokalno prije zatvaranja?",changed:"Zajednički nacrt je u međuvremenu izmijenjen. Lokalna kopija je sačuvana.",localError:"Lokalno spremanje nije dostupno.",hint:"Povuci radnički zapis u knjigu ili ga dodaj izborom. Sva polja možeš urediti."},
        de:{title:"Bautagebuch",board:"Arbeitsübersicht der Bauleitung",entries:"Mitarbeiterberichte",empty:"Für diesen Tag gibt es keine abgeschlossenen Einträge. Die Bücher können manuell ausgefüllt werden.",book:"Buch",draft:"Entwurf",date:"Datum",name:"Buchtitel",location:"Stockwerk / Position / Ort",workers:"Mitarbeiter im Dokument",description:"Offizielle Arbeitsbeschreibung",material:"Material",add:"Zum Buch hinzufügen",choose:"Eintrag auswählen",save:"Entwurf speichern",close:"Schließen",saved:"Der Entwurf wurde im Projekt gespeichert.",local:"Der Entwurf wurde nur in diesem Browser gespeichert. Gemeinsames Speichern ist nicht verfügbar.",loading:"Einträge werden geladen…",error:"Einträge konnten nicht geladen werden.",retry:"Erneut versuchen",noDescription:"Ohne Arbeitsbeschreibung",sources:"Originaleinträge",duplicate:"Der Eintrag ist bereits hinzugefügt.",minutes:"Min.",unsaved:"Es gibt ungespeicherte Änderungen. Vor dem Schließen lokal speichern?",changed:"Der gemeinsame Entwurf wurde inzwischen geändert. Die lokale Kopie bleibt erhalten.",localError:"Lokales Speichern ist nicht verfügbar.",hint:"Ziehe einen Eintrag in ein Buch oder wähle ihn aus. Alle Felder sind bearbeitbar."},
        en:{title:"Site diary",board:"Site manager workspace",entries:"Worker descriptions",empty:"No completed records for this day. Books can be filled in manually.",book:"Book",draft:"Draft",date:"Date",name:"Book title",location:"Floor / position / location",workers:"Workers in document",description:"Official work description",material:"Materials",add:"Add to book",choose:"Choose a record",save:"Save draft",close:"Close",saved:"Draft saved to the project.",local:"Draft saved in this browser only. Shared saving is unavailable.",loading:"Loading records…",error:"Records could not be loaded.",retry:"Try again",noDescription:"No work description",sources:"Original records",duplicate:"Record already added.",minutes:"min",unsaved:"There are unsaved changes. Save locally before closing?",changed:"The shared draft has changed. Your local copy was kept.",localError:"Local saving is unavailable.",hint:"Drag a worker record into a book or select it. All fields are editable."}
    };
    const el = (tag, text, cls) => {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (cls) node.className = cls;
        return node;
    };
    function button(text, fn) {
        const b = el("button", text);
        b.type = "button";
        b.addEventListener("click", fn);
        return b;
    }
    function today() { return window.ProjectReportData.currentDay(); }
    function open({companyId, projectId, project}) {
        if (document.querySelector(".bt-dialog")) return;
        const words = copy[window.currentLanguage] || copy.de;
        const data = window.BautagebuchData;
        const dialog = el("dialog", undefined, "bt-dialog");
        const header = el("div", undefined, "bt-header");
        const heading = el("div");
        heading.append(el("p", project.name || projectId, "bt-kicker"), el("h2", words.title));
        const dateLabel = el("label", words.date);
        const date = el("input");
        date.type = "date";
        date.value = today();
        dateLabel.append(date);
        const status = el("p", "", "bt-status");
        status.setAttribute("role", "status");
        const toolbar = el("div", undefined, "bt-toolbar");
        const workspace = el("div", undefined, "bt-workspace");
        const inbox = el("aside", undefined, "bt-inbox");
        const board = el("section", undefined, "bt-board");
        const grid = el("div", undefined, "bt-grid");
        board.append(el("h3", words.board), el("p", words.hint, "bt-muted"), grid);
        workspace.append(inbox, board);
        let books = data.normalizeBooks(), entries = [], currentDay = "", baseVersion = 0;
        let dirty = false, saving = false, sequence = 0;
        const storageKey = day => "werkregie-bautagebuch:" + JSON.stringify([
            window.currentUser?.uid || "", companyId, projectId, day
        ]);
        function localRead(day) {
            try { return JSON.parse(localStorage.getItem(storageKey(day)) || "null"); }
            catch (_) { return null; }
        }
        function localWrite() {
            try {
                localStorage.setItem(storageKey(currentDay), JSON.stringify({
                    books:data.packBooks(books), baseVersion, updatedAt:Date.now()
                }));
                return true;
            } catch (_) { status.textContent = words.localError; return false; }
        }
        function close() {
            if (saving) return;
            if (dirty && !window.confirm(words.unsaved)) return;
            if (dirty && !localWrite()) return;
            dialog.close();
        }
        const save = button(words.save, async () => {
            if (!currentDay || saving) return;
            if (!localWrite()) return;
            saving = true;
            save.disabled = true;
            date.disabled = true;
            workspace.inert = true;
            const day = currentDay;
            try {
                const snapshot = await window.loadCompanyWeekData();
                const shared = snapshot?.edits?.companies?.[companyId]?.projects?.[projectId]?.bautagebuch?.[day];
                if ((shared?.updatedAt || 0) !== baseVersion) {
                    status.textContent = words.changed;
                    dirty = false;
                    return;
                }
                const record = {books:data.packBooks(books), updatedAt:Date.now(), updatedBy:window.currentUser?.uid || ""};
                await window.updateManagedCompanyProject(companyId, projectId, {["bautagebuch/" + day]:record});
                baseVersion = record.updatedAt;
                try { localStorage.removeItem(storageKey(day)); } catch (_) { /* shared copy is saved */ }
                status.textContent = words.saved;
            } catch (_) {
                status.textContent = words.local;
            } finally {
                dirty = false;
                saving = false;
                save.disabled = false;
                date.disabled = false;
                workspace.inert = false;
            }
        });
        save.className = "bt-primary";
        const closeButton = button(words.close, close);
        header.append(heading, closeButton);
        toolbar.append(dateLabel, save);
        dialog.append(header, toolbar, status, workspace);
        document.body.append(dialog);
        dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });
        dialog.addEventListener("close", () => { sequence++; dialog.remove(); });

        function add(index, id) {
            const entry = entries.find(item => item.id === id);
            if (!entry || !books[index]) return;
            const book = books[index];
            if (book.sources.includes(id)) { status.textContent = words.duplicate; return; }
            book.sources.push(id);
            book.description = [book.description, entry.description].filter(Boolean).join("\n");
            book.material = [book.material, entry.material].filter(Boolean).join(", ");
            const names = book.workers.split(",").map(s => s.trim()).filter(Boolean);
            if (!names.includes(entry.name)) names.push(entry.name);
            book.workers = names.join(", ");
            dirty = true;
            render();
        }
        function render() {
            inbox.replaceChildren(el("h3", words.entries));
            if (!entries.length) inbox.append(el("p", words.empty, "bt-muted"));
            for (const entry of entries) {
                const card = el("article", undefined, "bt-entry");
                card.draggable = true;
                card.append(el("strong", entry.name), el("p", entry.minutes + " " + words.minutes, "bt-muted"));
                if (entry.floor || entry.area) card.append(el("p", [entry.floor,entry.area].filter(Boolean).join(" · ")));
                card.append(el("p", entry.description || words.noDescription));
                if (entry.material) card.append(el("p", words.material + " · " + entry.material, "bt-muted"));
                const select = el("select");
                select.setAttribute("aria-label", words.book + " · " + entry.name);
                books.forEach((book,i) => select.append(new Option(words.book + " " + (i+1) +
                    (book.title ? " · " + book.title : ""), String(i))));
                card.append(select, button(words.add, () => add(Number(select.value), entry.id)));
                card.addEventListener("dragstart", event => event.dataTransfer.setData("text/plain", entry.id));
                inbox.append(card);
            }
            grid.replaceChildren();
            books.forEach((book, index) => {
                const card = el("article", undefined, "bt-book");
                const top = el("div", undefined, "bt-book-header");
                top.append(el("h4", words.book + " " + (index+1)), el("span", words.draft, "bt-tag"));
                card.append(top);
                for (const [field,label,multi] of [
                    ["title",words.name,false],["location",words.location,false],["workers",words.workers,true],
                    ["description",words.description,true],["material",words.material,true]
                ]) {
                    const wrap = el("label", label);
                    const input = el(multi ? "textarea" : "input");
                    input.value = book[field];
                    input.maxLength = field === "description" ? 12000 : 2000;
                    if (multi) input.rows = field === "description" ? 4 : 2;
                    input.addEventListener("input", () => { book[field] = input.value; dirty = true; });
                    wrap.append(input);
                    card.append(wrap);
                }
                if (book.sources.length) {
                    card.append(el("p", words.sources, "bt-kicker"));
                    for (const id of book.sources) {
                        const entry = entries.find(item => item.id === id);
                        if (entry) card.append(el("span", entry.name, "bt-tag"));
                    }
                }
                const select = el("select");
                select.setAttribute("aria-label", words.choose + " · " + (index+1));
                select.append(new Option(words.choose, ""));
                entries.filter(entry => !book.sources.includes(entry.id)).forEach(entry =>
                    select.append(new Option(entry.name, entry.id)));
                const addButton = button(words.add, () => add(index, select.value));
                addButton.disabled = true;
                select.addEventListener("change", () => { addButton.disabled = !select.value; });
                card.append(select, addButton);
                card.addEventListener("dragover", event => { event.preventDefault(); card.classList.add("bt-dragover"); });
                card.addEventListener("dragleave", event => {
                    if (!card.contains(event.relatedTarget)) card.classList.remove("bt-dragover");
                });
                card.addEventListener("drop", event => {
                    event.preventDefault(); card.classList.remove("bt-dragover");
                    add(index, event.dataTransfer.getData("text/plain"));
                });
                grid.append(card);
            });
        }
        async function load(day) {
            const run = ++sequence;
            if (!day) { save.disabled = true; return; }
            if (dirty && currentDay && !localWrite()) { date.value = currentDay; return; }
            currentDay = day;
            dirty = false;
            books = data.normalizeBooks();
            entries = [];
            baseVersion = 0;
            grid.replaceChildren();
            inbox.replaceChildren();
            save.disabled = true;
            status.textContent = words.loading;
            try {
                const snapshot = await window.loadCompanyWeekData();
                if (run !== sequence || !dialog.isConnected) return;
                const company = snapshot?.companies?.[companyId];
                if (!company?.projects?.[projectId]) throw new Error("Project unavailable");
                const edits = snapshot.edits?.companies?.[companyId] || {};
                const shared = edits.projects?.[projectId]?.bautagebuch?.[day];
                const local = localRead(day);
                const chosen = local || shared;
                books = data.normalizeBooks(chosen?.books);
                baseVersion = local ? local.baseVersion || 0 : shared?.updatedAt || 0;
                entries = data.entriesForDay({...company, edits}, projectId, project.reference, day);
                status.textContent = local ? words.local : "";
                render();
                save.disabled = false;
            } catch (_) {
                if (run !== sequence) return;
                status.replaceChildren(document.createTextNode(words.error + " "), button(words.retry, () => void load(day)));
                const local = localRead(day);
                if (local) { books = data.normalizeBooks(local.books); baseVersion = local.baseVersion || 0; }
                render();
            }
        }
        date.addEventListener("change", () => { if (!saving) void load(date.value); });
        dialog.showModal();
        void load(date.value);
    }
    window.Bautagebuch = {open};
})();
