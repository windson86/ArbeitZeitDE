// Companies / Positions management
// Base: ea @ 58288fc821b55a9853a9bddd435b22d187db3536

window.selectedCompanyKey = null;
window.selectedCompanyName = null;

function positionText(key, fallback = "") {
    if (typeof t === "function") {
        const value = t(key);
        return value === key ? fallback || key : value;
    }
    return fallback || key;
}

function companyKeyFromName(name) {
    return String(name || "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
}

function getPositionModalParts() {
    return {
        modal: document.getElementById("positionManagementModal"),
        content: document.querySelector("#positionManagementModal .user-modal-content"),
        title: document.querySelector("#positionManagementModal h2"),
        list: document.getElementById("positionList"),
        addButton: document.getElementById("addPositionButton"),
        saveButton: document.getElementById("savePositionsButton"),
        closeButton: document.getElementById("closePositionManagementButton")
    };
}

function ensurePositionManagementStyles() {
    if (document.getElementById("companyPositionStyles")) return;

    const style = document.createElement("style");
    style.id = "companyPositionStyles";
    style.textContent = `
        .company-position-row {
            display:flex; align-items:center; gap:10px; margin-bottom:10px;
        }
        .company-position-main {
            flex:1; padding:14px; border:1px solid #ddd; border-radius:8px;
            background:#fafafa; color:#333; font-size:16px; font-weight:bold;
            cursor:pointer; text-align:left;
        }
        .company-position-delete {
            flex:0 0 42px; width:42px; min-width:42px; height:42px;
            padding:0; background:#d62828; color:#fff; font-size:22px;
        }
        .company-position-protected {
            flex:0 0 42px; width:42px; min-width:42px;
        }
        .company-position-input {
            flex:1; margin:0 !important; padding:12px !important; font-size:16px !important;
        }
        .company-position-back {
            width:100%; margin-top:10px; background:#777;
        }
    `;
    document.head.appendChild(style);
}

async function getLoggedInUserData() {
    if (!window.currentUser?.uid) return null;

    const response = await fetch(`${FIREBASE_URL}/users/${window.currentUser.uid}.json`);
    if (!response.ok) throw new Error("User data could not be loaded.");
    return await response.json();
}

async function openPositionManagement() {
    ensurePositionManagementStyles();

    const { modal } = getPositionModalParts();
    if (!modal) return;

    // Hard guard: user level must never enter management even if UI is manipulated.
    if (!["programer", "editor"].includes(window.currentUserRole)) {
        alert(positionText("positionAccessDenied", "Access denied."));
        return;
    }

    modal.style.display = "flex";

    if (window.currentUserRole === "programer") {
        await loadCompanies();
        return;
    }

    // Editor skips company selection and goes directly to own company.
    try {
        const userData = await getLoggedInUserData();
        const company = userData?.company;

        if (!company) {
            showPositionError(positionText("editorCompanyMissing", "No company assigned to this user."));
            return;
        }

        await openEditorCompany(company);
    } catch (error) {
        console.error(error);
        showPositionError(positionText("companyLoadError", "Companies could not be loaded."));
    }
}

async function openEditorCompany(companyValue) {
    const response = await fetch(`${FIREBASE_URL}/companies.json`);
    if (!response.ok) throw new Error("Companies could not be loaded.");

    const companies = await response.json() || {};

    let match = companies[companyValue] ? [companyValue, companies[companyValue]] : null;

    if (!match) {
        match = Object.entries(companies).find(([key, company]) =>
            company?.name === companyValue ||
            company?.value === companyValue ||
            key === companyKeyFromName(companyValue)
        );
    }

    if (!match) {
        showPositionError(positionText("editorCompanyNotFound", "Assigned company was not found."));
        return;
    }

    await openCompanyPositions(match[0], match[1]?.name || match[0], false);
}

function removePositionBackButton() {
    document.getElementById("positionBackToCompaniesButton")?.remove();
}

async function loadCompanies() {
    const { title, list, addButton, saveButton } = getPositionModalParts();

    window.selectedCompanyKey = null;
    window.selectedCompanyName = null;
    removePositionBackButton();

    title.textContent = positionText("companiesTitle", "COMPANIES");
    list.innerHTML = positionText("companiesLoading", "Loading companies...");

    addButton.style.display = "block";
    addButton.onclick = addCompany;
    saveButton.style.display = "none";

    try {
        const response = await fetch(`${FIREBASE_URL}/companies.json`);
        if (!response.ok) throw new Error("Companies could not be loaded.");

        const companies = await response.json() || {};
        list.innerHTML = "";

        const entries = Object.entries(companies);

        if (!entries.length) {
            list.textContent = positionText("companiesEmpty", "No companies.");
            return;
        }

        entries.forEach(([companyKey, companyData]) => {
            const companyName = companyData?.name || companyKey;
            const row = document.createElement("div");
            row.className = "company-position-row";

            const openButton = document.createElement("button");
            openButton.type = "button";
            openButton.className = "company-position-main";
            openButton.textContent = companyName;
            openButton.onclick = () => openCompanyPositions(companyKey, companyName, true);

            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.className = "company-position-delete";
            deleteButton.textContent = "×";
            deleteButton.title = positionText("deleteCompanyTitle", "Delete company");
            deleteButton.onclick = (event) => {
                event.stopPropagation();
                deleteCompany(companyKey, companyName);
            };

            row.append(openButton, deleteButton);
            window.bindRowOpen(row, openButton);
            list.appendChild(row);
        });
    } catch (error) {
        console.error(error);
        showPositionError(positionText("companyLoadError", "Companies could not be loaded."));
    }
}

async function addCompany() {
    if (window.currentUserRole !== "programer") return;
    if (typeof window.openEaForm !== "function") return;

    const values = await window.openEaForm({
        title: positionText("newCompanyTitle", "NEW COMPANY"),
        subtitle: positionText("newCompanySubtitle", "Create a company and its default positions."),
        saveText: positionText("saveCompanyButton", "SAVE COMPANY"),
        cancelText: positionText("closePositionManagementButton", "CLOSE"),
        fields: [
            {
                name: "name",
                label: positionText("companyNameLabel", "Company name"),
                required: true,
                autocomplete: "organization"
            },
            {
                name: "companyId",
                label: positionText("companyIdLabel", "Company ID"),
                required: true,
                placeholder: "EK",
                maxLength: 12,
                pattern: "[A-Za-z0-9]+",
                hint: positionText("companyIdHint", "A-Z and 0-9 only; used in project references.")
            }
        ]
    });

    if (!values) return;

    const companyName = values.name.trim();
    const companyKey = companyKeyFromName(companyName);
    const companyId = values.companyId.trim().toUpperCase();
    if (!companyKey) return;

    if (!/^[A-Z0-9]+$/.test(companyId)) {
        alert(positionText("companyIdInvalid", "Company ID may contain only A-Z and 0-9."));
        return;
    }

    try {
        const companiesResponse = await fetch(`${FIREBASE_URL}/companies.json`);
        if (!companiesResponse.ok) throw new Error("Company check failed.");
        const companies = await companiesResponse.json() || {};

        if (companies[companyKey]) {
            alert(positionText("companyExists", "Company already exists."));
            return;
        }

        if (Object.values(companies).some(company =>
            String(company?.companyId || "").toUpperCase() === companyId
        )) {
            alert(positionText("companyIdExists", "Company ID already exists."));
            return;
        }

        const response = await fetch(`${FIREBASE_URL}/companies/${companyKey}.json`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                name: companyName,
                companyId,
                positions: {
                    user: { value: "user" },
                    editor: { value: "editor" }
                }
            })
        });

        if (!response.ok) throw new Error("Company could not be saved.");
        await loadCompanies();
    } catch (error) {
        console.error(error);
        alert(positionText("companySaveError", "Company could not be saved."));
    }
}

async function deleteCompany(companyKey, companyName) {
    if (window.currentUserRole !== "programer") return;

    const message = positionText(
        "confirmDeleteCompany",
        'Are you sure you want to delete "{name}" and all associated data?'
    ).replace("{name}", companyName);

    if (!confirm(message)) return;

    try {
        const response = await fetch(`${FIREBASE_URL}/companies/${companyKey}.json`, {
            method: "DELETE"
        });
        if (!response.ok) throw new Error("Company could not be deleted.");
        await loadCompanies();
    } catch (error) {
        console.error(error);
        alert(positionText("companyDeleteError", "Company could not be deleted."));
    }
}

async function openCompanyPositions(companyKey, companyName, showBackButton = false) {
    const { title, list, addButton, saveButton } = getPositionModalParts();

    window.selectedCompanyKey = companyKey;
    window.selectedCompanyName = companyName;
    removePositionBackButton();

    title.textContent = `${companyName} · ${positionText("positionsTitle", "POSITIONS")}`;
    list.innerHTML = positionText("positionsLoading", "Loading positions...");

    addButton.style.display = "block";
    addButton.onclick = addPosition;
    saveButton.style.display = "none";

    try {
        const response = await fetch(`${FIREBASE_URL}/companies/${companyKey}/positions.json`);
        if (!response.ok) throw new Error("Positions could not be loaded.");

        const positions = await response.json() || {};
        list.innerHTML = "";

        ["user", "editor"].forEach(key => {
            if (!positions[key]) positions[key] = { value: key };
        });

        Object.entries(positions).forEach(([positionKey, positionData]) => {
            renderPositionRow(positionKey, positionData?.value ?? positionData);
        });

        removePositionBackButton();

        if (showBackButton && window.currentUserRole === "programer") {
            const back = document.createElement("button");
            back.type = "button";
            back.id = "positionBackToCompaniesButton";
            back.className = "company-position-back";
            back.textContent = positionText("backToCompaniesButton", "BACK TO COMPANIES");
            back.onclick = loadCompanies;

            const { closeButton } = getPositionModalParts();
            const closeRow = closeButton?.parentElement;

            if (closeRow?.parentNode) {
                closeRow.parentNode.insertBefore(back, closeRow);
            } else if (closeButton?.parentNode) {
                closeButton.parentNode.insertBefore(back, closeButton);
            }
        }
    } catch (error) {
        console.error(error);
        showPositionError(positionText("positionLoadError", "Positions could not be loaded."));
    }
}

function renderPositionRow(positionKey, positionName) {
    const { list } = getPositionModalParts();
    const protectedPosition = positionKey === "user" || positionKey === "editor";

    const row = document.createElement("div");
    row.className = "company-position-row";
    row.dataset.key = positionKey;

    const input = document.createElement("input");
    input.type = "text";
    input.className = "company-position-input";
    input.value = positionName || positionKey;
    input.dataset.key = positionKey;
    input.readOnly = protectedPosition;
    input.onchange = () => saveSinglePosition(positionKey, input.value);

    row.appendChild(input);

    if (protectedPosition) {
        const protectedSlot = document.createElement("div");
        protectedSlot.className = "company-position-protected";
        row.appendChild(protectedSlot);
    } else {
        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "company-position-delete";
        deleteButton.textContent = "×";
        deleteButton.title = positionText("deletePositionTitle", "Delete position");
        deleteButton.onclick = () => deletePosition(positionKey, input.value);
        row.appendChild(deleteButton);
    }

    list.appendChild(row);
}

async function addPosition() {
    if (!window.selectedCompanyKey) return;
    if (typeof window.openEaForm !== "function") return;

    const values = await window.openEaForm({
        title: positionText("newPositionTitle", "NEW POSITION"),
        subtitle: window.selectedCompanyName || "",
        saveText: positionText("savePositionButton", "SAVE POSITION"),
        cancelText: positionText("closePositionManagementButton", "CLOSE"),
        fields: [
            {
                name: "name",
                label: positionText("positionNameLabel", "Position name"),
                required: true
            }
        ]
    });

    if (!values) return;

    const positionName = values.name.trim();
    let key = companyKeyFromName(positionName);

    if (!key || key === "user" || key === "editor") {
        key = `position_${Date.now()}`;
    }

    await saveSinglePosition(key, positionName, true);
}

async function saveSinglePosition(positionKey, positionName, reload = false) {
    if (!window.selectedCompanyKey) return;

    const name = String(positionName || "").trim();
    if (!name) return;

    try {
        const response = await fetch(
            `${FIREBASE_URL}/companies/${window.selectedCompanyKey}/positions/${positionKey}.json`,
            {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ value: name })
            }
        );

        if (!response.ok) throw new Error("Position could not be saved.");

        if (reload) {
            await openCompanyPositions(
                window.selectedCompanyKey,
                window.selectedCompanyName,
                window.currentUserRole === "programer"
            );
        }
    } catch (error) {
        console.error(error);
        alert(positionText("positionSaveError", "Position could not be saved."));
    }
}

async function deletePosition(positionKey, positionName) {
    // Protected in UI and again here in code.
    if (positionKey === "user" || positionKey === "editor") {
        alert(positionText("protectedPositionDelete", "This position cannot be deleted."));
        return;
    }

    if (!window.selectedCompanyKey) return;

    const message = positionText(
        "confirmDeletePosition",
        'Are you sure you want to delete the position "{name}"?'
    ).replace("{name}", positionName);

    if (!confirm(message)) return;

    try {
        const response = await fetch(
            `${FIREBASE_URL}/companies/${window.selectedCompanyKey}/positions/${positionKey}.json`,
            { method: "DELETE" }
        );

        if (!response.ok) throw new Error("Position could not be deleted.");

        await openCompanyPositions(
            window.selectedCompanyKey,
            window.selectedCompanyName,
            window.currentUserRole === "programer"
        );
    } catch (error) {
        console.error(error);
        alert(positionText("positionDeleteError", "Position could not be deleted."));
    }
}

// Kept for compatibility with the existing HTML button/function name.
async function savePositions() {
    if (!window.selectedCompanyKey) return;
    await openCompanyPositions(
        window.selectedCompanyKey,
        window.selectedCompanyName,
        window.currentUserRole === "programer"
    );
}

function showPositionError(message) {
    const { list } = getPositionModalParts();
    if (list) list.textContent = message;
}

function closePositionManagement() {
    const { modal } = getPositionModalParts();
    if (modal) modal.style.display = "none";

    window.selectedCompanyKey = null;
    window.selectedCompanyName = null;
    removePositionBackButton();

    if (typeof window.refreshMainAppState === "function") {
        void window.refreshMainAppState();
    }
}
