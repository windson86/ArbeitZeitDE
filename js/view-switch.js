/* Who may switch between the mobile view (on site) and the web view (office).
   Workers (radnik, grupovodja) only use the mobile view. The office roles (supervizor, moderator,
   direktor, admin) only use the web view. The site manager (voditelj) works in both. */
(function (root) {
    "use strict";
    const switchRoles = new Set(["voditelj"]);
    const api = {
        // linkedEmployee: the web login belongs to an employee record, so the mobile view has data to show.
        canSwitch(role, linkedEmployee) {
            return role === "programer" || (Boolean(linkedEmployee) && switchRoles.has(role));
        }
    };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.ViewSwitch = api;
})(typeof window !== "undefined" ? window : globalThis);
