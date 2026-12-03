(() => {
    const roles = ["radnik", "grupovodja", "voditelj", "supervizor", "moderator", "direktor", "admin"];
    const defaults = {
        web: roles.slice(2),
        warehouse: roles.slice(1),
        assignedWorkers: ["grupovodja", "voditelj", "supervizor"],
        approveHours: ["voditelj"],
        printReports: roles.slice(2)
    };
    const labels = {
        web: "accessWeb", warehouse: "accessWarehouse", assignedWorkers: "accessAssignedWorkers",
        approveHours: "accessApproveHours", printReports: "accessPrintReports"
    };
    const panel = document.getElementById("accessModule");
    const content = document.getElementById("accessOverview");
    let version = 0;
    let selectedCompany;

    window.companyAccessAllows = (policy, role, capability) =>
        policy?.[role]?.[capability] ?? defaults[capability]?.includes(role) ?? false;

    const create = (tag, key) => {
        const element = document.createElement(tag);
        return key ? localizeText(element, key) : element;
    };

    function renderMatrix(companyId, policy, container, versionAtOpen) {
        const table = create("table");
        const heading = table.createTHead().insertRow();
        for (const key of ["demoAccessLabel", ...Object.values(labels)]) {
            const cell = create("th", key);
            cell.scope = "col";
            heading.append(cell);
        }

        const status = create("p");
        status.setAttribute("role", "status");
        const body = table.createTBody();
        for (const role of roles) {
            const row = body.insertRow();
            const label = create("th", `demoRole_${role}`);
            label.scope = "row";
            row.append(label);
            const editable = window.currentUserRole === "programer" ||
                (window.demoCompanySession?.companyId === companyId && window.currentUserRole === "direktor" &&
                    roles.indexOf(role) < roles.indexOf("direktor"));
            for (const [capability, key] of Object.entries(labels)) {
                const cell = row.insertCell();
                const checkbox = create("input");
                checkbox.type = "checkbox";
                checkbox.disabled = !editable;
                checkbox.checked = window.companyAccessAllows(policy, role, capability);
                const labelId = `access-${role}-${capability}`;
                const accessibleLabel = create("span");
                accessibleLabel.id = labelId;
                accessibleLabel.className = "access-cell-label";
                accessibleLabel.textContent = `${t(`demoRole_${role}`)} · ${t(key)}`;
                checkbox.setAttribute("aria-labelledby", labelId);
                checkbox.addEventListener("change", async () => {
                    const value = checkbox.checked;
                    checkbox.disabled = true;
                    localizeText(status, "accessSaving");
                    try {
                        await window.saveCompanyAccessSetting(companyId, role, capability, value);
                        if (versionAtOpen === version) localizeText(status, "accessSaved");
                    } catch (error) {
                        checkbox.checked = !value;
                        if (versionAtOpen === version) localizeText(status, "accessSaveError");
                        console.error("Save company access:", error);
                    } finally {
                        checkbox.disabled = !editable;
                    }
                });
                cell.append(accessibleLabel, checkbox);
            }
        }
        container.replaceChildren(table, status);
    }

    window.openAccessOverview = async function () {
        if (!window.currentUser?.uid || !panel || !content) return;
        const request = ++version;
        const uid = window.currentUser.uid;
        const current = () => request === version && uid === window.currentUser?.uid;
        panel.style.display = "flex";
        window.webWorkspaceState?.remember("access");
        const close = document.getElementById("closeAccessOverview");
        close.hidden = panel.parentElement?.id === "webWorkspace";
        content.replaceChildren(create("p", "demoDataLoading"));
        try {
            const companies = await window.loadAccessOverviewCompanies();
            if (!current()) return;
            const options = Object.entries(companies);
            if (!options.length) throw new Error("Missing access company.");
            const label = create("label");
            const pick = create("select");
            for (const [id, name] of options) pick.append(new Option(name, id));
            const rememberedCompany = window.webWorkspaceState?.get("access").companyId || selectedCompany;
            pick.value = Object.hasOwn(companies, rememberedCompany) ? rememberedCompany : options[0][0];
            const matrix = create("div");
            matrix.className = "access-matrix-table";
            label.append(create("span", "demoLabelCompany"), pick);
            const companyName = create("p");
            companyName.textContent = options[0][1];
            content.replaceChildren(window.currentUserRole === "programer" ? label : companyName, create("p", "accessOverviewNote"), matrix);
            let loading = 0;
            async function showCompany() {
                const change = ++loading;
                const id = pick.value;
                selectedCompany = id;
                window.webWorkspaceState?.remember("access", { companyId: id }, false);
                matrix.replaceChildren(create("p", "demoDataLoading"));
                try {
                    const policy = await window.loadCompanyAccessPolicy(id);
                    if (current() && change === loading) renderMatrix(id, policy, matrix, request);
                } catch (error) {
                    if (current() && change === loading) matrix.replaceChildren(create("p", "accessLoadError"));
                    console.error("Load company access:", error);
                }
            }
            pick.addEventListener("change", showCompany);
            await showCompany();
        } catch (error) {
            if (current()) content.replaceChildren(create("p", "accessLoadError"));
            console.error("Open company access:", error);
        }
    };

    window.closeAccessOverview = function () {
        ++version;
        if (panel) panel.style.display = "none";
        content?.replaceChildren();
    };

    window.refreshAccessOverviewLanguage = function () {
        if (panel?.style.display === "flex") void window.openAccessOverview();
    };
})();
