/* Header shortcuts use the existing workspace actions. */
(function () {
    "use strict";
    const menu = document.getElementById("workspaceMenu");
    if (!menu) return;
    const stats = menu.querySelector('[data-menu-target="usageButton"]');

    function updateStatisticsVisibility() {
        const original = document.getElementById("usageButton");
        stats.hidden = !original || original.style.display === "none" || original.hidden;
    }

    menu.addEventListener("toggle", updateStatisticsVisibility);
    menu.addEventListener("click", event => {
        const button = event.target.closest("[data-menu-target]");
        if (!button) return;
        const original = document.getElementById(button.dataset.menuTarget);
        if (!original) return;
        menu.open = false;
        original.click();
    });
    document.addEventListener("click", event => {
        if (!menu.contains(event.target)) menu.open = false;
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && menu.open) {
            menu.open = false;
            menu.querySelector("summary").focus();
        }
    });
})();
