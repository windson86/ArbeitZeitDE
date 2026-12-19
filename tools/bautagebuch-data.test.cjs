const test = require("node:test");
const assert = require("node:assert/strict");
const data = require("../js/bautagebuch-data.js");

test("six books survive packing and missing database fields", () => {
    const books = data.normalizeBooks();
    assert.equal(books.length, 6);
    books[2].title = "Elektro";
    books[2].sources.push("record");
    const restored = data.normalizeBooks(data.packBooks(books));
    assert.equal(restored[2].title, "Elektro");
    assert.deepEqual(restored[2].sources, ["record"]);
    assert.equal(data.normalizeBooks({book1:{title:"A",sources:null}})[0].title, "A");
});

test("worker entries include only completed sessions of the selected project and day", () => {
    const day = "2026-12-19";
    const event = (type, time, projectId = "p") => ({
        type, projectId, timestamp:Date.parse(day + "T" + time + ":00Z")
    });
    const stop = {...event("STOP","10:00"),workDiary:{
        description:"Polaganje kabela",floor:"1",area:"A",material:"Kabel"
    }};
    const company = {employees:{a:{displayName:"Ana"}},worktime:{a:{"2026-12":{[day]:{
        mobileEvents:{a:event("START","07:00"),b:event("PAUSE","08:00"),
            c:event("ENDE_PAUSE","08:15"),d:stop,e:event("START","11:00","other"),
            f:event("STOP","12:00","other"),g:event("START","13:00")}
    }}}}};
    const rows = data.entriesForDay(company,"p","",day);
    assert.equal(rows.length,1);
    assert.equal(rows[0].minutes,165);
    assert.equal(rows[0].description,"Polaganje kabela");
    assert.equal(rows[0].name,"Ana");
    assert.deepEqual(data.entriesForDay(company,"p","","2026-12-20"),[]);
});
