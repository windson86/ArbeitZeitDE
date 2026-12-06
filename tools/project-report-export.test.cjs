"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const { buildParts, buildWorkbook } = require("../js/project-report-export.js");

const period = Array.from({length:7},(_,i)=>"2026-12-"+String(7+i).padStart(2,"0"));
const month = (year,mo,num) => Array.from({length:num},(_,i)=>year+"-"+mo+"-"+String(i+1).padStart(2,"0"));
const report = {
    kind:"week",
    projectName:'Trasa <München> & "West"',
    company:{name:"Strom & Sohn",street:"",postalCode:"",city:""},
    days:period,
    rows:[
        {name:"D. Čović", days: {
            [period[0]]:{start:"07:00",end:"15:30",pauseMinutes:30,netMinutes:480},
            [period[2]]:{start:"07:00",end:"15:00",pauseMinutes:15,netMinutes:345,sessions:[{start:"07:00",end:"10:00"},{start:"12:00",end:"15:00"}]}
        },pauseMinutes:45,netMinutes:825}
    ]
};

function unpack(bytes) {
    const b=Buffer.from(bytes);
    assert.equal(b.readUInt32LE(b.length-22),0x06054b50);
    const entries=b.readUInt16LE(b.length-12);
    let at=b.readUInt32LE(b.length-6);
    const lookup=new Map();
    for(let i=0;i<entries;i++){
        assert.equal(b.readUInt32LE(at),0x02014b50);
        const size=b.readUInt32LE(at+24), len=b.readUInt16LE(at+28), extra=b.readUInt16LE(at+30), comment=b.readUInt16LE(at+32);
        const offset=b.readUInt32LE(at+42), name=b.subarray(at+46,at+46+len).toString();
        assert.equal(b.readUInt32LE(offset),0x04034b50);
        assert.equal(b.readUInt16LE(offset+8),0);
        const body=offset+30+b.readUInt16LE(offset+26)+b.readUInt16LE(offset+28);
        lookup.set(name,b.subarray(body,body+size).toString("utf8"));
        at+=46+len+extra+comment;
    }
    assert.equal(at,b.length-22);
    return lookup;
}

test("weekly sheet: scope, blank fields, separated sessions and landscape A4",()=>{
    const parts=buildParts(report,"hr");
    const sheet=parts["xl/worksheets/sheet1.xml"];
    assert.match(sheet,/paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/);
    assert.match(parts["xl/workbook.xml"],/_xlnm.Print_Area[^>]*>[^<]+\$A\$1:\$X\$8/);
    assert.match(sheet,/Trasa &lt;München&gt; &amp; &quot;West&quot;/);
    assert.match(sheet,/Strom &amp; Sohn/);
    assert.match(sheet,/<c r="T2" s="13"\/>/);
    assert.match(sheet,/<c r="T3" s="13"\/>/);
    assert.match(sheet,/<c r="A7"[^>]+>[^<]*<is><t[^>]*>D\. Čović/);
    assert.match(sheet,/07:00\n12:00/);
    assert.match(sheet,/10:00\n15:00/);
    assert.match(sheet,/<c r="D7" s="7"><v>0\.0208333/);
    assert.match(sheet,/<c r="W7" s="9"><v>0\.03125/);
    assert.match(sheet,/<c r="X8" s="9"><v>0\.5729166/);
    assert.match(sheet,/<c r="E7" s="5"\/>/);
    for(const [name,value] of unpack(buildWorkbook(report,"hr"))) assert.equal(value,parts[name]);
});

test("monthly sheet: numeric hours with blank untouched days, and names far right",()=>{
    const two={...report.rows[0],days:{
        "2026-12-01":{netMinutes:510},
        "2026-12-02":{netMinutes:0},
        "2026-12-31":{netMinutes:465}
    }};
    const lo=buildParts({...report,kind:"month",days:month("2026","12",31),rows:[two]},"en");
    const sheet=lo["xl/worksheets/sheet1.xml"];
    assert.match(sheet,/<c r="A5" s="3"><v>1<\/v>/);
    assert.match(sheet,/<c r="AE5" s="3"><v>31<\/v>/);
    assert.match(sheet,/<c r="A6" s="15"><v>8\.5<\/v>/);
    assert.match(sheet,/<c r="B6" s="15"><v>0<\/v>/);
    assert.match(sheet,/<c r="C6" s="15"\/>/);
    assert.match(sheet,/<c r="AE6" s="15"><v>7\.75<\/v>/);
    assert.match(sheet,/<c r="AF6" s="11" t="inlineStr"><is><t xml:space="preserve">D\. Čović/);
    assert.doesNotMatch(sheet,/>Net time<|>Break<|>07:00</);
    assert.match(lo["xl/workbook.xml"],/Monthly report[^$]+\$A\$1:\$AF\$6/);
    const leap=buildParts({...report,kind:"month",days:month("2028","02",29),rows:[]},"de")["xl/worksheets/sheet1.xml"];
    assert.match(leap,/<c r="AC5" s="3"><v>29<\/v>/);
    assert.match(leap,/<c r="AD5" s="3" t="inlineStr"><is><t xml:space="preserve">Mitarbeiter/);
});

test("browser API creates a downloadable XLSX without fetching external resources",async ()=>{
    let created, link, clicked=false, removed=false, revoked=false;
    const window={currentLanguage:"hr"};
    const ctx={
        TextEncoder, Uint8Array, DataView, Blob, window, Intl, Date,
        t:key=>key==="projectReportCompany"?"Naziv izvođača":key,
        URL:{createObjectURL(blob){created=blob;return "blob:local";},revokeObjectURL(href){assert.equal(href,"blob:local");revoked=true;}},
        document:{body:{appendChild(value){link=value;}},createElement(tag){assert.equal(tag,"a");return {click(){clicked=true;},remove(){removed=true;}};}},
        setTimeout(fn){fn();}
    };
    vm.runInNewContext(fs.readFileSync(require.resolve("../js/project-report-export.js"),"utf8"),ctx);
    window.ProjectReportExport.download(report,"hr");
    assert.equal(link.href,"blob:local");
    assert.match(link.download,/2026-12-07_week\.xlsx$/);
    assert.doesNotMatch(link.download,/[<>"]/);
    assert.ok(clicked&&removed&&revoked);
    assert.match(created.type,/spreadsheetml/);
    assert.match(unpack(await created.arrayBuffer()).get("xl/worksheets/sheet1.xml"),/Naziv izvođača/);
});
