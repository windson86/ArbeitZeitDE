/* Project exports and demo-company approvals. */
(() => {
    "use strict";
    const eligible = new Set(["grupovodja","voditelj","supervizor","moderator","direktor","admin","programer"]);
    const privateWorkerRoles = new Set(["direktor","moderator"]);
    const correctionRoles = new Set(["grupovodja","voditelj"]);
    const directEditRoles = new Set(["voditelj","moderator","direktor"]);
    const pilotCompanies = new Set(["demo_firma_4","demo_firma_2"]);
    const approvalEnabled = companyId => Boolean(companyId && (window.WERKREGIE_LOCAL_HOURS || pilotCompanies.has(companyId)));
    const approvalUrl = window.WERKREGIE_LOCAL_HOURS
        ? "http://127.0.0.1:5001/" + window.WERKREGIE_HOURS_TEST_PROJECT + "/europe-west1/projectTimeApprovals" : "https://europe-west1-arbeitzeitde.cloudfunctions.net/projectTimeApprovals";
    const tx = key => t("projectReport" + key);
    const el = (tag, text, className) => {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (className) node.className = className;
        return node;
    };
    const btn = (label, run) => {
        const b = el("button", tx(label), "demo-project-button");
        b.type = "button";
        b.addEventListener("click", run);
        return b;
    };
    function labeled(parent, text, control) {
        const label = el("label");
        label.append(el("span", tx(text)), control);
        parent.append(label);
        return control;
    }
    function companyIdNow() {
        return window.demoCompanySession?.companyId || window.mobileCompanySession?.companyId || "";
    }
    async function request(companyId, action, args = {}) {
        if (!approvalEnabled(companyId) || !window.currentUser?.uid) throw new Error("unavailable");
        const token = await window.getFirebaseIdToken();
        if (!token) throw new Error("unavailable");
        const res = await fetch(approvalUrl, { method:"POST", cache:"no-store", credentials:"omit", redirect:"error", signal:AbortSignal.timeout(25000), headers:{
            "Content-Type":"application/json", Authorization:"Bearer " + token
        }, body:JSON.stringify({data:{companyId,action,...args}}) });
        const payload = await res.json();
        if (!res.ok || payload.error || !payload.result) throw new Error(payload.error?.status || "unavailable");
        return payload.result;
    }
    function errorLabel(error) {
        return tx(({"PERMISSION_DENIED":"ApprovalDenied", "FAILED_PRECONDITION":"ApprovalConflict",
            "ABORTED":"ApprovalConflict","INVALID_ARGUMENT":"ApprovalInvalid","UNAUTHENTICATED":"ApprovalDenied"})[error.message] || "ApprovalUnavailable");
    }

    function weekDate(day) { return new Date(day + "T00:00:00Z"); }
    function durationMinutes(minutes, signed=false) {
        const n=Math.abs(Math.trunc(minutes)), h=Math.floor(n/60), m=n%60;
        const sign=minutes<0?"−":signed && minutes>0?"+":"";
        return sign+(h?h+" h ":"")+m+" min";
    }
    function approvalText(approved) {
        const labels={hr:["Na odobrenju","Odobreno"],de:["Wartet auf Freigabe","Freigegeben"],en:["Awaiting approval","Approved"]};
        return (labels[window.currentLanguage] || labels.en)[approved?1:0];
    }
    function editableDayCell(cell,row,day,dateFormat,editDay,...content) {
        const late=row.days[day].lateness;
        if(late?.offset>0){
            const badge=el("span",durationMinutes(late.offset,true),"project-hour-offset project-hour-badge");
            badge.dataset.level=late.level;content.push(badge);
            if(late.level==="red"){
                const data=row.days[day], a=data.allocation;
                const approved=Boolean(a?.approvedAt && a.actualStart===data.actualStart && a.scheduledStart===data.scheduledStart);
                content.push(el("small",approvalText(approved),"project-approval-indicator"));
            }
        }
        const permission=editDay?.(row,day);
        if(!permission){cell.append(...content);return;}
        cell.classList.add("project-day-edit-cell");
        const edit=el("button",undefined,"project-day-edit");
        const label=[tx("EditDay"),row.name,dateFormat.format(weekDate(day)),formatMinutes(row.days[day].netMinutes)].join(" · ");
        edit.type="button";edit.title=label;edit.setAttribute("aria-label",label);edit.append(...content);
        edit.addEventListener("click",permission);cell.append(edit);
    }
    function renderWeekPreview(preview, model, language, openWorker,editDay) {
        const first = weekDate(model.days[0]), last = weekDate(model.days.at(-1));
        const thursday = weekDate(model.days[3]);
        const year = thursday.getUTCFullYear();
        const kw = Math.ceil(((thursday - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
        const dateFormat = new Intl.DateTimeFormat(language, {day:"numeric",month:"numeric",timeZone:"UTC"});
        const weekday = new Intl.DateTimeFormat(language, {weekday:"short",day:"numeric",month:"numeric",timeZone:"UTC"});
        const caption = tx("Preview") + " · KW " + String(kw).padStart(2,"0") + "/" + year + " · " +
            dateFormat.format(first) + " – " + dateFormat.format(last);
        const title = el("h5",caption);
        preview.replaceChildren(title);
        if (!model.rows.length) return;
        if(editDay && model.rows.some(row=>model.days.some(day=>row.days[day] && editDay(row,day)))) preview.append(el("p",tx("EditDayHint"),"project-hours-status"));
        const scroll = el("div",undefined,"project-week-scroll");
        scroll.tabIndex = 0;
        scroll.setAttribute("role","region");
        scroll.setAttribute("aria-label",caption);
        const table = el("table",undefined,"project-week-table");
        table.setAttribute("aria-label",caption);
        const head = table.createTHead().insertRow();
        for (const label of [tx("Worker"), ...model.days.map(day=>weekday.format(weekDate(day))), tx("Pause"),tx("Net")]) {
            const cell = el("th",label);
            cell.scope="col"; head.append(cell);
        }
        const body = table.createTBody();
        let net = 0, pause = 0;
        const daily = Object.fromEntries(model.days.map(day=>[day,0]));
        for (const row of model.rows) {
            const tr = body.insertRow(), name = el("th",row.name);
            name.scope="row";
            const open=el("button",row.name,"project-worker-open");
            open.type="button";open.addEventListener("click",()=>openWorker(row));
            name.replaceChildren(open);tr.append(name);
            for (const day of model.days) {
                const cell=tr.insertCell(), data=row.days[day];
                if (!data) { cell.textContent="—"; continue; }
                daily[day]+=data.netMinutes;
                const sessions=(data.rawSessions?.length?data.rawSessions:data.sessions).map(session=>el("span",session.start+"-"+session.end,"project-week-session"));
                editableDayCell(cell,row,day,weekday,editDay,...sessions,el("strong",formatMinutes(data.netMinutes)));
            }
            tr.insertCell().textContent=formatMinutes(row.pauseMinutes);
            tr.insertCell().textContent=formatMinutes(row.netMinutes);
            net+=row.netMinutes; pause+=row.pauseMinutes;
        }
        const footer=table.createTFoot().insertRow(), total=el("th",tx("Total"));
        total.scope="row"; footer.append(total);
        for (const day of model.days) footer.insertCell().textContent=formatMinutes(daily[day]);
        footer.insertCell().textContent=formatMinutes(pause);
        footer.insertCell().textContent=formatMinutes(net);
        scroll.append(table);
        preview.append(scroll);
    }
    function renderMonthPreview(preview, model, language, editDay, openWorker) {
        const dateFormat = new Intl.DateTimeFormat(language, {day:"numeric",month:"numeric",timeZone:"UTC"});
        const monthFormat = new Intl.DateTimeFormat(language, {month:"long",year:"numeric",timeZone:"UTC"});
        const caption = tx("MonthPreview") + " · " + monthFormat.format(weekDate(model.days[0]));
        preview.replaceChildren(el("h5",caption));
        if (!model.rows.length) return;
        if(editDay && model.rows.some(row=>model.days.some(day=>row.days[day] && editDay(row,day)))) preview.append(el("p",tx("EditDayHint"),"project-hours-status"));
        const scroll = el("div",undefined,"project-week-scroll project-month-scroll");
        scroll.tabIndex = 0;
        scroll.setAttribute("role","region");
        scroll.setAttribute("aria-label",caption);
        const table = el("table",undefined,"project-week-table project-month-table");
        table.setAttribute("aria-label",caption);
        const head = table.createTHead().insertRow();
        const worker=el("th",tx("Worker"));
        worker.scope="col";
        const total=el("th",tx("Total"),"project-month-total");
        total.scope="col"; head.append(worker,total);
        for (const day of model.days) {
            const date = weekDate(day), header = el("th",dateFormat.format(date));
            header.scope="col";
            if (date.getUTCDay() % 6 === 0) header.className="project-month-weekend";
            head.append(header);
        }
        const body = table.createTBody();
        for (const row of model.rows) {
            const tr = body.insertRow(), name = el("th",row.name);
            name.scope="row";
            const open=el("button",row.name,"project-worker-open");
            open.type="button";open.addEventListener("click",()=>openWorker(row));
            name.replaceChildren(open);tr.append(name);
            const total=tr.insertCell();
            total.className="project-month-total";
            total.textContent=formatMinutes(row.netMinutes);
            for (const day of model.days) {
                const cell=tr.insertCell(), data=row.days[day];
                if (weekDate(day).getUTCDay() % 6 === 0) cell.className="project-month-weekend";
                if (!data) continue;
                const sessions=(data.rawSessions?.length?data.rawSessions:data.sessions).map(s=>el("span",s.start+"-"+s.end,"project-week-session"));
                editableDayCell(cell,row,day,dateFormat,editDay,...sessions,el("strong",formatMinutes(data.netMinutes)));
            }
        }
        scroll.append(table); preview.append(scroll);
    }

    function reportControls({companyId,company,projectId,renderEmployeeProfile}) {
        const block = el("section", undefined, "project-report-panel");
        block.append(el("h4", tx("Reports")));
        const form = el("form", undefined, "project-hours-controls");
        const when = el("input");
        const kind = labeled(form,"Period",el("select"));
        kind.append(new Option(tx("Week"),"week"),new Option(tx("Month"),"month"));
        const today = window.ProjectReportData.currentDay();
        labeled(form,"Date",when);
        function updateDate() {
            const previous = when.value;
            when.type = kind.value === "month" ? "month" : "date";
            when.value = kind.value === "month" ? (previous || today).slice(0,7) :
                (previous.length === 7 ? previous + "-01" : (previous || today));
        }
        updateDate();
        const exportLabels={hr:["Excel za naplatu","Excel · Trenutačno stanje","Nema sati za odabrani izvještaj."],
            de:["Excel zur Abrechnung","Excel · Aktueller Stand","Keine Stunden für diesen Bericht."],
            en:["Excel for billing","Excel · Current status","No hours for this report."]}[window.currentLanguage] ||
            ["Excel for billing","Excel · Current status","No hours for this report."];
        const generate = el("button",exportLabels[0],"demo-project-button");
        generate.type = "submit";
        const currentStatus=el("button",exportLabels[1],"demo-project-button");currentStatus.type="button";
        const mayExport = policy => window.currentUserRole === "programer" ||
            Boolean(window.companyAccessAllows?.(policy,window.currentUserRole,"printReports"));
        const allowed = mayExport(company?.accessPolicy);
        if (allowed) form.append(generate,currentStatus);
        else form.append(el("p",tx("ApprovalDenied")));
        const status = el("p",undefined,"project-hours-status");
        status.setAttribute("role","status");
        const preview = el("section",undefined,"project-week-preview");
        preview.hidden = true;
        if (approvalEnabled(companyId) && eligible.has(window.currentUserRole)) {
            form.append(btn("Approvals", () => openApprovals({
                companyId, projectId, day:kind.value==="week"?when.value:when.value+"-01",
                onClose: () => { if (block.isConnected) void display(false); }
            })));
        }
        block.append(form,status,preview);
        let sequence=0;
        async function display(download) {
            const run=++sequence, uid=window.currentUser?.uid, role=window.currentUserRole;
            const selectedKind=kind.value, selectedValue=when.value, weekly=selectedKind==="week";
            const language=window.currentLanguage || "de";
            const active=()=>run===sequence && uid===window.currentUser?.uid && role===window.currentUserRole && block.isConnected;
            preview.replaceChildren();
            preview.hidden=!allowed;
            status.textContent="";
            generate.disabled=false;
            currentStatus.disabled=false;
            if (!allowed || !uid) return;
            const days = window.ProjectReportData.periodDays(selectedKind,selectedValue);
            if (!days.length) {
                status.textContent=tx("ApprovalInvalid");
                generate.disabled=true;
                currentStatus.disabled=true;
                return;
            }
            generate.disabled=true;
            currentStatus.disabled=true;
            status.textContent=tx("Loading");
            try {
                const snapshot = await window.loadCompanyWeekData();
                if (!active()) return;
                const current = snapshot?.companies?.[companyId];
                if (!current?.projects?.[projectId]) throw new Error("unavailable");
                if (!mayExport(current.accessPolicy)) throw new Error("PERMISSION_DENIED");
                const edits = snapshot.edits?.companies?.[companyId];
                const currentProject = {...current.projects[projectId],...edits?.projects?.[projectId]?.details};
                const weeks = [...new Set(days.map(window.ProjectReportData.monday))];
                const reportWeeks = approvalEnabled(companyId) ? await Promise.all(weeks.map(weekStart =>
                    request(companyId,"report",{projectId,weekStart}))) : [];
                const overrides=reportWeeks.flatMap(o=>o.overrides || []);
                if (!active()) return;
                const hourAllocations=reportWeeks.flatMap(o=>o.hourAllocations || []);
                const model = window.ProjectReportData.build({kind:selectedKind,value:selectedValue,company:{...current,edits},
                    project:currentProject,projectId,overrides,hourAllocations,language});
                const openWorker=row=>{if(active())void openWorkerCard({companyId,projectId,
                    row,company:{...current,edits},month:selectedValue.slice(0,7),language,isCurrent:active,renderEmployeeProfile});};
                const reportByWeek=new Map(weeks.map((week,i)=>[week,reportWeeks[i]]));
                const editDay=approvalEnabled(companyId) || role==="programer" ? (row,day)=>{
                    const info=reportByWeek.get(window.ProjectReportData.monday(day));
                    const direct=directEditRoles.has(role) && info?.canEditDirectly &&
                        (!info.directEditEmployeeIds || info.directEditEmployeeIds.includes(row.employeeId));
                    const legacyRequest=role==="voditelj" && !Array.isArray(info?.directEditEmployeeIds);
                    if(!direct && !legacyRequest && role!=="programer")return null;
                    return ()=>{if(active())void openAllocationEdit({companyId,projectId,row,day,language,isCurrent:active,
                        scheduled:row.days[day].scheduledStart,
                        canSave:approvalEnabled(companyId) && Boolean(info),
                        onSave:()=>{const left=preview.querySelector(".project-week-scroll")?.scrollLeft || 0;
                            void display(false).then(()=>{const scroll=preview.querySelector(".project-week-scroll");if(scroll)scroll.scrollLeft=left;});
                        }});};
                } : null;
                if (weekly) renderWeekPreview(preview,model,language,openWorker,editDay);
                else renderMonthPreview(preview,model,language,editDay,openWorker);
                if(download) {
                    const approvals=approvalEnabled(companyId) ? await Promise.all(weeks.map(weekStart=>
                        request(companyId,"get",{projectId,weekStart}))) : [];
                    if(!active())return;
                    const exportModel=window.ProjectReportData.prepareExport(model,approvals,download);
                    if(!exportModel.rows.length){status.textContent=exportLabels[2];return;}
                    window.ProjectReportExport.download(exportModel,language);
                }
                status.textContent = model.incomplete ? tx("Incomplete") :
                    !model.rows.length ? tx("NoWork") : download ? tx("Downloaded") : "";
            } catch (error) {
                if (active()) status.textContent = errorLabel(error);
            } finally { if (active()) {generate.disabled=false;currentStatus.disabled=false;} }
        }
        kind.addEventListener("change",()=>{updateDate();void display(false);});
        when.addEventListener("change",()=>void display(false));
        form.addEventListener("submit",event=>{
            event.preventDefault();
            if (!generate.disabled) void display("billing");
        });
        currentStatus.addEventListener("click",()=>{if(!currentStatus.disabled)void display("status");});
        if (allowed) queueMicrotask(()=>{if(block.isConnected)void display(false);});
        return block;
    }
    const formatter = new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"Europe/Zagreb"});
    const clock = stamp => formatter.format(new Date(stamp));
    const eventClock = e => /^\d{2}:\d{2}$/.test(e.time || "") ? e.time : clock(e.timestamp);
    const formatMinutes = minutes => Math.floor(minutes/60) + ":" + String(minutes%60).padStart(2,"0");
    const statuses = {draft:"Draft",pending:"Pending",submitted:"Sent",approved:"Approved",returned:"Returned",
        finalized:"Finalized",ready:"Ready",stale:"Stale",unapproved:"Draft",open:"Draft",rejected:"Returned"};
    const stateLabel = value => tx(statuses[value] || "Draft");
    let activeDialog;
    function close() { activeDialog?.close(); }
    function openWorkerCard({companyId,company,row,month,language,isCurrent,renderEmployeeProfile}) {
        close();
        const dialog=el("dialog",undefined,"project-hours-dialog project-worker-card");
        activeDialog=dialog;
        dialog.setAttribute("aria-label",tx("WorkerCard")+" · "+row.name);
        const section=el("div");
        const done=btn("Close",()=>dialog.close());
        const stats=el("section",undefined,"project-worker-lateness");
        const labels={hr:["Kašnjenja po mjesecu","Žuto","Crveno","dana"],de:["Verspätungen pro Monat","Gelb","Rot","Tage"],en:["Monthly lateness","Yellow","Red","days"]}[language] || ["Monthly lateness","Yellow","Red","days"];
        const more={
            hr:{project:"Projekt",month:"Mjesec",onTime:"Na vrijeme",byProject:"Po projektu (odabrani mjesec)",history:"Zadnjih 6 mjeseci",none:"Nema mjerljivih dolazaka."},
            de:{project:"Projekt",month:"Monat",onTime:"Pünktlich",byProject:"Pro Projekt (gewählter Monat)",history:"Letzte 6 Monate",none:"Keine messbaren Ankünfte."},
            en:{project:"Project",month:"Month",onTime:"On time",byProject:"By project (selected month)",history:"Last 6 months",none:"No measurable arrivals."}
        }[language] || {project:"Project",month:"Month",onTime:"On time",byProject:"By project (selected month)",history:"Last 6 months",none:"No measurable arrivals."};
        stats.append(el("h3",labels[0]));
        const pick=el("input");pick.type="month";pick.value=month;
        const totals=el("div");
        const update=()=>{
            const t=window.ProjectReportData.monthlyLateness(company,row.employeeId,pick.value);
            const yellow=el("p",labels[1]+": "+durationMinutes(t.yellowMinutes)+" · "+t.yellowDays+" "+labels[3],"project-hour-offset");yellow.dataset.level="yellow";
            const red=el("p",labels[2]+": "+durationMinutes(t.redMinutes)+" · "+t.redDays+" "+labels[3],"project-hour-offset");red.dataset.level="red";
            const detail=window.ProjectReportData.latenessDetail(company,row.employeeId,pick.value);
            const history=window.ProjectReportData.latenessHistory(company,row.employeeId,pick.value,6);
            const m=more;
            const cell=(minutes,days,level)=>{const td=el("td");if(days){const chip=el("span",durationMinutes(minutes)+" · "+days,"project-hour-offset");chip.dataset.level=level;td.append(chip);}else td.textContent="–";return td;};
            const table=(headers,rows)=>{
                const wrap=el("div",undefined,"project-lateness-scroll"),tbl=el("table",undefined,"project-lateness-table"),head=tbl.createTHead().insertRow();
                headers.forEach(h=>head.append(el("th",h)));
                const body=tbl.createTBody();
                for(const cells of rows){const tr=body.insertRow();cells.forEach(c=>tr.append(c instanceof Node?c:el("td",String(c))));}
                wrap.append(tbl);return wrap;
            };
            const summary=el("p",m.onTime+": "+detail.onTimeDays+" / "+detail.days+" "+labels[3]);
            const projects=Object.values(detail.byProject).sort((a,b)=>a.name.localeCompare(b.name,language));
            const projectBlock=projects.length?table([m.project,m.onTime,labels[1],labels[2]],
                projects.map(x=>[x.name,x.onTimeDays+" / "+x.days,cell(x.yellowMinutes,x.yellowDays,"yellow"),cell(x.redMinutes,x.redDays,"red")])):el("p",m.none);
            const monthRows=history.filter(x=>x.days).map(x=>[x.month,x.onTimeDays+" / "+x.days,cell(x.yellowMinutes,x.yellowDays,"yellow"),cell(x.redMinutes,x.redDays,"red")]);
            const historyBlock=monthRows.length?table([m.month,m.onTime,labels[1],labels[2]],monthRows):el("p",m.none);
            totals.replaceChildren(yellow,red,summary,el("h4",m.byProject),projectBlock,el("h4",m.history),historyBlock);
        };
        pick.addEventListener("change",update);stats.append(pick,totals);update();
        dialog.append(section,stats,done);
        dialog.addEventListener("close",()=>{if(activeDialog===dialog)activeDialog=null;dialog.remove();});
        document.body.append(dialog);dialog.showModal();
        const active=()=>dialog.open && isCurrent();
        if (renderEmployeeProfile) renderEmployeeProfile(row.employeeId,section,()=>dialog.close(),month);
        else {
            section.append(el("h2",row.name));
            appendWorkerPrivateSections(section,{companyId,employeeId:row.employeeId,month,language,isCurrent:active});
        }
    }

    function appendWorkerPrivateSections(target,{companyId,employeeId,month,language,isCurrent=()=>true}) {
        if(!privateWorkerRoles.has(window.currentUserRole) || !employeeId || !approvalEnabled(companyId))return;
        const uid=window.currentUser?.uid, role=window.currentUserRole;
        const notes=el("section",undefined,"project-worker-private-notes");
        const advances=el("section",undefined,"project-worker-advances");
        const active=()=>target.isConnected && uid===window.currentUser?.uid && role===window.currentUserRole && isCurrent();
        const advanceBody=el("div");
        const monthField=labeled(advances,"Month",el("input"));
        monthField.type="month";monthField.value=month;
        advances.append(advanceBody);target.append(notes,advances);
        void renderWorkerNotes(notes,companyId,{employeeId},language,()=>notes.isConnected && active());
        const monthLabel=new Intl.DateTimeFormat(language,{month:"long",year:"numeric",timeZone:"UTC"});
        let advanceVersion=0;
        function loadAdvances(){
            const seq=++advanceVersion,relevantMonth=monthField.value;
            advanceBody.replaceChildren();
            if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(relevantMonth))return;
            void renderWorkerAdvances(advanceBody,companyId,{employeeId,month:relevantMonth},language,
                 ()=>advances.isConnected && seq===advanceVersion && active(),monthLabel.format(weekDate(relevantMonth+"-01")));
        }
        monthField.addEventListener("change",loadAdvances);loadAdvances();
    }

    async function renderWorkerNotes(section,companyId,params,language,active) {
        const status=el("p",tx("Loading"),"project-hours-status");
        status.setAttribute("role","status");
        const entries=el("div");
        section.append(el("h3",tx("WorkerPrivateNotes")),status,entries);
        const format=new Intl.DateTimeFormat(language,{dateStyle:"medium",timeZone:"Europe/Zagreb"});
        function renderList(notes) {
            const list=el("ul",undefined,"project-worker-notes");
            if(!notes.length)list.append(el("li",tx("WorkerNoPrivateNotes")));
            for(const note of notes){
                const item=el("li");
                item.append(el("strong",tx(note.kind==="praise"?"WorkerPraise":"WorkerNote")),el("p",note.text),
                    el("small",format.format(new Date(note.at))+" · "+note.author));
                list.append(item);
            }
            entries.replaceChildren(list);
        }
        try {
            const state=await request(companyId,"listWorkerNotes",params);
            if(!active())return;
            renderList(state.notes);status.textContent="";
            if (!state.canAdd) return;
            const form=el("form",undefined,"project-worker-note-form");
            form.hidden=true;
            const kind=labeled(form,"WorkerNoteType",el("select"));
            kind.append(new Option(tx("WorkerNote"),"note"),new Option(tx("WorkerPraise"),"praise"));
            const body=labeled(form,"WorkerNoteText",el("textarea"));
            body.maxLength=500;body.required=true;body.rows=3;
            const add=btn("WorkerAddNote",()=>{form.hidden=false;add.hidden=true;body.focus();});
            const hide=()=>{form.hidden=true;add.hidden=false;add.focus();};
            const save=el("button",tx("Save"),"demo-project-button");
            save.type="submit";form.append(save,btn("Cancel",hide));section.append(add,form);
            let saving=false;
            form.addEventListener("submit",async event=>{
                event.preventDefault();
                const text=body.value.trim();
                if(!text || saving || !active())return;
                saving=true;form.inert=true;status.textContent=tx("Loading");
                try{
                    const updated=await request(companyId,"addWorkerNote",{...params,kind:kind.value,text});
                    if(!active())return;
                    renderList(updated.notes);body.value="";hide();status.textContent=tx("Saved");
                }catch(error){if(active())status.textContent=errorLabel(error);}
                finally{saving=false;form.inert=false;}
            });
        } catch(error) {
            if(active()) status.textContent=error.message==="INVALID_ARGUMENT" ? tx("WorkerNotesUnavailable") : errorLabel(error);
        }
    }

    async function renderWorkerAdvances(section,companyId,params,language,active,period) {
        const status=el("p",tx("Loading"),"project-hours-status");
        status.setAttribute("role","status");
        const list=el("div");
        section.append(el("h3",tx("WorkerAdvances")+" · "+period),status,list);
        const money=new Intl.NumberFormat(language,{style:"currency",currency:"EUR"});
        const fmt=new Intl.DateTimeFormat(language,{dateStyle:"medium",timeZone:"Europe/Zagreb"});
        function render({advances,totalCents}) {
            const rows=el("ul",undefined,"project-worker-notes");
            if(!advances.length)rows.append(el("li",tx("WorkerNoAdvances")));
            for(const advance of advances) {
                const item=el("li");
                item.append(el("strong",money.format(advance.amountCents/100)),
                    el("p",fmt.format(new Date(advance.at))+" · "+advance.author));
                rows.append(item);
            }
            list.replaceChildren(rows,el("p",tx("Total")+": "+money.format(totalCents/100)));
        }
        try {
            const state=await request(companyId,"listWorkerAdvances",params);
            if(!active())return;
            render(state);status.textContent="";
            const form=el("form",undefined,"project-worker-note-form");
            const amount=labeled(form,"WorkerAdvanceAmount",el("input"));
            amount.inputMode="decimal";amount.required=true;amount.maxLength=10;
            const save=el("button",tx("WorkerAdvanceAdd"),"demo-project-button");
            save.type="submit";form.append(save);section.append(form);
            let saving=false, previousCents=0, operationId;
            form.addEventListener("submit",async event=>{
                event.preventDefault();
                if(saving || !active())return;
                const text=amount.value.trim();
                const match=/^(\d{1,6})(?:[,.](\d{1,2}))?$/.exec(text);
                const cents=match ? Number(match[1])*100+Number((match[2]||"").padEnd(2,"0")) : 0;
                if(cents<=0){status.textContent=tx("WorkerAdvanceInvalid");return;}
                if(cents!==previousCents || !operationId)operationId=crypto.randomUUID();
                previousCents=cents;
                saving=true;form.inert=true;status.textContent=tx("Loading");
                try{
                    const updated=await request(companyId,"addWorkerAdvance",{...params,amountCents:cents,operationId});
                    if(!active())return;
                    render(updated);amount.value="";operationId=undefined;status.textContent=tx("Saved");
                }catch(error){if(active())status.textContent=errorLabel(error);}
                finally{saving=false;form.inert=false;}
            });
        }catch(error){
            if(active())status.textContent=error.message==="INVALID_ARGUMENT" ? tx("WorkerNotesUnavailable") : errorLabel(error);
        }
    }

    const formatAuditTime = stamp => Number.isFinite(stamp)
        ? new Intl.DateTimeFormat(window.currentLanguage || "de",{dateStyle:"medium",timeStyle:"short"}).format(new Date(stamp))
        : "—";
    const eventLocation = event => {
        const rawLat = event.latitude ?? event.lat ?? event.location?.latitude ?? event.location?.lat;
        const rawLon = event.longitude ?? event.lng ?? event.location?.longitude ?? event.location?.lng;
        if (rawLat === null || rawLat === undefined || rawLon === null || rawLon === undefined || rawLat === "" || rawLon === "")
            return tx("LocationNotRecorded");
        const lat = Number(rawLat), lon = Number(rawLon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180)
            return tx("LocationNotRecorded");
        return lat.toFixed(6)+", "+lon.toFixed(6);
    };
    function openAllocationEdit({companyId,projectId,row,day,language,isCurrent,onSave,scheduled,canSave}) {
        if (!isCurrent()) return;
        close();
        const words={
            hr:["Projektni sati","Izvorni dolazak i odlazak","Planirani dolazak","Odstupanje","Razlog","Spremi","Zatvori","Povijest","Potrebno odobrenje kašnjenja","Odobri kašnjenje i sate","Kašnjenja u razdoblju","Sati","Minute","Spremanje…","Spremanje nije dostupno za ovu tvrtku.","Nije moguće spremiti.","Nema rasporeda"],
            de:["Projektstunden","Erfasste Ankunft und Abfahrt","Geplanter Beginn","Abweichung","Grund","Speichern","Schließen","Verlauf","Verspätung muss genehmigt werden","Verspätung und Stunden genehmigen","Verspätungen im Zeitraum","Stunden","Minuten","Speichern…","Speichern für diese Firma nicht verfügbar.","Speichern nicht möglich.","Kein Zeitplan"],
            en:["Project hours","Recorded arrival and departure","Scheduled start","Offset","Reason","Save","Close","History","Lateness requires approval","Approve lateness and hours","Late arrivals in period","Hours","Minutes","Saving…","Saving is unavailable for this company.","Could not save.","No schedule"]
        }[language] || null;
        const w=words || ["Project hours","Recorded arrival and departure","Scheduled start","Offset","Reason","Save","Close","History","Lateness requires approval","Approve lateness and hours","Late arrivals in period","Hours","Minutes","Saving…","Saving is unavailable for this company.","Could not save.","No schedule"];
        const data=row.days[day], allocation=data.allocation;
        const dialog=el("dialog",undefined,"project-hours-dialog project-hours-audit-dialog");
        activeDialog=dialog;
        const date=new Intl.DateTimeFormat(language || "en",{dateStyle:"full",timeZone:"UTC"}).format(weekDate(day));
        dialog.append(el("h2",w[0]+" · "+row.name+" · "+date));
        dialog.append(el("p",w[1]+": "+(data.rawSessions?.length?data.rawSessions:data.sessions).map(s=>s.start+" – "+s.end).join(", ")));
        dialog.append(el("p",w[2]+": "+(/^\d{2}:\d{2}$/.test(scheduled || "")?scheduled:w[16])));
        const minutes=t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t || "") ? Number(t.slice(0,2))*60+Number(t.slice(3)) : null;
        const actual=minutes(data.actualStart), planned=minutes(scheduled);
        const offset=actual===null || planned===null ? null : actual-planned;
        const badge=el("p",w[3]+": "+(offset===null?"—":durationMinutes(offset,true)),"project-hour-offset");
        badge.dataset.level=offset===null || offset<=0?"neutral":offset>=15?"red":"yellow";
        dialog.append(badge);
        const offsets=Object.values(row.days).map(d=>minutes(d.actualStart)).filter(n=>n!==null && planned!==null).map(n=>n-planned);
        dialog.append(el("p",w[10]+": "+offsets.filter(n=>n>0).length+" / "+offsets.length));
        const changes=Object.values(row.days).flatMap(d=>Object.values(d.allocation?.history || {}))
            .filter(entry=>entry.offset>0 && Number.isSafeInteger(entry.minutes)).length;
        const changeLabel={hr:"Izmjene zbog kašnjenja",de:"Änderungen wegen Verspätung",en:"Changes for late arrivals"}[language] || "Changes for late arrivals";
        dialog.append(el("p",changeLabel+": "+changes));
        const form=el("form",undefined,"project-hours-controls");
        const value=allocation?.minutes ?? data.netMinutes;
        const field=(label,value,max)=>{const labelNode=el("label");const input=el("input");input.type="number";input.min="0";input.max=String(max);input.step="1";input.required=true;input.value=String(value);labelNode.append(el("span",label),input);form.append(labelNode);return input;};
        const hours=field(w[11],Math.floor(value/60),24), mins=field(w[12],value%60,59);
        const difference=el("p",undefined,"project-hours-status");
        const differenceLabel={hr:"Razlika prema stvarnom trajanju",de:"Differenz zur erfassten Dauer",en:"Difference from recorded duration"}[language] || "Difference from recorded duration";
        const updateDifference=()=>{
            const total=Number(hours.value)*60+Number(mins.value);
            if(!Number.isSafeInteger(total) || total<0 || total>1440){difference.textContent="";return;}
            const delta=window.ProjectHourAllocation.summarize(data.actualMinutes,[{projectId,minutes:total}]).differenceMinutes;
            difference.textContent=differenceLabel+": "+(delta>0?"+":delta<0?"−":"")+Math.abs(delta)+" min";
        };
        hours.addEventListener("input",updateDifference);mins.addEventListener("input",updateDifference);updateDifference();
        form.append(difference);
        const reason=el("input");reason.required=true;reason.maxLength=500;
        const label=el("label");label.append(el("span",w[4]),reason);form.append(label);
        const validApproval=Boolean(allocation?.approvedAt && allocation.actualStart===data.actualStart && allocation.scheduledStart===scheduled);
        const canApprove=offset>=15 && !validApproval &&
            ["supervizor","moderator","direktor","admin","programer"].includes(window.currentUserRole);
        const save=el("button",canApprove?w[9]:w[5],"demo-project-button");save.type="submit";save.disabled=!canSave;form.append(save);
        const status=el("p",canSave?"":w[14],"project-hours-status");status.setAttribute("role","status");
        if(offset>=15 && !validApproval) dialog.append(el("p",w[8],"project-hour-offset project-hour-warning"));
        if(offset>=15 && validApproval){
            dialog.append(el("p",approvalText(true)+" · "+(allocation.approvedByName || "")+" · "+formatAuditTime(allocation.approvedAt),"project-hours-status"));
        }
        dialog.append(form,status);
        let sending=false;
        const send=async action=>{
            if(sending || !isCurrent() || !canSave || !form.reportValidity())return;
            const total=Number(hours.value)*60+Number(mins.value);
            if(total>1440){status.textContent=w[15];return;}
            sending=true;save.disabled=true;status.textContent=w[13];
            try{
                await request(companyId,action,{projectId,weekStart:window.ProjectReportData.monday(day),employeeId:row.employeeId,day,
                    minutes:total,reason:reason.value,allocationId:allocation?.id});
                dialog.close();onSave?.();
            }catch(error){status.textContent=errorLabel(error);}
            finally{sending=false;save.disabled=!canSave;}
        };
        form.addEventListener("submit",e=>{e.preventDefault();void send(canApprove?"approveProjectHours":"saveProjectHours");});
        const history=Object.values(allocation?.history || {}).sort((a,b)=>a.at-b.at);
        if(history.length){dialog.append(el("h3",w[7]));for(const entry of history){
            dialog.append(el("p",[formatAuditTime(entry.at),entry.requestedByName || entry.by || "",entry.minutes==null?"":formatMinutes(entry.minutes),entry.reason || ""].filter(Boolean).join(" · ")));
        }}
        const closeButton=el("button",w[6],"demo-project-button");closeButton.type="button";
        closeButton.addEventListener("click",()=>dialog.close());dialog.append(closeButton);
        dialog.addEventListener("cancel",e=>{if(sending)e.preventDefault();});
        dialog.addEventListener("close",()=>{if(activeDialog===dialog)activeDialog=null;dialog.remove();});
        document.body.append(dialog);dialog.showModal();
    }

    async function openDayEdit({companyId,projectId,row,day,language,isCurrent,onSave,previewOnly=false}) {
        const role=window.currentUserRole;
        if(!isCurrent() || (previewOnly ? role!=="programer" :
            !approvalEnabled(companyId) || !(correctionRoles.has(role)||directEditRoles.has(role)))) return;
        const scope={projectId,weekStart:window.ProjectReportData.monday(day)};
        close();
        const dialog=el("dialog",undefined,"project-hours-dialog project-hours-audit-dialog");
        activeDialog=dialog;
        const date=new Intl.DateTimeFormat(language,{dateStyle:"full",timeZone:"UTC"}).format(weekDate(day));
        const title=tx("EditDay")+" · "+row.name+" · "+date;
        dialog.setAttribute("aria-label",title);
        const status=el("p",tx("Loading"),"project-hours-status");
        status.setAttribute("role","status");
        const area=el("div",undefined,"project-hours-body");
        let sending=false;
        const closeButton=btn("Close",()=>dialog.close());
        dialog.append(el("h2",title),status,area,closeButton);
        dialog.addEventListener("cancel",e=>{if(sending)e.preventDefault();});
        dialog.addEventListener("close",()=>{if(activeDialog===dialog)activeDialog=null;dialog.remove();});
        document.body.append(dialog);dialog.showModal();
        const active=()=>dialog.open && isCurrent();
        if(previewOnly){
            const data=row.days[day];
            area.append(el("h3",tx("OriginalRecords")));
            for(const session of data.sessions) area.append(el("p",session.start+" – "+session.end));
            area.append(el("p",tx("Net")+": "+formatMinutes(data.netMinutes)),el("p",tx("Pause")+": "+formatMinutes(data.pauseMinutes)));
            return;
        }
        try {
            const state=await request(companyId,"get",scope);
            if (!active()) return;
            const editable=state.editableWorkers?.find(worker=>worker.id===row.employeeId);
            const group=state.groups?.find(g=>g.workers?.some(w=>w.id===row.employeeId &&
                ((w.canRequestCorrection ?? g.canRequest ?? false) || (!state.editableWorkers && g.canEditDirectly))));
            const worker=editable || group?.workers.find(w=>w.id===row.employeeId);
            if(!worker){status.textContent=tx("ApprovalDenied");return;}
            const direct=Boolean(editable || !state.editableWorkers && group?.canEditDirectly);
            const groupId=editable?.groupId || group.id;
            const recorded=(worker.events || []).filter(e=>e.day===day && editableEvent(e));
            const corrections=(state.corrections||[]).filter(c=>c.employeeId===worker.id&&c.day===day)
                .sort((a,b)=>(a.requestedAt||0)-(b.requestedAt||0));
            area.append(el("h3",tx("OriginalRecords")));
            if(!recorded.length) area.append(el("p",tx("NoEditableEntries")));
            for(const event of recorded){
                const card=el("section",undefined,"project-hours-card");
                const original=Number.isFinite(event.originalTimestamp)?event.originalTimestamp:event.timestamp;
                card.append(el("strong",tx(event.type==="START"?"Start":"End")+" · "+eventClock(event)),
                    el("p",tx("OriginalTime")+": "+clock(original)),
                    el("p",tx("Location")+": "+eventLocation(event)),
                    el("p",tx("RecordedAt")+": "+formatAuditTime(event.timestamp)));
                const history=corrections.filter(c=>c.eventId===event.id&&c.source===event.source);
                for(const change of history){
                    const item=el("div",undefined,"project-hours-audit-entry");
                    item.append(el("p",tx("ChangedTime")+": "+(change.fromTime||clock(change.fromTimestamp))+" → "+(change.toTime||clock(change.toTimestamp))),
                        el("p",tx("Reason")+": "+(change.reason||"—")),
                        el("p",tx("ChangedBy")+": "+(change.requestedByName||"—")+" · "+formatAuditTime(change.requestedAt)),
                        el("p",tx("Status")+": "+stateLabel(change.status)));
                    if(change.reviewedByName)item.append(el("p",tx("ReviewedBy")+": "+change.reviewedByName+" · "+formatAuditTime(change.reviewedAt)));
                    if(change.note)item.append(el("p",tx("ReviewNote")+": "+change.note));
                    card.append(item);
                }
                area.append(card);
            }
            const pendingIds=new Set(corrections.filter(c=>c.status==="pending").map(c=>c.eventId+"|"+c.source));
            const choices=recorded.filter(e=>!pendingIds.has(e.id+"|"+e.source));
            if(choices.length){
                area.append(el("h3",tx("NewCorrection")));
                area.append(buildCorrectionForm(choices,async(values,form)=>{
                    if(sending||!active())return;
                    sending=true;closeButton.disabled=true;form.inert=true;status.textContent=tx("Loading");
                    try{
                        await request(companyId,direct?"saveCorrection":"requestCorrection",{...scope,...values,groupId,
                            revision:state.revision,employeeId:worker.id});
                        if(active()){status.textContent=tx(direct?"Saved":"CorrectionSent");onSave?.();dialog.close();}
                    }catch(error){if(active())status.textContent=errorLabel(error);}
                    finally{sending=false;closeButton.disabled=false;form.inert=false;}
                },()=>dialog.close(),direct?"Save":"SendForApproval"));
            } else if(recorded.length) area.append(el("p",tx("CorrectionPending")));
            if(!corrections.length) area.append(el("p",tx("NoCorrectionHistory")));
            status.textContent="";
        }catch(error){if(active())status.textContent=errorLabel(error);}
    }
    const editableEvent=e=>["START","STOP"].includes(e.type) && Number.isFinite(e.timestamp);
    function buildCorrectionForm(choices,onSend,onCancel,label="Send") {
        const form=el("form",undefined,"project-hours-controls");
        const event=labeled(form,"Event",el("select"));
        choices.forEach((v,i)=>event.append(new Option(v.day+" "+tx(v.type==="START"?"Start":"End")+" "+eventClock(v),String(i))));
        const time=labeled(form,"NewTime",el("input"));time.type="time";time.required=true;
        const reason=labeled(form,"Reason",el("input"));reason.required=true;reason.maxLength=500;
        const sync=()=>{time.value=eventClock(choices[Number(event.value)]);};
        event.addEventListener("change",sync);sync();
        const apply=el("button",tx(label),"demo-project-button");apply.type="submit";
        form.append(apply,btn("Cancel",onCancel));
        form.addEventListener("submit",e=>{
            e.preventDefault();
            const current=choices[Number(event.value)];
            if (!current || !reason.value.trim() || !/^\d{2}:\d{2}$/.test(time.value) || time.value===eventClock(current)) return;
            const minutes=s=>{const [h,m]=s.split(":").map(Number);return h*60+m;};
            const toTimestamp=Math.floor(current.timestamp/60000)*60000+
                (minutes(time.value)-minutes(eventClock(current)))*60000;
            onSend({day:current.day,eventId:current.id,source:current.source,toTimestamp,reason:reason.value.trim()},form);
        });
        return form;
    }
    async function openApprovals({companyId = companyIdNow(), projectId = "", day, onClose} = {}) {
        if (!approvalEnabled(companyId) || !eligible.has(window.currentUserRole)) return;
        close();
        const dialog = el("dialog", undefined, "project-hours-dialog");
        activeDialog = dialog;
        dialog.setAttribute("aria-label",tx("Approvals"));
        const title = el("h2",tx("Approvals"));
        const top = el("div",undefined,"project-hours-controls");
        const closeButton = btn("Close",()=>dialog.close());
        const picker = labeled(top,"Project",el("select"));
        const selectDay = labeled(top,"Date",el("input"));
        selectDay.type = "date";
        selectDay.value = day || window.ProjectReportData.currentDay();
        const update = btn("Open",load);
        top.append(update,closeButton);
        const status = el("p",tx("Loading"),"project-hours-status");
        status.setAttribute("role","status");
        const body = el("div",undefined,"project-hours-body");
        dialog.append(title,top,status,body);
        document.body.append(dialog);
        const timer = window.setInterval(refreshIfChanged, 30000);
        const onFocus = () => void refreshIfChanged();
        window.addEventListener("focus", onFocus);
        dialog.addEventListener("close",()=> {
            window.clearInterval(timer);
            window.removeEventListener("focus", onFocus);
            if(activeDialog===dialog)activeDialog=null;
            dialog.remove();
            onClose?.();
        });
        dialog.showModal();
        let working = false, checking = false, state, loadedScope;
        const uid = window.currentUser.uid;
        function locked(disabled) { for(const control of top.querySelectorAll("button,input,select")) if(control!==closeButton) control.disabled=disabled; }
        function context() {
            return {projectId:picker.value,weekStart:window.ProjectReportData.monday(selectDay.value)};
        }
        const sameScope = (first,second) => first?.projectId === second?.projectId && first?.weekStart === second?.weekStart;
        async function refreshIfChanged() {
            if (working || checking || !dialog.open || document.hidden || !state ||
                window.currentUserRole !== "voditelj" || !sameScope(loadedScope, context()) || body.querySelector("form")) return;
            checking=true;
            const requested=loadedScope;
            try {
                const latest=await request(companyId,"version",requested);
                if (working || !dialog.open || !sameScope(requested, context()) || body.querySelector("form") ||
                    latest.approvalVersion===state?.approvalVersion) return;
                await send("get",{},requested);
            } catch (_) {
                // Leave the displayed report usable if a background refresh fails.
            } finally { checking=false; }
        }
        async function send(action, values = {}, from = context()) {
            if (working || !from.projectId || !from.weekStart) return;
            working=true; locked(true); body.inert=true; status.textContent=tx("Loading");
            try {
                const next = await request(companyId,action,{...from,...values});
                if (uid!==window.currentUser?.uid || !dialog.open) return;
                state=next;
                loadedScope=from;
                render(from);
                status.textContent = action==="requestCorrection" && next.correctionReviewerRole
                    ? tx("CorrectionSent")+" "+t("demoRole_"+next.correctionReviewerRole)+"."
                    : tx(action==="get" ? "PeriodSelected" : "Saved") + (action==="get" ? " " + from.weekStart : "");
            } catch (error) {
                status.textContent=errorLabel(error);
                if (action!=="get" && ["FAILED_PRECONDITION","ABORTED"].includes(error.message)) {
                    try {
                        const latest=await request(companyId,"get",from);
                        if(dialog.open && uid===window.currentUser?.uid && sameScope(from,context())){
                            state=latest; loadedScope=from; render(from);
                        }
                    } catch (_) {}
                }
            } finally {working=false;locked(false);body.inert=false;}
        }
        function load() {body.replaceChildren();void send("get");}
        function withNote(parent,prompt,onSend,required=true) {
            const form = el("form",undefined,"project-hours-controls");
            const note=labeled(form,prompt,el("input"));
            note.maxLength=500; note.required=required;
            const apply=el("button",tx("Send"),"demo-project-button"); apply.type="submit";
            form.append(apply,btn("Cancel",()=>form.remove()));
            form.addEventListener("submit",e=>{e.preventDefault();if(!required||note.value.trim())onSend(note.value.trim());});
            parent.append(form);note.focus();
        }
        function correctionForm(parent, group, worker, events, scope) {
            const choices=events.filter(editableEvent);
            if (!choices.length) return;
            const existing = parent.querySelector("form");
            if (existing) {existing.remove();return;}
            const form=buildCorrectionForm(choices,values=>void send("requestCorrection",{
                ...values,groupId:group.id,revision:state.revision,employeeId:worker.id
            },scope),()=>form.remove());
            parent.append(form);form.querySelector("select").focus();
        }
        function appendReviewer(card,item) {
            if (!item.reviewedByName || !Number.isFinite(item.reviewedAt)) return;
            const formatted = new Intl.DateTimeFormat(window.currentLanguage || "de", {
                dateStyle:"short", timeStyle:"short"
            }).format(new Date(item.reviewedAt));
            card.append(el("p",tx(item.status==="approved" || item.status==="superseded" ? "ApprovedBy" : "ReviewedBy")
                .replace("{name}",()=>item.reviewedByName).replace("{time}",()=>formatted)));
        }
        function render(scope) {
            body.replaceChildren();
            if (state.finalStatus) body.append(el("p",tx("ProjectStatus")+": "+stateLabel(state.finalStatus)));
            const finalAction = btn("Finalize",()=>send("finalize",{revision:state.revision},scope));
            if(state.canFinalize)body.append(finalAction);
            if(state.ungroupedCount>0)body.append(el("p",tx("Ungrouped")+" "+state.ungroupedCount));
            if(!state.groups?.length)body.append(el("p",tx("NoGroups")));
            const names = new Map();
            for(const group of state.groups || []) {
                const card=el("section",undefined,"project-hours-card");
                card.append(el("h3",group.direct ? tx("DirectTeam") : group.name),el("p",stateLabel(group.status)));
                appendReviewer(card,group);
                if(group.note)card.append(el("p",group.note));
                const tools=el("div",undefined,"project-hours-controls");
                const mutation={groupId:group.id,revision:group.revision ?? state.revision};
                if(group.canSubmit)tools.append(btn("Submit",()=>send("submit",mutation,scope)));
                if(group.canDirectApprove)tools.append(btn("DirectApprove",()=>send("directApprove",mutation,scope)));
                if(group.canDirectSubmit)tools.append(btn("DirectSubmit",()=>send("directSubmit",mutation,scope)));
                if(group.canDirectReview)tools.append(btn("Approve",()=>send("directAccept",mutation,scope)),
                    btn("Return",()=>withNote(card,"Reason",note=>send("directReturn",{...mutation,note},scope))));
                if(group.canReview){
                    tools.append(btn("Approve",()=>send("approve",mutation,scope)),
                        btn("Return",()=>withNote(card,"Reason",note=>send("return",{...mutation,note},scope))));
                }
                card.append(tools);
                for(const worker of group.workers || []){
                    names.set(worker.id,worker.name);
                    const row=el("details",undefined,"project-hours-worker");
                    const summary=el("summary",worker.name);row.append(summary);
                    const list=el("ul");
                    const byDay=Object.create(null);
                    for(const e of worker.events || []) (byDay[e.day] ||= []).push(e);
                    let weekly=0;
                    for(const [date, events] of Object.entries(byDay).sort(([a],[b])=>a.localeCompare(b))){
                        const sorted=events.slice().sort((a,b)=>a.timestamp-b.timestamp);
                        const data=window.ProjectReportData.summarizeDay(sorted.map(e=>({...e,projectId:scope.projectId})),scope.projectId);
                        const recorded=worker.days?.find(entry=>entry.day===date);
                        const work=Math.round((recorded?.netMs ?? data.work)/60000),pause=Math.round((recorded?.pauseMs ?? data.pause)/60000);
                        const parts=sorted.filter(e=>["START","STOP"].includes(e.type)).map(e=>
                            tx(e.type==="START"?"Start":"End")+" "+eventClock(e));
                        if(recorded?.open ?? data.incomplete)parts.push(tx("IncompleteShort"));
                        else {weekly+=work;parts.push(tx("Net")+" "+formatMinutes(work),tx("Pause")+" "+formatMinutes(pause));}
                        list.append(el("li",date+": "+parts.join(" / ")));
                    }
                    summary.textContent=worker.name+" ("+formatMinutes(weekly)+")";
                    row.append(list);
                    if((worker.canRequestCorrection ?? group.canRequest) && worker.events?.some(e=>["START","STOP"].includes(e.type))) {
                        row.append(btn("Correction",()=>correctionForm(row,group,worker,worker.events || [],scope)));
                    }
                    card.append(row);
                }
                body.append(card);
            }
            if(state.lateArrivals?.length){
                const heading={hr:"Crvena kašnjenja za odobrenje",de:"Rote Verspätungen zur Freigabe",en:"Red lateness awaiting approval"}[window.currentLanguage] || "Red lateness awaiting approval";
                body.append(el("h3",heading));
                for(const late of state.lateArrivals){
                    const card=el("section",undefined,"project-hours-card");
                    card.append(el("strong",(names.get(late.employeeId)||late.employeeId)+" · "+late.day),
                        el("p",late.actualStart+" / "+late.scheduledStart+" · "+durationMinutes(late.offset,true),"project-hour-offset project-hour-badge"));
                    card.lastChild.dataset.level="red";
                    if(late.canApprove)card.append(btn("Approve",()=>withNote(card,"Reason",async reason=>{
                        try{
                            await request(companyId,"approveProjectHours",{...scope,employeeId:late.employeeId,day:late.day,
                                minutes:late.minutes,allocationId:late.allocationId,reason});
                            await send("get",{},scope);
                        }catch(error){status.textContent=errorLabel(error);}
                    })));
                    body.append(card);
                }
            }
            if(state.approvedLateness?.length){
                body.append(el("h3",{hr:"Odobrena kašnjenja",de:"Freigegebene Verspätungen",en:"Approved lateness"}[window.currentLanguage] || "Approved lateness"));
                for(const late of state.approvedLateness){
                    const card=el("section",undefined,"project-hours-card");
                    card.append(el("strong",(names.get(late.employeeId)||late.employeeId)+" · "+late.day),
                        el("p",late.actualStart+" / "+late.scheduledStart+" · "+durationMinutes(late.offset,true)),
                        el("p",approvalText(true)+" · "+(late.approvedByName || "")+" · "+formatAuditTime(late.approvedAt)));
                    body.append(card);
                }
            }
            if(state.corrections?.length)body.append(el("h3",tx("Corrections")));
            for(const change of state.corrections || []){
                const card=el("section",undefined,"project-hours-card");
                card.append(el("strong",(names.get(change.employeeId)||change.employeeName||tx("Worker"))+" "+change.day),
                    el("p",(change.fromTime || clock(change.fromTimestamp))+" → "+(change.toTime || clock(change.toTimestamp))+" / "+stateLabel(change.status)),
                    el("p",change.reason));
                appendReviewer(card,change);
                if(change.note)card.append(el("p",change.note));
                const values={correctionId:change.id,revision:state.revision};
                if(change.canReview)card.append(btn("Approve",()=>send("approveCorrection",values,scope)),
                    btn("Return",()=>withNote(card,"Reason",note=>send("returnCorrection",{...values,note},scope))));
                body.append(card);
            }
        }
        try {
            locked(true);
            const {projects}=await request(companyId,"projects");
            if(uid!==window.currentUser?.uid||!dialog.open)return;
            for(const item of projects || [])picker.append(new Option(item.name,item.id));
            if([...picker.options].some(o=>o.value===projectId))picker.value=projectId;
            if(!picker.options.length){status.textContent=tx("NoGroups");locked(false);return;}
            locked(false);
            load();
        } catch(error){status.textContent=errorLabel(error);locked(false);}
    }
    function syncEntry() {
        const button=document.getElementById("projectHoursApprovalEntry");
        if(button)button.hidden=!(approvalEnabled(companyIdNow()) && eligible.has(window.currentUserRole));
        if(!window.currentUser)close();
    }
    window.ProjectHoursUI={reportControls,openApprovals,syncEntry,appendWorkerPrivateSections};
})();
