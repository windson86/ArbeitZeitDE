// Restore only navigation and project drafts in this browser tab.
(() => {
    const dataViews = new Set(["hours", "employees", "projects", "roles"]);
    const panels = {
        week: "companyWeekModule", access: "accessModule", inbox: "companyInboxModule",
        hours: "demoModule", employees: "demoModule", projects: "demoModule", roles: "demoModule"
    };
    const storageKey = () => {
        const uid = window.currentUser?.uid;
        const role = window.currentUserRole;
        return uid && role
            ? "arbeitzeit-workspace:" + JSON.stringify([uid, role, window.demoCompanySession?.companyId || ""])
            : null;
    };
    const allowed = view => Object.hasOwn(panels, view) &&
        (!document.documentElement.classList.contains("ea-access-only") || ["access", "inbox"].includes(view));
    function read() {
        const key = storageKey();
        if (!key) return {};
        try {
            const value = JSON.parse(sessionStorage.getItem(key));
            return value && typeof value === "object" && !Array.isArray(value) ? value : {};
        } catch { return {}; }
    }
    function remember(view, values, active = true) {
        const key = storageKey();
        if (!key || !allowed(view) || !document.documentElement.classList.contains("ea-web-view")) return;
        const state = read();
        // An older request finishing after a navigation may not become the active panel.
        if (!active && state.view !== view) return;
        if (active) state.view = view;
        if (values) state[view] = { ...state[view], ...values };
        // Employee drill-down is temporary; discard its old saved value too.
        if (view === "hours" && state.hours) delete state.hours.employeeId;
        try { sessionStorage.setItem(key, JSON.stringify(state)); } catch {}
    }
    async function restore() {
        const state = read();
        const view = allowed(state.view) ? state.view : null;
        if (dataViews.has(view)) return window.openDemoWorktime?.(view, { restore: true });
        if (view === "access") return window.openAccessOverview?.();
        if (view === "inbox") return window.openCompanyInbox?.();
        if (document.documentElement.classList.contains("ea-access-only")) return window.openAccessOverview?.();
        if (!view && window.hasManagedProjectDraft?.()) {
            return window.openDemoWorktime?.("projects", { restore: true, resumeLegacyDraft: true });
        }
        return window.openCompanyWeek?.();
    }
    window.webWorkspaceState = { remember, get: view => allowed(view) ? read()[view] || {} : {}, restore };
})();
