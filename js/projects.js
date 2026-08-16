// ArbeitZeitDE - project management
window.selectedProjectCompanyKey = null;
window.selectedProjectCompanyData = null;

function projectText(key, fallback = "") {
    if (typeof t === "function") {
        const value = t(key);
        return value === key ? fallback || key : value;
    }
    return fallback || key;
}

function projectParts() {
    return {
        modal: document.getElementById("projectManagementModal"),
        title: document.getElementById("projectManagementTitle"),
        list: document.getElementById("projectList"),
        addButton: document.getElementById("addProjectButton")
    };
}

function normalizeProjectNumber(value) {
    return String(value || "").trim();
}

function firebaseProjectKey(companyId, projectNumber) {
    // Firebase Realtime Database keys cannot contain '.', '#', '$', '[', ']' or '/'.
    // Keep the visible/reference format EA.1234, but store it under the safe key EA_1234.
    const safeNumber = normalizeProjectNumber(projectNumber)
        .replace(/[.#$\[\]\/]/g, "_")
        .replace(/\s+/g, "_");
    return `${companyId}_${safeNumber}`;
}

async function openProjectManagement() {
    const { modal } = projectParts();
    if (!modal) return;

    if (!["programer", "editor"].includes(window.currentUserRole)) {
        alert(projectText("projectAccessDenied", "Access denied."));
        return;
    }

    modal.style.display = "flex";

    if (window.currentUserRole === "programer") {
        await loadProjectCompanies();
        return;
    }

    try {
        const userData = await getLoggedInUserData();
        const companyValue = userData?.company;

        if (!companyValue) {
            showProjectError(projectText("editorCompanyMissing", "No company assigned."));
            return;
        }

        const response = await fetch(`${FIREBASE_URL}/companies.json`);
        if (!response.ok) throw new Error("Companies load failed.");
        const companies = await response.json() || {};

        let match = companies[companyValue] ? [companyValue, companies[companyValue]] : null;
        if (!match) {
            match = Object.entries(companies).find(([key, company]) =>
                company?.name === companyValue ||
                company?.companyId === companyValue ||
                key === companyKeyFromName(companyValue)
            );
        }

        if (!match) {
            showProjectError(projectText("editorCompanyNotFound", "Assigned company not found."));
            return;
        }

        await openCompanyProjects(match[0], match[1], false);
    } catch (error) {
        console.error(error);
        showProjectError(projectText("projectLoadError", "Projects could not be loaded."));
    }
}

async function loadProjectCompanies() {
    const { title, list, addButton } = projectParts();
    selectedProjectCompanyKey = null;
    selectedProjectCompanyData = null;
    title.className = "";
    title.textContent = projectText("projectsTitle", "PROJECTS");
    list.className = "project-company-list";
    list.textContent = projectText("companiesLoading", "Loading companies...");
    addButton.style.display = "none";

    try {
        const response = await fetch(`${FIREBASE_URL}/companies.json`);
        if (!response.ok) throw new Error("Companies load failed.");
        const companies = await response.json() || {};
        list.innerHTML = "";

        const entries = Object.entries(companies);
        if (!entries.length) {
            list.textContent = projectText("companiesEmpty", "No companies.");
            return;
        }

        entries.forEach(([key, company]) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "project-company-button";

            const id = document.createElement("span");
            id.className = "project-company-id";
            id.textContent = company?.companyId || "—";

            const name = document.createElement("span");
            name.className = "project-company-name";
            name.textContent = company?.name || key;

            const arrow = document.createElement("span");
            arrow.className = "project-company-arrow";
            arrow.textContent = "›";

            button.append(id, name, arrow);
            button.onclick = () => openCompanyProjects(key, company, true);
            list.appendChild(button);
        });
    } catch (error) {
        console.error(error);
        showProjectError(projectText("companyLoadError", "Companies could not be loaded."));
    }
}

async function openCompanyProjects(companyKey, companyData, showBack = false) {
    const { title, list, addButton } = projectParts();
    selectedProjectCompanyKey = companyKey;
    selectedProjectCompanyData = companyData;

    title.innerHTML = "";
    title.className = "project-company-title";

    if (showBack && window.currentUserRole === "programer") {
        const back = document.createElement("button");
        back.type = "button";
        back.className = "project-back-button";
        back.textContent = `‹ ${projectText("backToCompaniesShort", "COMPANIES")}`;
        back.onclick = loadProjectCompanies;
        title.appendChild(back);
    }

    const companyName = document.createElement("span");
    companyName.className = "project-title-company";
    companyName.textContent = companyData?.name || companyKey;

    const sectionName = document.createElement("span");
    sectionName.className = "project-title-section";
    sectionName.textContent = projectText("projectsTitle", "PROJECTS");

    title.append(companyName, sectionName);

    list.className = "project-items-list";
    list.textContent = projectText("projectsLoading", "Loading projects...");
    addButton.textContent = projectText("newProjectButton", "+ NEW PROJECT");
    addButton.style.display = "block";

    try {
        const response = await fetch(`${FIREBASE_URL}/companies/${companyKey}/projects.json`);
        if (!response.ok) throw new Error("Projects load failed.");
        const projects = await response.json() || {};
        list.innerHTML = "";

        const entries = Object.entries(projects).sort((a, b) =>
            String(a[1]?.projectNumber || "").localeCompare(
                String(b[1]?.projectNumber || ""), undefined, { numeric: true }
            )
        );

        if (!entries.length) {
            const empty = document.createElement("div");
            empty.className = "project-empty-message";
            empty.textContent = projectText("projectsEmpty", "No projects.");
            list.appendChild(empty);
        }

        entries.forEach(([, project]) => {
            const card = document.createElement("div");
            card.className = "project-card";

            const reference = project?.projectReference ||
                `${companyData?.companyId || ""}.${project?.projectNumber || ""}`;

            const ref = document.createElement("div");
            ref.className = "project-card-reference";
            ref.textContent = reference;

            const name = document.createElement("div");
            name.className = "project-card-name";
            name.textContent = project?.name || "";

            const meta = document.createElement("div");
            meta.className = "project-card-meta";
            meta.textContent = [
                project?.location || "",
                project?.startDate || "",
                project?.endDate ? `→ ${project.endDate}` : ""
            ].filter(Boolean).join(" · ");

            card.append(ref, name);
            if (meta.textContent) card.appendChild(meta);
            list.appendChild(card);
        });
    } catch (error) {
        console.error(error);
        showProjectError(projectText("projectLoadError", "Projects could not be loaded."));
    }
}

async function addProject() {
    if (!selectedProjectCompanyKey || !selectedProjectCompanyData) return;

    const companyId = String(selectedProjectCompanyData.companyId || "").trim().toUpperCase();
    if (!companyId) {
        alert(projectText("projectCompanyIdMissing", "This company has no Company ID."));
        return;
    }

    const projectNumber = prompt(projectText("newProjectNumberPrompt", "Internal project number:"));
    if (!projectNumber?.trim()) return;

    const normalizedNumber = normalizeProjectNumber(projectNumber);
    const projectReference = `${companyId}.${normalizedNumber}`;
    const projectId = firebaseProjectKey(companyId, normalizedNumber);

    const name = prompt(projectText("newProjectNamePrompt", "Project name:"));
    if (!name?.trim()) return;

    const location = prompt(projectText("newProjectLocationPrompt", "Location:"));
    if (!location?.trim()) return;

    const startDate = prompt(
        projectText("newProjectStartPrompt", "Start date (YYYY-MM-DD):"),
        new Date().toISOString().slice(0, 10)
    );
    if (!startDate?.trim()) return;

    const endDate = prompt(
        projectText("newProjectEndPrompt", "End date (YYYY-MM-DD, optional):"), ""
    ) || "";

    try {
        const check = await fetch(`${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/projects.json`);
        if (!check.ok) throw new Error("Project check failed.");
        const projects = await check.json() || {};

        if (projects[projectId] || Object.values(projects).some(project =>
            String(project?.projectReference || "").toLowerCase() === projectReference.toLowerCase() ||
            String(project?.projectNumber || "").toLowerCase() === normalizedNumber.toLowerCase()
        )) {
            alert(projectText("projectNumberExists", "Project number already exists."));
            return;
        }

        const response = await fetch(
            `${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/projects/${encodeURIComponent(projectId)}.json`,
            {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name: name.trim(),
                    projectNumber: normalizedNumber,
                    projectReference,
                    location: location.trim(),
                    startDate: startDate.trim(),
                    endDate: endDate.trim() || null,
                    active: true,
                    createdAt: Date.now(),
                    createdBy: window.currentUser?.uid || null
                })
            }
        );

        if (!response.ok) throw new Error("Project save failed.");
        await openCompanyProjects(
            selectedProjectCompanyKey,
            selectedProjectCompanyData,
            window.currentUserRole === "programer"
        );
    } catch (error) {
        console.error(error);
        alert(projectText("projectSaveError", "Project could not be saved."));
    }
}

function showProjectError(message) {
    const { list } = projectParts();
    if (list) list.textContent = message;
}

function closeProjectManagement() {
    const { modal, title, list, addButton } = projectParts();
    if (modal) modal.style.display = "none";
    if (title) {
        title.className = "";
        title.textContent = projectText("projectsTitle", "PROJECTS");
    }
    if (list) list.className = "";
    if (addButton) {
        addButton.textContent = "+";
        addButton.style.display = "none";
    }
    selectedProjectCompanyKey = null;
    selectedProjectCompanyData = null;
}
