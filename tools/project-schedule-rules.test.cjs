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
    const check = (rules, data, breakKey) => {
        if (rules[".validate"] === false) return false;
        if (rules[".validate"] && !Function("newData", "$break", "return " + rules[".validate"].replace(/newData.val\(\).matches\((\/[^/]+\/)\)/g, "$1.test(newData.val())"))(data, breakKey)) return false;
        if (!data.val() || typeof data.val() !== "object") return true;
        return Object.keys(data.val()).every(key => {
            const childRule = rules[key] || rules.$break || rules.$other;
            return !childRule || check(childRule, data.child(key), key);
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


test("both weekend rules enforce valid, nonoverlapping breaks within the day's work hours", () => {
    const c = JSON.parse(fs.readFileSync("firebase.company.rules.json","utf8")).rules.managedCompanies.$companyId;
    for (const rule of [c.projects.$projectId.schedule, c.edits.projects.$projectId.schedule]) {
        for (const day of ["Sat","Sun"]) {
            const validate = breaks => evaluate(rule,{enabled:true, workDays:{[day]:true},
                weekend:{[day]:{start:"08:00",end:"12:00",breaks}}});
            const first = {start:"08:30",end:"09:00"};
            assert(validate({Extra1:first,Extra2:{start:"09:00",end:"09:20"}}));
            assert(!validate({Extra1:first,Extra2:{start:"08:59",end:"10:00"}}));
            assert(!validate({Extra1:{start:"07:59",end:"08:20"}}));
            assert(!validate({Extra1:{start:"11:00",end:"12:01"}}));
            assert(!validate({Extra1:{start:"08:30"}}));
            assert(!validate({Extra1:first,Extra3:{start:"09:30",end:"10:00"}}));
            assert(!validate({Extra1:first,Extra9:{start:"09:30",end:"10:00"}}));
        }
    }
});

test("only lunch accepts an optional true paid marker under both project paths",()=>{
 const c=JSON.parse(fs.readFileSync("firebase.company.rules.json","utf8")).rules.managedCompanies.$companyId;
 const base={enabled:true,workStart:"07:00",workEnd:"16:00"};
 for(const p of [c.projects,c.edits.projects]) {
  const schedule=p.$projectId.schedule;
  assert(evaluate(schedule,{...base,breaks:{Midday:{start:"12:00",end:"12:30",paid:true}}}));
  assert(!evaluate(schedule,{...base,breaks:{Midday:{start:"12:00",end:"12:30",paid:"true"}}}));
  assert(!evaluate(schedule,{...base,breaks:{Morning:{start:"09:00",end:"09:15",paid:true}}}));
 }
});
