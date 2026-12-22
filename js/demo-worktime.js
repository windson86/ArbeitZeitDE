// Read-only demonstration of the new company, project and employee data model.
(() => {
    const roleOrder = ["admin", "direktor", "moderator", "supervizor", "voditelj", "grupovodja", "radnik"];
    let activeDemoView;
    let demoRequest = 0;
    const viewHeadings = {
        hours: "demoWorktimeHeading",
        employees: "userManagementTitle",
        projects: "companyProjectsButton",
        roles: "demoRolesTitle"
    };

    function syncViewHeading(view) {
        const panel = document.getElementById("demoModule");
        if (panel?.parentElement?.id !== "webWorkspace") return;
        panel.dataset.view = view;
        localizeText(document.getElementById("demoWorktimeTitle"), viewHeadings[view] || viewHeadings.hours);
    }
    const canOpenDemo = () => window.currentUserRole === "programer" || Boolean(window.demoCompanySession);
    const canEditDemo = () => window.currentUserRole === "programer" ||
        (window.currentUserRole === "direktor" && Boolean(window.demoCompanySession));
    const canManageEmployee = companyId => Boolean(window.canCreateCompanyEmployee?.(companyId));
    const projectDraftKey = () => window.currentUser?.uid && `arbeitzeit-new-project:${window.currentUser.uid}`;

    function readProjectDraft(key = projectDraftKey()) {
        if (!key) return null;
        try {
            return JSON.parse(sessionStorage.getItem(key));
        } catch {
            return null;
        }
    }

    function writeProjectDraft(draft, key = projectDraftKey()) {
        if (!key) return;
        try {
            if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
            else sessionStorage.removeItem(key);
        } catch {
            // The form still works when browser storage is unavailable.
        }
    }

    window.hasManagedProjectDraft = () => Boolean(readProjectDraft());
    function projectMemberIds(project) {
        const team = project.demoBoard || project.team;
        const ids = team
            ? [team.supervisor, team.manager, team.secondManager, team.warehouseKeeper, ...Object.keys(team.leads || {}),
                ...Object.keys(team.workers || {}), ...Object.keys(team.ungroupedWorkers || {})]
            : Object.keys(project.assignments || {});
        return new Set(ids.filter(id => id && project.assignments?.[id]?.active !== false));
    }

    const timeEntryTypes = new Set(["START", "ENDE_PAUSE", "PAUSE", "REISE_START"]);
    const recordedEvents = ({ events, mobileEvents } = {}) => [
        ...Object.values(events || {}), ...Object.values(mobileEvents || {})
    ];

    function recordedProjectIds(company, employeeId) {
        const ids = new Set();
        for (const month of Object.values(company.worktime?.[employeeId] || {})) {
            for (const day of Object.values(month || {})) {
                for (const event of recordedEvents(day || {})) {
                    if (event?.projectId && timeEntryTypes.has(event.type)) ids.add(event.projectId);
                }
            }
        }
        return ids;
    }

    function knownAssignments(project) {
        return new Set([...projectMemberIds(project),
            ...Object.keys(project.assignmentHistory || {}).filter(id => project.assignmentHistory[id] === true)]);
    }

    function rememberAssignments(project, ids) {
        project.assignmentHistory ??= {};
        for (const id of ids) project.assignmentHistory[id] = true;
    }

    function summarizeDay(events, projectId) {
        const totals = { work: 0, pause: 0, travel: 0 };
        const intervals = [];

        for (let i = 1; i < events.length; i++) {
            const start = events[i - 1];
            const end = events[i];
            if (projectId && start.projectId !== projectId) continue;
            const kind = { START: "work", ENDE_PAUSE: "work", PAUSE: "pause", REISE_START: "travel" }[start.type];
            const duration = end.timestamp - start.timestamp;
            if (!kind || duration <= 0) continue;
            totals[kind] += duration;
            if (kind === "pause" && start.pauseKind === "paidLunch") totals.work += duration;
            const from = start.fromProjectId;
            intervals.push({ kind, from, projectId: start.projectId, start: start.time, end: end.time });
        }

        return { totals, intervals };
    }

    function node(tag, value) {
        const element = document.createElement(tag);
        if (value !== undefined) element.textContent = value;
        return element;
    }

    function labeledSelect(name, container) {
        const label = node("label", name);
        const select = node("select");
        label.appendChild(select);
        container.appendChild(label);
        return select;
    }

    function setOptions(select, entries) {
        select.replaceChildren(...entries.map(([value, name]) => new Option(name, value)));
    }

    function render(data, content, initialView, managedDirectory, changes, options = {}) {
        const language = window.currentLanguage || "de";
        const companyText = t("demoLabelCompany");
        const projectText = t("demoLabelProject");
        const employeeText = t("demoLabelEmployee");
        const all = t("demoLabelAllProjects");
        const allEmployees = t("demoLabelAllEmployees");
        const work = t("demoLabelWork");
        const pause = t("demoLabelPause");
        const travel = t("demoLabelTravel");
        const dateText = t("demoLabelDate");
        const timeNames = { work, pause, travel };
        const format = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const hours = milliseconds => `${format.format(milliseconds / 3600000)} h`;
        localizeText(document.getElementById("demoWorktimeTitle"), "demoWorktimeHeading");
        const filters = node("div");
        filters.className = "demo-filters";
        const companyPick = labeledSelect(companyText, filters);
        const fixedCompanyId = window.currentUserRole === "programer" ? null :
            window.demoCompanySession?.companyId || Object.keys(data.companies)[0];
        if (fixedCompanyId) companyPick.parentElement.remove();
        const projectPick = labeledSelect(projectText, filters);
        const employeePick = labeledSelect(employeeText, filters);
        const monthLabel = node("label");
        const monthPick = node("select");
        const yearPick = node("select");
        const yearLabel = node("label");
        monthLabel.append(localizeText(node("span"), "managedReportMonth"), monthPick);
        yearLabel.append(localizeText(node("span"), "reportYear"), yearPick);
        filters.append(monthLabel, yearLabel);
        const monthFormat = new Intl.DateTimeFormat(language, { month: "long", timeZone: "UTC" });
        setOptions(monthPick, Array.from({ length: 12 }, (_, i) => [
            String(i + 1).padStart(2, "0"), monthFormat.format(Date.UTC(2020, i, 1))
        ]));
        const getMonth = () => yearPick.value + "-" + monthPick.value;
        function setMonth(value, company) {
            const today = window.AppTime.today();
            const now = today.year;
            const validMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(value || "") && Number(value.slice(0, 4)) >= 1900 &&
                Number(value.slice(0, 4)) <= 2200;
            const [year, month] = validMonth ? value.split("-") :
                [String(now), String(today.month).padStart(2, "0")];
            const years = Object.values(company.worktime || {})
                .flatMap(months => Object.keys(months || {}))
                .filter(key => /^\d{4}-\d{2}$/.test(key))
                .map(key => Number(key.slice(0, 4)));
            const lower = Math.max(1900, Math.min(now - 5, Number(year), ...years));
            const upper = Math.min(2200, Math.max(now + 3, Number(year), ...years));
            setOptions(yearPick, Array.from({ length: upper - lower + 1 }, (_, i) => {
                const value = String(upper - i);
                return [value, value];
            }));
            yearPick.value = year;
            monthPick.value = month;
        }
        const viewPick = labeledSelect(t("demoViewLabel"), filters);
        setOptions(viewPick, [
            ["hours", t("demoHoursView")],
            ["employees", t("userManagementTitle")],
            ["projects", t("projectManagementButton")],
            ["roles", t("demoRolesTitle")]
        ]);
        viewPick.value = initialView;
        const preference = view => window.webWorkspaceState?.get(view) || {};
        function saveView(values = {}) {
            if (document.getElementById("demoModule")?.style.display === "flex") {
                window.webWorkspaceState?.remember(viewPick.value, { companyId: companyPick.value, ...values });
            }
        }
        const results = node("div");
        results.className = "demo-results";
        const storage = node("div");
        storage.className = "demo-employee-actions";
        const footer = document.getElementById("companySaveActions");
        const saveDemo = localizeText(node("button"), footer ? "demoSaveChanges" : "demoSaveFirebase");
        saveDemo.type = "button";
        saveDemo.className = "demo-project-button";
        saveDemo.disabled = !changes.size;
        const saveStatus = node("span");
        saveStatus.setAttribute("role", "status");
        if (changes.size) localizeText(saveStatus, "demoPendingFirebase");
        if (footer) {
            footer.hidden = !canEditDemo();
            footer.replaceChildren(saveStatus, saveDemo);
            content.replaceChildren(filters, results);
        } else {
            storage.append(saveDemo, saveStatus);
            content.replaceChildren(filters, storage, results);
        }

        function stage(path, value) {
            changes.set(`companies/${companyPick.value}/${path}`, value);
            saveDemo.disabled = false;
            localizeText(saveStatus, "demoPendingFirebase");
        }

        function stageAssignmentHistory(company, projectId, ids) {
            const project = company.projects[projectId];
            const knownIds = [...new Set(ids)].filter(id => Object.hasOwn(company.employees, id));
            rememberAssignments(project, knownIds);
            for (const id of knownIds) stage(`projects/${projectId}/assignmentHistory/${id}`, true);
        }

        let saving = false;
        saveDemo.addEventListener("click", async () => {
            if (saving || !changes.size || !canEditDemo()) return;
            saving = true;
            saveDemo.disabled = true;
            const batch = new Map(changes);
            try {
                const request = {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(Object.fromEntries(batch))
                };
                const response = window.demoCompanySession
                    ? await window.demoCompanySession.save(request)
                    : await window.saveManagedCompanyDirectory(request);
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                for (const [path, value] of batch) {
                    if (changes.get(path) === value) changes.delete(path);
                }
                localizeText(saveStatus, changes.size ? "demoPendingFirebase" : "demoSavedFirebase");
            } catch (error) {
                console.error("Save demo changes:", error);
                localizeText(saveStatus, "demoSaveFirebaseError");
            } finally {
                saving = false;
                saveDemo.disabled = !changes.size;
            }
        });

        function directoryTable(headings, rows, workspaceDirectory = false) {
            const table = node("table");
            if (workspaceDirectory) table.className = "workspace-directory";
            const heading = table.createTHead().insertRow();
            headings.forEach(text => {
                const cell = node("th", text);
                cell.scope = "col";
                heading.appendChild(cell);
            });
            const body = table.createTBody();
            for (const values of rows) {
                const row = body.insertRow();
                for (const value of values) {
                    const cell = row.insertCell();
                    if (typeof value === "string") cell.textContent = value;
                    else cell.appendChild(value);
                }
                const primary = row.cells[0]?.querySelector("button.demo-project-button");
                if (primary) window.bindRowOpen(row, primary);
            }
            return table;
        }

        function editEmployeeProfile(company, employeeId) {
            const creating = !employeeId;
            const employee = company.employees[employeeId] || { displayName: "", accessRoleId: "radnik" };
            const title = localizeText(node("h3"), creating ? "employeeCreate" : "demoEditEmployee");
            title.className = "employee-profile-title";
            const form = node("form");
            form.className = "demo-employee-form employee-profile-form";
            // This form edits another person's account, not the browser user's login.
            form.autocomplete = "off";
            const [givenName, ...familyName] = employee.displayName.split(/\s+/);
            function field(label, type, value, { required = false, readOnly = false } = {}) {
                const wrapper = node("label");
                wrapper.appendChild(localizeText(node("span"), label));
                const input = node("input");
                input.type = type;
                input.required = required;
                input.readOnly = readOnly;
                input.value = value || "";
                if (type !== "date") input.maxLength = 150;
                if (required) input.addEventListener("input", () => input.setCustomValidity(""));
                wrapper.appendChild(input);
                form.appendChild(wrapper);
                return input;
            }
            const firstName = field("demoEmployeeFirstName", "text", employee.firstName ?? givenName, { required: true });
            const lastName = field("demoEmployeeLastName", "text", employee.lastName ?? familyName.join(" "), { required: true });
            const birthDate = field("demoEmployeeBirthDate", "date", employee.birthDate);
            const email = field("demoEmployeeEmail", "text", employee.email);
            email.inputMode = "email";
            email.autocomplete = "off";
            email.autocapitalize = "none";
            email.spellcheck = false;
            email.maxLength = 254;
            const emailCheck = document.createElement("input");
            emailCheck.type = "email";
            const clearEmailError = () => email.setCustomValidity("");
            email.addEventListener("input", clearEmailError);
            const managesLogin = Boolean(managedDirectory || window.demoCompanySession?.companyId);
            const google = node("input");
            google.type = "checkbox";
            google.checked = employee.googleLogin === true;
            const googleLabel = node("label");
            googleLabel.className = "employee-login-option";
            googleLabel.append(google, localizeText(node("span"), "employeeGoogleLogin"));
            const passwordGroup = node("div");
            passwordGroup.className = "employee-password-group";
            const passwordLabel = localizeText(node("label"), "credentialTemporary");
            const password = node("input");
            password.type = "password";
            password.id = "managedEmployeePassword";
            passwordLabel.htmlFor = password.id;
            password.autocomplete = "new-password";
            password.minLength = 6;
            const passwordField = node("div");
            passwordField.className = "employee-password-field";
            const eye = node("button");
            eye.type = "button";
            eye.className = "employee-password-eye";
            eye.setAttribute("aria-controls", password.id);
            function showPassword(reveal) {
                password.type = reveal ? "text" : "password";
                const label = reveal ? "employeePasswordHide" : "employeePasswordShow";
                eye.setAttribute("aria-label", t(label));
                eye.setAttribute("data-i18n-aria-label", label);
                eye.classList.toggle("is-visible", reveal);
            }
            showPassword(false);
            eye.addEventListener("click", () => showPassword(password.type === "password"));
            passwordField.append(password, eye);
            passwordGroup.append(passwordLabel, passwordField);
            function updateLoginFields() {
                const allowed = creating || (window.canResetEmployeePassword?.(employee.accessRoleId) && company.employeeArchive?.[employeeId] !== true);
                passwordGroup.hidden = google.checked || !allowed;
                password.disabled = google.checked || !allowed;
                password.required = false;
                email.required = google.checked || (managesLogin && allowed);
                if (google.checked) {
                    password.value = "";
                    showPassword(false);
                }
            }
            if (managesLogin) {
                form.append(googleLabel, passwordGroup);
                google.addEventListener("change", updateLoginFields);
                email.addEventListener("change", updateLoginFields);
                password.addEventListener("input", updateLoginFields);
                updateLoginFields();
            }
            const roleLabel = node("label");
            roleLabel.append(localizeText(node("span"), "employeeCompanyRole"));
            const employeeRole = node("select");
            const editableRoles = window.employeeRoleOptions?.() || ['radnik'];
            const roleEditable = creating || editableRoles.includes(employee.accessRoleId);
            const roleList = roleEditable ? [...editableRoles].reverse() : [employee.accessRoleId];
            for (const role of roleList) {
                const option = localizeText(node("option"), `demoRole_${role}`);
                option.value = role;
                employeeRole.append(option);
            }
            employeeRole.value = employee.accessRoleId;
            employeeRole.disabled = !roleEditable;
            roleLabel.append(employeeRole);
            form.append(roleLabel);
            if (!creating && window.currentUserRole === 'programer' && typeof window.readCompanyEmployeeLogin === 'function') {
                const companyAtOpen = companyPick.value;
                const uidField = field("employeeFirebaseUid", "text", "", { readOnly: true });
                void window.readCompanyEmployeeLogin(companyAtOpen, employeeId).then(binding => {
                    if (window.currentUserRole !== 'programer' || !form.isConnected || companyPick.value !== companyAtOpen) return;
                    uidField.value = binding?.uid || "";
                    if (!binding?.uid) uidField.setAttribute("placeholder", t("employeeUidNotLinked"));
                }).catch(() => { uidField.setAttribute("placeholder", t("employeeUidLoadError")); });
            }
            const gender = labeledSelect(t("demoEmployeeGender"), form);
            setOptions(gender, [
                ["", "—"], ["female", t("demoGenderFemale")], ["male", t("demoGenderMale")],
                ["other", t("demoGenderOther")], ["undisclosed", t("demoGenderUndisclosed")]
            ]);
            gender.value = employee.gender || "";
            field("demoEmployeeCompany", "text", company.name, { readOnly: true });
            const position = field("demoEmployeePosition", "text", employee.position);
            const warehouse = labeledSelect(t("accessWarehouse"), form);
            setOptions(warehouse, [
                ["default", t("demoPermissionDefault")],
                ["allow", t("demoPermissionYes")],
                ["deny", t("demoPermissionNo")]
            ]);
            const currentPermission = employee.accessOverrides?.warehouse;
            warehouse.value = currentPermission === true ? "allow" : currentPermission === false ? "deny" : "default";

            const actions = node("div");
            actions.className = "demo-employee-actions";
            const cancel = node("button", t("demoCancelEdit"));
            cancel.type = "button";
            cancel.className = "demo-project-button";
            cancel.addEventListener("click", () => creating ? showView() : showEmployeeProfile(company, employeeId));
            const save = node("button", t("saveUserEditButton"));
            save.type = "submit";
            save.className = "web-reports";
            actions.append(cancel, save);
            const status = node("p");
            status.setAttribute("role", "status");
            form.append(actions, status);

            const newId = creating ? `employee_${crypto.randomUUID()}` : null;
            let profileAlreadyCreated = false;
            form.addEventListener("submit", async event => {
                event.preventDefault();
                const allowed = managesLogin ? canManageEmployee(companyPick.value) : !creating && canEditDemo();
                if (!allowed || save.disabled) return;
                for (const input of [firstName, lastName]) {
                    if (!input.value.trim()) {
                        input.setCustomValidity(t("demoEmployeeNameRequired"));
                        input.reportValidity();
                        return;
                    }
                }
                clearEmailError();
                emailCheck.value = email.value.trim();
                if (emailCheck.validity.typeMismatch) {
                    email.setCustomValidity(t("employeeEmailInvalid"));
                    email.reportValidity();
                    return;
                }
                updateLoginFields();
                if (!form.reportValidity()) return;
                const canLink = creating || (Boolean(window.canResetEmployeePassword?.(employee.accessRoleId)) && company.employeeArchive?.[employeeId] !== true);
                const setupLogin = managesLogin && canLink && !google.checked && Boolean(email.value.trim());
                // A generated password is shown once only if this save actually enables login.
                const generatedPassword = setupLogin && !password.value
                    ? Array.from(crypto.getRandomValues(new Uint8Array(20)), n => n.toString(16).padStart(2, "0")).join("") + "!a1"
                    : "";
                const profile = {
                    firstName: firstName.value.trim(), lastName: lastName.value.trim(),
                    displayName: `${firstName.value.trim()} ${lastName.value.trim()}`,
                    birthDate: birthDate.value, email: email.value.trim(), gender: gender.value, position: position.value.trim(),
                    ...(managesLogin && (creating || google.checked || setupLogin || typeof employee.googleLogin === "boolean")
                        ? { googleLogin: google.checked } : {})
                };
                const companyId = companyPick.value;
                const id = employeeId || newId;
                const editPath = `employees/${id}/profile`;
                const storedProfile = { ...profile, warehouse: warehouse.value };
                const selectedRole = !employeeRole.disabled && (creating || employeeRole.value !== employee.accessRoleId)
                    ? employeeRole.value : null;
                const rolePath = `employees/${id}/accessRoleId`;
                const saveLogin = managesLogin;
                let loginResult;
                if (saveLogin) {
                    save.disabled = true;
                    try {
                        loginResult = await window.saveCompanyEmployeeLogin(companyId, id, storedProfile, password.value || generatedPassword,
                            creating, profileAlreadyCreated, selectedRole, employee.email, setupLogin, Boolean(generatedPassword));
                        if (profile.email) profile.email = profile.email.toLowerCase();
                        password.value = "";
                        changes.delete(`companies/${companyId}/${editPath}`);
                        if (selectedRole) changes.delete(`companies/${companyId}/${rolePath}`);
                        saveDemo.disabled = !changes.size;
                        localizeText(saveStatus, changes.size ? "demoPendingFirebase" : "demoSavedFirebase");
                    } catch (error) {
                        profileAlreadyCreated ||= error.profileAlreadyCreated === true;
                        const feedback = error.profileSaved ? (error.key === "employeeUidDuplicate" ? error.key : "employeeProfileOnlySaved") : error.key || "employeeSaveError";
                        localizeText(status, feedback);
                        if (results.contains(form)) window.showWerkregieNotice({
                            title: t(error.profileSaved ? "employeeNoticeProfileSaved" : "employeeNoticeError"),
                            message: t(feedback),
                            tone: error.profileSaved ? "info" : "error"
                        });
                        console.error("Save employee login:", error.code || error.message);
                        return;
                    } finally {
                        save.disabled = false;
                    }
                } else {
                    stage(editPath, storedProfile);
                    if (selectedRole) stage(rolePath, selectedRole);
                }
                Object.assign(employee, profile);
                if (selectedRole) employee.accessRoleId = selectedRole;
                if (window.currentUserRole === 'programer' && loginResult?.uid) employee.linkedLoginUid = loginResult.uid;
                if (warehouse.value === "default") {
                    if (employee.accessOverrides) delete employee.accessOverrides.warehouse;
                } else {
                    employee.accessOverrides ??= {};
                    employee.accessOverrides.warehouse = warehouse.value === "allow";
                }
                company.employees[id] = employee;
                const option = Array.from(employeePick.options).find(item => item.value === id);
                if (option) option.textContent = employee.displayName;
                const feedback = loginResult?.unchangedPassword ? "employeeLoginAlreadyLinked" :
                    loginResult?.pending ? "credentialFirstPending" :
                    loginResult?.linked ? "credentialLinkReady" :
                    loginResult?.needsTemporaryPassword ? "employeeProfileOnlySaved" :
                    saveLogin ? null : "demoEmployeeSaved";
                const outcome = saveLogin ? (creating ? "employeeNoticeAdded" : "employeeNoticeUpdated") : "demoPendingFirebase";
                const feedbackText = t(feedback || outcome);
                if (results.contains(form)) {
                    showEmployeeProfile(company, id, feedbackText);
                    if (generatedPassword && loginResult?.issuedGeneratedPassword) {
                        const panel = node("div");
                        const label = node("label", t("employeeGeneratedPassword"));
                        const secret = node("input");
                        secret.type = "text";
                        secret.readOnly = true;
                        secret.autocomplete = "off";
                        secret.value = generatedPassword;
                        label.append(secret);
                        const dismiss = node("button", t("reportsCloseButton"));
                        dismiss.type = "button";
                        dismiss.addEventListener("click", () => { secret.value = ""; panel.remove(); });
                        panel.append(label, dismiss);
                        results.insertBefore(panel, results.children[2] || null);
                        secret.focus();
                        secret.select();
                    }
                    window.showWerkregieNotice({
                        title: t(outcome),
                        message: feedback && feedback !== outcome ? feedbackText : "",
                        tone: saveLogin && !(loginResult?.pending || loginResult?.needsTemporaryPassword) ? "success" : "info"
                    });
                }
            });
            results.replaceChildren(title, form);
            firstName.focus();
        }

        function showEmployeeProfile(company, employeeId, confirmation, selectedProjectId = "", modal) {
            const output=modal?.target || results;
            const leave=()=>modal?.close();
            const employee = company.employees[employeeId];
            if (!employee) return;
            if (!modal) {
                if (viewPick.value === "employees") {
                    window.projectBack?.open("employees", restoreEmployeeList, () => {});
                    window.projectBack?.detail("employees", () => {
                        viewPick.value = "employees";
                        companyPick.value = employeeCompany;
                        syncViewHeading("employees");
                        showEmployeeProfile(company, employeeId, undefined, selectedProjectId);
                    }, restoreEmployeeList);
                }
                saveView({ detail: "employee", entityId: employeeId });
            }
            const employeeCompany = companyPick.value;
            function restoreEmployeeList() {
                viewPick.value = "employees";
                companyPick.value = employeeCompany;
                showView();
            }
            const supervisorId = employee.foremanEmployeeId || employee.managerEmployeeId;
            const supervisor = company.employees[supervisorId]?.displayName || "—";
            const back = node("button", t("demoBackToEmployees"));
            back.type = "button";
            back.className = "demo-project-button";
            back.addEventListener("click", () => {
                if (!window.projectBack?.back("employees", 1)) restoreEmployeeList();
            });
            const title = node("h3", employee.displayName);
            const details = node("dl");
            details.className = "demo-employee-details";
            const [givenName, ...familyName] = employee.displayName.split(/\s+/);
            const formattedBirthDate = employee.birthDate
                ? new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" })
                    .format(new Date(`${employee.birthDate}T00:00:00Z`))
                : "—";
            const genderLabels = { female: "demoGenderFemale", male: "demoGenderMale", other: "demoGenderOther", undisclosed: "demoGenderUndisclosed" };
            for (const [label, value] of [
                [t("demoEmployeeFirstName"), employee.firstName ?? givenName],
                [t("demoEmployeeLastName"), (employee.lastName ?? familyName.join(" ")) || "—"],
                ...(["direktor","moderator"].includes(window.currentUserRole) ? [
                    [t("demoEmployeeBirthDate"), formattedBirthDate],
                    [t("demoEmployeeEmail"), employee.email || "-"],
                    [t("demoEmployeeGender"), genderLabels[employee.gender] ? t(genderLabels[employee.gender]) : "-"]
                ] : []),
                [t("demoEmployeeCompany"), company.name],
                [t("demoEmployeePosition"), employee.position || "—"],
                [t("employeeCompanyRole"), t(`demoRole_${employee.accessRoleId}`)],
                ...(window.currentUserRole === 'programer' && employee.linkedLoginUid
                    ? [[t("employeeFirebaseUid"), employee.linkedLoginUid]] : []),
                [t("demoSupervisorLabel"), supervisor],
                [t("accessWarehouse"), t(window.getDemoWarehouseAccess(company, employeeId, data.accessRoles) ? "demoPermissionYes" : "demoPermissionNo")]
            ]) {
                const item = node("div");
                item.append(node("dt", label), node("dd", value));
                details.appendChild(item);
            }

            const recorded = recordedProjectIds(company, employeeId);
            const historyProjects = Object.entries(company.projects)
                .filter(([id, project]) => knownAssignments(project).has(employeeId) || recorded.has(id));
            const projectRows = historyProjects
                .map(([id, project]) => {
                    const button = node("button", project.name);
                    button.type = "button";
                    button.className = "demo-project-button";
                    button.addEventListener("click", () => {
                        leave();
                        viewPick.value = "projects";
                        showView();
                        showProject(company, id);
                    });
                    const activities = Object.entries(project.assignments?.[employeeId]?.activityIds || {})
                        .filter(([, enabled]) => enabled === true)
                        .map(([activity]) => t(`demoActivity_${activity}`));
                    const status = [];
                    if (knownAssignments(project).has(employeeId)) {
                        status.push(t(window.isWerkregieProjectActive(project) && projectMemberIds(project).has(employeeId) ? "employeeProjectAssigned" : "employeeProjectFormer"));
                    }
                    if (recorded.has(id)) status.push(t("employeeProjectTimeRecorded"));
                    return [button, project.location?.city || "-", activities.join(", ") || "-", status.join(" · ")];
                });
            output.replaceChildren(...(modal ? [] : [back]),title,details);
            if (confirmation) {
                const status = node("p", confirmation);
                status.setAttribute("role", "status");
                output.appendChild(status);
            }
            const edit = node("button", t("demoEditEmployee"));
            edit.type = "button";
            edit.className = "demo-project-button";
            edit.addEventListener("click", () => {leave();viewPick.value="employees";syncViewHeading(viewPick.value);editEmployeeProfile(company, employeeId);});
            if ((managedDirectory || window.demoCompanySession?.companyId)
                ? (canManageEmployee(companyPick.value) && (window.currentUserRole !== "moderator" ||
                    window.employeeRoleOptions?.().includes(employee.accessRoleId))) : canEditDemo()) output.appendChild(edit);
            const actorRole=window.currentUserRole;
            if (employee.accessRoleId==="radnik" && company.employeeArchive?.[employeeId]!==true &&
                (actorRole==="programer" || (window.demoCompanySession?.companyId===companyPick.value &&
                    ["supervizor","moderator","direktor","admin"].includes(actorRole)))) {
                const companyId=companyPick.value;
                const changeJob=localizeText(node("button"),"workerOccupationEdit");
                changeJob.type="button";changeJob.className="demo-project-button";
                const editor=node("form");
                editor.className="project-hours-controls worker-occupation-form";editor.hidden=true;
                const label=node("label");
                const input=node("input");
                input.maxLength=80;input.value=employee.position || "";
                const options=node("datalist");
                options.id="managed-occupation-options";
                input.setAttribute("list",options.id);
                const suggestions=new Set(Object.values(company.employees).filter(p=>p.accessRoleId==="radnik")
                    .map(p=>p.position?.trim()).filter(Boolean));
                options.append(...[...suggestions].sort((a,b)=>a.localeCompare(b,language)).map(value=>new Option(value,value)));
                label.append(localizeText(node("span"),"workerOccupationLabel"),input,options);
                const save=localizeText(node("button"),"managedProjectSave");
                save.type="submit";save.className="demo-project-button";
                const jobStatus=node("p");jobStatus.setAttribute("role","status");
                editor.append(label,save,jobStatus);
                changeJob.addEventListener("click",()=>{editor.hidden=!editor.hidden;if(!editor.hidden)input.focus();});
                editor.addEventListener("submit",async event=>{
                    event.preventDefault();
                    if(save.disabled)return;
                    const uid=window.currentUser?.uid;
                    save.disabled=true;
                    try{
                        const result=await window.changeWorkerOccupation({companyId,employeeId,position:input.value});
                        if (uid!==window.currentUser?.uid) return;
                        employee.position=result.position;
                        if (output.contains(editor)) showEmployeeProfile(company,employeeId,t("workerOccupationSaved"),selectedProjectId,modal);
                    }catch(error){jobStatus.textContent=t(error.message==="permission-denied"?"projectReportApprovalDenied":"managedProjectEditError");}
                    finally{save.disabled=false;}
                });
                output.append(changeJob,editor);
            }
            if (employee.email && employee.googleLogin === false && window.canResetEmployeePassword?.(employee.accessRoleId) && company.employeeArchive?.[employeeId] !== true) {
                const reset = localizeText(node("button"), "credentialResetTitle");
                reset.type = "button";
                reset.className = "demo-project-button";
                reset.addEventListener("click", () => {leave();window.openEmployeePasswordReset(companyPick.value, employeeId, employee.email);});
                output.appendChild(reset);
            }
            if (canEditDemo() && (managedDirectory || window.demoCompanySession?.companyId) &&
                (window.currentUserRole === "programer" || !["direktor", "admin"].includes(employee.accessRoleId))) {
                const archived = company.employeeArchive?.[employeeId] === true;
                const archive = localizeText(node("button"), archived ? "employeeRestore" : "employeeArchive");
                archive.type = "button";
                archive.className = "demo-project-button";
                const archiveStatus = node("p");
                archiveStatus.setAttribute("role", "status");
                archive.addEventListener("click", async () => {
                    archive.disabled = true;
                    try {
                        const saved = await window.setCompanyEmployeeArchive(companyPick.value, employeeId, !archived);
                        company.employeeArchive ??= {};
                        company.employeeArchive[employeeId] = saved;
                        for (const project of Object.values(company.projects)) window.invalidateDemoProjectBoard(project);
                        if (output.contains(archive)) showEmployeeProfile(company, employeeId,undefined,selectedProjectId,modal);
                    } catch (error) {
                        localizeText(archiveStatus, "employeeSaveError");
                        console.error("Archive employee:", error);
                    } finally {
                        archive.disabled = false;
                    }
                });
                if (archived) output.append(localizeText(node("p"), "employeeArchived"));
                output.append(archive, archiveStatus);
            }

            if (recorded.size) {
                const times = node("button", t("demoHoursView"));
                times.type = "button";
                times.className = "demo-project-button";
                times.addEventListener("click", () => {
                    leave();
                    viewPick.value = "hours";
                    projectPick.value = "";
                    employeePick.value = employeeId;
                    showView();
                });
                output.appendChild(times);
            }

            output.appendChild(localizeText(node("h4"), "employeeProjectHistory"));
            const companyProjects = Object.entries(company.projects)
                .filter(([, project]) => window.isWerkregieProjectActive(project))
                .sort(([, a], [, b]) => a.name.localeCompare(b.name, language));
            if (companyProjects.length && canEditDemo() && company.employeeArchive?.[employeeId] !== true) {
                const actions = node("div");
                actions.className = "demo-employee-actions demo-project-actions";
                const selectedProject = labeledSelect(t("demoChooseProject"), actions);
                setOptions(selectedProject, [["", "—"], ...companyProjects.map(([id, project]) => [id, project.name])]);
                selectedProject.value = selectedProjectId;
                const toggle = node("button");
                toggle.type = "button";
                toggle.className = "demo-project-button";
                function updateAction() {
                    const project = company.projects[selectedProject.value];
                    toggle.disabled = !window.isWerkregieProjectActive(project);
                    localizeText(toggle, project && projectMemberIds(project).has(employeeId)
                        ? "demoRemoveFromProject" : "demoAddToProject");
                }
                updateAction();
                selectedProject.addEventListener("change", updateAction);
                toggle.addEventListener("click", () => {
                    if (!canEditDemo()) return;
                    const projectId = selectedProject.value;
                    const project = company.projects[projectId];
                    if (!window.isWerkregieProjectActive(project)) return;
                    const removing = projectMemberIds(project).has(employeeId);
                    if (!removing && !window.confirmDemoProjectAssignment(company, projectId, employeeId)) return;
                    project.assignments ??= {};
                    const assignment = project.assignments[employeeId];
                    project.assignments[employeeId] = {
                        ...assignment, active: !removing, addedFromProfile: assignment?.addedFromProfile ?? !assignment
                    };
                    const board = project.demoBoard || project.team;
                    if (!removing && board && !projectMemberIds(project).has(employeeId)) {
                        project.demoBoard = {
                            ...board, ungroupedWorkers: { ...board.ungroupedWorkers, [employeeId]: true }
                        };
                        stage(`projects/${projectId}/board`, project.demoBoard);
                    }
                    window.invalidateDemoProjectBoard(project);
                    stage(`projects/${projectId}/inactiveEmployees/${employeeId}`, removing);
                    stageAssignmentHistory(company, projectId, [employeeId]);
                    if(modal){leave();viewPick.value="employees";syncViewHeading(viewPick.value);}
                    showEmployeeProfile(company, employeeId,
                        t(removing ? "demoProjectMembershipRemoved" : "demoProjectMembershipAdded"), projectId);
                });
                actions.appendChild(toggle);
                output.appendChild(actions);
            }
            output.appendChild(projectRows.length
                ? directoryTable([projectText, t("demoLocationLabel"), t("demoActivitiesLabel"), t("employeeProjectConnection")], projectRows)
                : localizeText(node("p"), "employeeProjectHistoryEmpty"));
            window.ProjectHoursUI?.appendWorkerPrivateSections(output,{companyId:companyPick.value,employeeId,
                month:modal?.month || window.ProjectReportData.currentDay().slice(0,7),language});
            title.tabIndex = -1;
            title.focus();
        }


        function canDelegateTeam(companyId, company, project) {
            const role=window.currentUserRole;
            const session=window.demoCompanySession;
            if (session?.companyId!==companyId || !["voditelj","supervizor","moderator","admin"].includes(role) ||
                !window.isWerkregieProjectActive(project)) return false;
            if (role==="moderator" || role==="admin") return true;
            const team=project.demoBoard || project.team, id=session.employeeId;
            if(!id || company.employeeArchive?.[id]===true || project.assignments?.[id]?.active===false) return false;
            return team ? (role==="voditelj" ? [team.manager,team.secondManager].includes(id) : team.supervisor===id) :
                [...projectMemberIds(project)].filter(key=>company.employees[key]?.accessRoleId===role &&
                    company.employeeArchive?.[key]!==true).slice(0,role==="voditelj"?2:1).includes(id);
        }


        function renderDelegatedTeam(companyId, company, projectId, project, content) {
            const session=window.demoCompanySession;
            const role=window.currentUserRole;
            const uid=window.currentUser?.uid;
            const canManage=id=>{
                const targetRole=company.employees[id]?.accessRoleId;
                return id!==session.employeeId && company.employeeArchive?.[id]!==true &&
                    ["radnik","grupovodja","voditelj","supervizor"].includes(targetRole) &&
                    roleOrder.indexOf(targetRole)>roleOrder.indexOf(role);
            };
            window.renderDemoProjectBoard(company,projectId,content,{},undefined,{
                includeExampleLead:false,
                scoped:{
                    canManage,
                    async save(employeeId,operation,leadId) {
                        if (uid!==window.currentUser?.uid || role!==window.currentUserRole ||
                            !canDelegateTeam(companyId,company,project) || !canManage(employeeId)) {
                            throw new Error("permission-denied");
                        }
                        const value=await window.changeManagedProjectTeam({companyId,projectId,employeeId,operation,leadId});
                        if (uid!==window.currentUser?.uid || role!==window.currentUserRole) return null;
                        project.demoBoard=value.board;
                        project.assignments??={};
                        project.assignments[employeeId]={...project.assignments[employeeId],active:value.active};
                        rememberAssignments(project,[employeeId]);
                        window.invalidateDemoProjectBoard?.(project);
                        return value.board;
                    }
                }
            });
        }

        async function refreshEmployeeArchive(companyId, company) {
            if (!window.firebaseFetch || !window.currentUser?.uid) return;
            const cached = JSON.stringify(company.employeeArchive || {});
            try {
                const response = await window.firebaseFetch(FIREBASE_URL + "/managedCompanies/" +
                    encodeURIComponent(companyId) + "/employeeArchive.json");
                if (!response.ok) return;
                const current = await response.json() || {};
                if (JSON.stringify(company.employeeArchive || {}) !== cached) return;
                company.employeeArchive = current;
                if (JSON.stringify(current) !== cached) {
                    for (const project of Object.values(company.projects || {})) window.invalidateDemoProjectBoard?.(project);
                }
            } catch (error) {
                console.warn("Employee archive refresh failed.", error);
            }
        }

        function showProject(company, projectId, resumeEdit = false) {
            saveView({ detail: "project", entityId: projectId });
            const project = company.projects[projectId];
            const projectActive = window.isWerkregieProjectActive(project);
            const assigned = new Set([...projectMemberIds(project)].filter(id =>
                company.employees[id] && (!projectActive || company.employeeArchive?.[id] !== true)));
            const team = new Set(assigned);
            const savedTeam = project.demoBoard || project.team;
            const coordinatingManager = [savedTeam?.manager,savedTeam?.secondManager].find(id =>
                company.employees[id] && company.employeeArchive?.[id]!==true && project.assignments?.[id]?.active!==false);
            const supervisorOf = id => {
                const employee = company.employees[id];
                let supervisorId = project.assignments?.[id]?.addedFromProfile
                    ? null : employee.foremanEmployeeId || employee.managerEmployeeId;
                if (savedTeam) {
                    if (Object.hasOwn(savedTeam.workers || {}, id)) supervisorId = savedTeam.workers[id] || coordinatingManager;
                    else if (savedTeam.leads?.[id]) supervisorId = coordinatingManager;
                    else if ([savedTeam.manager,savedTeam.secondManager].includes(id)) supervisorId = savedTeam.supervisor;
                    else supervisorId = null;
                }
                const supervisor = company.employees[supervisorId];
                return supervisor && company.employeeArchive?.[supervisorId] !== true && project.assignments?.[supervisorId]?.active !== false
                    && roleOrder.indexOf(supervisor.accessRoleId) < roleOrder.indexOf(employee.accessRoleId)
                    && roleOrder.includes(supervisor.accessRoleId) ? supervisorId : null;
            };

            for (const id of team) {
                const supervisorId = supervisorOf(id);
                if (supervisorId) team.add(supervisorId);
            }

            const byRoleAndName = (a, b) => {
                const first = company.employees[a];
                const second = company.employees[b];
                return roleOrder.indexOf(first.accessRoleId) - roleOrder.indexOf(second.accessRoleId)
                    || first.displayName.localeCompare(second.displayName, language);
            };
            const branches = new Map();
            for (const id of [...team].sort(byRoleAndName)) {
                const parent = supervisorOf(id);
                if (!branches.has(parent)) branches.set(parent, []);
                branches.get(parent).push(id);
            }

            function hierarchy(parent = null) {
                const list = node("ul");
                list.className = "demo-project-tree";
                for (const id of branches.get(parent) || []) {
                    const employee = company.employees[id];
                    const item = node("li");
                    const person = node("div");
                    person.className = "demo-project-person";
                    person.appendChild(node("strong", employee.displayName));
                    const role = window.renderCompanyPersonLabel(node("span"),employee);
                    role.className = "demo-project-role";
                    person.appendChild(role);
                    if (!assigned.has(id)) person.appendChild(node("small", t("demoProjectOversight")));
                    item.appendChild(person);
                    if (branches.has(id)) item.appendChild(hierarchy(id));
                    list.appendChild(item);
                }
                return list;
            }

            const back = node("button", t("demoBackToProjects"));
            back.type = "button";
            back.className = "demo-project-button";
            back.addEventListener("click", () => {
                if (!window.projectBack?.back("managed", 1)) showView();
            });
            const title = node("h3", project.name);
            const address = [
                [project.location?.street, project.location?.houseNumber].filter(Boolean).join(" "),
                [project.location?.postalCode, project.location?.city].filter(Boolean).join(" "),
                project.location?.region
            ].filter(Boolean).join(", ");
            const location = node("p", address);
            const details = node("dl");
            details.className = "demo-employee-details";
            const schedule = project.schedule?.enabled ? project.schedule : null;
            for (const [label, value] of [
                ["managedProjectNumber", project.internalNumber],
                ["managedProjectDescription", project.description],
                ["managedProjectStart", project.plannedStart],
                ["managedProjectEnd", project.plannedEnd],
                ["managedProjectWorkers", project.requiredWorkers],
                ["managedProjectHours", project.weeklyHours],
                ["managedProjectCooperation", Object.keys(project.cooperation || {}).map(mode => t(`managedProjectMode_${mode}`)).join(", ")],
                ["managedScheduleDays", (window.managedScheduleDays?.(schedule) || []).map(day => t("managedScheduleDay" + day)).join(", ")],
                ...["Sat", "Sun"].map(day => {
                    const period = schedule?.weekend?.[day];
                    if (!period) return ["managedScheduleDay" + day, ""];
                    const breaks = (window.managedScheduleExtraBreaks?.(period) || []).map(p => p.start + " – " + p.end);
                    const note = breaks.length ? " (" + t("managedScheduleExtra") + ": " + breaks.join(", ") + ")" : "";
                    return ["managedScheduleDay" + day, period.start + " – " + period.end + note];
                }),
                ["managedScheduleWeekdayHours", schedule?.workStart && schedule?.workEnd ? `${schedule.workStart} – ${schedule.workEnd}` : ""],
                ...["Morning", "Midday", "Afternoon"].map(slot => {
                    const period = schedule?.breaks?.[slot];
                    return [`managedSchedule${slot}`, period ? `${period.start} – ${period.end}${slot === "Midday" && period.paid === true ? " (" + t("managedSchedulePaid") + ")" : ""}` : ""];
                }),
                ...(window.managedScheduleExtraBreaks?.(schedule) || []).map(period =>
                    ["managedScheduleExtra", `${period.start} - ${period.end}`])
            ]) {
                if (value === undefined || value === "") continue;
                const item = node("div");
                item.append(node("dt", t(label)), node("dd", String(value)));
                details.appendChild(item);
            }
            const boardButton = node("button", t("demoBoardOpen"));
            boardButton.type = "button";
            boardButton.className = "demo-project-button";
            const content = node("div");
            content.append(node("h4", t("demoProjectHierarchy")), assigned.size ? hierarchy() : node("p", t("demoProjectEmpty")));
            if (!projectActive) {
                const former = Object.keys(company.employees).filter(id => !team.has(id) &&
                    (knownAssignments(project).has(id) || recordedProjectIds(company, id).has(projectId)))
                    .sort(byRoleAndName);
                if (former.length) {
                    const list = node("ul");
                    for (const id of former) list.append(node("li", company.employees[id].displayName));
                    content.append(localizeText(node("h4"), "projectFormerTeam"), list);
                }
            }
            boardButton.addEventListener("click", async () => {
                await refreshEmployeeArchive(companyId, company);
                if (!results.contains(boardButton)) return;
                window.renderDemoProjectBoard(company, projectId, content, data.accessRoles,
                board => {
                    const before = projectMemberIds(project);
                    project.demoBoard = board;
                    stage(`projects/${projectId}/board`, board);
                    stageAssignmentHistory(company, projectId, [...before, ...projectMemberIds(project)]);
                }, { includeExampleLead: false });
            });
            title.classList.add("project-color-title");
            if (window.isManagedProjectColor(project.backgroundColor) && project.backgroundColor !== "none") {
                title.dataset.projectColor = project.backgroundColor;
            }
            results.replaceChildren(back, title, location);
            if (details.childElementCount) results.appendChild(details);
            const companyId = companyPick.value;
            if (!projectActive) results.append(localizeText(node("p"), "projectArchivedNotice"));
            if (canCreateProjects()) {
                const status = node("p");
                status.setAttribute("role", "status");
                const changeState = localizeText(node("button"), projectActive ? "projectArchive" : "projectRestore");
                changeState.type = "button";
                changeState.className = "demo-project-button";
                changeState.addEventListener("click", async () => {
                    if (saving || [...changes.keys()].some(path => path.startsWith(`companies/${companyId}/projects/${projectId}/`))) {
                        status.textContent = t("projectSaveBeforeArchive");
                        return;
                    }
                    if (!window.confirm(t(projectActive ? "projectArchiveConfirm" : "projectRestoreConfirm"))) return;
                    changeState.disabled = true;
                    status.textContent = "";
                    try {
                        const saved = await window.updateManagedCompanyProject(companyId, projectId, { projectActive: !projectActive });
                        if (saved?.projectActive !== !projectActive) throw new Error("Project status was not saved.");
                        window.applyManagedProjectStatus(project, saved);
                        window.invalidateDemoProjectBoard(project);
                        invalidateAssignedProjectOptions();
                        if (results.contains(changeState)) {
                            refreshProjectOptions(company);
                            showProject(company, projectId);
                        }
                    } catch (error) {
                        console.error(error);
                        status.textContent = t("projectUpdateError");
                    } finally {
                        changeState.disabled = false;
                    }
                });
                results.append(changeState, status);
            }
            const closeEditor = () => showProject(company, projectId);
            let editButton;
            if (projectActive && canCreateProjects()) {
                const edit = localizeText(node("button"), "managedProjectEdit");
                edit.type = "button";
                edit.className = "demo-project-button";
                editButton = edit;
                edit.addEventListener("click", async () => {
                    await refreshEmployeeArchive(companyId, company);
                    if (!results.contains(edit)) return;
                    saveView({ detail: "editProject", entityId: projectId });
                    const key = "arbeitzeit-edit-project:" + JSON.stringify([
                        window.currentUser.uid, window.currentUserRole, companyId, projectId
                    ]);
                    const closeDraft = () => {
                        writeProjectDraft(null, key);
                        closeEditor();
                    };
                    const { form, name } = window.buildManagedProjectForm(company, projectId, data.accessRoles,
                        async ({ team, schedule: editedSchedule, ...details }) => {
                            const teamIds = team ? [...new Set([...projectMemberIds(project),
                                ...projectMemberIds({ ...project, demoBoard: team })])]
                                .filter(id => Object.hasOwn(company.employees, id)) : [];
                            const history = Object.fromEntries(teamIds.map(id => [`assignmentHistory/${id}`, true]));
                            const saved = await window.updateManagedCompanyProject(companyId, projectId, {
                                details, ...(team ? { board: team } : {}), ...(editedSchedule ? { schedule: editedSchedule } : {}), ...history
                            });
                            rememberAssignments(project, teamIds);
                            writeProjectDraft(null, key);
                            window.applyManagedProjectDetails(project, saved.details);
                            if (team) project.demoBoard = saved.board;
                            if (editedSchedule) project.schedule = saved.schedule;
                            if (results.contains(form)) {
                                refreshProjectOptions(company);
                                closeEditor();
                            }
                        }, closeDraft, {
                            existingProject: project,
                            initialDraft: readProjectDraft(key) || {},
                            onDraftChange: ({ values, coordinates, cooperation, backgroundColor }) =>
                                writeProjectDraft({ values, coordinates, cooperation, backgroundColor }, key)
                        });
                    results.replaceChildren(title, form);
                    name.focus();
                });
                results.append(edit);
            }
            if (projectActive && (canCreateProjects() || (window.demoCompanySession?.companyId === companyId &&
                ["voditelj", "supervizor"].includes(window.currentUserRole)))) {
                const editSchedule = localizeText(node("button"), "managedScheduleEdit");
                editSchedule.type = "button";
                editSchedule.className = "demo-project-button";
                editSchedule.addEventListener("click", () => {
                    const form = window.buildManagedScheduleForm(project.schedule, async value => {
                        const saved = await window.updateManagedCompanyProject(companyId, projectId, { schedule: value });
                        project.schedule = saved.schedule;
                        if (results.contains(form)) closeEditor();
                    }, closeEditor);
                    results.replaceChildren(title, form);
                    form.querySelector("input").focus();
                });
                results.append(editSchedule);
            }
            if (projectActive && canEditDemo()) results.appendChild(boardButton);
            else if (canDelegateTeam(companyId, company, project)) {
                const scopedTeam=node("button",t("demoBoardOpen"));
                scopedTeam.type="button"; scopedTeam.className="demo-project-button";
                scopedTeam.addEventListener("click", async () => {
                    await refreshEmployeeArchive(companyId, company);
                    if (results.contains(scopedTeam)) renderDelegatedTeam(companyId,company,projectId,project,content);
                });
                results.appendChild(scopedTeam);
            }
            const calendar = localizeText(node("button"), "projectCalendarOpen");
            calendar.type = "button";
            calendar.className = "demo-project-button";
            calendar.addEventListener("click", () => {
                window.renderProjectCalendar(results, project,
                    [...assigned].map(id => ({ id, name: company.employees[id].displayName })),
                    () => showProject(company, projectId));
            });
            results.appendChild(calendar);
            const hasManager = [savedTeam?.manager, savedTeam?.secondManager].some(id =>
                id && company.employees[id] && company.employeeArchive?.[id] !== true &&
                project.assignments?.[id]?.active !== false);
            const diaryAvailable = canCreateProjects() || (canDelegateTeam(companyId, company, project) &&
                (window.currentUserRole !== "supervizor" || !hasManager));
            if (window.Bautagebuch && diaryAvailable) {
                const diary = node("button", "Bautagebuch");
                diary.type = "button";
                diary.className = "demo-project-button";
                diary.addEventListener("click", () => window.Bautagebuch.open({companyId, projectId, project}));
                results.appendChild(diary);
            }
            if (window.ProjectHoursUI) results.append(window.ProjectHoursUI.reportControls({companyId,company,projectId,project,
                renderEmployeeProfile:(employeeId,target,close,month)=>showEmployeeProfile(company,employeeId,undefined,projectId,{target,close,month})}));
            results.appendChild(content);
            title.tabIndex = -1;
            title.focus();
            if (resumeEdit) editButton?.click();
        }

        function canCreateProjects() {
            return (managedDirectory || window.demoCompanySession?.companyId) &&
                ["programer", "direktor", "moderator"].includes(window.currentUserRole);
        }

        function createProjectForm(companyId) {
            saveView({ detail: "newProject", entityId: "" });
            const company = data.companies[companyId];
            const draftKey = projectDraftKey();
            const stored = readProjectDraft(draftKey);
            const previous = stored?.companyId === companyId && /^projekt_[a-f0-9-]{36}$/.test(stored.projectId)
                ? stored : null;
            const projectId = previous?.projectId || `projekt_${crypto.randomUUID()}`;
            const clearDraft = () => {
                if (readProjectDraft(draftKey)?.projectId === projectId) writeProjectDraft(null, draftKey);
            };
            const { form, name } = window.buildManagedProjectForm(company, projectId, data.accessRoles, async project => {
                company.projects[projectId] = await window.createManagedCompanyProject(companyId, projectId, project);
                clearDraft();
                if (companyPick.value === companyId) refreshProjectOptions(company);
                if (results.contains(form)) showProject(company, projectId);
            }, () => {
                clearDraft();
                showView();
            }, {
                initialDraft: previous?.fields,
                onDraftChange: fields => writeProjectDraft({ companyId, projectId, fields }, draftKey)
            });
            const title = node("h3");
            title.append(localizeText(node("span"), "managedProjectCreate"), document.createTextNode(` · ${company.name}`));
            title.className = "managed-project-title";
            results.replaceChildren(title, form);
            name.focus();
        }

        let archiveExpanded = false;
        let archivedEmployeesCompany = "";
        let showArchivedEmployees = false;
        function showView() {
            syncViewHeading(viewPick.value);
            saveView({ detail: "", entityId: "" });
            const company = data.companies[companyPick.value];
            const showsHours = viewPick.value === "hours";
            projectPick.parentElement.hidden = !showsHours;
            employeePick.parentElement.hidden = !showsHours;
            monthLabel.hidden = yearLabel.hidden = !showsHours;

            if (viewPick.value === "roles") {
                window.renderDemoCompanyRoles(company, results, canEditDemo() ? window.currentUserRole : null, (employeeId, role) => {
                    company.employees[employeeId].accessRoleId = role;
                    stage(`employees/${employeeId}/accessRoleId`, role);
                });
                return;
            }

            if (viewPick.value === "employees") {
                if (archivedEmployeesCompany !== companyPick.value) {
                    archivedEmployeesCompany = companyPick.value;
                    showArchivedEmployees = false;
                }
                const toolbar = node("div");
                toolbar.className = "employee-directory-toolbar";
                const archiveLabel = node("label");
                archiveLabel.className = "employee-directory-archive-filter";
                const includeArchived = node("input");
                includeArchived.type = "checkbox";
                includeArchived.id = "showArchivedEmployees";
                includeArchived.checked = showArchivedEmployees;
                archiveLabel.append(includeArchived, document.createTextNode(" "),
                    localizeText(node("span"), "employeeShowArchived"));
                includeArchived.addEventListener("change", () => {
                    showArchivedEmployees = includeArchived.checked;
                    showView();
                    results.querySelector("#showArchivedEmployees")?.focus();
                });
                const rows = Object.entries(company.employees)
                    .filter(([id]) => showArchivedEmployees || company.employeeArchive?.[id] !== true)
                    .sort(([idA, a], [idB, b]) => {
                        const rankA = roleOrder.indexOf(a.accessRoleId);
                        const rankB = roleOrder.indexOf(b.accessRoleId);
                        return (rankA < 0 ? roleOrder.length : rankA) - (rankB < 0 ? roleOrder.length : rankB)
                            || a.displayName.localeCompare(b.displayName, language, { sensitivity: "base" })
                            || idA.localeCompare(idB);
                    }).map(([id, employee]) => {
                    const projects = Object.values(company.projects)
                        .filter(project => projectMemberIds(project).has(id));
                    const supervisorId = employee.foremanEmployeeId || employee.managerEmployeeId;
                    const button = node("button", employee.displayName);
                    if (company.employeeArchive?.[id] === true) button.append(document.createTextNode(` · ${t("employeeArchived")}`));
                    button.type = "button";
                    button.className = "demo-project-button";
                    button.addEventListener("click", () => showEmployeeProfile(company, id));
                    const access = window.renderCompanyPersonLabel(node("span"),employee);
                    access.className = "employee-access-badge";
                    return [
                        button,
                        access,
                        company.employees[supervisorId]?.displayName || "—",
                        String(projects.length)
                    ];
                });
                toolbar.append(archiveLabel);
                results.replaceChildren(toolbar, rows.length
                    ? directoryTable([employeeText, t("workerOccupationDisplay"), t("demoSupervisorLabel"), t("demoProjectCount")], rows, true)
                    : localizeText(node("p"), showArchivedEmployees ? "employeeDirectoryEmpty" : "employeeDirectoryNoActive"));
                if (window.canCreateCompanyEmployee?.(companyPick.value) && (managedDirectory || window.demoCompanySession?.companyId)) {
                    const add = localizeText(node("button"), "employeeCreate");
                    add.type = "button";
                    add.className = "demo-project-button managed-project-new";
                    add.addEventListener("click", () => editEmployeeProfile(company));
                    toolbar.prepend(add);
                }
                return;
            }

            if (viewPick.value === "projects") {
                const projects = Object.entries(company.projects);
                function projectTable(entries) {
                    const rows = entries.map(([id, project]) => {
                        const button = node("button", project.name);
                        button.type = "button";
                        button.className = "demo-project-button";
                        button.addEventListener("click", () => {
                            openManagedProjectRoute();
                            window.projectBack?.detail("managed", () => showProject(company, id), () => window.openDemoWorktime("projects", { projectHistory: true }));
                            showProject(company, id);
                        });
                        return [
                            button,
                            [project.location?.city, project.location?.region].filter(Boolean).join(" · "),
                            String(projectMemberIds(project).size)
                        ];
                    });
                    const table = directoryTable([projectText, t("demoLocationLabel"), t("demoAssignedCount")], rows, true);
                    entries.forEach(([, project], index) => {
                        if (window.isManagedProjectColor(project.backgroundColor) && project.backgroundColor !== "none") {
                            table.tBodies[0].rows[index].dataset.projectColor = project.backgroundColor;
                        }
                    });
                    return table;
                }
                const live = projects.filter(([, project]) => window.isWerkregieProjectActive(project));
                const archived = projects.filter(([, project]) => !window.isWerkregieProjectActive(project));
                results.replaceChildren(live.length ? projectTable(live) : localizeText(node("p"), "projectNoActive"));
                const archive = node("details");
                archive.open = archiveExpanded;
                archive.addEventListener("toggle", () => { archiveExpanded = archive.open; });
                const caption = node("summary");
                caption.append(localizeText(node("span"), "projectArchiveList"), document.createTextNode(" (" + archived.length + ")"));
                archive.append(caption, archived.length ? projectTable(archived) : localizeText(node("p"), "projectArchiveEmpty"));
                results.append(archive);
                if (canCreateProjects()) {
                    const add = node("button", t("managedProjectCreate"));
                    add.type = "button";
                    add.className = "demo-project-button managed-project-new";
                    add.addEventListener("click", async () => {
                        const id = companyPick.value;
                        await refreshEmployeeArchive(id, company);
                        if (results.contains(add) && companyPick.value === id) createProjectForm(id);
                    });
                    results.prepend(add);
                }
                return;
            }

            showEmployee();
        }

        const employeeLabel = (company, id, employee) => company.employeeArchive?.[id] === true
            ? `${employee.displayName} · ${t("employeeArchived")}` : employee.displayName;
        const sortedEmployees = company => Object.entries(company.employees || {}).sort(([idA, a], [idB, b]) =>
            a.displayName.localeCompare(b.displayName, language) || idA.localeCompare(idB));

        function showEmployee() {
            saveView({ projectId: projectPick.value, month: getMonth() });
            const company = data.companies[companyPick.value];
            const monthValue = getMonth();
            const projectId = projectPick.value;
            const assigned = projectId && company.projects[projectId] ? knownAssignments(company.projects[projectId]) : new Set();
            const daysFor = id => Object.entries(company.worktime?.[id]?.[monthValue] || {})
                .sort(([a], [b]) => a.localeCompare(b));
            const summarize = (day = {}) => summarizeDay(recordedEvents(day).sort((a, b) => a.timestamp - b.timestamp), projectId);
            // Archived workers are listed only when they have hours in the shown month.
            const hasHours = id => daysFor(id).some(([, records]) => summarize(records).intervals.length);
            const roster = sortedEmployees(company).filter(([id]) => !projectId ||
                assigned.has(id) || recordedProjectIds(company, id).has(projectId))
                .filter(([id]) => company.employeeArchive?.[id] !== true || hasHours(id));
            const selectedEmployee = employeePick.value;
            setOptions(employeePick, [["", allEmployees], ...roster.map(([id, employee]) => [id, employeeLabel(company, id, employee)])]);
            if (roster.some(([id]) => id === selectedEmployee)) employeePick.value = selectedEmployee;
            const totalTypes = ["work", "pause", "travel"];
            const totals = { work: 0, pause: 0, travel: 0 };
            const table = node("table");
            const heading = table.createTHead().insertRow();
            [employeePick.value ? dateText : employeeText, work, pause, travel]
                .forEach(text => heading.appendChild(node("th", text)));
            const body = table.createTBody();

            if (!employeePick.value) {
                for (const [id, person] of roster) {
                    const subtotal = { work: 0, pause: 0, travel: 0 };
                    for (const [, records] of daysFor(id)) {
                        const day = summarize(records);
                        for (const kind of totalTypes) subtotal[kind] += day.totals[kind];
                    }
                    const row = body.insertRow();
                    const open = node("button", employeeLabel(company, id, person));
                    open.type = "button";
                    open.className = "demo-project-button";
                    open.addEventListener("click", () => { employeePick.value = id; showEmployee(); });
                    row.insertCell().appendChild(open);
                    window.bindRowOpen(row, open);
                    for (const kind of totalTypes) {
                        totals[kind] += subtotal[kind];
                        row.insertCell().textContent = hours(subtotal[kind]);
                    }
                }
            } else for (const [date, records] of daysFor(employeePick.value)) {
                const day = summarize(records);
                if (!day.intervals.length) continue;
                const row = body.insertRow();
                const details = node("details");
                const summary = node("summary", date);
                details.appendChild(summary);
                const list = node("ul");
                for (const interval of day.intervals) {
                    const destination = company.projects[interval.projectId]?.location?.city || company.projects[interval.projectId]?.name || "—";
                    const route = interval.from ? `${company.projects[interval.from]?.location?.city || interval.from} → ${destination}` : destination;
                    list.appendChild(node("li", `${interval.start}–${interval.end} · ${timeNames[interval.kind]} · ${route}`));
                }
                details.appendChild(list);
                row.insertCell().appendChild(details);
                window.bindRowOpen(row, summary);
                for (const kind of Object.keys(totals)) {
                    totals[kind] += day.totals[kind];
                    row.insertCell().textContent = hours(day.totals[kind]);
                }
            }

            const footer = table.createTFoot().insertRow();
            const monthDate = new Date(monthValue + "-01T00:00:00Z");
            const monthLabel = Number.isFinite(monthDate.getTime()) ? new Intl.DateTimeFormat(language, {
                month: "long", year: "numeric", timeZone: "UTC"
            }).format(monthDate) : monthValue;
            footer.appendChild(node("th", monthLabel));
            Object.values(totals).forEach(total => footer.insertCell().textContent = hours(total));
            if (projectId && !roster.length) results.replaceChildren(localizeText(node("p"), "projectReportNoEmployees"));
            else results.replaceChildren(table);
        }

        function refreshProjectOptions(company) {
            setOptions(projectPick, [["", all], ...Object.entries(company.projects).map(([id, project]) =>
                [id, window.isWerkregieProjectActive(project) ? project.name : project.name + " · " + t("projectArchivedLabel")])]);
        }

        function selectCompany(remembered = {}) {
            const company = data.companies[companyPick.value];
            refreshProjectOptions(company);
            setOptions(employeePick, [["", allEmployees], ...sortedEmployees(company)
                .map(([id, employee]) => [id, employeeLabel(company, id, employee)])]);
            setMonth(/^\d{4}-\d{2}$/.test(remembered.month || "") && remembered.companyId === companyPick.value
                ? remembered.month : data.sampleMonth, company);
            if (viewPick.value === "hours" && remembered.companyId === companyPick.value) {
                if ([...projectPick.options].some(option => option.value === remembered.projectId)) projectPick.value = remembered.projectId;
                if ([...employeePick.options].some(option => option.value === remembered.employeeId)) employeePick.value = remembered.employeeId;
            }
            showView();
        }

        setOptions(companyPick, Object.entries(data.companies)
            .filter(([id]) => !fixedCompanyId || id === fixedCompanyId)
            .map(([id, company]) => [id, company.name]));
        companyPick.addEventListener("change", selectCompany);
        projectPick.addEventListener("change", showEmployee);
        employeePick.addEventListener("change", showEmployee);
        monthPick.addEventListener("change", showEmployee);
        yearPick.addEventListener("change", showEmployee);
        viewPick.addEventListener("change", showView);
        const remembered = options.languageSelection || preference(initialView);
        const projectDraft = readProjectDraft();
        const hasCompany = id => [...companyPick.options].some(option => option.value === id);
        if (hasCompany(remembered.companyId)) companyPick.value = remembered.companyId;
        if (options.resumeLegacyDraft && canCreateProjects() && hasCompany(projectDraft?.companyId)) {
            companyPick.value = projectDraft.companyId;
        }
        selectCompany(remembered);
        const company = data.companies[companyPick.value];
        if (options.restore) {
            if (initialView === "projects" && (remembered.detail === "newProject" || options.resumeLegacyDraft) &&
                projectDraft?.companyId === companyPick.value && canCreateProjects()) {
                createProjectForm(companyPick.value);
            } else if (remembered.companyId === companyPick.value && initialView === "projects" &&
                ["project", "editProject"].includes(remembered.detail) && Object.hasOwn(company.projects, remembered.entityId)) {
                window.projectBack?.detail("managed", () => showProject(company, remembered.entityId), () => window.openDemoWorktime("projects", { projectHistory: true }));
                showProject(company, remembered.entityId, remembered.detail === "editProject");
            } else if (remembered.companyId === companyPick.value && initialView === "employees" &&
                remembered.detail === "employee" && Object.hasOwn(company.employees, remembered.entityId)) {
                showEmployeeProfile(company, remembered.entityId);
            }
        }
        return {
            show(view) {
                const saved = preference(view);
                viewPick.value = view;
                if (hasCompany(saved.companyId)) companyPick.value = saved.companyId;
                selectCompany(saved);
            },
            languageSelection() {
                if (viewPick.value !== "hours") return null;
                return { companyId: companyPick.value, projectId: projectPick.value, employeeId: employeePick.value, month: getMonth() };
            }
        };
    }

    function applyDemoEdits(data) {
        for (const [companyId, edits] of Object.entries(data.edits?.companies || {})) {
            const company = data.companies[companyId];
            if (!company) continue;
            for (const [id, edit] of Object.entries(edits.employees || {})) {
                const employee = company.employees[id];
                if (!employee) continue;
                if (edit.profile) {
                    const { warehouse } = edit.profile;
                    if (typeof edit.profile.googleLogin === "boolean") employee.googleLogin = edit.profile.googleLogin;
                    for (const key of ["firstName", "lastName", "displayName", "birthDate", "email", "gender", "position"]) {
                        if (typeof edit.profile[key] === "string") employee[key] = edit.profile[key];
                    }
                    if (warehouse === "allow" || warehouse === "deny") {
                        employee.accessOverrides ??= {};
                        employee.accessOverrides.warehouse = warehouse === "allow";
                    } else if (warehouse === "default" && employee.accessOverrides) {
                        delete employee.accessOverrides.warehouse;
                    }
                }
                if (roleOrder.includes(edit.accessRoleId) && edit.accessRoleId !== "admin") {
                    employee.accessRoleId = edit.accessRoleId;
                }
            }
            for (const [id, edit] of Object.entries(edits.projects || {})) {
                const project = company.projects[id];
                if (!project) continue;
                if (edit.details) window.applyManagedProjectDetails?.(project, edit.details);
                window.applyManagedProjectStatus(project, edit);
                if (edit.schedule) project.schedule = edit.schedule;
                rememberAssignments(project, projectMemberIds(project));
                rememberAssignments(project, Object.keys(edit.assignmentHistory || {}).filter(id => edit.assignmentHistory[id] === true));
                if (edit.board) project.demoBoard = edit.board;
                for (const [employeeId, inactive] of Object.entries(edit.inactiveEmployees || {})) {
                    if (typeof inactive === "boolean") rememberAssignments(project, [employeeId]);
                    project.assignments ??= {};
                    const assignment = project.assignments[employeeId];
                    project.assignments[employeeId] = {
                        ...assignment, active: inactive === false, addedFromProfile: !assignment
                    };
                }
            }
        }
    }

    function openManagedProjectRoute() {
        window.projectBack?.open("managed", () => window.openDemoWorktime("projects", { projectHistory: true }), () => {
            const module = document.getElementById("demoModule");
            if (module.dataset.view !== "projects" || module.style.display !== "flex") return;
            ++demoRequest;
            module.style.display = "none";
            document.documentElement.classList.add("mobile-project-daily");
        });
    }

    window.openDemoWorktime = async function (initialView = "hours", options = {}) {
        if (!canOpenDemo()) return;
        if (initialView === "projects" && !options.projectHistory) {
            if (!options.restore && window.projectBack?.back("managed", 1)) return;
            openManagedProjectRoute();
        }
        const request = ++demoRequest;
        const module = document.getElementById("demoModule");
        const content = document.getElementById("demoWorktimeContent");
        if (options.projectHistory && module.parentElement?.id === "webWorkspace") {
            for (const panel of module.parentElement.children) if (panel !== module) panel.style.display = "none";
        }
        module.hidden = false;
        syncViewHeading(initialView);
        if (module.parentElement?.id === "webWorkspace" || !window.demoCompanySession) module.style.display = "flex";
        window.webWorkspaceState?.remember(initialView);
        const uid = window.currentUser?.uid;
        if (activeDemoView && activeDemoView.uid === uid) {
            if (activeDemoView.language === window.currentLanguage) {
                activeDemoView.controls.show(initialView);
            } else {
                const { data, managedDirectory, changes } = activeDemoView;
                activeDemoView.language = window.currentLanguage;
                activeDemoView.controls = render(data, content, initialView, managedDirectory, changes, options);
            }
            return;
        }
        content.textContent = t("demoDataLoading");

        try {
            const session = window.demoCompanySession;
            const data = session ? await session.load() : await window.loadManagedCompanyDirectory?.();
            if (data?.schemaVersion !== 2) throw new Error("Company data is unavailable.");
            applyDemoEdits(data);
            if (request !== demoRequest || window.currentUser?.uid !== uid || !canOpenDemo()) return;
            const managedDirectory = !session;
            const changes = new Map();
            const controls = render(data, content, initialView, managedDirectory, changes, options);
            activeDemoView = { uid, language: window.currentLanguage, data, managedDirectory, changes, controls };
        } catch (error) {
            if (request !== demoRequest || window.currentUser?.uid !== uid || !canOpenDemo()) return;
            content.textContent = t("demoDataUnavailable");
            console.error("Load company data:", error);
        }
    };

    window.refreshDemoWorktimeLanguage = function () {
        const view = activeDemoView;
        const module = document.getElementById("demoModule");
        if (!view || view.uid !== window.currentUser?.uid || view.language === window.currentLanguage ||
            !module || module.hidden || module.style.display === "none" || !canOpenDemo()) return;
        const selection = view.controls.languageSelection();
        if (!selection) return; // Do not replace project or employee editors with unsaved fields.
        view.controls = render(view.data, document.getElementById("demoWorktimeContent"), "hours",
            view.managedDirectory, view.changes, { languageSelection: selection });
        view.language = window.currentLanguage;
    };

    window.updateCachedCompanyAccessPolicy = function (companyId, role, capability, allowed) {
        const company = activeDemoView?.data.companies[companyId];
        if (!company) return;
        company.accessPolicy ??= {};
        company.accessPolicy[role] ??= {};
        company.accessPolicy[role][capability] = allowed;
    };

    window.clearDemoWorktime = function () {
        demoRequest++;
        activeDemoView = null;
        const footer = document.getElementById("companySaveActions");
        if (footer) {
            footer.hidden = true;
            footer.replaceChildren();
        }
        document.getElementById("demoWorktimeContent").replaceChildren();
    };
})();
