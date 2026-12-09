const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const evaluate = (rule, schedule) => {
    const snapshot = (obj, parent) => ({
        parent: () => parent, val: () => obj, isString: () => typeof obj === "string", isBoolean: () => typeof obj === "boolean",
        hasChild: key => snapshot(obj, parent).child(key).val() != null,
        hasChildren: keys => keys ? keys.every(key => snapshot(obj, parent).child(key).val() != null) : Boolean(obj && typeof obj === 'object' && Object.keys(obj).length),
        child: key => key.split("/").reduce((node, part) => snapshot(node.val()?.[part], node), snapshot(obj, parent))
    });
    const check = (rules, data) => {
        if (rules[".validate"] === false) return false;
        if (rules[".validate"] && !Function("newData", "return " + rules[".validate"].replace(/newData.val\(\).matches\((\/[^/]+\/)\)/g, "$1.test(newData.val())"))(data)) return false;
        if (!data.val() || typeof data.val() !== "object") return true;
        return Object.keys(data.val()).every(key => {
            const childRule = rules[key] || rules.$other;
            return !childRule || check(childRule, data.child(key));
        });
    };
    return check(rule, snapshot(schedule));
};
test("project and edit rules accept weekend scheduling only with matching selected days and valid hours", () => {
    const company = JSON.parse(fs.readFileSync("firebase.company.rules.json","utf8")).rules.managedCompanies.$companyId;
    for (const rules of [company.projects.$projectId.schedule, company.edits.projects.$projectId.schedule]) {
        const base={enabled:true,workStart:"07:00",workEnd:"16:00"};
        const sat={start:"08:00",end:"12:00"};
        const sun={start:"09:00",end:"13:00"};
        const weekend={Sat:sat,Sun:sun};
        assert(evaluate(rules,base));
        assert(evaluate(rules,{enabled:false}));
        assert(evaluate(rules,{...base,workDays:{Tue:true,Sat:true,Sun:true},weekend}));
        assert(evaluate(rules,{enabled:true,workDays:{Sat:true,Sun:true},weekend}));
        assert(!evaluate(rules,{enabled:true,workDays:{Sat:true}}));
        assert(!evaluate(rules,{enabled:true,workDays:{Sat:true},weekend}));
        assert(!evaluate(rules,{enabled:true,workDays:{Sat:false},weekend:{Sat:sat}}));
        assert(!evaluate(rules,{enabled:true,workDays:{Sat:true},weekend:{Sat:{start:"11:00",end:"10:00"}}}));
        assert(!evaluate(rules,{enabled:true,workDays:{Sat:true},weekend:{Sat:{start:"24:00",end:"25:00"}}}));
        assert(!evaluate(rules,{enabled:false,workDays:{Sat:true},weekend:{Sat:sat}}));
        assert(!evaluate(rules,{...base,workDays:{NotADay:true}}));
        assert(!evaluate(rules,{...base,workDays:{Sat:true},weekend:{Sat:sat}}));
        assert(!evaluate(rules,{enabled:true,workDays:{Sat:true},weekend:{Sat:sat},breaks:{Morning:{start:"09:00",end:"09:10"}}}));
    }
});
