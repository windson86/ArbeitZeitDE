/* Project worktime XLSX, generated locally in the browser without a CDN. */
(function (root, factory) {
    "use strict";
    const api = factory();
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    if (root) root.ProjectReportExport = api;
})(typeof window !== "undefined" ? window : null, function () {
    "use strict";
    const encoder = new TextEncoder();
    const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const pkg = "http://schemas.openxmlformats.org/package/2006/relationships";
    const ct = "http://schemas.openxmlformats.org/package/2006/content-types";
    const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const labels = {
        hr: ["Tjedni izvještaj", "Mjesečni izvještaj", "Radnik", "Od", "Do", "Pauza", "Ukupno", "Neto rad", "Naziv firme", "Ulica i broj", "Pošt. br. i mjesto", "Projekt"],
        de: ["Wochenbericht", "Monatsbericht", "Mitarbeiter", "Von", "Bis", "Pause", "Gesamt", "Nettozeit", "Firmenname", "Straße und Nr.", "PLZ und Ort", "Projekt"],
        en: ["Weekly report", "Monthly report", "Employee", "From", "To", "Break", "Total", "Net time", "Company name", "Street and number", "Postal code and city", "Project"]
    };
    const keys = ["Week","Month","Worker","Start","End","Pause","Total","Net","Company","Street","PostcodeCity","Project"];
    function xml(value) {
        return String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
            .replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
    }
    function col(index) {
        let s = "";
        for (;index > 0; index = Math.floor((index - 1) / 26)) s = String.fromCharCode(65 + (index - 1) % 26) + s;
        return s;
    }
    function cell(r,c,v,s) {
        const a = '<c r="'+col(c)+r+'" s="'+s+'"';
        if (v == null || v === "") return a+"/>";
        if (typeof v === "number" && Number.isFinite(v)) return a+"><v>"+v+"</v></c>";
        return a+' t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';
    }
    const font = (size, color, bold=false) =>
        '<font>'+(bold?'<b/>':'')+'<sz val="'+size+'"/><color rgb="FF'+color+'"/><name val="Calibri"/></font>';
    const fill = color => '<fill><patternFill patternType="solid"><fgColor rgb="FF'+color+'"/><bgColor indexed="64"/></patternFill></fill>';
    const xf = (fontId,fillId,al="left",numFmtId=0,wrap=false,borderId=0) =>
        '<xf numFmtId="'+numFmtId+'" fontId="'+fontId+'" fillId="'+fillId+'" borderId="'+borderId+'" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"'+(numFmtId?' applyNumberFormat="1"':'')+'><alignment horizontal="'+al+'" vertical="center"'+(wrap?' wrapText="1"':'')+'/></xf>';
    const styleXfs = [
        xf(0,0), xf(1,0), xf(2,0), xf(3,2,"center",0,true), xf(4,3,"center",0,true,1),
        xf(0,0,"center",0,true,1), xf(0,4,"center",0,true,1), xf(0,0,"center",164,false,1),
        xf(0,4,"center",164,false,1), xf(4,5,"center",164,false,1), xf(4,5,"left",0,false,1),
        xf(0,0,"left",0,true,1), xf(0,4,"left",0,true,1), xf(0,6,"left",0,true,1),
        xf(3,7,"center"), xf(0,0,"center",165,false,1), xf(0,4,"center",165,false,1)
    ];
    const styles = header+'<styleSheet xmlns="'+ns+'"><numFmts count="2"><numFmt numFmtId="164" formatCode="[h]:mm"/><numFmt numFmtId="165" formatCode="0.00"/></numFmts>'+
        '<fonts count="5">'+[font(10,"233B50"),font(17,"233B50",true),font(10,"336B87",true),font(10,"FFFFFF",true),font(10,"233B50",true)].join("")+'</fonts>'+
        '<fills count="8"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+["233B50","EFF4F8","F3F7FA","DFEAF4","FFF7E5","336B87"].map(fill).join("")+'</fills>'+
        '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="hair"><color rgb="FFD7E1EB"/></bottom><diagonal/></border></borders>'+
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
        '<cellXfs count="'+styleXfs.length+'">'+styleXfs.join("")+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

    const timeFraction = n => typeof n === "number" && Number.isFinite(n) ? n/1440 : null;
    const getDay = (r,date) => r.days?.[date];
    function buildParts(report, language="de", translate) {
        if (report?.kind !== "week" && report?.kind !== "month") throw new Error("Unsupported report kind");
        const lang = ["hr","de","en"].includes(language) ? language : "de";
        const text = Object.fromEntries(keys.map((k,i)=>{
            const key = "projectReport"+k;
            const candidate = typeof translate === "function" ? translate(key,lang) : null;
            return [k, candidate && candidate !== key ? candidate : labels[lang][i]];
        }));
        const week = report.kind === "week";
        const days = report.days || [];
        if (days.length < (week?7:28) || days.length > (week?7:31) ||
            days.some(d => typeof d !== "string" || !/^\d{4}-\d\d-\d\d$/.test(d) || !Number.isFinite(Date.parse(d)))) throw new Error("Invalid report period");
        const rows = Array.isArray(report.rows) ? report.rows : [];
        const width = week ? 3*days.length+3 : days.length+1;
        const lastCol = col(width);
        const merge = [];
        const lines = [];
        const row = (n,cells,height=16) => lines.push('<row r="'+n+'" ht="'+height+'" customHeight="1">'+cells.join("")+'</row>');
        const e = (r,a,v,s) => cell(r,a,v,s);
        const span = (r,a,b,v,s) => {
            if (a<b) merge.push(col(a)+r+":"+col(b)+r);
            return Array.from({length:b-a+1},(_,i)=>e(r,a+i,i===0?v:null,s));
        };
        const locale = {hr:"hr-HR",de:"de-DE",en:"en-GB"}[lang];
        const d = day => new Date(day+"T12:00:00Z");
        const dateFormat = new Intl.DateTimeFormat(locale,{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"UTC"});
        const shortDate = new Intl.DateTimeFormat(locale,{day:"2-digit",month:"2-digit",timeZone:"UTC"});
        const weekday = new Intl.DateTimeFormat(locale,{weekday:"short",timeZone:"UTC"});
        const monthFormat = new Intl.DateTimeFormat(locale,{month:"long",year:"numeric",timeZone:"UTC"});
        const company = report.company || {};
        const labelCol = width - (week?8:11);
        const valueCol = width - (week?4:6);
        const projectName = typeof report.projectName==="string" ? report.projectName : "";
        const companyStreet = company.street || (typeof company.address === "string" ? company.address : company.address?.street) || "";
        const street = [companyStreet, company.houseNumber || company.address?.houseNumber].filter(Boolean).join(" ");
        const place = [company.postalCode || company.address?.postalCode,company.city || company.address?.city].filter(Boolean).join(" ");
        const companyInfo = [[text.Company, company.name || ""],[text.Street,street],[text.PostcodeCity,place]];
        const title = week ? text.Week : text.Month;
        for(let i=0;i<3;i++){
            const start = i===0 ? projectName || text.Project : i===1 ? title :
                week ? dateFormat.format(d(days[0]))+" – "+dateFormat.format(d(days.at(-1))) : monthFormat.format(d(days[0]));
            row(i+1,[
                ...span(i+1,1,labelCol-1,start,i===0?1:2),
                ...span(i+1,labelCol,valueCol-1,companyInfo[i][0],0),
                ...span(i+1,valueCol,width,companyInfo[i][1],13)
            ],i===0?29:i===1?22:21);
        }
        row(4,[],8);
        let current;
        if(week){
            merge.push("A5:A6");
            const top = [e(5,1,text.Worker,3)], bottom = [e(6,1,null,3)];
            days.forEach((day,i)=>{
                const c=i*3+2;
                top.push(...span(5,c,c+2,weekday.format(d(day))+" "+shortDate.format(d(day)),i>=5?14:3));
                bottom.push(e(6,c,text.Start,4),e(6,c+1,text.End,4),e(6,c+2,text.Pause,4));
            });
            top.push(...span(5,width-1,width,text.Total,3));
            bottom.push(e(6,width-1,text.Pause,4),e(6,width,text.Net,4));
            row(5,top,21);row(6,bottom,18);current=7;
        }else{
            row(5,days.map((day,i)=>e(5,i+1,Number(day.slice(-2)),[0,6].includes(d(day).getUTCDay())?14:3)).concat(e(5,width,text.Worker,3)),21);
            current=6;
        }
        for(const [idx,item] of rows.entries()){
            const n=current++;
            const light=idx%2===1;
            const band=light?6:5;
            const wrappedNameHeight=String(item.name || "").length > (week?27:33) ? 30 : 18;
            if(week){
                const cells=[e(n,1,item.name,light?12:11)];
                let maxLines=1;
                days.forEach((day,i)=>{
                    const info=getDay(item,day);
                    const sessions=Array.isArray(info?.sessions) && info.sessions.length>1 ? info.sessions : null;
                    const start=sessions ? sessions.map(s=>s.start || "—").join("\n") : info?.start || null;
                    const end=sessions ? sessions.map(s=>s.end || "—").join("\n") : info?.end || null;
                    if(sessions) maxLines=Math.max(maxLines,sessions.length);
                    const c=i*3+2;
                    cells.push(e(n,c,start,band),e(n,c+1,end,band),e(n,c+2,timeFraction(info?.pauseMinutes),light?8:7));
                });
                cells.push(e(n,width-1,timeFraction(item.pauseMinutes),9),e(n,width,timeFraction(item.netMinutes),9));
                row(n,cells,Math.max(wrappedNameHeight,Math.min(390,maxLines*14+4)));
            }else{
                row(n,days.map((day,i)=>{
                    const m=getDay(item,day)?.netMinutes;
                    return e(n,i+1,typeof m==="number"&&Number.isFinite(m)?m/60:null,light?16:15);
                }).concat(e(n,width,item.name,light?12:11)),wrappedNameHeight);
            }
        }
        if(week && rows.length) {
            const n=current++;
            function sum(key){const numbers=rows.map(r=>r[key]).filter(Number.isFinite);return numbers.length?numbers.reduce((a,b)=>a+b,0)/1440:null;}
            row(n,[...span(n,1,width-2,text.Total,10),e(n,width-1,sum("pauseMinutes"),9),e(n,width,sum("netMinutes"),9)],22);
        }
        const widths=week ? [26,...days.flatMap(()=>[7.5,7.5,8]),12,12] : [...days.map(()=>5.2),33];
        const cols=widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join("");
        const area="'"+title.replace(/'/g,"''")+"'!$A$1:$"+lastCol+"$"+(current-1);
        const ws=header+'<worksheet xmlns="'+ns+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:'+lastCol+(current-1)+'"/>'+
            '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="16"/><cols>'+cols+'</cols><sheetData>'+lines.join("")+'</sheetData>'+
            '<mergeCells count="'+merge.length+'">'+merge.map(s=>'<mergeCell ref="'+s+'"/>').join("")+'</mergeCells>'+
            '<printOptions horizontalCentered="1"/><pageMargins left="0.25" right="0.25" top="0.30" bottom="0.30" header="0" footer="0"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/></worksheet>';
        return {
            "[Content_Types].xml":header+'<Types xmlns="'+ct+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
            "_rels/.rels":header+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
            "xl/workbook.xml":header+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><bookViews><workbookView/></bookViews><sheets><sheet name="'+xml(title)+'" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'+xml(area)+'</definedName></definedNames></workbook>',
            "xl/_rels/workbook.xml.rels":header+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>',
            "xl/styles.xml":styles,
            "xl/worksheets/sheet1.xml":ws
        };
    }

    // XLSX is a ZIP package. Store its small XML parts uncompressed.
    const crcTable = Uint32Array.from({length:256},(_,i)=>{
        let c=i;
        for(let bit=0;bit<8;bit++) c=c&1 ? (c>>>1)^0xEDB88320 : c>>>1;
        return c;
    });
    function crc(data) {
        let c=0xFFFFFFFF;
        for(const b of data) c=(c>>>8)^crcTable[(c^b)&255];
        return (c^0xFFFFFFFF)>>>0;
    }
    function zip(parts) {
        const chunks=[], central=[];
        let offset=0, centralSize=0;
        function make(size, fields) {
            const bytes=new Uint8Array(size);
            const view=new DataView(bytes.buffer);
            for(const [i,n,wide] of fields) wide ? view.setUint32(i,n,true):view.setUint16(i,n,true);
            return bytes;
        }
        for(const [path,value] of Object.entries(parts)){
            const name=encoder.encode(path), bytes=encoder.encode(value), check=crc(bytes);
            chunks.push(make(30,[[0,0x04034b50,1],[4,20],[12,33],[14,check,1],[18,bytes.length,1],[22,bytes.length,1],[26,name.length]]),name,bytes);
            central.push(make(46,[[0,0x02014b50,1],[4,20],[6,20],[14,33],[16,check,1],[20,bytes.length,1],[24,bytes.length,1],[28,name.length],[42,offset,1]]),name);
            offset+=30+name.length+bytes.length;
            centralSize+=46+name.length;
        }
        const count=Object.keys(parts).length;
        const tail=make(22,[[0,0x06054b50,1],[8,count],[10,count],[12,centralSize,1],[16,offset,1]]);
        const output=new Uint8Array(offset+centralSize+tail.length);
        let position=0;
        for(const part of [...chunks,...central,tail]){output.set(part,position);position+=part.length;}
        return output;
    }
    function buildWorkbook(report, language, translate) {
        return zip(buildParts(report,language,translate));
    }
    function download(report, language) {
        const bytes=buildWorkbook(report,language,(key,lang)=>typeof t === "function" && (typeof window === "undefined" || !window.currentLanguage || window.currentLanguage === lang) ? t(key) : undefined);
        const blob=new Blob([bytes],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
        const href=URL.createObjectURL(blob);
        const link=document.createElement("a");
        link.href=href;
        const project=String(report.projectName || "Werkregie").replace(/[<>:"/\\|?*\x00-\x1f]/g,"_").slice(0,85);
        link.download=project+"_"+report.days[0]+"_"+report.kind+".xlsx";
        document.body.appendChild(link);
        try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(href),30000);}
    }
    return { buildParts, buildWorkbook, download };
});
