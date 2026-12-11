// Project assignment drafts live in this browser tab.
(() => {
    const drafts = new WeakMap();
    const exampleLead = "demo_board_foreman";
    const accessLevels = ["radnik", "grupovodja", "voditelj", "supervizor", "moderator", "direktor", "admin"];

    window.renderCompanyPersonLabel = (label, person) => {
        const name = person?.accessRoleId==="radnik" && typeof person.position==="string" ? person.position.trim() : "";
        if (name) {
            delete label.dataset.i18n;
            label.textContent=name;
            return label;
        }
        return localizeText(label,"demoRole_"+(person?.accessRoleId || "radnik"));
    };

    window.isDemoProjectAssignmentActive = assignment => Boolean(assignment) && assignment.active !== false;

    function isMember(project, id) {
        if (project.assignments?.[id]?.active === false) return false;
        const team = project.demoBoard || project.team;
        if (!team) return window.isDemoProjectAssignmentActive(project.assignments?.[id]);
        return [team.supervisor, team.manager, team.secondManager, team.warehouseKeeper].includes(id)
            || [team.leads, team.workers, team.ungroupedWorkers].some(group => Object.hasOwn(group || {}, id));
    }

    function isActive(project) {
        return window.isWerkregieProjectActive(project);
    }

    function datesOverlap(first, second) {
        // Missing dates are open-ended; matching boundary days count as overlap.
        return !(first.plannedEnd && second.plannedStart && first.plannedEnd < second.plannedStart)
            && !(second.plannedEnd && first.plannedStart && second.plannedEnd < first.plannedStart);
    }

    window.confirmDemoProjectAssignment = (company, projectId, employeeId, target = company.projects?.[projectId] || {}) => {
        if (!company.employees?.[employeeId] || company.employeeArchive?.[employeeId] === true || !isActive(target)) return false;
        const conflicts = Object.entries(company.projects || {}).filter(([id, project]) =>
            id !== projectId && isActive(project) && isMember(project, employeeId) && datesOverlap(target, project));
        if (!conflicts.length) return true;
        const projects = conflicts.map(([, project]) => {
            const period = [project.plannedStart, project.plannedEnd];
            return "• " + project.name + (period.some(Boolean) ? " (" + period.map(date => date || "…").join(" – ") + ")" : "");
        }).join("\n");
        const message = t("demoBoardAssignmentConflict").replace(/\{(person|projects)\}/g,
            (_, key) => key === "person" ? company.employees[employeeId].displayName : projects);
        return window.confirm(message);
    };

    function removeFromDraft(draft, person) {
        if (draft.supervisor === person) draft.supervisor = null;
        if (draft.manager === person) { draft.manager = draft.secondManager; draft.secondManager = null; }
        else if (draft.secondManager === person) draft.secondManager = null;
        if (draft.warehouseKeeper === person) draft.warehouseKeeper = null;
        draft.workers.delete(person);
        draft.ungroupedWorkers.delete(person);
        if (!draft.leads.delete(person)) return;
        const remaining = draft.leads.size === 1 ? [...draft.leads][0] : null;
        for (const [worker, lead] of draft.workers) {
            if (lead !== person) continue;
            if (draft.leads.size > 1) {
                draft.workers.delete(worker);
                draft.ungroupedWorkers.add(worker);
            }
            else draft.workers.set(worker, remaining);
        }
    }

    window.invalidateDemoProjectBoard = project => drafts.delete(project);

    window.getDemoWarehouseAccess = function (company, id, accessRoles, employee = company.employees[id]) {
        if (!employee) return false;
        const role = employee.accessRoleId;
        const companyDefault = window.companyAccessAllows?.(company.accessPolicy, role, "warehouse") ??
            (company.accessPolicy?.[role]?.warehouse ?? (accessLevels.indexOf(role) >= 1));
        return (employee.accessOverrides?.warehouse ?? companyDefault) === true;
    };

    function element(tag, text, className) {
        const node = document.createElement(tag);
        if (text) node.textContent = text;
        if (className) node.className = className;
        return node;
    }

    window.renderDemoProjectBoard = function (company, projectId, container, accessRoles = {}, onChange = () => {},
        { includeExampleLead = true, stacked = false, assignmentCompany = company, assignmentDates = () => company.projects[projectId], scoped = null } = {}) {
        const project = company.projects[projectId];
        const isAvailable = id => (assignmentCompany.employeeArchive || company.employeeArchive)?.[id] !== true;
        const employees = {
            ...company.employees,
            ...(includeExampleLead ? { [exampleLead]: { displayName: "Toni Ogledni", accessRoleId: "grupovodja" } } : {})
        };
        const ids = Object.entries(project.assignments || {})
            .filter(([id, assignment]) => employees[id] && isAvailable(id) && window.isDemoProjectAssignmentActive(assignment))
            .map(([id]) => id);
        const roleOf = id => employees[id]?.accessRoleId;
        const hasAccessLevel = (id, minimum) => accessLevels.indexOf(roleOf(id)) >= accessLevels.indexOf(minimum);
        const canUseWarehouse = id => window.getDemoWarehouseAccess(company, id, accessRoles, employees[id]);
        let draft = scoped ? null : drafts.get(project);

        function savedDraft(saved) {
            const value = {
                supervisor: saved.supervisor || null,
                manager: saved.manager || null,
                secondManager: saved.secondManager || null,
                warehouseKeeper: saved.warehouseKeeper || null,
                leads: new Set(Object.keys(saved.leads || {})),
                workers: new Map(Object.entries(saved.workers || {}).map(([id, lead]) => [id, lead || null])),
                ungroupedWorkers: new Set(Object.keys(saved.ungroupedWorkers || {}))
            };
            for (const [id, assignment] of Object.entries(project.assignments || {})) {
                if (assignment.active === false) removeFromDraft(value, id);
            }
            return value;
        }
        if (!draft && (project.demoBoard || project.team)) {
            draft = savedDraft(project.demoBoard || project.team);
            if (!scoped) drafts.set(project,draft);
        }

        if (!draft) {
            const ungroupedWorkers = new Set(ids.filter(id => project.assignments[id].addedFromProfile));
            const existing = ids.filter(id => !ungroupedWorkers.has(id));
            const workers = new Map(existing.filter(id => roleOf(id) === "radnik").map(id => [id, null]));
            const leads = new Set(existing.filter(id => roleOf(id) === "grupovodja"));
            const supervisor = existing.find(id => roleOf(id) === "supervizor") || null;
            const knownManagers = existing.filter(id => roleOf(id) === "voditelj");
            let manager = knownManagers[0] || null;
            const secondManager = knownManagers[1] || null;
            for (const id of workers.keys()) {
                const lead = employees[id].foremanEmployeeId;
                if (roleOf(lead) !== "grupovodja" || project.assignments?.[lead]?.active === false) continue;
                leads.add(lead);
                workers.set(id, lead);
                const linkedManager = employees[lead].managerEmployeeId;
                if (!manager && roleOf(linkedManager) === "voditelj" && project.assignments?.[linkedManager]?.active !== false) {
                    manager = linkedManager;
                }
            }
            const warehouseKeeper = canUseWarehouse(project.warehouseKeeperEmployeeId)
                ? project.warehouseKeeperEmployeeId
                : null;
            draft = { supervisor, manager, secondManager, leads, workers, warehouseKeeper, ungroupedWorkers };
            if (!scoped) drafts.set(project,draft);
        }
        if (draft.warehouseKeeper && !canUseWarehouse(draft.warehouseKeeper)) draft.warehouseKeeper = null;

        let dragged = null;
        let selected = null;
        let saving = false;
        let query = "";
        const message = element("p", "", "demo-board-status");
        message.setAttribute("role", "status");

        function stageBoard() {
            onChange({
                supervisor: draft.supervisor || "",
                manager: draft.manager || "",
                secondManager: draft.secondManager || "",
                warehouseKeeper: draft.warehouseKeeper || "",
                leads: Object.fromEntries([...draft.leads].map(id => [id, true])),
                workers: Object.fromEntries([...draft.workers].map(([id, lead]) => [id, lead || ""])),
                ungroupedWorkers: Object.fromEntries([...draft.ungroupedWorkers].map(id => [id, true]))
            });
        }

        const canManage = person => Boolean(employees[person]) && isAvailable(person) && (!scoped || (scoped.canManage(person) && draft.warehouseKeeper!==person));
        const roleForTarget = {supervisor:"supervizor",manager:"voditelj",leads:"grupovodja",direct:"radnik"};
        const managerSlots = () => [draft.manager, draft.secondManager];
        const assignedManager = () => managerSlots().find(id => id && isAvailable(id));
        const fullManagers = () => managerSlots().every(id => id && isAvailable(id));
        function canDrop(person,target) {
            if (person && (!canManage(person) || (draft.leads.has(target) && !isAvailable(target)))) return false;
            if (target==="manager" && person && fullManagers() && !managerSlots().includes(person)) return false;
            if (!scoped) return true;
            if (saving || target==="warehouse" || target==="ungrouped") return false;
            if (!person) return (target==="pool" || target==="direct" || draft.leads.has(target) ||
                Object.values(employees).some(employee=>employee.accessRoleId===roleForTarget[target])) &&
                Object.keys(employees).some(id=>canManage(id) && canDrop(id,target));
            if (!canManage(person)) return false;
            if (target==="pool") return [draft.supervisor,...managerSlots()].includes(person) ||
                draft.leads.has(person) || draft.workers.has(person) || draft.ungroupedWorkers.has(person);
            if (target==="supervisor" && draft.supervisor && draft.supervisor!==person) return false;
            const targetRole = Object.hasOwn(roleForTarget,target) ? roleForTarget[target] :
                draft.leads.has(target) && isAvailable(target) && roleOf(target)==="grupovodja" ? "radnik" : null;
            return Boolean(targetRole && roleOf(person)===targetRole);
        }
        async function scopedMove(person,target) {
            if (saving) return;
            if (!canDrop(person,target)) { message.textContent=t("demoBoardInvalid"); return; }
            const operation=target==="pool" ? "remove" : "assign";
            if (operation==="assign" && !canDrop(person,"pool") &&
                !window.confirmDemoProjectAssignment(assignmentCompany,projectId,person,assignmentDates())) {
                message.textContent=t("demoBoardAssignmentCancelled");
                return;
            }
            saving=true;
            container.setAttribute("aria-busy","true");
            message.textContent=t("projectReportLoading");
            try {
                const saved=await scoped.save(person,operation,Object.hasOwn(roleForTarget,target) || operation==="remove" ? "" : target);
                if (!saved) return;
                draft=savedDraft(saved);
                selected=null;
                message.textContent=t("demoBoardMoved");
            } catch(error) {
                message.textContent=t(({"permission-denied":"projectReportApprovalDenied",
                    "seat-occupied":"projectTeamSeatOccupied","assignment-changed":"projectTeamChanged"})[error.message] ||
                    "managedProjectEditError");
            } finally {
                saving=false;
                container.removeAttribute("aria-busy");
                if (container.isConnected) render();
            }
        }

        function move(person, target) {
            if (!canDrop(person,target)) {
                selected = null;
                message.textContent = t("demoBoardInvalid");
                render();
                return;
            }
            if (scoped) { void scopedMove(person,target); return; }
            const eligible = target === "supervisor" ? hasAccessLevel(person, "supervizor")
                : target === "manager" ? roleOf(person) === "voditelj"
                : target === "warehouse" ? canUseWarehouse(person)
                : target === "leads" ? hasAccessLevel(person, "grupovodja")
                : hasAccessLevel(person, "radnik") && (target === "ungrouped"
                    || (target === "direct" && assignedManager()) || draft.leads.has(target));
            const alreadyOnBoard = [draft.supervisor, ...managerSlots(), draft.warehouseKeeper].includes(person)
                || draft.leads.has(person) || draft.workers.has(person) || draft.ungroupedWorkers.has(person);
            if (target !== "pool" && eligible && !alreadyOnBoard
                && !window.confirmDemoProjectAssignment(assignmentCompany, projectId, person, assignmentDates())) {
                message.textContent = t("demoBoardAssignmentCancelled");
                return;
            }
            if (target === "pool") {
                removeFromDraft(draft, person);
            } else if (target === "supervisor" && hasAccessLevel(person, "supervizor")) {
                draft.supervisor = person;
            } else if (target === "manager" && roleOf(person) === "voditelj") {
                if (!managerSlots().includes(person)) {
                    if (!assignedManager() || !draft.manager || !isAvailable(draft.manager)) draft.manager = person;
                    else draft.secondManager = person;
                }
            } else if (target === "warehouse") {
                if (!canUseWarehouse(person)) {
                    message.textContent = t("demoWarehouseDenied");
                    return;
                }
                draft.warehouseKeeper = person;
            } else if (target === "leads" && hasAccessLevel(person, "grupovodja")) {
                draft.leads.add(person);
            } else if (target === "ungrouped" && hasAccessLevel(person, "radnik")) {
                draft.workers.delete(person);
                draft.ungroupedWorkers.add(person);
            } else if (target === "direct" && hasAccessLevel(person, "radnik") && assignedManager()) {
                draft.ungroupedWorkers.delete(person);
                draft.workers.set(person, null);
            } else if (draft.leads.has(target) && hasAccessLevel(person, "radnik")) {
                draft.ungroupedWorkers.delete(person);
                draft.workers.set(person, target);
            } else {
                message.textContent = t("demoBoardInvalid");
                return;
            }
            selected = null;
            stageBoard();
            message.textContent = t("demoBoardMoved");
            render();
        }

        function card(id) {
            const person = employees[id];
            const button = element("button", person.displayName, "demo-board-card");
            button.type = "button";
            button.draggable = canManage(id);
            button.disabled = !canManage(id);
            button.setAttribute("aria-pressed", String(selected === id));
            button.appendChild(window.renderCompanyPersonLabel(element("small"),person));
            if (person.accessRoleId === "radnik" && canUseWarehouse(id)) {
                button.appendChild(localizeText(element("small"), "demoWarehouseGranted"));
            }
            button.addEventListener("dragstart", event => {
                if (!canManage(id) || saving) { event.preventDefault(); return; }
                dragged = id;
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", id);
            });
            button.addEventListener("dragend", () => { dragged = null; });
            button.addEventListener("click", () => {
                if (!canManage(id) || saving) return;
                selected = selected === id ? null : id;
                for (const entry of container.querySelectorAll(".demo-board-card")) {
                    entry.setAttribute("aria-pressed", String(entry.dataset.employee === selected));
                }
            });
            button.dataset.employee = id;
            return button;
        }

        function lane(target, title, people, localized = true) {
            const zone = element("section", "", "demo-board-lane");
            const heading = element("button", "", "demo-board-target");
            if (localized) localizeText(heading, title);
            else heading.textContent = title;
            heading.type = "button";
            if (scoped) heading.disabled = !canDrop(null,target);
            heading.addEventListener("click", () => { if (selected) move(selected, target); });
            zone.appendChild(heading);
            people.filter(isAvailable).forEach(id => zone.appendChild(card(id)));
            zone.addEventListener("dragover", event => {
                if (dragged && canDrop(dragged,target)) event.preventDefault();
            });
            zone.addEventListener("drop", event => {
                if (!dragged) return;
                event.preventDefault();
                event.stopPropagation();
                const person = dragged;
                dragged = null;
                move(person, target);
            });
            return zone;
        }

        function render() {
            const board = element("div", "", stacked ? "demo-board demo-board-stacked" : "demo-board");
            const pool = lane("pool", "demoBoardPool", []);
            const search = element("input");
            search.type = "search";
            search.placeholder = t("demoBoardSearch");
            search.setAttribute("aria-label", t("demoBoardSearch"));
            search.setAttribute("data-i18n-placeholder", "demoBoardSearch");
            search.setAttribute("data-i18n-aria-label", "demoBoardSearch");
            search.value = query;
            const people = element("div", "", "demo-board-people");
            function filterPeople() {
                const locale = window.currentLanguage || "de";
                const term = query.trim().toLocaleLowerCase(locale);
                const assignedHere = new Set([draft.supervisor, draft.manager, draft.secondManager, draft.warehouseKeeper,
                    ...draft.leads, ...draft.workers.keys(), ...draft.ungroupedWorkers]);
                const otherProjects = Object.entries(assignmentCompany.projects || {})
                    .filter(([id, other]) => id !== projectId && isActive(other))
                    .map(([, other]) => other);
                const free = [], assigned = [];
                const matches = Object.keys(employees)
                    .filter(id => isAvailable(id) && canManage(id) && employees[id].displayName.toLocaleLowerCase(locale).includes(term))
                    .sort((a, b) => employees[a].displayName.localeCompare(employees[b].displayName, locale, { sensitivity: "base" }) ||
                        a.localeCompare(b));
                for (const id of matches) {
                    const hasProject = assignedHere.has(id) || otherProjects.some(other => isMember(other, id));
                    (hasProject ? assigned : free).push(card(id));
                }
                const divider = localizeText(element("div", "", "demo-board-assigned-divider"), "demoBoardAlreadyAssigned");
                people.replaceChildren(...free, ...(assigned.length ? [divider, ...assigned] : []));
            }
            search.addEventListener("input", () => { query = search.value; filterPeople(); });
            filterPeople();
            pool.append(search, people);
            const leadership = element("div", "", "demo-board-leadership");
            const warehouse = lane("warehouse", "demoWarehouseKeeper", draft.warehouseKeeper ? [draft.warehouseKeeper] : []);
            if (draft.warehouseKeeper && !scoped) {
                const remove = localizeText(element("button", "", "demo-board-target"), "demoWarehouseRemove");
                remove.type = "button";
                remove.addEventListener("click", () => {
                    draft.warehouseKeeper = null;
                    stageBoard();
                    message.textContent = t("demoBoardMoved");
                    render();
                });
                warehouse.appendChild(remove);
            }
            const supervisor = lane("supervisor", "demoRole_supervizor", draft.supervisor ? [draft.supervisor] : []);
            const manager = lane("manager", "projectTeamManagers", managerSlots().filter(Boolean));
            const leads = lane("leads", "demoBoardLeads", [...draft.leads]);
            const direct = [...draft.workers.keys()].filter(id => !draft.workers.get(id));
            const directlyAssigned = lane("direct", "demoBoardDirect", direct);

            const groups = element("div", "", "demo-board-groups");
            groups.appendChild(lane("ungrouped", "demoBoardWorkers", [...draft.ungroupedWorkers]));
            for (const lead of [...draft.leads].filter(isAvailable)) {
                const workers = [...draft.workers.keys()].filter(id => draft.workers.get(id) === lead);
                groups.appendChild(lane(lead, employees[lead].displayName, workers, false));
            }
            if (stacked) {
                leadership.append(supervisor, manager, leads, warehouse);
                groups.prepend(directlyAssigned);
                board.append(leadership, pool, groups);
            } else {
                const assignment = element("div", "", "demo-board-assignment");
                const supervisorColumn = element("div", "", "demo-board-manager");
                const managerColumn = element("div", "", "demo-board-manager");
                supervisorColumn.append(supervisor, warehouse);
                managerColumn.append(manager, directlyAssigned);
                leadership.append(supervisorColumn, managerColumn, leads);
                assignment.append(leadership, groups);
                board.append(pool, assignment);
            }
            container.replaceChildren(localizeText(element("p"), "demoBoardHelp"), message, board);
        }

        render();
    };
})();
