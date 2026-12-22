// Checks every language against German, the placeholders, the plural forms and every t("key") used in the code.
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.join(__dirname,"..");
const read=f=>fs.readFileSync(path.join(root,f),"utf8");
const errors=[];
const window={};
const context=vm.createContext({window,document:{querySelector:()=>null,getElementById:()=>null},console:{error:(...a)=>errors.push(a.join(" ")),log(){},warn(){}}});
vm.runInContext(read("languages.js"),context);
vm.runInContext(read("js/translations-extra.js"),context);
const T=window.translations, registry=window.languages, t=vm.runInContext("t",context);
const forms=v=>typeof v==="object"&&v!==null?Object.values(v):[v];
const placeholders=v=>[...new Set(forms(v).flatMap(s=>(String(s).match(/\{[A-Za-z0-9_]+\}/g)||[])))].sort().join(",");
const use=code=>{window.currentLanguage=code;};

test("the registry and the translations list the same languages, with valid locales",()=>{
 assert.deepEqual(Array.from(registry,l=>l.code).sort(),Object.keys(T).sort());
 for(const l of registry){assert.ok(l.name&&l.flag&&/^[a-z]{2}$/.test(l.flag),l.code); assert.equal(Intl.getCanonicalLocales(l.locale).length,1,l.locale);}
 assert.equal(registry[0].code,"de","German is the fallback and must stay first");
 assert.deepEqual(errors,[],"no key may exist twice with different texts");
});
test("every language has every German text, none empty, with the same {placeholders}",()=>{
 const problems=[];
 for(const l of Array.from(registry,l=>l.code)) for(const [key,ref] of Object.entries(T.de)){
  const v=T[l][key];
  if(v===undefined){problems.push(`${l}: missing ${key}`);continue;}
  if(forms(v).some(s=>typeof s!=="string"||!s.trim())) problems.push(`${l}: empty ${key}`);
  if(typeof v==="object"&&!("other" in v)) problems.push(`${l}: ${key} needs an "other" form`);
  if(placeholders(v)!==placeholders(ref)) problems.push(`${l}: ${key} placeholders differ (${placeholders(v)} vs ${placeholders(ref)})`);
 }
 assert.deepEqual(problems,[]);
});
test("t(): placeholders, plural forms, fallback and unknown keys",()=>{
 use("en"); assert.equal(t("usageSummary",{users:4,sessions:9,starts:1,stops:2,pauses:3}),"Users: 4 · Sessions: 9 · START: 1 · STOP: 2 · PAUSE: 3");
 assert.equal(t("lateDaysCount",{count:1}),"1 day"); assert.equal(t("lateDaysCount",{count:3}),"3 days");
 use("de"); assert.equal(t("lateDaysCount",{count:1}),"1 Tag"); assert.equal(t("lateDaysCount",{count:2}),"2 Tage");
 use("hr"); const hr=n=>t("lateDaysCount",{count:n});
 assert.deepEqual([1,2,4,5,11,12,21,22,25].map(hr),["1 dan","2 dana","4 dana","5 dana","11 dana","12 dana","21 dan","22 dana","25 dana"]);
 assert.equal(t("onTimeSummary",{onTime:2,count:5}),"Na vrijeme: 2 / 5 dana");
 assert.equal(t("usageSummary",{users:1}).includes("{sessions}"),true,"a missing value keeps its {placeholder}");
 assert.equal(t("no_such_key_anywhere"),"no_such_key_anywhere");
 window.translations.xx={onlyThis:"nur das"}; use("xx");
 assert.equal(t("onlyThis"),"nur das"); assert.equal(t("usageClose"),"SCHLIESSEN","a language without the text falls back to German");
 delete window.translations.xx; use("de");
});
test("addTranslations refuses to replace an existing text",()=>{
 const before=T.de.usageClose;
 assert.deepEqual([...window.addTranslations({de:{usageClose:"ANDERS"}})],["de.usageClose"]);
 assert.equal(T.de.usageClose,before); assert.deepEqual([...window.addTranslations({de:{usageClose:before}})],[]);
 errors.length=0;
});
test("language helpers",()=>{
 assert.equal(window.languageLocale("hr"),"hr-HR"); assert.equal(window.languageLocale("xx"),"de-DE");
 assert.equal(window.isSupportedLanguage("en"),true); assert.equal(window.isSupportedLanguage("fr"),false);
});
test("every t(\"key\") written in the code exists, and no text is hard-coded per language any more",()=>{
 const files=fs.readdirSync(path.join(root,"js")).filter(f=>f.endsWith(".js")&&f!=="translations-extra.js").map(f=>"js/"+f).concat(["index.html"]);
 const used=new Map();
 // A key counts only when the string ends right after it, so t("projectReport" + key) (built at runtime) is skipped.
 const patterns=[/(?<![\w$.])t\(\s*["']([A-Za-z0-9_]+)["']\s*[,)]/g,/window\.t\(\s*["']([A-Za-z0-9_]+)["']\s*[,)]/g,/localizeText\([^,()]+,\s*["']([A-Za-z0-9_]+)["']\s*\)/g,/data-i18n(?:-[a-z-]+)?="([A-Za-z0-9_]+)"/g];
 for(const f of files){const src=read(f);for(const re of patterns)for(const m of src.matchAll(re)){if(!used.has(m[1]))used.set(m[1],f);}}
 const missing=[...used].filter(([k])=>!(k in T.de)).map(([k,f])=>`${k} (${f})`);
 assert.deepEqual(missing,[],"keys used in code but missing in languages.js / translations-extra.js");
 for(const f of files){const src=read(f); assert.ok(!/\btxt\(\s*"/.test(src)&&!/\busageText\(/.test(src),f+" still has inline translations");}
});
