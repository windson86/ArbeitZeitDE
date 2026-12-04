// Project assignment drafts live in this browser tab.
(() => {
    const drafts = new WeakMap();
    const exampleLead = "demo_board_foreman";
    const accessLevels = ["radnik", "grupovodja", "voditelj", "supervizor", "moderator", "direktor", "admin"];

    window.isDemoProjectAssignmentActive = assignment => Boolean(assignment) && assignment.active !== false;

    function isMember(project, id) {
        if (project.assignments?.[id]?.active === false) return false;
        const team = project.demoBoard || project.team;
        if (!team) return window.isDemoProjectAssignmentActive(project.assignments?.[id]);
        return [team.supervisor, team.manager, team.warehouseKeeper].includes(id)
            || [team.leads, team.workers, team.ungroupedWorkers].some(group => Object.hasOwn(group || {}, id));
    }

    function isActive(project) {
        return project.active !== false && !["closed", "completed", "archived"].includes(project.status);
    }

    function datesOverlap(first, second) {
        // Missing dates are open-ended; matching boundary days count as overlap.
        return !(first.plannedEnd && second.plannedStart && first.plannedEnd < second.plannedStart)
            && !(second.plannedEnd && first.plannedStart && second.plannedEnd < first.plannedStart);
    }

    window.confirmDemoProjectAssignment = (company, projectId, employeeId, target = company.projects?.[projectId] || {}) => {
        if (!company.employees?.[employeeId] || company.employeeArchive?.[employeeId] === true || !isActive(target)) return true;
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
        if (draft.manager === person) draft.manager = null;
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
        { includeExampleLead = true, stacked = false, assignmentCompany = company, assignmentDates = () => company.projects[projectId] } = {}) {
        const project = company.projects[projectId];
        const isAvailable = id => company.employeeArchive?.[id] !== true;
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
        let draft = drafts.get(project);

        if (!draft && (project.demoBoard || project.team)) {
            const saved = project.demoBoard || project.team;
            draft = {
                supervisor: saved.supervisor || null,
                manager: saved.manager || null,
                warehouseKeeper: saved.warehouseKeeper || null,
                leads: new Set(Object.keys(saved.leads || {})),
                workers: new Map(Object.entries(saved.workers || {}).map(([id, lead]) => [id, lead || null])),
                ungroupedWorkers: new Set(Object.keys(saved.ungroupedWorkers || {}))
            };
            for (const [id, assignment] of Object.entries(project.assignments || {})) {
                if (assignment.active === false) removeFromDraft(draft, id);
            }
            drafts.set(project, draft);
        }

        if (!draft) {
            const ungroupedWorkers = new Set(ids.filter(id => project.assignments[id].addedFromProfile));
            const existing = ids.filter(id => !ungroupedWorkers.has(id));
            const workers = new Map(existing.filter(id => roleOf(id) === "radnik").map(id => [id, null]));
            const leads = new Set(existing.filter(id => roleOf(id) === "grupovodja"));
            const supervisor = existing.find(id => roleOf(id) === "supervizor") || null;
            let manager = existing.find(id => roleOf(id) === "voditelj") || null;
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
            draft = { supervisor, manager, leads, workers, warehouseKeeper, ungroupedWorkers };
            drafts.set(project, draft);
        }
        if (draft.warehouseKeeper && !canUseWarehouse(draft.warehouseKeeper)) draft.warehouseKeeper = null;

        let dragged = null;
        let selected = null;
        let query = "";
        const message = element("p", "", "demo-board-status");
        message.setAttribute("role", "status");

        function stageBoard() {
            onChange({
                supervisor: draft.supervisor || "",
                manager: draft.manager || "",
                warehouseKeeper: draft.warehouseKeeper || "",
                leads: Object.fromEntries([...draft.leads].map(id => [id, true])),
                workers: Object.fromEntries([...draft.workers].map(([id, lead]) => [id, lead || ""])),
                ungroupedWorkers: Object.fromEntries([...draft.ungroupedWorkers].map(id => [id, true]))
            });
        }

        function move(person, target) {
            const eligible = target === "supervisor" ? hasAccessLevel(person, "supervizor")
                : target === "manager" ? hasAccessLevel(person, "voditelj")
                : target === "warehouse" ? canUseWarehouse(person)
                : target === "leads" ? hasAccessLevel(person, "grupovodja")
                : hasAccessLevel(person, "radnik") && (target === "ungrouped"
                    || (target === "direct" && draft.manager) || draft.leads.has(target));
            const alreadyOnBoard = [draft.supervisor, draft.manager, draft.warehouseKeeper].includes(person)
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
            } else if (target === "manager" && hasAccessLevel(person, "voditelj")) {
                draft.manager = person;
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
            } else if (target === "direct" && hasAccessLevel(person, "radnik") && draft.manager) {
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
            button.draggable = true;
            button.setAttribute("aria-pressed", String(selected === id));
            button.appendChild(localizeText(element("small"), `demoRole_${person.accessRoleId}`));
            if (person.accessRoleId === "radnik" && canUseWarehouse(id)) {
                button.appendChild(localizeText(element("small"), "demoWarehouseGranted"));
            }
            button.addEventListener("dragstart", event => {
                dragged = id;
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", id);
            });
            button.addEventListener("dragend", () => { dragged = null; });
            button.addEventListener("click", () => {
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
            heading.addEventListener("click", () => { if (selected) move(selected, target); });
            zone.appendChild(heading);
            people.filter(isAvailable).forEach(id => zone.appendChild(card(id)));
            zone.addEventListener("dragover", event => {
                if (dragged) event.preventDefault();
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
                const matches = Object.keys(employees)
                    .filter(id => isAvailable(id) && employees[id].displayName.toLocaleLowerCase(locale).includes(term))
                    .sort((a, b) => accessLevels.indexOf(roleOf(b)) - accessLevels.indexOf(roleOf(a)) ||
                        employees[a].displayName.localeCompare(employees[b].displayName, locale));
                people.replaceChildren(...matches.map(card));
            }
            search.addEventListener("input", () => { query = search.value; filterPeople(); });
            filterPeople();
            pool.append(search, people);
            const leadership = element("div", "", "demo-board-leadership");
            const warehouse = lane("warehouse", "demoWarehouseKeeper", draft.warehouseKeeper ? [draft.warehouseKeeper] : []);
            if (draft.warehouseKeeper) {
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
            const manager = lane("manager", "demoRole_voditelj", draft.manager ? [draft.manager] : []);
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
