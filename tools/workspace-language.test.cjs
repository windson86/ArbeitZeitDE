const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

class Element {
    constructor(tag) {
        this.tagName = tag;
        this.dataset = {};
        this.style = {};
        this.children = [];
        this.events = {};
        this.hidden = false;
        this.textContent = "";
        this.value = "";
    }
    appendChild(child) { child.parentElement = this; this.children.push(child); return child; }
    append(...children) { children.forEach(child => this.appendChild(child)); }
    replaceChildren(...children) {
        this.children = [];
        this.append(...children);
        if (this.tagName === "select") this.value = children[0]?.value || "";
    }
    setAttribute() {}
    addEventListener(name, callback) { this.events[name] = callback; }
    createTHead() { return this.appendChild(new Element("thead")); }
    createTBody() { return this.appendChild(new Element("tbody")); }
    createTFoot() { return this.appendChild(new Element("tfoot")); }
    insertRow() { return this.appendChild(new Element("tr")); }
    insertCell() { return this.appendChild(new Element("td")); }
    get options() { return this.children; }
}

function boot() {
    const nodes = Object.fromEntries(["webWorkspace", "demoModule", "demoWorktimeContent", "demoWorktimeTitle"]
        .map(id => [id, Object.assign(new Element("div"), { id })]));
    nodes.webWorkspace.append(nodes.demoModule);
    nodes.demoModule.append(nodes.demoWorktimeTitle, nodes.demoWorktimeContent);
    const all = function* (node) { yield node; for (const child of node.children) yield* all(child); };
    const document = {
        documentElement: {},
        getElementById: id => nodes[id] || null,
        createElement: tag => new Element(tag),
        createTextNode: string => Object.assign(new Element("#text"), { textContent: string }),
        querySelectorAll: selector => selector === "[data-i18n]" ? [...all(nodes.webWorkspace)].filter(el => el.dataset.i18n) : []
    };
    const profile = {
        schemaVersion: 2, sampleMonth: "2026-11",
        companies: {
            demo: {
                name: "Fiktiva Energo", projects: { p: { name: "München", assignments: { a: {} } } },
                employees: { a: { displayName: "Demo Ana" } },
                worktime: { a: { "2026-11": { "2026-11-03": { events: {
                    start: { type: "START", projectId: "p", timestamp: 0, time: "07:00" },
                    end: { type: "STOP", projectId: "p", timestamp: 3600000, time: "08:00" }
                } } } } }
            }
        }
    };
    const window = {
        bindRowOpen() {}, currentUserRole: "programer", currentUser: { uid: "synthetic" },
        loadManagedCompanyDirectory: async () => profile
    };
    const context = vm.createContext({ window, document, console, sessionStorage: { getItem() { return null; } },
        Option: class extends Element { constructor(name, value) { super("option"); this.textContent = name; this.value = value; } } });
    vm.runInContext(read("js/app-time.js"), context);
    vm.runInContext(read("languages.js"), context);
    vm.runInContext(read("js/translations-extra.js"), context);
    const auth = read("js/auth.js");
    const start = auth.indexOf("window.isWerkregieProjectActive =");
    const end = auth.indexOf("window.applyManagedProjectDetails =");
    assert.ok(start >= 0 && end > start);
    vm.runInContext(auth.slice(start, end), context);
    vm.runInContext(read("js/demo-worktime.js"), context);
    return { window, nodes, apply: lang => vm.runInContext("applyLanguage(" + JSON.stringify(lang) + ")", context), all };
}

test("all three dictionaries share the same keys; active UI and literal references have translations", () => {
    const { window } = boot();
    const keys = Object.keys(window.translations.de).sort();
    for (const lang of ["hr", "en"]) assert.deepEqual(Object.keys(window.translations[lang]).sort(), keys, lang);
    const index = read("index.html");
    const modules = [...index.matchAll(/src="(js\/[^"]+\.js)"/g)].map(m => m[1]);
    for (const file of ["index.html", ...new Set(modules)]) {
        const source = read(file);
        for (const [, key] of source.matchAll(/data-i18n(?:-(?:aria-label|placeholder|title))?="([a-zA-Z0-9_]+)"|\bt\("([a-zA-Z0-9_]+)"\)/g)
            .map(match => [match[0], match[1] || match[2]])) {
            for (const lang of ["de", "hr", "en"]) assert.ok(window.translations[lang][key], file + ": " + key + " (" + lang + ")");
        }
    }
});

test("open timesheet updates controls, table, and month as one; chosen filters survive a language change", async () => {
    const { window, nodes, apply, all } = boot();
    apply("hr");
    await window.openDemoWorktime("hours");
    const content = nodes.demoWorktimeContent;
    const filters = () => [...all(content.children[0])].filter(node => node.tagName === "select");
    const words = () => [...all(content)].map(node => node.textContent);
    assert.ok(words().includes("Svi projekti"));
    assert.ok(words().includes("Svi zaposlenici"));
    assert.ok(words().includes("studeni"));
    assert.ok(words().includes("Rad"));
    const [, project, employee] = filters();
    project.value = "p";
    project.events.change();
    employee.value = "a";
    employee.events.change();
    apply("de");
    assert.equal(nodes.demoWorktimeTitle.textContent, "Zeiterfassung");
    assert.ok(words().includes("Alle Projekte"));
    assert.ok(words().includes("Alle Mitarbeitenden") || words().includes("Alle Mitarbeiter"));
    assert.ok(words().includes("November"));
    assert.ok(words().includes("Arbeit"));
    assert.ok(words().includes("München"));
    assert.ok(!words().includes("studeni"));
    assert.equal(filters()[1].value, "p");
    assert.equal(filters()[2].value, "a");
    apply("en");
    assert.equal(nodes.demoWorktimeTitle.textContent, "Time records");
    assert.ok(words().includes("All projects"));
    assert.ok(words().includes("Work"));
    assert.equal(filters()[2].value, "a");
});
