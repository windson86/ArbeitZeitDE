const test = require("node:test");
const assert = require("node:assert/strict");
const { summarize } = require("../js/project-hour-allocation.js");

test("project hours remain independent of recorded attendance", () => {
    assert.deepEqual(summarize(591, [{projectId:"project-a", minutes:600}]), {
        actualMinutes:591, allocatedMinutes:600, differenceMinutes:9
    });
});

test("multiple projects and negative differences", () => {
    assert.deepEqual(summarize(600, [{projectId:"a",minutes:240},{projectId:"b",minutes:330}]), {
        actualMinutes:600, allocatedMinutes:570, differenceMinutes:-30
    });
});

test("rejects duplicate projects and invalid minutes", () => {
    assert.throws(() => summarize(600, [{projectId:"a",minutes:1},{projectId:"a",minutes:2}]));
    assert.throws(() => summarize(600, [{projectId:"a",minutes:-1}]));
});
