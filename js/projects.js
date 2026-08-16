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
    title.textContent = projectText("projectsTitle", "PROJECTS");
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
            const row = document.createElement("div");
            row.className = "company-position-row";

            const button = document.createElement("button");
            button.type = "button";
            button.className = "company-position-main";
            button.textContent = `${company?.companyId ? company.companyId + " · " : ""}${company?.name || key}`;
            button.onclick = () => openCompanyProjects(key, company, true);

            row.appendChild(button);
            list.appendChild(row);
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

    title.textContent = `${companyData?.name || companyKey} · ${projectText("projectsTitle", "PROJECTS")}`;
    list.textContent = projectText("projectsLoading", "Loading projects...");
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

        if (!entries.length) list.textContent = projectText("projectsEmpty", "No projects.");

        entries.forEach(([, project]) => {
            const row = document.createElement("div");
            row.className = "company-position-row";

            const main = document.createElement("div");
            main.className = "company-position-main";
            main.style.cursor = "default";

            const reference = project?.projectReference ||
                `${companyData?.companyId || ""}-${project?.projectNumber || ""}`;

            main.innerHTML =
                `<strong>${reference}</strong><br>` +
                `${project?.name || ""}<br>` +
                `<small>${project?.location || ""}` +
                `${project?.startDate ? " · " + project.startDate : ""}` +
                `${project?.endDate ? " → " + project.endDate : ""}</small>`;

            row.appendChild(main);
            list.appendChild(row);
        });

        if (showBack && window.currentUserRole === "programer") {
            const back = document.createElement("button");
            back.type = "button";
            back.className = "company-position-back";
            back.textContent = projectText("backToCompaniesButton", "BACK TO COMPANIES");
            back.onclick = loadProjectCompanies;
            list.appendChild(back);
        }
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

    const name = prompt(projectText("newProjectNamePrompt", "Project name:"));
    if (!name?.trim()) return;

    const projectNumber = prompt(projectText("newProjectNumberPrompt", "Project number:"));
    if (!projectNumber?.trim()) return;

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

        if (Object.values(projects).some(project =>
            String(project?.projectNumber || "").toLowerCase() === projectNumber.trim().toLowerCase()
        )) {
            alert(projectText("projectNumberExists", "Project number already exists."));
            return;
        }

        const projectId = `project_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const projectReference = `${companyId}-${projectNumber.trim()}`;

        const response = await fetch(
            `${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/projects/${projectId}.json`,
            {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name: name.trim(),
                    projectNumber: projectNumber.trim(),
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
    const { modal } = projectParts();
    if (modal) modal.style.display = "none";
    selectedProjectCompanyKey = null;
    selectedProjectCompanyData = null;
}
