// Keep browser history for mobile projects and employee profiles.
(() => {
    const key = "werkregieProjectRoute";
    const routes = new Map();
    const mobile = () => window.matchMedia("(max-width: 760px), (pointer: coarse)").matches;
    const owner = () => window.currentUser
        ? JSON.stringify([window.currentUser.uid, window.currentUserRole, window.demoCompanySession?.companyId || ""])
        : null;
    let active = null;
    const current = () => history.state?.[key];
    const valid = route => route && route.owner === owner();
    const find = flow => {
        const route = current();
        return valid(route) && route.flow === flow ? routes.get(route.id) : null;
    };
    const push = (route, depth) => {
        history.pushState({ ...history.state, [key]: {
            flow: route.flow, id: route.id, owner: route.owner, depth
        } }, "");
        active = route;
    };

    window.addEventListener("popstate", () => {
        const next = current();
        const route = valid(next) ? routes.get(next.id) : null;
        const previous = active;
        active = route || null;
        if (previous && previous !== route && valid(previous)) previous.home();
        if (route) (next.depth === 2 ? route.detail || route.list : route.list)();
    });

    window.projectBack = {
        open(flow, list, home) {
            if ((flow !== "employees" && !mobile()) || !owner()) return;
            let route = find(flow);
            if (!route && valid(current()) && current().flow === flow) {
                route = { ...current(), list, home };
                routes.set(route.id, route);
                active = route;
            }
            if (!route) {
                route = { id: String(Date.now()) + ":" + Math.random(), flow, owner: owner(), list, home };
                routes.set(route.id, route);
                push(route, 1);
            } else {
                route.home = home;
                if (current().depth === 1) route.list = list;
            }
        },
        bindList(flow, list) {
            const route = find(flow);
            if (route) route.list = list;
        },
        detail(flow, show, list) {
            const route = find(flow);
            if (!route) return;
            route.detail = show;
            route.list = list;
            if (current().depth === 1) push(route, 2);
        },
        back(flow, depth) {
            const route = find(flow);
            if (!route || (depth === 1 && current().depth !== 2)) return false;
            history.go(depth === 1 ? -1 : -current().depth);
            return true;
        }
    };
})();
