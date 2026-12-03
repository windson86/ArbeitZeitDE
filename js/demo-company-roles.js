// Company role assignments are drafts for the demo only.
(() => {
    const hierarchy = ["admin", "direktor", "moderator", "supervizor", "voditelj", "grupovodja", "radnik"];
    const companyDrafts = new WeakMap();

    function element(tag, value, className) {
        const node = document.createElement(tag);
        if (value) node.textContent = value;
        if (className) node.className = className;
        return node;
    }

    window.renderDemoCompanyRoles = function (company, container, accountRole, onChange = () => {}) {
        const actor = accountRole === "programer" ? "admin" : accountRole;
        const actorIndex = hierarchy.indexOf(actor);
        const firstEditable = actor === "direktor" ? actorIndex : actorIndex + 1;
        const editableRoles = actorIndex < 0 ? [] : hierarchy.slice(firstEditable);
        let drafts = companyDrafts.get(company);
        if (!drafts) {
            drafts = new Map();
            companyDrafts.set(company, drafts);
        }

        const roleOf = id => drafts.get(id) || company.employees[id]?.accessRoleId;
        const canMove = id => editableRoles.length > 1 && editableRoles.includes(roleOf(id));
        const canAssign = (id, role) => canMove(id) && editableRoles.includes(role) && roleOf(id) !== role;
        let selected = null;
        let dragged = null;
        const feedback = element("p", "", "demo-board-status");
        feedback.setAttribute("role", "status");

        function assign(id, role) {
            if (!canAssign(id, role)) return;
            drafts.set(id, role);
            onChange(id, role);
            selected = null;
            dragged = null;
            feedback.textContent = t("demoRolesChanged");
            render();
            container.querySelector(`[data-role="${role}"] .demo-board-target`)?.focus();
        }

        function card(id) {
            const button = element("button", company.employees[id].displayName, "demo-board-card");
            button.type = "button";
            button.disabled = !canMove(id);
            button.draggable = !button.disabled;
            button.dataset.employee = id;
            button.setAttribute("aria-pressed", String(selected === id));
            button.addEventListener("click", () => {
                selected = selected === id ? null : id;
                for (const other of container.querySelectorAll(".demo-board-card")) {
                    other.setAttribute("aria-pressed", String(other.dataset.employee === selected));
                }
            });
            button.addEventListener("dragstart", event => {
                if (!canMove(id)) return;
                dragged = id;
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", id);
            });
            button.addEventListener("dragend", () => { dragged = null; });
            return button;
        }

        function render() {
            const board = element("div", "", "demo-company-roles");
            const leadership = element("div", "", "demo-company-leadership");
            board.appendChild(leadership);
            const description = editableRoles.length
                ? `${t("demoRolesAccount")} ${t(`demoRole_${actor}`)} · ${t("demoRolesEditable")} ${editableRoles.map(role => t(`demoRole_${role}`)).join(", ")}`
                : t("demoRolesReadOnly");
            const companyRoles = hierarchy.filter(role => role !== "admin");
            for (const role of companyRoles) {
                const lane = element("section", "", "demo-board-lane");
                const name = t(`demoRole_${role}`);
                if (editableRoles.includes(role)) {
                    lane.dataset.role = role;
                    lane.classList.add("demo-role-editable");
                    const target = element("button", name, "demo-board-target");
                    target.type = "button";
                    target.addEventListener("click", () => assign(selected, role));
                    lane.appendChild(target);
                    lane.addEventListener("dragover", event => {
                        if (canAssign(dragged, role)) event.preventDefault();
                    });
                    lane.addEventListener("drop", event => {
                        if (!dragged) return;
                        event.preventDefault();
                        assign(dragged, role);
                    });
                } else {
                    lane.appendChild(element("h4", name, "demo-role-heading"));
                }
                const cards = role === "radnik" ? element("div", "", "demo-company-workers") : lane;
                for (const id of Object.keys(company.employees).filter(id => roleOf(id) === role && company.employeeArchive?.[id] !== true)) {
                    cards.appendChild(card(id));
                }
                if (role === "radnik") {
                    lane.appendChild(cards);
                    board.appendChild(lane);
                } else {
                    leadership.appendChild(lane);
                }
            }
            container.replaceChildren(element("h3", t("demoRolesTitle")), element("p", description), feedback, board);
        }

        render();
    };
})();
