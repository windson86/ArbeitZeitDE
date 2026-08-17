/*
 * ArbeitZeitDE EA - Reports
 *
 * programer: all companies, all workers, may edit worktime
 * editor: own company only, may edit workers inside that company
 */
(function () {
    "use strict";

    let reportsYear = new Date().getFullYear();
    let reportsMonth = new Date().getMonth();
    let activeReportsCompany = null;
    let reportsView = "companies";
    let accessSyncTimer = null;

    function text(key, fallback = "") {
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

    function sameCompany(a, b) {
        if (!a || !b) return false;
        return normalizeCompanyKey(a) === normalizeCompanyKey(b);
    }

    async function fetchJson(path) {
        const response = await fetch(`${FIREBASE_URL}${path}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await response.json();
    }

    function getReportsParts() {
        return {
            modal: document.getElementById("reportsModal"),
            title: document.getElementById("reportsTitle"),
            company: document.getElementById("reportsCompany"),
            monthControls: document.getElementById("reportsMonthControls"),
            month: document.getElementById("reportsMonth"),
            message: document.getElementById("reportsMessage"),
            list: document.getElementById("reportsList"),
            back: document.getElementById("reportsBackButton"),
            button: document.getElementById("reportsButton")
        };
    }

    function syncReportsButton() {
        const button = getReportsParts().button;
        if (!button) return;

        button.style.display = window.currentUser && ["programer", "editor"].includes(window.currentUserRole)
            ? "block"
            : "none";
    }

    function startAccessSync() {
        syncReportsButton();
        if (accessSyncTimer) return;
        accessSyncTimer = setInterval(syncReportsButton, 600);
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

        const wanted = normalizeCompanyKey(companyValue);
        const match = Object.entries(companies).find(([key, company]) =>
            normalizeCompanyKey(key) === wanted ||
            normalizeCompanyKey(company?.name) === wanted ||
            normalizeCompanyKey(company?.value) === wanted
        );

        if (!match) return null;

        return {
            key: match[0],
            name: match[1]?.name || match[1]?.value || match[0],
            data: match[1]
        };
    }

    function userBelongsToCompany(user, company) {
        if (!user?.company || !company) return false;
        return sameCompany(user.company, company.key) ||
               sameCompany(user.company, company.name) ||
               sameCompany(user.company, company.data?.name) ||
               sameCompany(user.company, company.data?.value);
    }

    function renderReportsMonthLabel() {
        const month = getReportsParts().month;
        if (!month) return;

        const locale = typeof window.getCalendarLocale === "function"
            ? window.getCalendarLocale()
            : "de-DE";

        month.textContent = new Intl.DateTimeFormat(locale, {
            month: "long",
            year: "numeric"
        }).format(new Date(reportsYear, reportsMonth, 1));
    }

    function monthTotal(records, year, month) {
        if (typeof window.calculateWorkedMilliseconds !== "function") return 0;

        const days = new Date(year, month + 1, 0).getDate();
        let total = 0;

        for (let day = 1; day <= days; day++) {
            const value = window.calculateWorkedMilliseconds(records, year, month, day);
            if (value && value > 0) total += value;
        }

        return total;
    }

    function workerName(uid, user) {
        return user?.displayName ||
            [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
            user?.email ||
            uid;
    }

    async function mapWithConcurrency(items, limit, mapper) {
        const results = new Array(items.length);
        let nextIndex = 0;

        async function worker() {
            while (true) {
                const index = nextIndex++;
                if (index >= items.length) return;
                results[index] = await mapper(items[index], index);
            }
        }

        const workers = Array.from(
            { length: Math.min(limit, Math.max(items.length, 1)) },
            () => worker()
        );

        await Promise.all(workers);
        return results;
    }

    async function showCompanies() {
        if (window.currentUserRole !== "programer") return;

        reportsView = "companies";
        activeReportsCompany = null;

        const parts = getReportsParts();
        parts.title.textContent = text("reportsTitle", "REPORTS");
        parts.company.textContent = text("reportsCompaniesTitle", "COMPANIES");
        parts.monthControls.style.display = "none";
        parts.back.style.display = "none";
        parts.message.textContent = text("reportsLoading", "Loading reports...");
        parts.list.innerHTML = "";

        try {
            const companies = await fetchJson("/companies.json") || {};
            parts.message.textContent = "";

            const entries = Object.entries(companies);
            if (!entries.length) {
                parts.message.textContent = text("companiesEmpty", "No companies available.");
                return;
            }

            entries.forEach(([key, data]) => {
                const company = {
                    key,
                    name: data?.name || data?.value || key,
                    data
                };

                const button = document.createElement("button");
                button.type = "button";
                button.className = "report-company-button";
                button.textContent = company.name;
                button.onclick = () => showCompanySummary(company);
                parts.list.appendChild(button);
            });
        } catch (error) {
            console.error("Reports company load error:", error);
            parts.message.textContent = text("reportsLoadError", "Reports could not be loaded.");
        }
    }

    async function getEditorCompany() {
        const currentUser = window.currentUser;
        if (!currentUser) return null;

        const profile = await window.WorktimeStore.getUserProfile(currentUser.uid);
        if (!profile?.company) {
            throw new Error("EDITOR_COMPANY_MISSING");
        }

        const companies = await fetchJson("/companies.json") || {};
        const company = resolveCompany(companies, profile.company);

        if (!company) {
            throw new Error("EDITOR_COMPANY_NOT_FOUND");
        }

        return company;
    }

    async function showCompanySummary(company) {
        if (!company) return;

        reportsView = "company";
        activeReportsCompany = company;

        const parts = getReportsParts();
        parts.title.textContent = text("reportsTitle", "REPORTS");
        parts.company.textContent = company.name;
        parts.monthControls.style.display = "flex";
        parts.back.style.display = window.currentUserRole === "programer" ? "block" : "none";
        parts.message.textContent = text("reportsLoading", "Loading reports...");
        parts.list.innerHTML = "";
        renderReportsMonthLabel();

        try {
            const users = await fetchJson("/users.json") || {};
            const workers = Object.entries(users)
                .filter(([, user]) => userBelongsToCompany(user, company))
                .sort((a, b) => workerName(a[0], a[1]).localeCompare(
                    workerName(b[0], b[1]),
                    undefined,
                    { sensitivity: "base" }
                ));

            parts.list.innerHTML = "";
            parts.message.textContent = "";

            const heading = document.createElement("div");
            heading.className = "reports-list-title";
            heading.textContent = text("reportsAllWorkers", "ALL WORKERS");
            parts.list.appendChild(heading);

            if (!workers.length) {
                parts.message.textContent = text("reportsNoWorkers", "No workers in this company.");
                return;
            }

            const summaries = await mapWithConcurrency(
                workers,
                4,
                async ([uid, user]) => {
                    const records = await window.WorktimeStore.getMonth(
                        uid,
                        reportsYear,
                        reportsMonth
                    );

                    return {
                        uid,
                        user,
                        total: monthTotal(records, reportsYear, reportsMonth)
                    };
                }
            );

            summaries.forEach(item => {
                const row = document.createElement("button");
                row.type = "button";
                row.className = "report-worker-row";

                const name = document.createElement("span");
                name.className = "report-worker-name";
                name.textContent = workerName(item.uid, item.user);

                const hours = document.createElement("span");
                hours.className = "report-worker-hours";
                hours.textContent = `${window.formatCalendarHours(item.total)} h`;

                row.append(name, hours);
                row.onclick = () => window.openTimeCalendar(
                    item.uid,
                    workerName(item.uid, item.user),
                    {
                        canEdit: true,
                        editContext: "reports",
                        userData: item.user
                    }
                );

                parts.list.appendChild(row);
            });
        } catch (error) {
            console.error("Reports workers load error:", error);
            parts.message.textContent = text("reportsLoadError", "Reports could not be loaded.");
        }
    }

    async function openReports() {
        if (!window.currentUser || !["programer", "editor"].includes(window.currentUserRole)) {
            alert(text("reportsAccessDenied", "Access denied."));
            return;
        }

        const parts = getReportsParts();
        if (!parts.modal) return;

        const now = new Date();
        reportsYear = now.getFullYear();
        reportsMonth = now.getMonth();
        parts.modal.style.display = "flex";

        if (window.currentUserRole === "programer") {
            await showCompanies();
            return;
        }

        try {
            const company = await getEditorCompany();
            await showCompanySummary(company);
        } catch (error) {
            console.error("Editor reports open error:", error);
            parts.monthControls.style.display = "none";
            parts.list.innerHTML = "";
            parts.company.textContent = "";
            parts.message.textContent = error.message === "EDITOR_COMPANY_MISSING"
                ? text("reportsCompanyMissing", "No company is assigned to this editor.")
                : text("reportsCompanyNotFound", "Assigned company was not found.");
        }
    }

    function closeReports() {
        const modal = getReportsParts().modal;
        if (modal) modal.style.display = "none";
        activeReportsCompany = null;
        reportsView = "companies";
        if (typeof window.refreshMainAppState === "function") {
            void window.refreshMainAppState();
        }
    }

    async function changeReportsMonth(direction) {
        reportsMonth += direction;

        if (reportsMonth < 0) {
            reportsMonth = 11;
            reportsYear--;
        }

        if (reportsMonth > 11) {
            reportsMonth = 0;
            reportsYear++;
        }

        if (activeReportsCompany) {
            await showCompanySummary(activeReportsCompany);
        }
    }

    async function reportsBackToCompanies() {
        if (window.currentUserRole === "programer") {
            await showCompanies();
        }
    }

    async function canEditReportedWorktime(targetUid) {
        if (!window.currentUser?.uid || !targetUid) return false;

        if (window.currentUserRole === "programer") {
            return true;
        }

        if (window.currentUserRole !== "editor") {
            return false;
        }

        try {
            const [editor, target] = await Promise.all([
                window.WorktimeStore.getUserProfile(window.currentUser.uid),
                window.WorktimeStore.getUserProfile(targetUid)
            ]);

            return Boolean(
                editor?.company &&
                target?.company &&
                sameCompany(editor.company, target.company)
            );
        } catch (error) {
            console.error("Report edit access check failed:", error);
            return false;
        }
    }

    window.refreshReportsLanguage = function () {
        syncReportsButton();

        const modal = getReportsParts().modal;
        if (!modal || modal.style.display !== "flex") return;

        if (reportsView === "company" && activeReportsCompany) {
            showCompanySummary(activeReportsCompany);
        } else if (window.currentUserRole === "programer") {
            showCompanies();
        }
    };

    window.openReports = openReports;
    window.closeReports = closeReports;
    window.changeReportsMonth = changeReportsMonth;
    window.reportsBackToCompanies = reportsBackToCompanies;
    window.canEditReportedWorktime = canEditReportedWorktime;

    startAccessSync();
})();
