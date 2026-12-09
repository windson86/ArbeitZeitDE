// The same assignment board can be staged before a new project is saved.
(() => {
    const addressCache = new Map();
    const cooperationModes = ["regie", "aufmass", "direct", "other"];
    const projectColors = ["none","mint","sky","lilac","peach","rose","sand","aqua","butter","sage","slate","apricot","periwinkle"];
    window.isManagedProjectColor = color => projectColors.includes(color);

    async function findLocations(query, layer) {
        const url = new URL(window.EA_PROJECT_ADDRESS_URL || "https://photon.komoot.io/api/");
        url.searchParams.set("q", query);
        url.searchParams.set("limit", "5");
        url.searchParams.set("countrycode", "DE");
        if (layer) url.searchParams.set("layer", layer);
        if (addressCache.has(url.href)) return addressCache.get(url.href);
        const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
        if (!response.ok) throw new Error(`Address lookup: HTTP ${response.status}`);
        const results = (await response.json()).features || [];
        if (addressCache.size >= 100) addressCache.delete(addressCache.keys().next().value);
        addressCache.set(url.href, results);
        return results;
    }

    const weekdayKeys = ["Mon", "Tue", "Wed", "Thu", "Fri"];
    const weekendKeys = ["Sat", "Sun"];
    const dayKeys = [...weekdayKeys, ...weekendKeys];
    window.managedScheduleDays = value => value?.enabled ? dayKeys.filter(day =>
        value.workDays ? value.workDays[day] === true : weekdayKeys.includes(day)) : [];

    const breakSlots = ["Morning", "Midday", "Afternoon"];
    const maxExtraBreaks = 8;
    const extraBreakKeys = Array.from({ length: maxExtraBreaks }, (_, index) => "Extra" + (index + 1));
    const timeFormat = /^([01]\d|2[0-3]):[0-5]\d$/;

    window.managedScheduleExtraBreaks = schedule => extraBreakKeys
        .map(slot => schedule?.breaks?.[slot])
        .filter(Boolean);

    function scheduleFields(initial, editing) {
        const fieldset = document.createElement("fieldset");
        fieldset.className = "managed-project-cooperation";
        const label = (tag, key) => localizeText(document.createElement(tag), key);
        const enabled = document.createElement("input");
        enabled.type = "checkbox";
        enabled.checked = initial?.enabled === true;
        const toggle = document.createElement("label");
        toggle.append(enabled, label("span", "managedScheduleEnabled"));
        const times = document.createElement("div");
        times.className = "managed-project-fields managed-schedule-times";
        fieldset.append(label("legend", editing ? "managedSchedule" : "managedScheduleOptional"), toggle, times);

        const dayPicker = document.createElement("fieldset");
        dayPicker.className = "managed-project-cooperation managed-schedule-days";
        dayPicker.append(label("legend", "managedScheduleDays"));
        const selected = Object.fromEntries(dayKeys.map(day => {
            const box = document.createElement("input");
            box.type = "checkbox";
            box.checked = initial?.workDays ? initial.workDays[day] === true : weekdayKeys.includes(day);
            const caption = document.createElement("label");
            caption.append(box, label("span", "managedScheduleDay" + day));
            dayPicker.append(caption);
            return [day, box];
        }));
        times.append(dayPicker);
        const wrappers = new Map();
        function time(container, key, value) {
            const wrapper = document.createElement("label");
            const input = document.createElement("input");
            input.type = "time";
            input.value = value || "";
            wrapper.append(label("span", key), input);
            container.append(wrapper);
            wrappers.set(input, wrapper);
            return input;
        }

        const workStart = time(times, "managedScheduleWorkStart", initial?.workStart);
        const workEnd = time(times, "managedScheduleWorkEnd", initial?.workEnd);
        const defaults = [["09:00", "09:15"], ["12:00", "13:00"], ["15:00", "15:15"]];
        const add = label("button", "managedScheduleAddBreak");
        add.type = "button";
        add.className = "demo-project-button";
        const extras = [];
        const changed = () => fieldset.dispatchEvent(new Event("input", { bubbles: true }));

        function breakRow(slot, period, defaultTimes, isExtra = false, collection = extras, container = times, anchor = add) {
            const group = document.createElement("fieldset");
            group.className = "managed-project-cooperation";
            group.append(label("legend", isExtra ? "managedScheduleExtra" : `managedSchedule${slot}`));
            let active;
            if (!isExtra && slot !== "Midday") {
                active = document.createElement("input");
                active.type = "checkbox";
                active.checked = period?.active ?? (!initial || Boolean(period?.start || period?.end));
                const caption = document.createElement("label");
                caption.className = "managed-schedule-break-toggle";
                caption.append(active, label("span", "managedScheduleBreakEnabled"));
                group.append(caption);
            }
            const start = time(group, "managedScheduleBreakStart", period?.start ?? defaultTimes?.[0]);
            const end = time(group, "managedScheduleBreakEnd", period?.end ?? defaultTimes?.[1]);
            const row = { slot, start, end, active };
            if (slot === "Midday") {
                const paid = document.createElement("input");
                paid.type = "checkbox";
                paid.checked = period?.paid === true;
                const caption = document.createElement("label");
                caption.className = "managed-schedule-break-toggle";
                caption.append(paid, label("span", "managedSchedulePaidLunch"));
                group.append(caption);
                row.paid = paid;
            }
            if (isExtra) {
                const remove = label("button", "managedScheduleRemoveBreak");
                remove.type = "button";
                remove.className = "demo-project-button";
                group.append(remove);
                row.remove = remove;
                remove.addEventListener("click", () => {
                    const index = collection.indexOf(row);
                    collection.splice(index, 1);
                    group.remove();
                    changed();
                    (collection[index]?.start || collection[index - 1]?.start || anchor).focus();
                });
            }
            container.insertBefore(group, container.contains(anchor) ? anchor : null);
            return row;
        }

        const breaks = breakSlots.map((slot, index) => breakRow(slot, initial?.breaks?.[slot],
            initial && slot === "Midday" ? undefined : defaults[index]));
        for (const period of window.managedScheduleExtraBreaks(initial)) extras.push(breakRow(null, period, null, true));
        times.append(add);
        const weekends = Object.fromEntries(weekendKeys.map(day => {
            const group = document.createElement("fieldset");
            group.className = "managed-project-cooperation";
            group.append(label("legend", "managedScheduleDay" + day));
            const start = time(group, "managedScheduleWorkStart", initial?.weekend?.[day]?.start);
            const end = time(group, "managedScheduleWorkEnd", initial?.weekend?.[day]?.end);
            const weekendBreaks = [];
            const addBreak = label("button", "managedScheduleAddBreak");
            addBreak.type = "button";
            addBreak.className = "demo-project-button";
            const appendBreak = period => {
                const row = breakRow(null, period, null, true, weekendBreaks, group, addBreak);
                weekendBreaks.push(row);
                return row;
            };
            for (const period of window.managedScheduleExtraBreaks(initial?.weekend?.[day])) appendBreak(period);
            group.append(addBreak);
            addBreak.addEventListener("click", () => {
                if (weekendBreaks.length >= maxExtraBreaks) return;
                const row = appendBreak(null);
                changed();
                row.start.focus();
            });
            times.append(group);
            return [day, { group, start, end, rows: weekendBreaks, addBreak }];
        }));
        const hasWeekday = () => weekdayKeys.some(day => selected[day].checked);
        add.addEventListener("click", () => {
            if (extras.length >= maxExtraBreaks) return;
            const row = breakRow(null, null, null, true);
            extras.push(row);
            changed();
            row.start.focus();
        });

        function sync() {
            times.hidden = !enabled.checked;
            const weekdaysActive = enabled.checked && hasWeekday();
            for (const box of Object.values(selected)) {
                box.disabled = !enabled.checked;
                box.setCustomValidity("");
            }
            workStart.disabled = workEnd.disabled = !weekdaysActive;
            wrappers.get(workStart).hidden = wrappers.get(workEnd).hidden = !weekdaysActive;
            for (const [day, { group, start, end, rows, addBreak }] of Object.entries(weekends)) {
                const inactive = !enabled.checked || !selected[day].checked;
                group.hidden = start.disabled = end.disabled = inactive;
                start.setCustomValidity("");
                end.setCustomValidity("");
                addBreak.disabled = inactive || rows.length >= maxExtraBreaks;
                for (const row of rows) {
                    row.start.disabled = row.end.disabled = row.remove.disabled = inactive;
                    row.start.setCustomValidity("");
                    row.end.setCustomValidity("");
                }
            }
            workStart.setCustomValidity("");
            workEnd.setCustomValidity("");
            for (const { start, end, active, remove, paid } of [...breaks, ...extras]) {
                const group = wrappers.get(start).parentElement;
                if (group) group.hidden = !weekdaysActive;
                if (active) active.disabled = !weekdaysActive;
                if (paid) paid.disabled = !weekdaysActive;
                if (remove) remove.disabled = !weekdaysActive;
                start.disabled = end.disabled = !weekdaysActive || active?.checked === false;
                start.setCustomValidity("");
                end.setCustomValidity("");
            }
            add.hidden = !weekdaysActive;
            add.disabled = !weekdaysActive || extras.length >= maxExtraBreaks;
        }
        sync();
        fieldset.addEventListener("input", sync);
        function snapshot() {
            return {
                enabled: enabled.checked, workStart: workStart.value, workEnd: workEnd.value,
                workDays: Object.fromEntries(dayKeys.filter(day => selected[day].checked).map(day => [day, true])),
                weekend: Object.fromEntries(weekendKeys.map(day => {
                    const {start, end, rows} = weekends[day];
                    const breaks = Object.fromEntries(rows.map((row, i) => [extraBreakKeys[i], { start: row.start.value, end: row.end.value }]));
                    return [day, { start: start.value, end: end.value, ...(rows.length ? { breaks } : {}) }];
                })),
                breaks: Object.fromEntries([...breaks, ...extras].map(({ slot, start, end, active, paid }, index) =>
                    [slot || extraBreakKeys[index - breakSlots.length], {
                        start: start.value, end: end.value, ...(active ? { active: active.checked } : {}), ...(paid?.checked ? { paid: true } : {})
                    }]))
            };
        }
        function read() {
            if (!enabled.checked) return { enabled: false };
            const error = (input, message = "managedScheduleInvalid") => {
                input.setCustomValidity(t(message));
                input.reportValidity();
                return null;
            };
            const days = dayKeys.filter(day => selected[day].checked);
            if (!days.length) return error(selected.Mon, "managedScheduleChooseDay");
            const schedule = { enabled: true };
            if (days.join(",") !== weekdayKeys.join(",")) {
                schedule.workDays = Object.fromEntries(days.map(day => [day, true]));
            }
            for (const day of weekendKeys.filter(day => selected[day].checked)) {
                const { start, end, rows } = weekends[day];
                if (!timeFormat.test(start.value)) return error(start);
                if (!timeFormat.test(end.value) || end.value <= start.value) return error(end);
                const period = {start: start.value, end: end.value};
                let previousEnd = period.start;
                const sortedRows = rows.slice().sort((a, b) => a.start.value.localeCompare(b.start.value));
                for (const [i, row] of sortedRows.entries()) {
                    if (!timeFormat.test(row.start.value) || row.start.value < previousEnd) return error(row.start);
                    if (!timeFormat.test(row.end.value) || row.end.value <= row.start.value || row.end.value > period.end) return error(row.end);
                    period.breaks ??= {};
                    period.breaks[extraBreakKeys[i]] = {start: row.start.value, end: row.end.value};
                    previousEnd = row.end.value;
                }
                schedule.weekend ??= {};
                schedule.weekend[day] = period;
            }
            if (!hasWeekday()) return schedule;
            const startOfWork = workStart.value;
            const endOfWork = workEnd.value;
            if (!timeFormat.test(startOfWork)) return error(workStart);
            if (!timeFormat.test(endOfWork) || endOfWork <= startOfWork) return error(workEnd);
            Object.assign(schedule, {workStart: startOfWork, workEnd: endOfWork});
            const activeExtras = [];
            let previousEnd = startOfWork;
            for (const { slot, start, end, active, paid } of [...breaks, ...extras]) {
                if (active?.checked === false || (slot === "Midday" && !start.value && !end.value)) continue;
                if (!timeFormat.test(start.value) || start.value < (slot ? previousEnd : startOfWork)) return error(start);
                if (!timeFormat.test(end.value) || end.value <= start.value || end.value > endOfWork) return error(end);
                if (slot) {
                    schedule.breaks ??= {};
                    schedule.breaks[slot] = { start: start.value, end: end.value, ...(paid?.checked ? { paid: true } : {}) };
                    previousEnd = end.value;
                } else {
                    activeExtras.push({ start, end });
                }
            }
            activeExtras.sort((a, b) => a.start.value.localeCompare(b.start.value));
            let extraPreviousEnd = startOfWork;
            for (const [{ start, end }, index] of activeExtras.map((row, index) => [row, index])) {
                if (start.value < extraPreviousEnd ||
                    Object.values(schedule.breaks || {}).some(period => start.value < period.end && end.value > period.start)) return error(start);
                schedule.breaks ??= {};
                schedule.breaks[extraBreakKeys[index]] = { start: start.value, end: end.value };
                extraPreviousEnd = end.value;
            }
            return schedule;
        }
        return { fieldset, snapshot, read };
    }

    window.buildManagedScheduleForm = function (initialSchedule, onSave, onCancel) {
        const form = document.createElement("form");
        form.className = "demo-employee-form managed-project-form";
        const schedule = scheduleFields(initialSchedule, true);
        const actions = document.createElement("div");
        actions.className = "demo-employee-actions";
        const cancel = localizeText(document.createElement("button"), "demoCancelEdit");
        cancel.type = "button";
        cancel.className = "demo-project-button";
        cancel.addEventListener("click", onCancel);
        const save = localizeText(document.createElement("button"), "managedProjectSave");
        save.className = "web-reports";
        save.type = "submit";
        actions.append(cancel, save);
        const status = document.createElement("p");
        status.setAttribute("role", "status");
        form.append(schedule.fieldset, actions, status);
        form.addEventListener("submit", async event => {
            event.preventDefault();
            if (save.disabled) return;
            const value = schedule.read();
            if (!value) return;
            save.disabled = true;
            schedule.fieldset.disabled = true;
            try {
                await onSave(value);
            } catch (error) {
                console.error("Save project schedule:", error);
                localizeText(status, "managedProjectEditError");
            } finally {
                save.disabled = false;
                schedule.fieldset.disabled = false;
            }
        });
        return form;
    };

    window.buildManagedProjectForm = function (company, projectId, accessRoles, onSave, onCancel,
        { initialDraft = {}, onDraftChange = () => {}, existingProject } = {}) {
        if (existingProject) {
            const { name, location = {}, team, demoBoard, schedule, ...values } = existingProject;
            const suffix = ` · ${location.city}`;
            const base = {
                values: { ...values, ...location, name: name.endsWith(suffix) ? name.slice(0, -suffix.length) : name },
                coordinates: Object.fromEntries(["latitude", "longitude"].filter(key => Number.isFinite(location[key])).map(key => [key, location[key]])),
                cooperation: existingProject.cooperation,
                schedule,
                team: demoBoard || team
            };
            initialDraft = { ...base, ...initialDraft, values: { ...base.values, ...initialDraft.values } };
        }
        const form = document.createElement("form");
        form.className = "demo-employee-form managed-project-form managed-project-editor";
        const fields = document.createElement("div");
        fields.className = "managed-project-fields";
        form.appendChild(fields);
        const controls = {};
        const node = (tag, text) => {
            const element = document.createElement(tag);
            if (text) element.textContent = text;
            return element;
        };
        function group(key) {
            const panel = node("fieldset");
            panel.className = "managed-project-group";
            const grid = node("div");
            grid.className = "managed-project-grid";
            panel.append(localizeText(node("legend"), key), grid);
            fields.appendChild(panel);
            return grid;
        }

        let fieldGroup = group("managedProjectGroupBasics");
        function field(key, label, options = {}) {
            const wrapper = node("label");
            wrapper.dataset.field = key;
            wrapper.appendChild(localizeText(node("span"), label));
            const control = node(options.multiline ? "textarea" : "input");
            if (!options.multiline) control.type = options.type || "text";
            for (const [property, value] of Object.entries(options)) {
                if (property !== "multiline" && property !== "type") control[property] = value;
            }
            control.value = initialDraft.values?.[key] ?? "";
            control.addEventListener("input", () => control.setCustomValidity(""));
            controls[key] = control;
            wrapper.appendChild(control);
            fieldGroup.appendChild(wrapper);
            return control;
        }

        const name = field("name", "managedProjectName", { required: true, maxLength: 120 });
        const required = !existingProject;
        const number = field("internalNumber", "managedProjectNumber", { required, maxLength: 80 });
        const colorControl = node("fieldset");
        colorControl.className = "project-color-control";
        colorControl.id = "managedProjectColorPicker";
        const originalColor = window.isManagedProjectColor(existingProject?.backgroundColor) ? existingProject.backgroundColor : "";
        const isTaken = id => id !== "none" && id !== originalColor &&
            Object.entries(company.projects || {}).some(([idOfProject, project]) =>
                idOfProject !== projectId && project.backgroundColor === id);
        const requestedColor = initialDraft.backgroundColor ?? originalColor;
        const initialColor = window.isManagedProjectColor(requestedColor) && !isTaken(requestedColor)
            ? requestedColor : originalColor || "none";
        const hint = localizeText(node("p"), "managedProjectColorCompanyHint");
        hint.className = "project-color-hint";
        hint.id = "managedProjectColorHint";
        const samples = node("div");
        samples.className = "project-color-samples";
        const currentColor = () => samples.querySelector("input:checked")?.value || "none";
        for (const id of projectColors) {
            const label = node("label");
            label.className = "project-color-swatch";
            label.dataset.projectColor = id;
            const input = node("input");
            input.type = "radio";
            input.name = "managedProjectBackgroundColor";
            input.value = id;
            input.checked = id === initialColor;
            input.disabled = isTaken(id);
            const colorKey = "managedProjectColor_" + id;
            input.setAttribute("aria-label", t(colorKey));
            input.setAttribute("data-i18n-aria-label", colorKey);
            input.addEventListener("change", () => {
                for (const radio of samples.querySelectorAll("input")) radio.setCustomValidity("");
                persistDraft();
            });
            const mark = node("span");
            mark.className = "project-color-swatch-mark";
            mark.setAttribute("aria-hidden", "true");
            label.append(input, mark);
            samples.appendChild(label);
        }
        colorControl.setAttribute("aria-describedby", hint.id);
        colorControl.append(localizeText(node("legend"), "managedProjectColor"), samples, hint);
        fieldGroup.appendChild(colorControl);

        fieldGroup = group("managedProjectGroupAddress");
        const street = field("street", "managedProjectStreet", { required, maxLength: 120 });
        const houseNumber = field("houseNumber", "managedProjectHouseNumber", { required, maxLength: 30 });
        const postalCode = field("postalCode", "managedProjectPostalCode", { required, inputMode: "numeric", pattern: "[0-9]{5}", maxLength: 5 });
        const city = field("city", "managedProjectCity", { required, maxLength: 100, autocomplete: "off" });
        const cityResults = node("div");
        cityResults.className = "ea-address-results";
        cityResults.hidden = true;
        cityResults.setAttribute("role", "group");
        cityResults.setAttribute("data-i18n-aria-label", "managedProjectCitySuggestions");
        cityResults.setAttribute("aria-label", t("managedProjectCitySuggestions"));
        fieldGroup.appendChild(cityResults);
        const region = field("region", "managedProjectRegion", { maxLength: 80 });

        const search = localizeText(node("button"), "managedProjectAddressSearch");
        search.type = "button";
        search.className = "demo-project-button managed-address-action";
        const addressResults = node("div");
        addressResults.className = "ea-address-results";
        addressResults.hidden = true;
        const attribution = node("a", "© OpenStreetMap · Photon");
        attribution.href = "https://www.openstreetmap.org/copyright";
        attribution.className = "ea-form-attribution";
        const addressStatus = node("p");
        addressStatus.setAttribute("role", "status");
        fieldGroup.append(search, addressResults, attribution, addressStatus);

        let coordinates = initialDraft.coordinates || {};
        let addressRevision = 0;
        let cityRevision = 0;
        let cityTimer;
        function closeCityResults() {
            clearTimeout(cityTimer);
            cityRevision++;
            cityResults.hidden = true;
            cityResults.replaceChildren();
        }

        for (const input of [street, houseNumber, postalCode, city, region]) {
            input.addEventListener("input", () => {
                coordinates = {};
                addressRevision++;
                addressResults.hidden = true;
                localizeText(addressStatus);
            });
        }
        city.addEventListener("input", () => {
            name.setCustomValidity("");
            closeCityResults();
            const query = city.value.trim();
            if (query.length < 3) return;
            const revision = cityRevision;
            cityTimer = setTimeout(async () => {
                try {
                    const matches = await findLocations(query, "city");
                    if (revision !== cityRevision) return;
                    const seen = new Set();
                    for (const match of matches) {
                        const properties = match.properties || {};
                        const place = properties.name || properties.city;
                        if (!place) continue;
                        const label = [place, properties.postcode, properties.state].filter(Boolean).join(" · ");
                        if (seen.has(label)) continue;
                        seen.add(label);
                        const choice = node("button", label);
                        choice.type = "button";
                        choice.className = "ea-address-result";
                        choice.addEventListener("click", () => {
                            city.value = place;
                            if (properties.postcode) postalCode.value = properties.postcode;
                            if (properties.state) region.value = properties.state;
                            for (const input of [name, city, postalCode, region]) input.setCustomValidity("");
                            coordinates = {};
                            addressRevision++;
                            addressResults.hidden = true;
                            closeCityResults();
                            persistDraft();
                            city.focus();
                        });
                        cityResults.appendChild(choice);
                    }
                    cityResults.hidden = !cityResults.childElementCount;
                } catch {
                    // The city field remains available for manual entry.
                }
            }, 400);
        });
        city.addEventListener("keydown", event => {
            if (event.key === "Escape") closeCityResults();
        });
        search.addEventListener("click", async () => {
            closeCityResults();
            const query = [street, houseNumber, postalCode, city].map(input => input.value.trim()).filter(Boolean).join(" ");
            if (query.length < 3) {
                localizeText(addressStatus, "managedProjectAddressQuery");
                return;
            }
            search.disabled = true;
            addressResults.replaceChildren();
            addressResults.hidden = true;
            localizeText(addressStatus);
            const revision = ++addressRevision;
            try {
                const matches = await findLocations(query);
                if (addressRevision !== revision) return;
                for (const match of matches) {
                    const values = match.properties || {};
                    const place = values.city || values.locality || values.district || values.name;
                    const label = [values.street, values.housenumber, values.postcode, place].filter(Boolean).join(" ");
                    if (!label) continue;
                    const choice = node("button", label);
                    choice.type = "button";
                    choice.className = "ea-address-result";
                    choice.addEventListener("click", () => {
                        street.value = values.street || street.value;
                        houseNumber.value = values.housenumber || houseNumber.value;
                        postalCode.value = values.postcode || postalCode.value;
                        city.value = place || city.value;
                        region.value = values.state || region.value;
                        for (const input of [name, street, houseNumber, postalCode, city, region]) input.setCustomValidity("");
                        const [longitude, latitude] = match.geometry?.coordinates || [];
                        coordinates = values.street && values.housenumber && Number.isFinite(latitude) && Number.isFinite(longitude)
                            ? { latitude, longitude } : {};
                        addressResults.hidden = true;
                        persistDraft();
                    });
                    addressResults.appendChild(choice);
                }
                addressResults.hidden = !addressResults.childElementCount;
                if (addressResults.hidden) localizeText(addressStatus, "managedProjectAddressEmpty");
            } catch (error) {
                if (addressRevision === revision) localizeText(addressStatus, "managedProjectAddressError");
            } finally {
                search.disabled = false;
            }
        });

        fieldGroup = group("managedProjectGroupPlanning");
        field("description", "managedProjectDescription", { multiline: true, maxLength: 4000, rows: 4 });
        const start = field("plannedStart", "managedProjectStart", { type: "date" });
        const end = field("plannedEnd", "managedProjectEnd", { type: "date" });
        start.addEventListener("input", () => end.setCustomValidity(""));
        field("requiredWorkers", "managedProjectWorkers", { type: "number", min: 1, max: 10000, step: 1 });
        field("weeklyHours", "managedProjectHours", { type: "number", min: 0, max: 168, step: "any" });
        const cooperation = node("fieldset");
        cooperation.className = "managed-project-cooperation";
        cooperation.appendChild(localizeText(node("legend"), "managedProjectCooperation"));
        const options = Object.fromEntries(cooperationModes.map(mode => {
            const label = node("label");
            const checkbox = node("input");
            checkbox.type = "checkbox";
            checkbox.checked = initialDraft.cooperation?.[mode] === true;
            label.append(checkbox, localizeText(node("span"), `managedProjectMode_${mode}`));
            cooperation.appendChild(label);
            return [mode, checkbox];
        }));
        fields.appendChild(cooperation);
        const schedule = scheduleFields(initialDraft.schedule, Boolean(existingProject));
        fields.appendChild(schedule.fieldset);
        const originalSchedule = JSON.stringify(schedule.snapshot());

        const teamSection = node("section");
        teamSection.appendChild(localizeText(node("h4"), "demoBoardOpen"));
        const board = node("div");
        teamSection.appendChild(board);
        form.appendChild(teamSection);
        let team = initialDraft.team;
        let teamChanged = false;
        const draft = { ...company, projects: { [projectId]: { ...existingProject, demoBoard: team, team } } };
        window.renderDemoProjectBoard(draft, projectId, board, accessRoles, value => {
            team = value;
            teamChanged = true;
            persistDraft();
        },
            {
                includeExampleLead: false, stacked: true, assignmentCompany: company,
                assignmentDates: () => ({ ...existingProject, plannedStart: start.value, plannedEnd: end.value })
            });

        function persistDraft() {
            onDraftChange({
                values: Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control.value])),
                cooperation: Object.fromEntries(cooperationModes.filter(mode => options[mode].checked).map(mode => [mode, true])),
                coordinates,
                backgroundColor: currentColor(),
                team,
                schedule: schedule.snapshot()
            });
        }
        form.addEventListener("input", persistDraft);
        persistDraft();

        const actions = node("div");
        actions.className = "demo-employee-actions";
        const cancel = localizeText(node("button"), "demoCancelEdit");
        cancel.type = "button";
        cancel.className = "demo-project-button";
        cancel.addEventListener("click", onCancel);
        const save = localizeText(node("button"), existingProject ? "managedProjectSave" : "managedProjectCreate");
        save.type = "submit";
        save.className = "web-reports";
        actions.append(cancel, save);
        const status = node("p");
        status.setAttribute("role", "status");
        form.append(actions, status);
        form.addEventListener("submit", async event => {
            event.preventDefault();
            if (save.disabled) return;
            const backgroundColor = currentColor();
            if (isTaken(backgroundColor)) {
                const picked = samples.querySelector("input:checked");
                picked?.setCustomValidity(t("managedProjectColorUnavailable"));
                picked?.reportValidity();
                return;
            }
            for (const control of [name, number, street, houseNumber, city].filter(control => control.required)) {
                if (control.value.trim()) continue;
                control.setCustomValidity(t("managedProjectRequired"));
                control.reportValidity();
                return;
            }
            if (start.value && end.value && end.value < start.value) {
                end.setCustomValidity(t("managedProjectDateOrder"));
                end.reportValidity();
                return;
            }
            const text = key => controls[key].value.trim();
            const projectName = text("name");
            const projectCity = text("city");
            const lastNamePart = projectName.split("·").at(-1).trim();
            const fullName = !projectCity || lastNamePart.localeCompare(projectCity, window.currentLanguage, { sensitivity: "base" }) === 0
                ? projectName : `${projectName} · ${projectCity}`;
            if (fullName.length > name.maxLength) {
                name.setCustomValidity(t("managedProjectFullNameLength"));
                name.reportValidity();
                return;
            }
            const scheduleValue = schedule.read();
            if (!scheduleValue) return;
            const project = {
                name: fullName, internalNumber: text("internalNumber"), description: text("description"),
                ...((backgroundColor !== "none" || originalColor) && window.isManagedProjectColor(backgroundColor) ? { backgroundColor } : {}),
                location: { street: text("street"), houseNumber: text("houseNumber"), postalCode: text("postalCode"), city: projectCity, region: text("region"), country: "DE", ...coordinates },
                ...(start.value ? { plannedStart: start.value } : {}),
                ...(end.value ? { plannedEnd: end.value } : {}),
                ...(controls.requiredWorkers.value !== "" ? { requiredWorkers: Number(controls.requiredWorkers.value) } : {}),
                ...(controls.weeklyHours.value !== "" ? { weeklyHours: Number(controls.weeklyHours.value) } : {}),
                cooperation: Object.fromEntries(cooperationModes.filter(mode => options[mode].checked).map(mode => [mode, true])),
                ...(team && (!existingProject || teamChanged) ? { team } : {}),
                ...((existingProject ? JSON.stringify(schedule.snapshot()) !== originalSchedule : scheduleValue.enabled)
                    ? { schedule: scheduleValue } : {})
            };
            const enabled = Array.from(form.elements).filter(control => !control.disabled);
            for (const control of enabled) control.disabled = true;
            try {
                await onSave(project);
            } catch (error) {
                console.error("Save managed project:", error);
                localizeText(status, existingProject ? "managedProjectEditError" : "managedProjectError");
            } finally {
                for (const control of enabled) control.disabled = false;
            }
        });
        return { form, name };
    };
})();
