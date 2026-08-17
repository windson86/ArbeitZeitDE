// ArbeitZeitDE - project management
window.selectedProjectCompanyKey = null;
window.selectedProjectCompanyData = null;
window.selectedProjectKey = null;
window.selectedProjectData = null;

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

function normalizeProjectNumber(value) { return String(value || "").trim(); }
function firebaseProjectKey(companyId, projectNumber) {
    const safeNumber = normalizeProjectNumber(projectNumber)
        .replace(/[.#$\[\]\/]/g, "_").replace(/\s+/g, "_");
    return `${companyId}_${safeNumber}`;
}
function projectUserName(user, uid = "") {
    return user?.displayName || [user?.firstName, user?.lastName].filter(Boolean).join(" ") || user?.email || uid;
}
function sameCompany(userCompany, companyKey, companyData) {
    const value = String(userCompany || "").trim().toLowerCase();
    if (!value) return false;
    return [companyKey, companyData?.name, companyData?.companyId, companyData?.value]
        .filter(Boolean).some(item => String(item).trim().toLowerCase() === value);
}
function samePosition(userPosition, positionKey, positionName) {
    const value = String(userPosition || "").trim().toLowerCase();
    return value === String(positionKey || "").trim().toLowerCase() ||
        value === String(positionName || "").trim().toLowerCase();
}
function historyKey() {
    return `h_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

async function openProjectManagement() {
    const { modal } = projectParts();
    if (!modal) return;
    if (!["programer", "editor"].includes(window.currentUserRole)) {
        alert(projectText("projectAccessDenied", "Access denied.")); return;
    }
    modal.style.display = "flex";
    if (window.currentUserRole === "programer") return loadProjectCompanies();

    try {
        const userData = await getLoggedInUserData();
        const companyValue = userData?.company;
        if (!companyValue) return showProjectError(projectText("editorCompanyMissing", "No company assigned."));
        const response = await fetch(`${FIREBASE_URL}/companies.json`);
        if (!response.ok) throw new Error("Companies load failed.");
        const companies = await response.json() || {};
        let match = companies[companyValue] ? [companyValue, companies[companyValue]] : null;
        if (!match) match = Object.entries(companies).find(([key, company]) => sameCompany(companyValue, key, company));
        if (!match) return showProjectError(projectText("editorCompanyNotFound", "Assigned company not found."));
        await openCompanyProjects(match[0], match[1], false);
    } catch (error) {
        console.error(error); showProjectError(projectText("projectLoadError", "Projects could not be loaded."));
    }
}

async function loadProjectCompanies() {
    const { title, list, addButton } = projectParts();
    selectedProjectCompanyKey = null; selectedProjectCompanyData = null;
    selectedProjectKey = null; selectedProjectData = null;
    title.className = ""; title.textContent = projectText("projectsTitle", "PROJECTS");
    list.className = "project-company-list"; list.textContent = projectText("companiesLoading", "Loading companies...");
    addButton.style.display = "none";
    try {
        const response = await fetch(`${FIREBASE_URL}/companies.json`);
        if (!response.ok) throw new Error("Companies load failed.");
        const companies = await response.json() || {}; list.innerHTML = "";
        const entries = Object.entries(companies);
        if (!entries.length) { list.textContent = projectText("companiesEmpty", "No companies."); return; }
        entries.forEach(([key, company]) => {
            const button = document.createElement("button"); button.type = "button"; button.className = "project-company-button";
            button.innerHTML = `<span class="project-company-id"></span><span class="project-company-name"></span><span class="project-company-arrow">›</span>`;
            button.children[0].textContent = company?.companyId || "—";
            button.children[1].textContent = company?.name || key;
            button.onclick = () => openCompanyProjects(key, company, true); list.appendChild(button);
        });
    } catch (error) { console.error(error); showProjectError(projectText("companyLoadError", "Companies could not be loaded.")); }
}

async function openCompanyProjects(companyKey, companyData, showBack = false) {
    const { title, list, addButton } = projectParts();
    selectedProjectCompanyKey = companyKey; selectedProjectCompanyData = companyData;
    selectedProjectKey = null; selectedProjectData = null;
    renderProjectHeader(companyData?.name || companyKey, showBack ? loadProjectCompanies : null);
    list.className = "project-items-list"; list.textContent = projectText("projectsLoading", "Loading projects...");
    addButton.textContent = projectText("newProjectButton", "+ NEW PROJECT"); addButton.onclick = addProject; addButton.style.display = "block";
    try {
        const response = await fetch(`${FIREBASE_URL}/companies/${companyKey}/projects.json`);
        if (!response.ok) throw new Error("Projects load failed.");
        const projects = await response.json() || {}; list.innerHTML = "";
        const entries = Object.entries(projects).sort((a, b) => String(a[1]?.projectNumber || "").localeCompare(String(b[1]?.projectNumber || ""), undefined, { numeric: true }));
        if (!entries.length) {
            const empty = document.createElement("div"); empty.className = "project-empty-message"; empty.textContent = projectText("projectsEmpty", "No projects."); list.appendChild(empty);
        }
        entries.forEach(([projectKey, project]) => {
            const card = document.createElement("button"); card.type = "button"; card.className = "project-card project-card-button";
            const reference = project?.projectReference || `${companyData?.companyId || ""}.${project?.projectNumber || ""}`;
            const ref = document.createElement("div"); ref.className = "project-card-reference"; ref.textContent = reference;
            const name = document.createElement("div"); name.className = "project-card-name"; name.textContent = project?.name || "";
            const meta = document.createElement("div"); meta.className = "project-card-meta";
            meta.textContent = [project?.location || "", project?.startDate || "", project?.endDate ? `→ ${project.endDate}` : ""].filter(Boolean).join(" · ");
            const arrow = document.createElement("span"); arrow.className = "project-card-arrow"; arrow.textContent = "›";
            card.append(ref, name); if (meta.textContent) card.appendChild(meta); card.appendChild(arrow);
            card.onclick = () => openProjectDetails(projectKey, project); list.appendChild(card);
        });
    } catch (error) { console.error(error); showProjectError(projectText("projectLoadError", "Projects could not be loaded.")); }
}

function renderProjectHeader(companyName, backAction) {
    const { title } = projectParts(); title.innerHTML = ""; title.className = "project-company-title";
    if (backAction) {
        const back = document.createElement("button"); back.type = "button"; back.className = "project-back-button";
        back.textContent = `‹ ${projectText("backToCompaniesShort", "COMPANIES")}`; back.onclick = backAction; title.appendChild(back);
    }
    const company = document.createElement("span"); company.className = "project-title-company"; company.textContent = companyName;
    const section = document.createElement("span"); section.className = "project-title-section"; section.textContent = projectText("projectsTitle", "PROJECTS");
    title.append(company, section);
}

async function openProjectDetails(projectKey, projectData) {
    selectedProjectKey = projectKey; selectedProjectData = projectData;
    const { title, list, addButton } = projectParts();
    title.innerHTML = ""; title.className = "project-company-title project-detail-title";
    const back = document.createElement("button"); back.type = "button"; back.className = "project-back-button";
    back.textContent = `‹ ${projectText("projectsTitle", "PROJECTS")}`;
    back.onclick = () => openCompanyProjects(selectedProjectCompanyKey, selectedProjectCompanyData, window.currentUserRole === "programer");
    const reference = document.createElement("span"); reference.className = "project-title-company";
    reference.textContent = projectData?.projectReference || projectKey;
    const name = document.createElement("span"); name.className = "project-title-section"; name.textContent = projectData?.name || "";
    title.append(back, reference, name);
    addButton.style.display = "none";
    list.className = "project-detail-content"; list.textContent = projectText("projectDetailsLoading", "Loading project...");
    await renderProjectAdministration();
}

async function renderProjectAdministration() {
    const { list } = projectParts();
    try {
        const [positionsRes, projectRes, usersRes] = await Promise.all([
            fetch(`${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/positions.json`),
            fetch(`${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/projects/${encodeURIComponent(selectedProjectKey)}.json`),
            fetch(`${FIREBASE_URL}/users.json`)
        ]);
        if (!positionsRes.ok || !projectRes.ok || !usersRes.ok) throw new Error("Project administration load failed.");
        const companyPositions = await positionsRes.json() || {};
        const project = await projectRes.json() || {};
        const users = await usersRes.json() || {};
        selectedProjectData = project;
        const projectPositions = project.positions || {};
        const assignments = project.assignments || {};
        const companyUsers = Object.entries(users).filter(([, user]) => sameCompany(user?.company, selectedProjectCompanyKey, selectedProjectCompanyData));

        list.innerHTML = "";
        const sectionTitle = document.createElement("div"); sectionTitle.className = "project-section-title";
        sectionTitle.textContent = projectText("projectPositionsTitle", "PROJECT POSITIONS"); list.appendChild(sectionTitle);

        const positionEntries = Object.entries(projectPositions);
        if (!positionEntries.length) {
            const empty = document.createElement("div"); empty.className = "project-empty-message";
            empty.textContent = projectText("projectPositionsEmpty", "No positions assigned to this project."); list.appendChild(empty);
        }

        positionEntries.forEach(([positionKey, positionData]) => {
            const positionName = positionData?.value || companyPositions[positionKey]?.value || positionKey;
            const block = document.createElement("div"); block.className = "project-position-block";
            const head = document.createElement("div"); head.className = "project-position-head";
            const label = document.createElement("strong"); label.textContent = positionName;
            const remove = document.createElement("button"); remove.type = "button"; remove.className = "project-mini-delete"; remove.textContent = "×";
            remove.title = projectText("removeProjectPosition", "Remove position");
            remove.onclick = () => removeProjectPosition(positionKey, positionName, assignments);
            head.append(label, remove); block.appendChild(head);

            const workers = Object.entries(assignments).filter(([, a]) => a?.positionKey === positionKey);
            if (!workers.length) {
                const none = document.createElement("div"); none.className = "project-position-empty"; none.textContent = projectText("noWorkerAssigned", "No worker assigned"); block.appendChild(none);
            } else {
                workers.forEach(([uid, assignment]) => {
                    const row = document.createElement("div"); row.className = "project-worker-row";
                    const worker = document.createElement("span"); worker.textContent = assignment?.userName || projectUserName(users[uid], uid);
                    const edit = document.createElement("button"); edit.type = "button"; edit.className = "project-edit-assignment";
                    edit.textContent = projectText("editAssignmentButton", "EDIT");
                    edit.onclick = () => showAssignmentEditor(uid, assignment, companyPositions, projectPositions, companyUsers, users);
                    row.append(worker, edit); block.appendChild(row);
                });
            }
            list.appendChild(block);
        });

        const actions = document.createElement("div"); actions.className = "project-detail-actions";
        const addPosition = document.createElement("button"); addPosition.type = "button"; addPosition.className = "project-secondary-action";
        addPosition.textContent = projectText("addProjectPositionButton", "+ POSITION");
        addPosition.onclick = () => showProjectPositionSelector(companyPositions, projectPositions);
        const addWorker = document.createElement("button"); addWorker.type = "button"; addWorker.className = "project-primary-action";
        addWorker.textContent = projectText("addProjectWorkerButton", "+ WORKER");
        addWorker.disabled = !positionEntries.length;
        addWorker.onclick = () => showNewAssignmentEditor(companyPositions, projectPositions, companyUsers, assignments);
        actions.append(addPosition, addWorker); list.appendChild(actions);

        const editProject = document.createElement("button");
        editProject.type = "button";
        editProject.className = "project-edit-project-button";
        editProject.textContent = projectText("editProjectButton", "✏️ EDIT PROJECT");
        editProject.onclick = showProjectEditor;
        list.appendChild(editProject);
    } catch (error) { console.error(error); showProjectError(projectText("projectDetailsLoadError", "Project details could not be loaded.")); }
}

function showProjectEditor() {
    const { list } = projectParts();
    const project = selectedProjectData || {};
    list.innerHTML = "";

    const panel = document.createElement("div"); panel.className = "project-edit-form";
    const heading = document.createElement("div"); heading.className = "project-edit-form-title"; heading.textContent = projectText("editProjectTitle", "EDIT PROJECT");
    const reference = document.createElement("div"); reference.className = "project-edit-reference"; reference.textContent = project.projectReference || selectedProjectKey;

    function field(labelText, type, value, required = false) {
        const label = document.createElement("label"); label.className = "project-edit-field";
        const caption = document.createElement("span"); caption.textContent = labelText;
        const input = document.createElement("input"); input.type = type; input.value = value || ""; input.required = required;
        label.append(caption, input); panel.appendChild(label); return input;
    }

    panel.append(heading, reference);
    const name = field(projectText("projectNameLabel", "PROJECT NAME"), "text", project.name, true);
    const location = field(projectText("projectLocationLabel", "LOCATION"), "text", project.location, true);
    const startDate = field(projectText("projectStartLabel", "START"), "date", project.startDate, true);
    const endDate = field(projectText("projectEndLabel", "END"), "date", project.endDate || "");

    const statusLabel = document.createElement("label"); statusLabel.className = "project-edit-field";
    const statusCaption = document.createElement("span"); statusCaption.textContent = projectText("projectStatusLabel", "STATUS");
    const status = document.createElement("select");
    const active = document.createElement("option"); active.value = "true"; active.textContent = projectText("projectActive", "🟢 ACTIVE");
    const inactive = document.createElement("option"); inactive.value = "false"; inactive.textContent = projectText("projectInactive", "⚫ INACTIVE");
    status.append(active, inactive); status.value = project.active === false ? "false" : "true";
    statusLabel.append(statusCaption, status); panel.appendChild(statusLabel);

    const buttons = document.createElement("div"); buttons.className = "project-edit-form-buttons";
    const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "project-editor-cancel"; cancel.textContent = projectText("cancelButton", "CANCEL"); cancel.onclick = renderProjectAdministration;
    const save = document.createElement("button"); save.type = "button"; save.className = "project-editor-save"; save.textContent = projectText("saveProjectButton", "SAVE");
    save.onclick = async () => {
        if (!name.value.trim() || !location.value.trim() || !startDate.value) { alert(projectText("projectRequiredFields", "Name, location and start date are required.")); return; }
        if (endDate.value && endDate.value < startDate.value) { alert(projectText("projectEndBeforeStart", "End date cannot be before start date.")); return; }
        const patch = { name: name.value.trim(), location: location.value.trim(), startDate: startDate.value, endDate: endDate.value || null, active: status.value === "true", updatedAt: Date.now(), updatedBy: window.currentUser?.uid || null };
        try {
            const response = await fetch(`${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/projects/${encodeURIComponent(selectedProjectKey)}.json`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
            if (!response.ok) throw new Error("Project update failed.");
            selectedProjectData = { ...project, ...patch };
            await openProjectDetails(selectedProjectKey, selectedProjectData);
        } catch (error) { console.error(error); alert(projectText("projectUpdateError", "Project could not be updated.")); }
    };
    buttons.append(cancel, save); panel.appendChild(buttons); list.appendChild(panel);
}

function showProjectPositionSelector(companyPositions, projectPositions) {
    const { list } = projectParts();
    list.querySelectorAll(".project-inline-editor").forEach(editor => editor.remove());
    const available = Object.entries(companyPositions).filter(([key]) => !projectPositions[key]);
    const panel = document.createElement("div"); panel.className = "project-inline-editor";
    const title = document.createElement("strong"); title.textContent = projectText("chooseProjectPosition", "Choose company position");
    const select = document.createElement("select");
    available.forEach(([key, data]) => { const o = document.createElement("option"); o.value = key; o.textContent = data?.value || key; select.appendChild(o); });
    const row = editorButtons();
    row.save.textContent = projectText("addButton", "ADD"); row.cancel.onclick = renderProjectAdministration;
    row.save.disabled = !available.length;
    row.save.onclick = async () => {
        const key = select.value; if (!key) return;
        const value = companyPositions[key]?.value || key;
        const response = await fetch(`${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/projects/${encodeURIComponent(selectedProjectKey)}/positions/${encodeURIComponent(key)}.json`, {
            method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ value })
        });
        if (!response.ok) return alert(projectText("projectPositionSaveError", "Position could not be added."));
        await renderProjectAdministration();
    };
    if (!available.length) { const msg = document.createElement("div"); msg.className = "project-position-empty"; msg.textContent = projectText("allPositionsAdded", "All company positions are already added."); panel.append(title, msg, row.wrap); }
    else panel.append(title, select, row.wrap);
    list.appendChild(panel); panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function showNewAssignmentEditor(companyPositions, projectPositions, companyUsers, assignments) {
    showAssignmentForm(null, null, companyPositions, projectPositions, companyUsers, assignments);
}
function showAssignmentEditor(uid, assignment, companyPositions, projectPositions, companyUsers, users) {
    const assignments = selectedProjectData?.assignments || {};
    showAssignmentForm(uid, assignment, companyPositions, projectPositions, companyUsers, assignments, users);
}

function showAssignmentForm(oldUid, assignment, companyPositions, projectPositions, companyUsers, assignments) {
    const { list } = projectParts();
    list.querySelectorAll(".project-inline-editor").forEach(editor => editor.remove());
    const panel = document.createElement("div"); panel.className = "project-inline-editor";
    const title = document.createElement("strong"); title.textContent = assignment ? projectText("editAssignmentTitle", "EDIT ASSIGNMENT") : projectText("addAssignmentTitle", "ADD WORKER");
    const positionLabel = document.createElement("label"); positionLabel.textContent = projectText("projectPositionLabel", "Position");
    const positionSelect = document.createElement("select");
    Object.entries(projectPositions).forEach(([key, data]) => { const o = document.createElement("option"); o.value = key; o.textContent = data?.value || companyPositions[key]?.value || key; if (key === assignment?.positionKey) o.selected = true; positionSelect.appendChild(o); });
    const workerLabel = document.createElement("label"); workerLabel.textContent = projectText("projectWorkerLabel", "Worker");
    const workerSelect = document.createElement("select");

    function fillWorkers() {
        workerSelect.innerHTML = "";
        // Projektna pozicija je zasebna od osnovne pozicije korisnika u firmi.
        // Editor/programer bira bilo kojeg slobodnog korisnika iste firme,
        // a zatim mu dodjeljuje jednu od pozicija omogućenih na projektu.
        const eligible = companyUsers.filter(([uid]) => !assignments[uid] || uid === oldUid);
        eligible.forEach(([uid, user]) => {
            const o = document.createElement("option");
            o.value = uid;
            o.textContent = projectUserName(user, uid);
            if (uid === oldUid) o.selected = true;
            workerSelect.appendChild(o);
        });
        if (!eligible.length) {
            const o = document.createElement("option");
            o.value = "";
            o.textContent = projectText("noEligibleWorkers", "No available workers in this company");
            workerSelect.appendChild(o);
        }
    }
    positionSelect.onchange = fillWorkers; fillWorkers();
    const row = editorButtons(); row.save.textContent = projectText("saveAssignmentButton", "SAVE"); row.cancel.onclick = renderProjectAdministration;
    row.save.onclick = () => saveProjectAssignment(oldUid, assignment, workerSelect.value, positionSelect.value, companyPositions, projectPositions, companyUsers);
    panel.append(title, positionLabel, positionSelect, workerLabel, workerSelect, row.wrap);
    if (assignment) {
        const remove = document.createElement("button"); remove.type = "button"; remove.className = "project-remove-assignment"; remove.textContent = projectText("removeAssignmentButton", "REMOVE FROM PROJECT");
        remove.onclick = () => removeProjectAssignment(oldUid, assignment); panel.appendChild(remove);
    }
    list.appendChild(panel); panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function editorButtons() {
    const wrap = document.createElement("div"); wrap.className = "project-editor-buttons";
    const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "project-editor-cancel"; cancel.textContent = projectText("cancelButton", "CANCEL");
    const save = document.createElement("button"); save.type = "button"; save.className = "project-editor-save";
    wrap.append(cancel, save); return { wrap, cancel, save };
}

async function saveProjectAssignment(oldUid, oldAssignment, newUid, positionKey, companyPositions, projectPositions, companyUsers) {
    if (!newUid || !positionKey) return alert(projectText("assignmentRequired", "Choose a worker and position."));
    const user = Object.fromEntries(companyUsers)[newUid];
    const positionName = projectPositions[positionKey]?.value || companyPositions[positionKey]?.value || positionKey;
    if (!user) return alert(projectText("assignmentRequired", "Choose a worker and position."));
    const now = Date.now();
    const assignment = { userId: newUid, userName: projectUserName(user, newUid), positionKey, positionName, assignedAt: oldUid === newUid && oldAssignment?.assignedAt ? oldAssignment.assignedAt : now, updatedAt: now, updatedBy: window.currentUser?.uid || null };
    try {
        if (oldUid && oldUid !== newUid) {
            const del = await fetch(`${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/projects/${encodeURIComponent(selectedProjectKey)}/assignments/${encodeURIComponent(oldUid)}.json`, { method: "DELETE" });
            if (!del.ok) throw new Error("Old assignment delete failed");
        }
        const save = await fetch(`${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/projects/${encodeURIComponent(selectedProjectKey)}/assignments/${encodeURIComponent(newUid)}.json`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(assignment) });
        if (!save.ok) throw new Error("Assignment save failed");
        // Spremi i trenutno dodijeljeni projekt na korisnika za glavni display.
        const userProjectUpdate = {
            activeProject: selectedProjectData?.projectReference || selectedProjectKey,
            activeProjectName: selectedProjectData?.name || "",
            projectPosition: positionKey,
            projectPositionName: positionName,
            activeProjectCompanyKey: selectedProjectCompanyKey
        };
        const userSave = await fetch(`${FIREBASE_URL}/users/${encodeURIComponent(newUid)}.json`, {
            method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(userProjectUpdate)
        });
        if (!userSave.ok) throw new Error("User project assignment save failed");
        if (oldUid && oldUid !== newUid) {
            await fetch(`${FIREBASE_URL}/users/${encodeURIComponent(oldUid)}.json`, {
                method: "PATCH", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    activeProject: null, activeProjectName: null, projectPosition: null,
                    projectPositionName: null,

                    activeProjectCompanyKey: null
                })
            });
        }
        const event = { action: oldAssignment ? "edited" : "assigned", timestamp: now, changedBy: window.currentUser?.uid || null, from: oldAssignment ? { userId: oldUid, userName: oldAssignment.userName || null, positionKey: oldAssignment.positionKey || null, positionName: oldAssignment.positionName || null } : null, to: { userId: newUid, userName: assignment.userName, positionKey, positionName } };
        await fetch(`${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/projects/${encodeURIComponent(selectedProjectKey)}/assignmentHistory/${historyKey()}.json`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event) });
        await renderProjectAdministration();
    } catch (error) { console.error(error); alert(projectText("assignmentSaveError", "Assignment could not be saved.")); }
}

async function removeProjectAssignment(uid, assignment) {
    if (!confirm(projectText("confirmRemoveAssignment", "Remove this worker from the project?"))) return;
    try {
        const now = Date.now();
        const del = await fetch(`${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/projects/${encodeURIComponent(selectedProjectKey)}/assignments/${encodeURIComponent(uid)}.json`, { method: "DELETE" });
        if (!del.ok) throw new Error("Assignment delete failed");
        await fetch(`${FIREBASE_URL}/users/${encodeURIComponent(uid)}.json`, {
            method: "PATCH", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ activeProject: null, activeProjectName: null, projectPosition: null,projectPositionName: null, activeProjectCompanyKey: null })
        });
        const event = { action: "removed", timestamp: now, changedBy: window.currentUser?.uid || null, from: { userId: uid, userName: assignment?.userName || null, positionKey: assignment?.positionKey || null, positionName: assignment?.positionName || null }, to: null };
        await fetch(`${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/projects/${encodeURIComponent(selectedProjectKey)}/assignmentHistory/${historyKey()}.json`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event) });
        await renderProjectAdministration();
    } catch (error) { console.error(error); alert(projectText("assignmentDeleteError", "Worker could not be removed.")); }
}

async function removeProjectPosition(positionKey, positionName, assignments) {
    if (Object.values(assignments || {}).some(a => a?.positionKey === positionKey)) { alert(projectText("positionHasWorkers", "Remove or edit assigned workers before removing this position.")); return; }
    const msg = projectText("confirmRemoveProjectPosition", 'Remove position “{name}” from this project?').replace("{name}", positionName);
    if (!confirm(msg)) return;
    try {
        const res = await fetch(`${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/projects/${encodeURIComponent(selectedProjectKey)}/positions/${encodeURIComponent(positionKey)}.json`, { method: "DELETE" });
        if (!res.ok) throw new Error("Project position delete failed"); await renderProjectAdministration();
    } catch (error) { console.error(error); alert(projectText("projectPositionDeleteError", "Position could not be removed.")); }
}

async function addProject() {
    if (!selectedProjectCompanyKey || !selectedProjectCompanyData) return;
    const companyId = String(selectedProjectCompanyData.companyId || "").trim().toUpperCase();
    if (!companyId) { alert(projectText("projectCompanyIdMissing", "This company has no Company ID.")); return; }
    const projectNumber = prompt(projectText("newProjectNumberPrompt", "Internal project number:")); if (!projectNumber?.trim()) return;
    const normalizedNumber = normalizeProjectNumber(projectNumber), projectReference = `${companyId}.${normalizedNumber}`, projectId = firebaseProjectKey(companyId, normalizedNumber);
    const name = prompt(projectText("newProjectNamePrompt", "Project name:")); if (!name?.trim()) return;
    const location = prompt(projectText("newProjectLocationPrompt", "Location:")); if (!location?.trim()) return;
    const startDate = prompt(projectText("newProjectStartPrompt", "Start date (YYYY-MM-DD):"), new Date().toISOString().slice(0, 10)); if (!startDate?.trim()) return;
    const endDate = prompt(projectText("newProjectEndPrompt", "End date (YYYY-MM-DD, optional):"), "") || "";
    try {
        const check = await fetch(`${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/projects.json`); if (!check.ok) throw new Error("Project check failed.");
        const projects = await check.json() || {};
        if (projects[projectId] || Object.values(projects).some(p => String(p?.projectReference || "").toLowerCase() === projectReference.toLowerCase() || String(p?.projectNumber || "").toLowerCase() === normalizedNumber.toLowerCase())) { alert(projectText("projectNumberExists", "Project number already exists.")); return; }
        const response = await fetch(`${FIREBASE_URL}/companies/${selectedProjectCompanyKey}/projects/${encodeURIComponent(projectId)}.json`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim(), projectNumber: normalizedNumber, projectReference, location: location.trim(), startDate: startDate.trim(), endDate: endDate.trim() || null, active: true, createdAt: Date.now(), createdBy: window.currentUser?.uid || null, positions: {}, assignments: {} }) });
        if (!response.ok) throw new Error("Project save failed."); await openCompanyProjects(selectedProjectCompanyKey, selectedProjectCompanyData, window.currentUserRole === "programer");
    } catch (error) { console.error(error); alert(projectText("projectSaveError", "Project could not be saved.")); }
}

function showProjectError(message) { const { list } = projectParts(); if (list) list.textContent = message; }
function closeProjectManagement() {
    const { modal, title, list, addButton } = projectParts(); if (modal) modal.style.display = "none";
    if (title) { title.className = ""; title.textContent = projectText("projectsTitle", "PROJECTS"); } if (list) list.className = "";
    if (addButton) { addButton.textContent = "+"; addButton.onclick = addProject; addButton.style.display = "none"; }
    selectedProjectCompanyKey = null; selectedProjectCompanyData = null; selectedProjectKey = null; selectedProjectData = null;
}

async function getEligibleProjectsForCurrentUser() {
    const uid = window.currentUser?.uid;
    if (!uid) return [];

    const response = await window.firebaseFetch(`${FIREBASE_URL}/companies.json`, { cache: "no-store" });
    if (!response.ok) throw new Error("Companies could not be loaded.");
    const companies = await response.json() || {};
    const eligible = [];

    Object.entries(companies).forEach(([companyKey, company]) => {
        Object.entries(company?.projects || {}).forEach(([projectKey, project]) => {
            const assignment = project?.assignments?.[uid];
            if (!assignment || project?.active === false) return;
            eligible.push({
                companyKey,
                projectKey,
                projectReference: project?.projectReference || projectKey,
                projectName: project?.name || "",
                positionKey: assignment?.positionKey || "",
                positionName: assignment?.positionName || ""
            });
        });
    });

    return eligible.sort((a, b) => a.projectReference.localeCompare(b.projectReference, undefined, { numeric: true }));
}

async function refreshActiveProjectChooser() {
    const button = document.getElementById("changeProjectButton");
    if (!button) return;
    button.style.display = "none";

    try {
        const projects = await getEligibleProjectsForCurrentUser();
        button.style.display = projects.length > 1 ? "inline-block" : "none";
    } catch (error) {
        console.error("Active project chooser refresh failed:", error);
    }
}

async function openActiveProjectChooser() {
    try {
        const projects = await getEligibleProjectsForCurrentUser();
        if (!projects.length) {
            alert(projectText("noEligibleProjects", "No assigned projects available."));
            return;
        }
        if (projects.length === 1) {
            await setActiveProject(projects[0]);
            return;
        }

        const current = window.currentUserData?.activeProject || "";
        const lines = projects.map((project, index) =>
            `${index + 1}. ${project.projectReference}${project.projectName ? ` · ${project.projectName}` : ""}${project.projectReference === current ? " ✓" : ""}`
        );
        const answer = prompt(`PROJEKT\n\n${lines.join("\n")}\n\n1-${projects.length}:`);
        if (answer === null) return;
        const selected = projects[Number(answer) - 1];
        if (!selected) {
            alert(projectText("projectSelectionInvalid", "Invalid project selection."));
            return;
        }
        await setActiveProject(selected);
    } catch (error) {
        console.error("Active project chooser failed:", error);
        alert(projectText("projectLoadError", "Projects could not be loaded."));
    }
}

async function setActiveProject(project) {
    const uid = window.currentUser?.uid;
    if (!uid || !project) return;

    const update = {
        activeProject: project.projectReference,
        activeProjectName: project.projectName,
        projectPosition: project.positionKey,
        projectPositionName: project.positionName,
        activeProjectCompanyKey: project.companyKey
    };

    const response = await window.firebaseFetch(`${FIREBASE_URL}/users/${encodeURIComponent(uid)}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(update)
    });
    if (!response.ok) throw new Error("Active project save failed.");

    window.currentUserData = { ...(window.currentUserData || {}), ...update };
    if (typeof updateUserStateText === "function") {
        const records = typeof getUserRecords === "function" ? await getUserRecords(uid) : [];
        const lastWork = [...records].reverse().find(record => ["START", "STOP", "PAUSE", "ENDE_PAUSE"].includes(record.type));
        updateUserStateText(lastWork?.type || "STOP");
    }
    await refreshActiveProjectChooser();
}

window.getEligibleProjectsForCurrentUser = getEligibleProjectsForCurrentUser;
window.refreshActiveProjectChooser = refreshActiveProjectChooser;
window.openActiveProjectChooser = openActiveProjectChooser;
window.setActiveProject = setActiveProject;
