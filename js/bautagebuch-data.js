(function (root, factory) {
    const api = factory();
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.BautagebuchData = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
    "use strict";
    const clean = value => typeof value === "string" ? value : "";
    const emptyBook = () => ({title:"", location:"", workers:"", description:"", material:"", sources:[]});
    function normalizeBooks(value) {
        return Array.from({length:6}, (_, i) => {
            const book = value?.["book" + (i+1)] || value?.[i] || {};
            return {title:clean(book.title), location:clean(book.location), workers:clean(book.workers),
                description:clean(book.description), material:clean(book.material),
                sources:Array.isArray(book.sources) ? book.sources.filter(s => typeof s === "string") : []};
        });
    }
    function packBooks(books) {
        return Object.fromEntries(books.map((book, i) => ["book" + (i+1), {...book}]));
    }
    function entriesForDay(company, projectId, projectReference, day) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "")) return [];
        const matches = event => {
            const id = event.projectId || event.projectKey || event.projectReference;
            return id === projectId || Boolean(projectReference && id === projectReference);
        };
        const entries = [];
        for (const [employeeId, employee] of Object.entries(company.employees || {})) {
            const person = {...employee, ...company.edits?.employees?.[employeeId]?.profile};
            const name = person.displayName || [person.firstName, person.lastName].filter(Boolean).join(" ") || employeeId;
            const bucket = company.worktime?.[employeeId]?.[day.slice(0,7)]?.[day] || {};
            const events = ["events","mobileEvents"].flatMap(source =>
                Object.entries(bucket[source] || {}).flatMap(([id, event]) =>
                    Number.isSafeInteger(event?.timestamp) && event.timestamp > 0
                        ? [{...event, source, id}] : []))
                .sort((a,b) => a.timestamp-b.timestamp ||
                    ({"ENDE_PAUSE":0,"STOP":1,"START":2,"PAUSE":3}[a.type] ?? 4) -
                    ({"ENDE_PAUSE":0,"STOP":1,"START":2,"PAUSE":3}[b.type] ?? 4));
            let session = [];
            for (const event of events) {
                if (event.type === "START") { session = [event]; continue; }
                if (!session.length) continue;
                session.push(event);
                if (event.type !== "STOP" && event.type !== "REISE_START") continue;
                if (event.type === "STOP" && matches(session[0])) {
                    let elapsed = 0;
                    session.slice(0,-1).forEach((part, i) => {
                        if (["START","ENDE_PAUSE"].includes(part.type)) {
                            elapsed += Math.max(0, session[i+1].timestamp-part.timestamp);
                        }
                    });
                    const diary = event.workDiary || {};
                    entries.push({id:JSON.stringify([employeeId,event.source,event.id]), employeeId, name,
                        minutes:Math.round(elapsed/60000), floor:clean(diary.floor), area:clean(diary.area),
                        description:clean(diary.description), material:clean(diary.material)});
                }
                session = [];
            }
        }
        return entries.sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    }
    return {emptyBook, normalizeBooks, packBooks, entriesForDay};
});
