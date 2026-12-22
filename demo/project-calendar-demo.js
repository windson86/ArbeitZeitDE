(() => {
    const now = new Date();
    const iso = date => date.toISOString().slice(0, 10);
    const start = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1));
    const end = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 3, 0));
    const project = {
        name: "Fiktiva Baustelle",
        plannedStart: iso(start),
        plannedEnd: iso(end),
        schedule: { enabled: true, workDays: { Mon: true, Tue: true, Wed: true, Thu: true, Fri: true } }
    };
    const people = ["Ivan Horvat", "Marko Kovač", "Anna Weber", "Thomas Fischer", "Ante Marić"]
        .map((name, index) => ({ id: String(index), name }));
    window.renderProjectCalendar(document.getElementById("calendarPreview"), project, people, () => {});
})();
