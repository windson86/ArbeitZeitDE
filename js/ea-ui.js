// EA UI / company-scoped user management
// Base branch: ea

(function () {
    "use strict";

    const EA_REPO = "windson86/ArbeitZeitDE";
    const EA_BRANCH = "ea";

    let activeUserCompany = null;
    let fitScheduled = false;

    function uiText(key, fallback = "") {
        if (typeof window.t === "function") {
            const value = window.t(key);
            return value === key ? (fallback || key) : value;
        }
        return fallback || key;
    }

    function normalizeCompanyKey(value) {
        if (typeof window.companyKeyFromName === "function") {
            return window.companyKeyFromName(value);
        }

        return String(value || "")
            .trim()
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "_")
            .replace(/^_+|_+$/g, "");
    }

    async function fetchJson(url) {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        return await response.json();
    }

        async function saveUserGpsPreference(uid, useGps) {
    if (!uid) return;

    const mobile = window.mobileCompanySession;
    const path = mobile ? `${mobile.companyPath}/mobilePreferences/${encodeURIComponent(mobile.employeeId)}`
        : `users/${encodeURIComponent(uid)}`;
    const response = await fetch(`${FIREBASE_URL}/${path}.json`, {
        method: "PATCH",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            useGps: useGps
        })
    });

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }
}
window.saveUserGpsPreference = saveUserGpsPreference;


    async function getCompanies() {
        return await fetchJson(`${FIREBASE_URL}/companies.json`) || {};
    }

    function resolveCompany(companies, companyValue) {
        if (!companyValue) return null;

        if (companies[companyValue]) {
            const data = companies[companyValue];
            return {
                key: companyValue,
                name: data?.name || data?.value || companyValue,
                data
            };
        }

        const normalized = normalizeCompanyKey(companyValue);

        const match = Object.entries(companies).find(([key, company]) =>
            key === normalized ||
            company?.name === companyValue ||
            company?.value === companyValue ||
            normalizeCompanyKey(company?.name) === normalized ||
            normalizeCompanyKey(company?.value) === normalized
        );

        if (!match) return null;

        return {
            key: match[0],
            name: match[1]?.name || match[1]?.value || match[0],
            data: match[1]
        };
    }

    function userBelongsToCompany(user, company) {
        const value = user?.company;
        if (!value || !company) return false;

        const candidates = [
            company.key,
            company.name,
            company.data?.name,
            company.data?.value
        ].filter(Boolean);

        if (candidates.includes(value)) return true;

        return normalizeCompanyKey(value) === normalizeCompanyKey(company.key) ||
               normalizeCompanyKey(value) === normalizeCompanyKey(company.name);
    }

    function getUserModalParts() {
        const modal = document.getElementById("userManagementModal");
        return {
            modal,
            content: modal?.querySelector(".user-modal-content"),
            title: modal?.querySelector("h2"),
            list: document.getElementById("userList"),
            addButton: document.getElementById("addUserButton"),
            closeButton: document.getElementById("closeUserManagementButton")
        };
    }

    function removeUserBackButton() {
        document.getElementById("userBackToCompaniesButton")?.remove();
    }

    function createUserBackButton() {
        const { closeButton } = getUserModalParts();
        if (!closeButton || window.currentUserRole !== "programer") return;

        removeUserBackButton();

        const back = document.createElement("button");
        back.type = "button";
        back.id = "userBackToCompaniesButton";
        back.className = "company-user-back";
        back.textContent = uiText("backToCompaniesButton", "BACK TO COMPANIES");
        back.onclick = loadUserCompanies;

        closeButton.parentNode.insertBefore(back, closeButton);
    }

    async function getLoggedInUserRecord() {
        if (!window.currentUser?.uid) return null;
        return await fetchJson(`${FIREBASE_URL}/users/${window.currentUser.uid}.json`);
    }

    async function loadUserCompanies() {
        if (window.currentUserRole !== "programer") return;

        const { title, list, addButton } = getUserModalParts();
        if (!title || !list || !addButton) return;

        activeUserCompany = null;
        removeUserBackButton();

        title.textContent = uiText("companiesTitle", "COMPANIES");
        list.textContent = uiText("companiesLoading", "Loading companies...");
        addButton.style.display = "none";

        try {
            const companies = await getCompanies();
            const entries = Object.entries(companies);

            list.innerHTML = "";

            if (!entries.length) {
                list.textContent = uiText("companiesEmpty", "No companies available.");
                return;
            }

            entries.forEach(([key, data]) => {
                const company = {
                    key,
                    name: data?.name || data?.value || key,
                    data
                };

                const row = document.createElement("div");
                row.className = "company-user-row";

                const button = document.createElement("button");
                button.type = "button";
                button.className = "company-user-main";
                button.textContent = company.name;
                button.onclick = () => openCompanyUsers(company, true);

                row.appendChild(button);
                window.bindRowOpen(row, button);
                list.appendChild(row);
            });
        } catch (error) {
            console.error("User companies load error:", error);
            list.textContent = uiText("companyLoadError", "Companies could not be loaded.");
        }
    }

    function renderUserRow(uid, user) {
        const { list } = getUserModalParts();
        if (!list) return;

        const row = document.createElement("div");
        row.className = "user-list-row";

        const name = document.createElement("div");
        name.className = "user-list-name";
        name.textContent = user?.displayName ||
            [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
            user?.email ||
            uid;

        const actions = document.createElement("div");
        actions.className = "company-user-actions";

        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.className = "user-edit-button";
        editButton.textContent = uiText("editUserButton", "EDIT");
        editButton.onclick = () => window.openUserEdit(uid, user);

        actions.appendChild(editButton);

        // Keep the delete slot aligned with the existing design. We only show
        // the delete action when an actual delete implementation exists.
        const deleteSlot = document.createElement("div");
        deleteSlot.className = "company-user-delete-slot";

        if (
            window.currentUserRole === "programer" &&
            user?.createdManually === true &&
            typeof window.deleteManualUser === "function"
        ) {
            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.className = "user-delete-button";
            deleteButton.textContent = "×";
            deleteButton.onclick = () => window.deleteManualUser(uid, user);
            deleteSlot.appendChild(deleteButton);
        }

        actions.appendChild(deleteSlot);
        row.append(name, actions);
        window.bindRowOpen(row, editButton);
        list.appendChild(row);
    }

    async function openCompanyUsers(company, showBackButton) {
        const { title, list, addButton } = getUserModalParts();
        if (!title || !list || !addButton || !company) return;

        activeUserCompany = company;
        removeUserBackButton();

        title.textContent = `${company.name} · ${uiText("usersTitle", "USERS")}`;
        list.textContent = uiText("usersLoading", "Loading users...");

        addButton.style.display = "block";
        addButton.onclick = window.openNewUser;

        try {
            const users = await fetchJson(`${FIREBASE_URL}/users.json`) || {};
            const filtered = Object.entries(users)
                .filter(([, user]) => userBelongsToCompany(user, company))
                .sort((a, b) => {
                    const nameA = a[1]?.displayName || a[1]?.email || "";
                    const nameB = b[1]?.displayName || b[1]?.email || "";
                    return nameA.localeCompare(nameB, undefined, { sensitivity: "base" });
                });

            list.innerHTML = "";

            if (!filtered.length) {
                list.textContent = uiText("usersEmpty", "No users in this company.");
            } else {
                filtered.forEach(([uid, user]) => renderUserRow(uid, user));
            }

            if (showBackButton && window.currentUserRole === "programer") {
                createUserBackButton();
            }
        } catch (error) {
            console.error("Users load error:", error);
            list.textContent = uiText("userLoadError", "Users could not be loaded.");
        }

        scheduleFitApp();
    }

    window.openUserManagement = async function () {
        const { modal } = getUserModalParts();
        if (!modal) return;

        if (!["programer", "editor"].includes(window.currentUserRole)) {
            alert(uiText("userAccessDenied", "Access denied."));
            return;
        }

        modal.style.display = "flex";

        if (window.currentUserRole === "programer") {
            await loadUserCompanies();
            return;
        }

        try {
            const userRecord = await getLoggedInUserRecord();
            const companyValue = userRecord?.company;

            if (!companyValue) {
                getUserModalParts().list.textContent = uiText(
                    "userCompanyMissing",
                    "No company is assigned to this user."
                );
                getUserModalParts().addButton.style.display = "none";
                return;
            }

            const companies = await getCompanies();
            const company = resolveCompany(companies, companyValue);

            if (!company) {
                getUserModalParts().list.textContent = uiText(
                    "userCompanyNotFound",
                    "Assigned company was not found."
                );
                getUserModalParts().addButton.style.display = "none";
                return;
            }

            await openCompanyUsers(company, false);
        } catch (error) {
            console.error("User management open error:", error);
            getUserModalParts().list.textContent = uiText("userLoadError", "Users could not be loaded.");
        }
    };

    async function getCompanyPositions(company) {
        if (!company?.key) return {};
        return await fetchJson(`${FIREBASE_URL}/companies/${company.key}/positions.json`) || {};
    }

    function appendFieldRow(fields, labelText, input) {
        const row = document.createElement("div");
        row.className = "user-edit-row";

        const label = document.createElement("label");
        label.textContent = labelText;

        row.append(label, input);
        fields.appendChild(row);
    }

    async function buildPositionSelect(value, required = false) {
        const select = document.createElement("select");
        select.dataset.key = "position";
        select.required = required;

        if (required) {
            const empty = document.createElement("option");
            empty.value = "";
            empty.textContent = uiText("choosePosition", "Choose position");
            select.appendChild(empty);
        }

        const positions = await getCompanyPositions(activeUserCompany);

        Object.entries(positions).forEach(([positionKey, positionData]) => {
            const positionValue = typeof positionData === "object"
                ? positionData?.value
                : positionData;

            if (!positionValue) return;

            const option = document.createElement("option");
            option.value = positionValue;
            option.textContent = positionValue;

            if (String(positionValue) === String(value || "")) {
                option.selected = true;
            }

            option.dataset.positionKey = positionKey;
            select.appendChild(option);
        });

        return select;
    }

    async function buildRoleSelect(value) {
        const select = document.createElement("select");
        select.dataset.key = "role";

        const roles = await fetchJson(`${FIREBASE_URL}/roles/roles.json`) || {};

        Object.keys(roles).forEach(roleName => {
            const option = document.createElement("option");
            option.value = roleName;
            option.textContent = roleName;
            option.selected = roleName === value;
            select.appendChild(option);
        });

        if (window.currentUserRole === "editor") {
            select.disabled = true;
        }

        return select;
    }

   
            window.openUserEdit = async function (uid, user) {
    window.userEditMode = "edit";

    const modalTitle = document.querySelector("#userEditModal h2");
    if (modalTitle) {
        modalTitle.textContent = uiText("editUserTitle", "EDIT USER");
    }

    window.editingUserId = uid;
    window.editingUser = user;

    if (!activeUserCompany) {
        try {
            const companies = await getCompanies();
            activeUserCompany = resolveCompany(companies, user?.company);
        } catch (error) {
            console.error(error);
        }
    }

    if (!activeUserCompany) {
        alert(uiText("userCompanyNotFound", "Assigned company was not found."));
        return;
    }

    const fields = document.getElementById("userEditFields");
    fields.innerHTML = "";

    const addParameterButton = document.getElementById("addUserParameterButton");
    if (addParameterButton) {
        addParameterButton.style.display = "block";
    }

    const hiddenProjectFields = [
        "activeProject",
        "activeProjectName",
        "activeProjectCompanyKey",
        "projectPosition",
        "projectPositionName"
    ];

    try {

        for (const [key, rawValue] of Object.entries(user || {})) {

            if (
                key === "uid" ||
                hiddenProjectFields.includes(key) ||
                rawValue === null ||
                rawValue === undefined
            ) {
                continue;
            }

            let input;

            if (key === "position") {

                input = await buildPositionSelect(rawValue, false);

            } else if (key === "role") {

                input = await buildRoleSelect(rawValue);

            } else {

                input = document.createElement("input");
                input.type = "text";

                input.value =
                    typeof rawValue === "object"
                        ? JSON.stringify(rawValue)
                        : String(rawValue);

                input.dataset.key = key;
                input.dataset.originalType = typeof rawValue;

                if (
                    key === "company" ||
                    key === "createdManually"
                ) {
                    input.readOnly = true;
                }
            }

            appendFieldRow(fields, `${key}:`, input);
        }

        const companyInput =
            fields.querySelector('[data-key="company"]');

        if (companyInput) {
            companyInput.value = activeUserCompany.key;
        }

        /*
         * PROJECTS editor dolazi iz users.js.
         *
         * Čita:
         * companies/{company}/projects
         *
         * i za svaki projekt provjerava:
         * assignments/{uid}
         */
        if (typeof loadUserProjectEditor === "function") {
            await loadUserProjectEditor(
                uid,
                user,
                fields
            );
        }

        document.getElementById("userEditModal").style.display = "flex";

        scheduleFitApp();

    } catch (error) {

        console.error(
            "Open user edit error:",
            error
        );

        alert(
            uiText(
                "userLoadError",
                "User data could not be loaded."
            )
        );
    }
};


    window.openNewUser = async function () {
        if (!activeUserCompany) {
            alert(uiText("userCompanyNotFound", "Select a company first."));
            return;
        }

        window.userEditMode = "new";
        window.editingUserId = null;
        window.editingUser = null;

        const modalTitle = document.querySelector("#userEditModal h2");
        if (modalTitle) modalTitle.textContent = uiText("newUserTitle", "NEW USER");

        const fields = document.getElementById("userEditFields");
        fields.innerHTML = "";
        const addParameterButton = document.getElementById("addUserParameterButton");
        if (addParameterButton) addParameterButton.style.display = "none";

        try {
            const firstName = document.createElement("input");
            firstName.type = "text";
            firstName.dataset.key = "firstName";
            firstName.required = true;
            appendFieldRow(fields, `${uiText("firstNameLabel", "First name")} *`, firstName);

            const lastName = document.createElement("input");
            lastName.type = "text";
            lastName.dataset.key = "lastName";
            lastName.required = true;
            appendFieldRow(fields, `${uiText("lastNameLabel", "Last name")} *`, lastName);

            const email = document.createElement("input");
            email.type = "email";
            email.dataset.key = "email";
            email.required = true;
            appendFieldRow(fields, `${uiText("emailLabel", "E-mail")} *`, email);

            const password = document.createElement("input");
            password.type = "password";
            password.dataset.key = "password";
            password.required = true;
            password.minLength = 8;
            appendFieldRow(fields, `${uiText("passwordLabel", "Password")} *`, password);

            const position = await buildPositionSelect("", true);
            appendFieldRow(fields, `${uiText("positionLabel", "Position")} *`, position);

            document.getElementById("userEditModal").style.display = "flex";
            scheduleFitApp();
        } catch (error) {
            console.error("Open new user error:", error);
            alert(uiText("positionLoadError", "Positions could not be loaded."));
        }
    };

    window.saveNewUser = async function () {
        if (!activeUserCompany) {
            alert(uiText("userCompanyNotFound", "Select a company first."));
            return;
        }

        const fields = document.getElementById("userEditFields");
        const inputs = fields.querySelectorAll("input, select");
        const data = {};

        inputs.forEach(input => {
            if (!input.dataset.key) return;
            data[input.dataset.key] = input.value.trim();
        });

        if (!data.firstName || !data.lastName || !data.email || !data.password || !data.position) {
            alert(uiText("fillRequiredFields", "Fill all required fields marked with *."));
            return;
        }

        const passwordRegex = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
        if (!passwordRegex.test(data.password)) {
            alert(uiText(
                "invalidPassword",
                "Password must contain at least 8 characters, one uppercase letter, one number and one special character."
            ));
            return;
        }

        if (!window.currentUser) {
            alert(uiText("loginRequired", "You are not signed in."));
            return;
        }

        try {
            const companyCheck = await fetch(`${FIREBASE_URL}/companies/${activeUserCompany.key}.json`);
            if (!companyCheck.ok || !(await companyCheck.json())) {
                throw new Error(uiText("userCompanyNotFound", "Assigned company was not found."));
            }

            const credential = await window.createManualFirebaseUser(data.email, data.password);
            const newUser = credential.user;

            const newUserData = {
                uid: newUser.uid,
                firstName: data.firstName,
                lastName: data.lastName,
                displayName: `${data.firstName} ${data.lastName}`,
                email: data.email,
                position: data.position,
                role: "user",
                company: activeUserCompany.key,
                preferredLanguage: "de",
                createdManually: true,
                useGps: true
            };

            const saveResponse = await fetch(`${FIREBASE_URL}/users/${newUser.uid}.json`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(newUserData)
            });

            if (!saveResponse.ok) {
                throw new Error(uiText("userSaveAuthOnlyError", "User was created in Auth but could not be saved in users."));
            }

            await window.logoutManualFirebaseUser();
            alert(uiText("newUserSuccess", "New user created successfully."));

            window.closeUserEdit();
            await openCompanyUsers(
                activeUserCompany,
                window.currentUserRole === "programer"
            );
        } catch (error) {
            console.error("Create user error:", error);
            alert(error.message || uiText("newUserError", "User could not be created."));
        }
    };

    window.saveUserEdit = async function () {

    if (
        !window.editingUserId ||
        !activeUserCompany
    ) {
        return;
    }

    const fields =
        document.getElementById("userEditFields");

    /*
     * Samo obična user polja.
     * PROJECTS checkboxi nemaju data-key
     * pa neće završiti direktno u /users.
     */
    const inputs =
        fields.querySelectorAll(
            "input[data-key], select[data-key]"
        );

    const updates = {};

    inputs.forEach(input => {

        const key = input.dataset.key;

        if (!key) return;

        let value = input.value;

        const originalType =
            input.dataset.originalType;

        if (originalType === "boolean") {
            value = value === "true";
        }

        updates[key] = value;
    });

    /*
     * Firma se ne mijenja kroz Edit User.
     */
    updates.company =
        activeUserCompany.key;

    /*
     * Editor ne smije podizati role.
     */
    if (window.currentUserRole === "editor") {
        updates.role =
            window.editingUser?.role ||
            "user";
    }

    try {

        /*
         * Prvo spremi assignments na projektima
         * i vrati podatke za ACTIVE PROJECT.
         */
        if (
            typeof saveUserProjectAssignments ===
            "function"
        ) {

            const projectUpdates =
                await saveUserProjectAssignments(
                    window.editingUserId,
                    window.editingUser || {}
                );

            Object.assign(
                updates,
                projectUpdates
            );
        }

        /*
         * Zatim spremi user record.
         */
        const response = await fetch(
            `${FIREBASE_URL}/users/${window.editingUserId}.json`,
            {
                method: "PATCH",
                headers: {
                    "Content-Type":
                        "application/json"
                },
                body: JSON.stringify(updates)
            }
        );

        if (!response.ok) {
            throw new Error(
                uiText(
                    "userSaveError",
                    "User could not be saved."
                )
            );
        }

        alert(
            uiText(
                "userSaveSuccess",
                "User saved."
            )
        );

        window.closeUserEdit();

        await openCompanyUsers(
            activeUserCompany,
            window.currentUserRole ===
                "programer"
        );

    } catch (error) {

        console.error(
            "Save user error:",
            error
        );

        alert(
            error.message ||
            uiText(
                "userSaveError",
                "User could not be saved."
            )
        );
    }
};

    window.saveUser = async function () {
        if (window.userEditMode === "new") {
            await window.saveNewUser();
        } else {
            await window.saveUserEdit();
        }
    };

    const originalCloseUserManagement = window.closeUserManagement;
    window.closeUserManagement = function () {
        activeUserCompany = null;
        removeUserBackButton();

        if (typeof originalCloseUserManagement === "function") {
            originalCloseUserManagement();
        } else {
            const modal = document.getElementById("userManagementModal");
            if (modal) modal.style.display = "none";
        }

        if (typeof window.refreshMainAppState === "function") {
            void window.refreshMainAppState();
        }
    };

    async function getEaCommitCount() {
    const response = await fetch(
        `https://api.github.com/repos/windson86/ArbeitZeitDE/commits?sha=ea&per_page=100`,
        { cache: "no-store" }
    );

    if (!response.ok) {
        throw new Error(`GitHub ${response.status}`);
    }

    const commits = await response.json();
    if (!Array.isArray(commits)) {
        throw new Error("Invalid GitHub response");
    }

    return commits.length;
}

    async function updateEaVersion() {
    const version = "1.ea";

    document.querySelectorAll(".version").forEach(element => {
        element.textContent = element.closest("#loginScreen")
            ? `Version ${version}`
            : version;
    });
}

    function fitAppToViewport() {
        const app = document.querySelector(".app");
        if (!app || getComputedStyle(app).display === "none") return;

        const viewportHeight = window.visualViewport?.height || window.innerHeight;
        const viewportWidth = window.visualViewport?.width || window.innerWidth;

        app.style.transform = "none";
        app.style.width = "100%";
        app.style.maxWidth = "600px";

        let naturalHeight = app.scrollHeight;
        let scale = Math.min(1, viewportHeight / Math.max(naturalHeight, 1));

       if (scale < 0.999) {
    app.style.transform = `scale(${scale})`;
}
    }

    function scheduleFitApp() {
        if (fitScheduled) return;
        fitScheduled = true;

        requestAnimationFrame(() => {
            fitScheduled = false;
            fitAppToViewport();
        });
    }

    window.fitAppToViewport = fitAppToViewport;

    // Hide START/STOP/PAUSE until Firebase has resolved the real work state.
    if (typeof window.checkWorkState === "function") {
        const originalCheckWorkState = window.checkWorkState;

        window.checkWorkState = async function (...args) {
            document.documentElement.classList.remove("ea-work-ready");

            try {
                return await originalCheckWorkState.apply(this, args);
            } finally {
                document.documentElement.classList.add("ea-work-ready");
                scheduleFitApp();
            }
        };
    }

    const app = document.querySelector(".app");

    if (app) {
        const observer = new MutationObserver(mutations => {
            const relevant = mutations.some(mutation => mutation.target !== app);
            if (relevant) scheduleFitApp();
        });

        observer.observe(app, {
            subtree: true,
            childList: true,
            characterData: true,
            attributes: true,
            attributeFilter: ["style", "class"]
        });
    }

    window.addEventListener("resize", scheduleFitApp);
    window.addEventListener("orientationchange", scheduleFitApp);
    window.visualViewport?.addEventListener("resize", scheduleFitApp);

    updateEaVersion();

    // Covers the case where auth state was resolved before this file loaded.
    if (window.currentUser?.uid && typeof window.refreshMainAppState === "function") {
        window.refreshMainAppState();
    } else if (window.currentUser?.uid && typeof window.checkWorkState === "function") {
        window.checkWorkState(window.currentUser.uid);
    }

    setTimeout(scheduleFitApp, 0);
    setTimeout(scheduleFitApp, 250);
    setTimeout(scheduleFitApp, 1000);
})();

function showWerkregieNotice({ title, message = "", details = [], tone = "success" }) {
    const dialog = document.getElementById("werkregieNotice");
    if (!dialog) return;
    dialog.dataset.tone = tone;
    dialog.querySelector("h2").textContent = title;
    dialog.querySelector(".werkregie-notice-icon").textContent =
        tone === "error" ? "!" : tone === "info" ? "i" : "\u2713";
    const body = dialog.querySelector(".werkregie-notice-message");
    body.textContent = message;
    body.hidden = !message;
    const list = dialog.querySelector("dl");
    list.replaceChildren(...details.map(([label, value]) => {
        const row = document.createElement("div");
        const term = document.createElement("dt");
        const description = document.createElement("dd");
        term.textContent = label;
        description.textContent = value;
        row.append(term, description);
        return row;
    }));
    list.hidden = details.length === 0;
    dialog.querySelector("button").textContent = t("werkregieNoticeOk");
    if (!dialog.open) dialog.showModal();
}
window.showWerkregieNotice = showWerkregieNotice;

let useGps = false;

function renderGpsModeUi() {
    const userData = window.currentUserData || {};
    const manualGpsRequired = userData.createdManually === true;
    const enabled = manualGpsRequired || useGps === true;

    const gpsStatus = document.getElementById("gpsStatus");
    if (gpsStatus) {
        gpsStatus.textContent = enabled ? "📍 🟢" : "📍 🔴";
        gpsStatus.setAttribute("aria-label", enabled ? "GPS on" : "GPS off");
    }

    const button = document.getElementById("gpsModeButton");
    if (button) {
        button.disabled = manualGpsRequired;
        button.style.visibility = "visible";
        button.setAttribute("aria-pressed", enabled ? "true" : "false");
        button.title = manualGpsRequired ? "GPS required" : (enabled ? "GPS ON" : "GPS OFF");
    }
}

window.setGpsMode = function setGpsMode(value) {
    useGps = value === true;
    renderGpsModeUi();
};

window.refreshGpsModeFromUserData = async function refreshGpsModeFromUserData() {
    const userData = window.currentUserData || {};
    useGps = userData.createdManually === true || userData.useGps === true;
    renderGpsModeUi();
};

async function toggleGpsMode() {
    const uid = window.currentUser?.uid;
    const userData = window.currentUserData || {};

    if (!uid) {
        console.error("GPS: no signed-in user.");
        return;
    }
    if (!window.currentUserData) {
        console.warn("GPS: user profile is still loading.");
        return;
    }

    // Manually created workers must always use GPS and cannot disable it.
    if (userData.createdManually === true) {
        useGps = true;
        renderGpsModeUi();
        return;
    }

    const previous = useGps;
    const next = !previous;
    useGps = next;
    window.currentUserData = {
        ...(window.currentUserData || {}),
        useGps: next
    };
    renderGpsModeUi();

    try {
        await window.saveUserGpsPreference(uid, next);
        console.log("GPS preference saved:", next);
    } catch (error) {
        useGps = previous;
        window.currentUserData = {
            ...(window.currentUserData || {}),
            useGps: previous
        };
        renderGpsModeUi();
        console.error("GPS preference save error:", error);
    }
}

window.toggleGpsMode = toggleGpsMode;
