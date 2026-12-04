(() => {
    // Keep the existing, keyboard-accessible action as the single source of navigation.
    window.bindRowOpen = function (row, primary) {
        row.classList.add("demo-open-row");
        row.addEventListener("click", event => {
            if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
                event.target.closest?.("button, a, input, select, textarea, label, details, [role=button], [role=link], [contenteditable]")) return;
            const selection = document.getSelection();
            if (selection?.type === "Range" && selection.anchorNode && row.contains(selection.anchorNode)) return;
            if (!primary.disabled && primary.getAttribute("aria-disabled") !== "true") primary.click();
        });
    };
})();
