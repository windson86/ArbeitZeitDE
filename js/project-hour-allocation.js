/* Project totals are independent of the original attendance events. */
(function (root) {
    "use strict";

    function summarize(actualMinutes, allocations) {
        if (!Number.isSafeInteger(actualMinutes) || actualMinutes < 0 || !Array.isArray(allocations)) {
            throw new RangeError("Invalid attendance or allocations");
        }
        const projects = new Set();
        let allocatedMinutes = 0;
        for (const entry of allocations) {
            if (!entry || typeof entry.projectId !== "string" || !entry.projectId || projects.has(entry.projectId) ||
                !Number.isSafeInteger(entry.minutes) || entry.minutes < 0 || entry.minutes > 1440) {
                throw new RangeError("Invalid project allocation");
            }
            projects.add(entry.projectId);
            allocatedMinutes += entry.minutes;
        }
        const differenceMinutes = allocatedMinutes - actualMinutes;
        return { actualMinutes, allocatedMinutes, differenceMinutes };
    }

    const api = { summarize };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.ProjectHourAllocation = api;
})(typeof window !== "undefined" ? window : globalThis);
