const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
class Element {
    constructor(tag) {
        this.tagName = tag;
        this.children = [];
        this.listeners = {};
        this.value = "";
    }
    append(...items) { items.forEach(item => this.insertBefore(item, null)); }
    insertBefore(item, before) {
        item.parent = this;
        const index = this.children.indexOf(before);
        this.children.splice(index < 0 ? this.children.length : index, 0, item);
    }
    remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); }
    contains(item) { return this === item || this.children.some(child => child.contains(item)); }
    setAttribute() {}
    get parentElement() { return this.parent; }
    focus() { this.focused = true; }
    setCustomValidity(value) { this.error = value; }
    reportValidity() { this.reported = true; }
    addEventListener(type, cb) { (this.listeners[type] ||= []).push(cb); }
    async dispatchEvent(event) {
        for (const fn of this.listeners[event.type] || []) await fn(event);
        if (event.bubbles) await this.parent?.dispatchEvent(event);
    }
    find(predicate) {
        return predicate(this) ? this : this.children.map(node => node.find(predicate)).find(Boolean);
    }
}
function harness(initial) {
    const window = {};
    vm.runInNewContext(fs.readFileSync("js/managed-project-form.js", "utf8"), {
        window, Event, console, document: {createElement: tag => new Element(tag)},
        t: key => key, localizeText: (el, key) => (el.key = key, el)
    });
    let saved;
    const form = window.buildManagedScheduleForm(initial, async value => {
        saved = JSON.parse(JSON.stringify(value));
    }, () => {});
    const find = (key, node = form) => node.find(el => el.key === key);
    const getInput = (group, key) => find(key, group).parent.children[1];
    const group = key => find(key).parent;
    const noon = group("managedScheduleMidday");
    const morning = group("managedScheduleMorning");
    const aftern = group("managedScheduleAfternoon");
    const change = el => el.dispatchEvent({type: "input", bubbles: true});
    const add = async (start, end) => {
        await find("managedScheduleAddBreak").dispatchEvent({type: "click"});
        const extras = form.children[0].children[2].children.filter(el => el.children[0]?.key === "managedScheduleExtra");
        const row = extras.at(-1);
        getInput(row, "managedScheduleBreakStart").value = start;
        getInput(row, "managedScheduleBreakEnd").value = end;
        await change(row);
        return row;
    };
    return {
        form, find, getInput, change, add,
        noon, morning, aftern,
        toggle: row => find("managedScheduleBreakEnabled", row).parent.children[0],
        submit: async () => {
            saved = undefined;
            await form.dispatchEvent({type: "submit", preventDefault() {}});
            return saved;
        }
    };
}
const existing = {
    enabled: true, workStart: "07:00", workEnd: "18:00",
    breaks: {Morning: {start: "09:00", end: "09:15"}, Midday: {start: "12:00", end: "13:00"}}
};
test("old schedules enable present slots; unchecking morning persists its removal and leaves lunch untouched", async () => {
    const ui = harness(existing);
    assert.equal(ui.toggle(ui.morning).checked, true);
    assert.equal(ui.toggle(ui.aftern).checked, false);
    assert.equal(ui.find("managedSchedulePaidLunch", ui.noon).parent.children[0].checked, false);
    const toggle = ui.toggle(ui.morning);
    toggle.checked = false;
    await ui.change(toggle);
    assert.equal(ui.getInput(ui.morning, "managedScheduleBreakStart").disabled, true);
    const saved = await ui.submit();
    assert.deepEqual(saved.breaks, {Midday: existing.breaks.Midday});
    const reopened = harness(saved);
    assert.equal(reopened.toggle(reopened.morning).checked, false);
});
test("extras save in time order; reloaded rows can be removed; a gap-free key set is saved", async () => {
    const ui = harness(existing);
    await ui.add("14:00", "14:10");
    await ui.add("08:00", "08:05");
    const saved = await ui.submit();
    assert.deepEqual(saved.breaks.Extra1, {start: "08:00", end: "08:05"});
    assert.deepEqual(saved.breaks.Extra2, {start: "14:00", end: "14:10"});
    const reopened = harness(saved);
    await reopened.find("managedScheduleRemoveBreak").dispatchEvent({type: "click"});
    const updated = await reopened.submit();
    assert.deepEqual(updated.breaks.Extra1, saved.breaks.Extra2);
    assert.equal(updated.breaks.Extra2, undefined);
});
test("no save for blank, overlapping, or out-of-hours extras", async () => {
    for (const [start, end] of [["", ""], ["12:45", "13:15"], ["06:55", "07:05"], ["17:50", "18:01"]]) {
        const ui = harness(existing);
        await ui.add(start, end);
        assert.equal(await ui.submit(), undefined, start + "-" + end);
    }
    const ui = harness(existing);
    await ui.add("08:00", "08:12");
    await ui.add("08:10", "08:20");
    assert.equal(await ui.submit(), undefined);
});
test("master switch yields the unchanged disabled shape", async () => {
    const ui = harness(existing);
    const toggle = ui.find("managedScheduleEnabled").parent.children[0];
    toggle.checked = false;
    await ui.change(toggle);
    assert.deepEqual(await ui.submit(), {enabled: false});
});



test("legacy weekdays remain selected and retain the compatible saved shape", async () => {
    const ui = harness(existing);
    for (const day of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) {
        const label = ui.form.find(el => el.tagName === "span" && el.key === "managedScheduleDay" + day);
        assert.equal(label.parent.children[0].checked, !["Sat", "Sun"].includes(day));
    }
    assert.deepEqual(await ui.submit(), existing);
});

const weekendInput = (ui, day, key) => {
    const group = ui.form.find(el => el.tagName === "legend" && el.key === "managedScheduleDay" + day).parent;
    return ui.getInput(group, key);
};
const dayCheckbox = (ui, day) => ui.form.find(el =>
    el.tagName === "span" && el.key === "managedScheduleDay" + day).parent.children[0];

test("weekend times remain separate, persist on reopen and are removed when unchecked", async () => {
    const ui = harness(existing);
    for (const [day, start, end] of [["Sat","08:00","12:00"], ["Sun","09:00","11:30"]]) {
        const box = dayCheckbox(ui, day);
        const first = weekendInput(ui, day, "managedScheduleWorkStart");
        const last = weekendInput(ui, day, "managedScheduleWorkEnd");
        assert.equal(first.disabled, true);
        box.checked = true;
        await ui.change(box);
        assert.equal(first.disabled, false);
        first.value = start;
        last.value = end;
    }
    dayCheckbox(ui, "Tue").checked = false;
    const saved = await ui.submit();
    assert.deepEqual(saved.workDays, {Mon:true,Wed:true,Thu:true,Fri:true,Sat:true,Sun:true});
    assert.deepEqual(saved.weekend, {Sat:{start:"08:00",end:"12:00"},Sun:{start:"09:00",end:"11:30"}});
    assert.deepEqual(saved.breaks, existing.breaks);
    const reopened = harness(saved);
    assert.equal(dayCheckbox(reopened,"Tue").checked,false);
    assert.equal(weekendInput(reopened,"Sun","managedScheduleWorkEnd").value,"11:30");
    dayCheckbox(reopened,"Sat").checked = false;
    await reopened.change(dayCheckbox(reopened,"Sat"));
    assert.deepEqual((await reopened.submit()).weekend, {Sun:saved.weekend.Sun});
});

test("weekend-only schedule needs no weekday hours and rejects invalid or missing times", async () => {
    const ui = harness(existing);
    for (const day of ["Mon", "Tue", "Wed", "Thu", "Fri"]) dayCheckbox(ui,day).checked = false;
    assert.equal(await ui.submit(), undefined);
    const checkbox = dayCheckbox(ui,"Sat");
    checkbox.checked = true;
    await ui.change(checkbox);
    assert.equal(ui.getInput(ui.morning,"managedScheduleBreakStart").disabled,true);
    assert.equal(await ui.submit(), undefined);
    weekendInput(ui,"Sat","managedScheduleWorkStart").value="10:00";
    weekendInput(ui,"Sat","managedScheduleWorkEnd").value="09:00";
    assert.equal(await ui.submit(), undefined);
    weekendInput(ui,"Sat","managedScheduleWorkEnd").value="12:00";
    assert.deepEqual(await ui.submit(), {enabled:true,workDays:{Sat:true},weekend:{Sat:{start:"10:00",end:"12:00"}}});
});


const weekendGroup = (ui, day) => ui.form.find(el => el.tagName === "legend" && el.key === "managedScheduleDay" + day).parent;
async function addWeekendBreak(ui, day, start, end) {
    const group = weekendGroup(ui, day);
    await ui.find("managedScheduleAddBreak", group).dispatchEvent({type:"click"});
    const row = group.children.filter(el => el.children[0]?.key === "managedScheduleExtra").at(-1);
    ui.getInput(row, "managedScheduleBreakStart").value = start;
    ui.getInput(row, "managedScheduleBreakEnd").value = end;
    await ui.change(row);
    return row;
}
const withWeekend = {
    ...existing, workDays:{Mon:true,Tue:true,Wed:true,Thu:true,Fri:true,Sat:true,Sun:true},
    weekend:{Sat:{start:"07:00",end:"13:00"},Sun:{start:"09:00",end:"12:00"}}
};
test("weekend pauses are independent, reload correctly, and can be removed", async () => {
    const ui = harness(withWeekend);
    await addWeekendBreak(ui,"Sat","11:30","11:45");
    await addWeekendBreak(ui,"Sat","09:00","09:15");
    await addWeekendBreak(ui,"Sun","10:30","11:00");
    const saved = await ui.submit();
    assert.deepEqual(saved.breaks, existing.breaks);
    assert.deepEqual(saved.weekend.Sat.breaks, {Extra1:{start:"09:00",end:"09:15"}, Extra2:{start:"11:30",end:"11:45"}});
    assert.deepEqual(saved.weekend.Sun.breaks, {Extra1:{start:"10:30",end:"11:00"}});
    const reopened = harness(saved);
    const remove = reopened.find("managedScheduleRemoveBreak", weekendGroup(reopened,"Sat"));
    await remove.dispatchEvent({type:"click"});
    const sunday = dayCheckbox(reopened,"Sun");
    sunday.checked = false;
    await reopened.change(sunday);
    assert.equal(reopened.find("managedScheduleAddBreak", weekendGroup(reopened,"Sun")).disabled, true);
    const updated = await reopened.submit();
    assert.equal(updated.weekend.Sun, undefined);
    assert.deepEqual(updated.weekend.Sat.breaks, {Extra1:{start:"11:30",end:"11:45"}});
});
test("weekend pauses cannot overlap or fall outside that day's hours", async () => {
    for (const [start,end] of [["08:59","09:15"], ["11:45","12:01"], ["","11:20"]]) {
        const ui = harness(withWeekend);
        await addWeekendBreak(ui,"Sun",start,end);
        assert.equal(await ui.submit(), undefined);
    }
    const ui = harness(withWeekend);
    await addWeekendBreak(ui,"Sat","09:00","09:30");
    await addWeekendBreak(ui,"Sat","09:29","09:45");
    assert.equal(await ui.submit(), undefined);
});

test("paid-lunch checkbox snapshots policy, reloads, and restores unpaid on deselection", async () => {
    const lunchCheckbox = ui => ui.find("managedSchedulePaidLunch", ui.noon).parent.children[0];
    const ui = harness(existing);
    assert.equal(lunchCheckbox(ui).checked, false);
    lunchCheckbox(ui).checked = true;
    await ui.change(lunchCheckbox(ui));
    const saved = await ui.submit();
    assert.deepEqual(saved.breaks.Midday, {...existing.breaks.Midday, paid:true});
    const reopened = harness(saved);
    assert.equal(lunchCheckbox(reopened).checked, true);
    lunchCheckbox(reopened).checked = false;
    await reopened.change(lunchCheckbox(reopened));
    assert.deepEqual((await reopened.submit()).breaks.Midday, existing.breaks.Midday);
});
