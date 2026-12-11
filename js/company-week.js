// Company planning board for the current ISO week in Europe/Berlin.
(() => {
    let requestVersion = 0;
    let selectedCompany;
    const isoDate = date => date.toISOString().slice(0, 10);

    function currentWeek() {
        const parts = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit"
        }).formatToParts(new Date());
        const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
        const monday = new Date(Date.UTC(values.year, Number(values.month) - 1, values.day));
        monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
        const days = Array.from({ length: 7 }, (_, index) => {
            const date = new Date(monday);
            date.setUTCDate(date.getUTCDate() + index);
            return date;
        });
        const thursday = days[3];
        const newYear = Date.UTC(thursday.getUTCFullYear(), 0, 1);
        const number = Math.floor((thursday.getTime() - newYear) / (7 * 86400000)) + 1;
        return { days, number };
    }

    function create(tag, text, className) {
        const element = document.createElement(tag);
        if (text) element.textContent = text;
        if (className) element.className = className;
        return element;
    }

    const cityName = project => typeof project?.location?.city === "string"
        ? project.location.city.trim().replace(/\s+/g, " ") : "";
    const activeProject = (project, day) => window.isWerkregieProjectActive(project) &&
        (!project.plannedStart || project.plannedStart <= day) &&
        (!project.plannedEnd || project.plannedEnd >= day);

    const assignmentRank = {supervizor:0,voditelj:1,grupovodja:2,warehouse:3,radnik:4};
    const assignmentLabels = {
        supervizor:"demoRole_supervizor",voditelj:"demoRole_voditelj",
        grupovodja:"demoRole_grupovodja",warehouse:"demoWarehouseKeeper"
    };
    function cityTeams(company, changes, day, language) {
        const cities = new Map();
        for (const [projectId, project] of Object.entries(company.projects || {})) {
            if (!activeProject(project, day)) continue;
            const edit = changes?.projects?.[projectId];
            const team = edit?.board || project.demoBoard || project.team;
            const ids = new Set(team
                ? [team.supervisor, team.manager, team.secondManager, team.warehouseKeeper, ...Object.keys(team.leads || {}),
                    ...Object.keys(team.workers || {}), ...Object.keys(team.ungroupedWorkers || {})]
                : Object.keys(project.assignments || {}));
            for (const [id, assignment] of Object.entries(project.assignments || {})) {
                if (assignment?.addedFromProfile && assignment.active !== false) ids.add(id);
            }
            for (const [id, inactive] of Object.entries(edit?.inactiveEmployees || {})) {
                if (inactive === false) ids.add(id);
            }
            const city = cityName(project);
            const key = city.normalize("NFC").toLocaleLowerCase(language);
            for (const id of ids) {
                if (!id || company.employeeArchive?.[id] === true) continue;
                const inactive = edit?.inactiveEmployees?.[id];
                if (inactive === true || (inactive !== false && project.assignments?.[id]?.active === false)) continue;
                const employee = company.employees?.[id];
                const name = changes?.employees?.[id]?.profile?.displayName || employee?.displayName;
                if (!employee || !name) continue;
                if (!cities.has(key)) cities.set(key, { city, people: new Map() });
                const profileRole = changes?.employees?.[id]?.accessRoleId || employee.accessRoleId;
                const role = team ?
                    team.supervisor === id ? "supervizor"
                        : [team.manager, team.secondManager].includes(id) ? "voditelj"
                        : team.leads?.[id] === true ? "grupovodja"
                        : team.warehouseKeeper === id ? "warehouse"
                        : "radnik"
                    : Object.hasOwn(assignmentRank, profileRole) ? profileRole : "radnik";
                const people = cities.get(key).people;
                const existing = people.get(id);
                if (!existing || assignmentRank[role] < assignmentRank[existing.role]) people.set(id, {name,role});
            }
        }
        const collator = new Intl.Collator(language, { sensitivity: "base" });
        return [...cities.values()].sort((a,b) => Number(!a.city) - Number(!b.city) || collator.compare(a.city,b.city))
            .map(({ city, people }) => ({ city, people: [...people.values()].sort((a,b) => assignmentRank[a.role] - assignmentRank[b.role] || collator.compare(a.name,b.name)) }));
    }

    function render(data, content) {
        for (const [companyId, edits] of Object.entries(data.edits?.companies || {})) {
            for (const [projectId, edit] of Object.entries(edits.projects || {})) {
                const project = data.companies[companyId]?.projects?.[projectId];
                if (project) {
                    window.applyManagedProjectDetails(project, edit.details);
                    window.applyManagedProjectStatus(project, edit);
                }
            }
        }
        const week = currentWeek();
        const language = window.currentLanguage || "de";
        const numberFormat = new Intl.NumberFormat(language);
        const dateFormat = new Intl.DateTimeFormat(language, {
            weekday: "long", day: "numeric", month: "short", timeZone: "UTC"
        });
        const title = document.getElementById("companyWeekTitle");
        title.replaceChildren(localizeText(create("span"), "companyWeekHeading"), document.createTextNode(` · KW ${week.number}`));
        const companyLabel = create("label");
        const companyPick = create("select");
        companyLabel.append(localizeText(create("span"), "demoLabelCompany"), companyPick);
        const canSwitchCompany = window.currentUserRole === "programer";
        const fixedCompanyId = window.demoCompanySession?.companyId;
        for (const [id, company] of Object.entries(data.companies)) {
            if (!canSwitchCompany && id !== fixedCompanyId) continue;
            companyPick.appendChild(new Option(company.name, id));
        }
        const rememberedCompany = window.webWorkspaceState?.get("week").companyId || selectedCompany;
        if (canSwitchCompany && Object.hasOwn(data.companies, rememberedCompany)) companyPick.value = rememberedCompany;
        const grid = create("div", "", "company-week-grid");
        content.replaceChildren(...(canSwitchCompany ? [companyLabel] : []), grid);

        function addForm(container, company, companyId, day) {
            if (container.querySelector("form")) return;
            const form = create("form", "", "company-week-form");
            const message = create("p");
            message.setAttribute("role", "status");

            const label = create("label");
            const text = create("textarea");
            text.required = true;
            text.maxLength = 500;
            text.rows = 3;
            label.append(localizeText(create("span"), "companyWeekText"), text);
            form.appendChild(label);
            const actions = create("div", "", "demo-employee-actions");
            const cancel = localizeText(create("button", "", "demo-project-button"), "demoCancelEdit");
            cancel.type = "button";
            cancel.addEventListener("click", () => form.remove());
            const save = localizeText(create("button", "", "web-reports"), "companyWeekSave");
            save.type = "submit";
            actions.append(cancel, save);
            form.append(actions, message);
            const id = `note_${crypto.randomUUID()}`;
            form.addEventListener("submit", async event => {
                event.preventDefault();
                if (save.disabled) return;
                const noteText = text.value.trim();
                if (!noteText) {
                    localizeText(message, "companyWeekEmptyNote");
                    text.focus();
                    return;
                }
                save.disabled = true;
                cancel.disabled = true;
                try {
                    const saved = await window.saveCompanyWeekEntry(companyId, day, id, {
                        kind: "note", projectId: "", text: noteText
                    });
                    company.weekNotes ??= {};
                    (company.weekNotes[day] ??= {})[id] = saved;
                    if (companyPick.value === companyId && form.isConnected) showWeek();
                } catch (error) {
                    console.error("Save company week entry:", error);
                    localizeText(message, "companyWeekSaveError");
                } finally {
                    save.disabled = false;
                    cancel.disabled = false;
                }
            });
            container.appendChild(form);
            text.focus();
        }

        function showWeek() {
            const companyId = companyPick.value;
            const company = data.companies[companyId];
            selectedCompany = companyId;
            window.webWorkspaceState?.remember("week", { companyId }, false);
            if (!company) return;
            grid.replaceChildren();
            for (const date of week.days) {
                const day = isoDate(date);
                const teams = cityTeams(company, data.edits?.companies?.[companyId], day, language);
                const row = create("section", "", "company-week-day");
                const heading = create("div", "", "company-week-date-column");
                heading.append(create("h3", dateFormat.format(date), "company-week-day-date"));
                const crews = create("div", "", "company-week-crews");
                crews.append(localizeText(create("h4"), "companyWeekPersonnel"));
                if (teams.length) {
                    const cities = create("div", "", "company-week-cities");
                    for (const { city, people } of teams) {
                        const group = create("section", "", "company-week-city");
                        const head = create("div", "", "company-week-city-heading");
                        const caption = city ? create("h5", city) : localizeText(create("h5"), "companyWeekMissingCity");
                        const count = create("span", numberFormat.format(people.length), "company-week-count");
                        const list = create("ul", "", "company-week-people");
                        const leaders = create("ul", "", "company-week-people company-week-leaders");
                        for (const {name,role} of people) {
                            if (!assignmentLabels[role]) { list.appendChild(create("li",name)); continue; }
                            const person = create("li");
                            const badge = localizeText(create("span","","company-week-role"),assignmentLabels[role]);
                            person.append(create("strong",name),badge);
                            leaders.append(person);
                        }
                        head.append(caption, count);
                        group.append(head);
                        if (leaders.childElementCount) group.append(leaders);
                        if (list.childElementCount) group.append(list);
                        cities.appendChild(group);
                    }
                    crews.appendChild(cities);
                } else {
                    crews.appendChild(localizeText(create("p", "", "company-week-empty"), "companyWeekNobodyAssigned"));
                }
                const body = create("div", "", "company-week-note-column");
                const noteHeader = create("div", "", "company-week-note-heading");
                const add = localizeText(create("button", "", "demo-project-button company-week-add"), "companyWeekAdd");
                add.type = "button";
                noteHeader.append(localizeText(create("h4"), "companyWeekNotesHeading"), add);
                body.appendChild(noteHeader);
                add.addEventListener("click", () => addForm(body, company, companyId, day));
                row.append(heading, crews, body);

                const notes = Object.entries(company.weekNotes?.[day] || {}).sort(([, a], [, b]) => a.createdAt - b.createdAt);
                if (notes.length) {
                    const noteList = create("div", "", "company-week-notes");
                    for (const [id, note] of notes) {
                        const item = create("button", "", "company-week-note");
                        item.type = "button";
                        const noteCity = cityName(company.projects?.[note.projectId]);
                        item.append(localizeText(create("strong"), note.kind === "entry" ? "companyWeekEntry" : "companyWeekNote"),
                            document.createTextNode(` · ${[noteCity, note.text].filter(Boolean).join(" · ")}`));
                        const author = create("span", "", "company-week-author");
                        author.id = `week-author-${id}`;
                        author.setAttribute("role", "tooltip");
                        author.append(localizeText(create("span"), "companyWeekAuthor"), document.createTextNode(` ${note.authorName}`));
                        item.setAttribute("aria-describedby", author.id);
                        item.appendChild(author);
                        noteList.appendChild(item);
                    }
                    body.appendChild(noteList);
                } else {
                    body.appendChild(localizeText(create("p", "", "company-week-empty"), "companyWeekNoNotes"));
                }
                grid.appendChild(row);
            }
        }

        companyPick.addEventListener("change", showWeek);
        showWeek();
    }

    window.openCompanyWeek = async function () {
        const module = document.getElementById("companyWeekModule");
        if (module.parentElement?.id !== "webWorkspace") return;
        for (const panel of module.parentElement.children) {
            if (panel !== module) panel.style.display = "none";
        }
        module.style.display = "flex";
        window.webWorkspaceState?.remember("week");
        const content = document.getElementById("companyWeekContent");
        localizeText(content, "companyWeekLoading");
        const version = ++requestVersion;
        const uid = window.currentUser?.uid;
        try {
            const data = await window.loadCompanyWeekData();
            if (version !== requestVersion || uid !== window.currentUser?.uid) return;
            if (!Object.keys(data?.companies || {}).length) throw new Error("Missing company data");
            delete content.dataset.i18n;
            render(data, content);
        } catch (error) {
            if (version !== requestVersion || uid !== window.currentUser?.uid) return;
            console.error("Open company week:", error);
            localizeText(content, "companyWeekLoadError");
        }
    };
})();
