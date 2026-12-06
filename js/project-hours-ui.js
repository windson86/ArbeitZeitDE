/* Project exports and the Fiktiva Energo approval pilot. */
(() => {
    "use strict";
    const eligible = new Set(["grupovodja","voditelj","supervizor","moderator","direktor","admin","programer"]);
    const pilotCompany = "demo_firma_4";
    const approvalEnabled = companyId => Boolean(companyId && (window.WERKREGIE_LOCAL_HOURS || companyId === pilotCompany));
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
    function reportControls({companyId,company,projectId}) {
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
        kind.addEventListener("change",updateDate);
        const generate = el("button",tx("Download"),"demo-project-button");
        generate.type = "submit";
        const mayExport = policy => window.currentUserRole === "programer" ||
            Boolean(window.companyAccessAllows?.(policy,window.currentUserRole,"printReports"));
        if (mayExport(company?.accessPolicy)) form.append(generate);
        else statusPermission();
        function statusPermission() { form.append(el("p",tx("ApprovalDenied"))); }
        const status = el("p",undefined,"project-hours-status");
        status.setAttribute("role","status");
        if (approvalEnabled(companyId) && eligible.has(window.currentUserRole)) {
            form.append(btn("Approvals", () => openApprovals({companyId,projectId,day:kind.value==="week"?when.value:when.value+"-01"})));
        }
        block.append(form,status);
        form.addEventListener("submit",async event => {
            event.preventDefault();
            if (generate.disabled) return;
            const days = window.ProjectReportData.periodDays(kind.value,when.value);
            if (!days.length) {status.textContent=tx("ApprovalInvalid"); return;}
            const uid = window.currentUser?.uid;
            const selectedKind = kind.value, selectedValue = when.value;
            generate.disabled = true;
            status.textContent = tx("Loading");
            try {
                const snapshot = await window.loadCompanyWeekData();
                if (window.currentUser?.uid !== uid || !block.isConnected) return;
                const current = snapshot?.companies?.[companyId];
                if (!current?.projects?.[projectId]) throw new Error("unavailable");
                if (!mayExport(current.accessPolicy)) throw new Error("PERMISSION_DENIED");
                const edits = snapshot.edits?.companies?.[companyId];
                const currentProject = {...current.projects[projectId],...edits?.projects?.[projectId]?.details};
                const weeks = [...new Set(days.map(window.ProjectReportData.monday))];
                const overrides = approvalEnabled(companyId) ? (await Promise.all(weeks.map(weekStart =>
                    request(companyId,"report",{projectId,weekStart})))).flatMap(o=>o.overrides || []) : [];
                if (window.currentUser?.uid !== uid || !block.isConnected) return;
                const model = window.ProjectReportData.build({kind:selectedKind,value:selectedValue,company:{...current,edits},
                    project:currentProject,projectId,overrides,language:window.currentLanguage || "de"});
                if (!model.rows.length) {
                    status.textContent = tx(model.incomplete ? "Incomplete" : "NoWork");
                    return;
                }
                window.ProjectReportExport.download(model,window.currentLanguage || "de");
                status.textContent = tx(model.incomplete ? "Incomplete" : "Downloaded");
            } catch (error) {
                status.textContent = errorLabel(error);
            } finally { generate.disabled = false; }
        });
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
    async function openApprovals({companyId = companyIdNow(), projectId = "", day} = {}) {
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
        dialog.addEventListener("close",()=>{if(activeDialog===dialog)activeDialog=null;dialog.remove();});
        dialog.showModal();
        let working = false, state;
        const uid = window.currentUser.uid;
        function locked(disabled) { for(const control of top.querySelectorAll("button,input,select")) if(control!==closeButton) control.disabled=disabled; }
        function context() {
            return {projectId:picker.value,weekStart:window.ProjectReportData.monday(selectDay.value)};
        }
        async function send(action, values = {}, from = context()) {
            if (working || !from.projectId || !from.weekStart) return;
            working=true; locked(true); body.inert=true; status.textContent=tx("Loading");
            try {
                const next = await request(companyId,action,{...from,...values});
                if (uid!==window.currentUser?.uid || !dialog.open) return;
                state=next;
                render(from);
                status.textContent = tx(action==="get" ? "PeriodSelected" : "Saved") + (action==="get" ? " " + from.weekStart : "");
            } catch (error) {status.textContent=errorLabel(error);}
            finally {working=false;locked(false);body.inert=false;}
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
            const choices=events.filter(e=>["START","STOP"].includes(e.type) && Number.isFinite(e.timestamp));
            if (!choices.length) return;
            const existing = parent.querySelector("form");
            if (existing) {existing.remove();return;}
            const form=el("form",undefined,"project-hours-controls");
            const event=labeled(form,"Event",el("select"));
            choices.forEach((v,i)=>event.append(new Option(v.day+" "+tx(v.type==="START"?"Start":"End")+" "+eventClock(v),String(i))));
            const time=labeled(form,"NewTime",el("input")); time.type="time";time.required=true;
            const reason=labeled(form,"Reason",el("input"));reason.required=true;reason.maxLength=500;
            const sync=()=>{time.value=eventClock(choices[Number(event.value)]);};
            event.addEventListener("change",sync);sync();
            const apply=el("button",tx("Send"),"demo-project-button"); apply.type="submit";
            form.append(apply,btn("Cancel",()=>form.remove()));
            form.addEventListener("submit",e=>{
                e.preventDefault();
                const current=choices[Number(event.value)];
                if(!current||!reason.value.trim()||!/^\d{2}:\d{2}$/.test(time.value))return;
                const minutes=s=>{const [h,m]=s.split(":").map(Number);return h*60+m;};
                const newTime=Math.floor(current.timestamp/60000)*60000+
                    (minutes(time.value)-minutes(eventClock(current)))*60000;
                void send("requestCorrection",{groupId:group.id,revision:state.revision,employeeId:worker.id,
                    day:current.day,eventId:current.id,source:current.source,toTimestamp:newTime,reason:reason.value.trim()},scope);
            });
            parent.append(form);event.focus();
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
                card.append(el("h3",group.name),el("p",stateLabel(group.status)));
                if(group.note)card.append(el("p",group.note));
                const tools=el("div",undefined,"project-hours-controls");
                const mutation={groupId:group.id,revision:group.revision ?? state.revision};
                if(group.canSubmit)tools.append(btn("Submit",()=>send("submit",mutation,scope)));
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
                    if(group.canRequest && worker.events?.some(e=>["START","STOP"].includes(e.type))) {
                        row.append(btn("Correction",()=>correctionForm(row,group,worker,worker.events || [],scope)));
                    }
                    card.append(row);
                }
                body.append(card);
            }
            if(state.corrections?.length)body.append(el("h3",tx("Corrections")));
            for(const change of state.corrections || []){
                const card=el("section",undefined,"project-hours-card");
                card.append(el("strong",(names.get(change.employeeId)||change.employeeName||tx("Worker"))+" "+change.day),
                    el("p",(change.fromTime || clock(change.fromTimestamp))+" → "+(change.toTime || clock(change.toTimestamp))+" / "+stateLabel(change.status)),
                    el("p",change.reason));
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
    window.ProjectHoursUI={reportControls,openApprovals,syncEntry};
})();
