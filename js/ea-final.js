/* ArbeitZeitDE EA final task bundle.
   Loaded after auth.js; hooks are installed on window.load so module auth is ready. */
(function () {
  const lang = () => window.currentLanguage || "de";
  const txt = (de, hr, en) => lang() === "hr" ? hr : lang() === "en" ? en : de;
  const hhmm = ts => { const d = new Date(Number(ts)); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` };
  const duration = ms => { const total = Math.max(0, Math.round(ms / 60000)); const h = Math.floor(total / 60), m = total % 60; return h ? `${h}:${String(m).padStart(2, "0")} h` : `${m} min` };

  function hideInternalUserFields() {
    document.querySelectorAll("#userEditFields .user-edit-row").forEach(row => {
      const field = row.querySelector("[data-key]");
      if (["preferredLanguage", "createdManually", "useGps"].includes(field?.dataset?.key)) row.remove();
    });
  }

  async function refreshCompanyPositionSelect() {
    const select = document.querySelector('#userEditFields select[data-key="position"]');
    // ea-ui.js already loads the selected company's positions for programmers.
    if (!select || !window.currentUserData?.company || window.currentUserRole === "programer") return;
    try {
      const companiesRes = await window.firebaseFetch(`${FIREBASE_URL}/companies.json`, { cache: "no-store" });
      if (!companiesRes.ok) return;
      const companies = await companiesRes.json() || {};
      const companyName = window.currentUserData.company;
      const entry = Object.entries(companies).find(([k, v]) => k === companyName || v?.name === companyName || v?.value === companyName);
      if (!entry) return;
      const positions = entry[1]?.positions || {};
      const current = select.value;
      select.innerHTML = "";
      const empty = document.createElement("option"); empty.value = ""; empty.textContent = txt("Position auswählen", "Odaberi poziciju", "Choose position"); select.appendChild(empty);
      Object.values(positions).forEach(p => {
        const value = typeof p === "object" ? p.value : p;
        if (!value) return;
        const o = document.createElement("option"); o.value = value; o.textContent = value; if (value === current) o.selected = true; select.appendChild(o);
      });
    } catch (e) { console.warn("Company position refresh:", e) }
  }

  function installUserHooks() {
    if (typeof window.openUserEdit === "function") {
      const original = window.openUserEdit;
      window.openUserEdit = async function (...args) { const r = await original.apply(this, args); hideInternalUserFields(); await refreshCompanyPositionSelect(); return r }
    }
    if (typeof window.openNewUser === "function") {
      const original = window.openNewUser;
      window.openNewUser = async function (...args) { const r = await original.apply(this, args); hideInternalUserFields(); await refreshCompanyPositionSelect(); return r }
    }
  }

  function installLogoutHook() {
    if (typeof window.logout !== "function") return;
    const original = window.logout;
    window.logout = async function () {
      const status = document.getElementById("loginStatus");
      if (status) status.textContent = "";
      await original();
      await new Promise(r => setTimeout(r, 250));
      if (!window.currentUser) {
        if (status) { status.textContent = txt("Erfolgreich abgemeldet.", "Uspješno ste odjavljeni.", "Signed out successfully."); status.style.color = "#259c55"; }
      } else console.warn("Logout did not clear currentUser; mobile browser/Firebase sign-out failure remains active.");
    };
  }

  function installCalendarPullRefresh() {
    const content = document.querySelector(".time-calendar-content");
    const pull = document.getElementById("timeCalendarPull");
    if (!content || !pull) return;
    let y0 = null, ready = false;
    content.addEventListener("touchstart", e => { if (content.scrollTop <= 0) { y0 = e.touches[0].clientY; ready = false } }, { passive: true });
    content.addEventListener("touchmove", e => { if (y0 === null) return; const dy = e.touches[0].clientY - y0; ready = dy > 65; pull.classList.toggle("ready", ready); pull.textContent = ready ? "↻" : "↓"; }, { passive: true });
    content.addEventListener("touchend", async () => { if (ready && typeof window.openMyTimeCalendar === "function") { pull.textContent = "↻"; try { await window.openMyTimeCalendar() } finally { pull.textContent = "↓"; pull.classList.remove("ready") } } y0 = null; ready = false; }, { passive: true });
  }

  function enhanceUsageStats() {
    if (!window.UsageTracker?.openStats) return;
    const original = window.UsageTracker.openStats;
    window.UsageTracker.openStats = async function (...args) {
      const r = await original.apply(this, args); const summary = document.getElementById("usageSummary"); const table = document.querySelector("#usageList table"); if (!summary || !table) return r;
      const rows = [...table.querySelectorAll("tbody tr")]; if (!rows.length) return r; let users = 0, sessions = 0, starts = 0, stops = 0, pauses = 0;
      rows.forEach(row => { const c = row.querySelectorAll("td"); users += Number(c[1]?.textContent) || 0; sessions += Number(c[2]?.textContent) || 0; starts += Number(c[3]?.textContent) || 0; stops += Number(c[4]?.textContent) || 0; pauses += Number(c[5]?.textContent) || 0 });
      const activeDays = rows.length, k = document.createElement("div"); k.className = "usage-kpis";
      [[activeDays, txt("Aktive Tage", "Aktivni dani", "Active days")], [(sessions / activeDays).toFixed(1), txt("Sitzungen/Tag", "Sesije/dan", "Sessions/day")], [starts, txt("Arbeitsstarts", "Pokretanja rada", "Work starts")], [pauses, txt("Pausen", "Pauze", "Breaks")]].forEach(([v, l]) => { const d = document.createElement("div"); d.className = "usage-kpi"; d.innerHTML = `<strong>${v}</strong><span>${l}</span>`; k.appendChild(d) });
      summary.insertAdjacentElement("afterend", k); return r;
    }
  }

  function reorderMainActions() {
    const wrap = document.querySelector(".work-buttons"),
        start = document.getElementById("startButton"),
        stop = document.getElementById("stopButton"),
        pause = document.getElementById("pauseButton"),
        cigarette = document.getElementById("cigaretteButton"),
        reisezeit = document.getElementById("reisezeitButton");

    if (wrap && start && stop && pause && cigarette && reisezeit) {
        // START and STOP share the first 35% slot because only one is visible.
        wrap.append(start, stop, pause, cigarette, reisezeit);
    }
}

  function getDayRecords(records, year, month, day) {
    const from = new Date(year, month, day, 0, 0, 0, 0).getTime(), to = new Date(year, month, day + 1, 0, 0, 0, 0).getTime();
    return records.filter(r => Number(r.timestamp) >= from && Number(r.timestamp) < to).sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
  }

  function dayModel(records){
  const sorted=[...records].sort((a,b)=>Number(a.timestamp)-Number(b.timestamp));
  const sessions=[];
  let current=null;
  let activePause=null;
  let activeReisezeit=null;

  sorted.forEach(r=>{
    if(r.type==="START"){
      if(current) sessions.push(current);
      current={start:r,stop:null,pauses:[],reisezeiten:[]};
      activePause=null;
      return;
    }

    if(!current) return;

    if(r.type==="PAUSE"){
      activePause={start:r,end:null};
      current.pauses.push(activePause);
      return;
    }

    if(r.type==="ENDE_PAUSE"){
      if(activePause && !activePause.end) activePause.end=r;
      activePause=null;
      return;
    }
    if(r.type==="REISE_START"){
  activeReisezeit={start:r,end:null};
  current.reisezeiten.push(activeReisezeit);
  return;
}

if(r.type==="REISE_STOP"){
  if(activeReisezeit && !activeReisezeit.end) activeReisezeit.end=r;
  activeReisezeit=null;
  return;
}

    if(r.type==="STOP"){
  if(activePause && !activePause.end) activePause.end=r;
  activePause=null;

  if(activeReisezeit && !activeReisezeit.end) activeReisezeit.end=r;
  activeReisezeit=null;

  current.stop=r;
  sessions.push(current);
  current=null;
}
  });

  if(current) sessions.push(current);

  return sessions;
}

function sessionWorkedMilliseconds(session) {
    if (!session?.start || !session?.stop) return null;

    const from = Number(session.start.timestamp);
    const to = Number(session.stop.timestamp);
    let paused = 0;

    (session.pauses || []).forEach(pause => {
      if (!pause?.start || !pause?.end) return;
      const pauseFrom = Math.max(from, Number(pause.start.timestamp));
      const pauseTo = Math.min(to, Number(pause.end.timestamp));
      paused += Math.max(0, pauseTo - pauseFrom);
    });

    return Math.max(0, to - from - paused);
  }

  function decimalHours(milliseconds) {
    if (milliseconds === null) return "";
    const locale = lang() === "hr" ? "hr-HR" : lang() === "en" ? "en-GB" : "de-DE";
    return new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(milliseconds / 3600000);
  }

function renderDaySummary(target,records,title){
  if(!target)return;

  const sessions=dayModel(records);
  target.innerHTML="";

  const head=document.createElement("div");
  head.className="day-summary-title";
  head.textContent=title;
  target.appendChild(head);

  const add=(icon,label,value,cls="")=>{
    const row=document.createElement("div");
    row.className=`day-summary-row ${cls}`;
    row.innerHTML=`<span class="day-summary-label">${icon} ${label}</span><span class="day-summary-value">${value}</span>`;
    target.appendChild(row);
  };

  if(!sessions.length){
    add("🟢",txt("Arbeitsbeginn","Dolazak","Arrival"),"—","arrival");
    add("☕",txt("Pause","Pauza","Break"),"—","break");
    add("🔴",txt("Arbeitsende","Odlazak","Departure"),"—","departure");
    return;
  }

  // Newest session first. Inside each session the newest event is also rendered first.
  [...sessions].reverse().forEach((session,reverseIndex)=>{
    const originalIndex=sessions.length-1-reverseIndex;
    const number=sessions.length>1 ? ` ${originalIndex+1}` : "";
    const worked=sessionWorkedMilliseconds(session);
    const workedSuffix=worked===null ? "" : ` (${decimalHours(worked)} h)`;

    // Do not invent a Departure row for an open session.
    // The summary shows only events that actually exist in memory.
    if (session.stop) {
      add(
        "🔴",
        `${txt("Arbeitsende","Odlazak","Departure")}${number}${workedSuffix}`,
        hhmm(session.stop.timestamp),
        "departure"
      );
    }

    const middle=[];

    (session.pauses || []).forEach((p,i)=>{
      const pauseNumber=session.pauses.length>1 ? ` ${i+1}` : "";
      const isCigarette=p.start?.pauseKind === "cigarette";
      middle.push({
        timestamp:Number(p.end?.timestamp ?? p.start?.timestamp ?? 0),
        startTimestamp:Number(p.start?.timestamp ?? 0),
        icon:isCigarette ? "🚬" : "☕",
        label:`${isCigarette ? txt("Zigarette","Cigareta","Cigarette") : txt("Pause","Pauza","Break")}${pauseNumber}`,
        value:p.end
          ? `${hhmm(p.start.timestamp)} · ${duration(Number(p.end.timestamp)-Number(p.start.timestamp))}`
          : `${hhmm(p.start.timestamp)} · …`,
        cls:isCigarette ? "break cigarette" : "break",
        priority:1
      });
    });

    (session.reisezeiten || []).forEach((r,i)=>{
      const reiseNumber=session.reisezeiten.length>1 ? ` ${i+1}` : "";
      middle.push({
        timestamp:Number(r.end?.timestamp ?? r.start?.timestamp ?? 0),
        startTimestamp:Number(r.start?.timestamp ?? 0),
        icon:"🚗",
        label:`${txt("Reisezeit","Putovanje","Travel time")}${reiseNumber}`,
        value:r.end
          ? `${hhmm(r.start.timestamp)} · ${duration(Number(r.end.timestamp)-Number(r.start.timestamp))}`
          : `${hhmm(r.start.timestamp)} · …`,
        cls:"reisezeit",
        priority:2
      });
    });

    middle
      .sort((a,b)=>b.timestamp-a.timestamp || b.startTimestamp-a.startTimestamp || (b.priority || 0)-(a.priority || 0))
      .forEach(row=>add(row.icon,row.label,row.value,row.cls));

    add(
      "🟢",
      `${txt("Arbeitsbeginn","Dolazak","Arrival")}${number}`,
      session.start ? hhmm(session.start.timestamp) : "—",
      "arrival"
    );
  });
}

  function prepareTodayCard() {
    const card = document.querySelector(".today-card"); if (!card) return null;
    card.classList.add("day-summary-card");
    return card;
  }

  function renderRichTodaySummaryFromRecords(records) {
    const card = prepareTodayCard();
    if (!card) return;
    const n = new Date();
    const today = getDayRecords(records || [], n.getFullYear(), n.getMonth(), n.getDate());
    renderDaySummary(card, today, txt("HEUTE", "DANAS", "TODAY"));
  }

  async function loadRichTodaySummary() {
    const user = window.currentUser; if (!user) return;
    try {
      const records = typeof window.getUserRecords === "function" ? await window.getUserRecords(user.uid) : await window.WorktimeStore.getAll(user.uid);
      renderRichTodaySummaryFromRecords(records);
    } catch (e) { console.error("Rich today summary:", e) }
  }

  function installTodaySummary() {
    window.loadTodaySummary = loadRichTodaySummary;
    window.refreshTodaySummaryFromRecords = renderRichTodaySummaryFromRecords;
    setTimeout(loadRichTodaySummary, 250);
  }

  function ensureCalendarDetails() {
    let box = document.getElementById("timeDayDetails"); if (box) return box;
    const grid = document.getElementById("timeCalendarGrid"); if (!grid) return null;
    box = document.createElement("div"); box.id = "timeDayDetails"; box.className = "time-day-details"; grid.insertAdjacentElement("afterend", box); return box;
  }

  window.openTimeDayDetails = async function (userId, year, month, day) {
    const box = ensureCalendarDetails(); if (!box || !userId) return;
    try {
      const records = await window.WorktimeStore.getDay(userId, year, month, day);
      const title = new Intl.DateTimeFormat(lang() === "hr" ? "hr-HR" : lang() === "en" ? "en-GB" : "de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(year, month, day));
      renderDaySummary(box, records, title); box.classList.add("visible");
    } catch (e) { console.error("Day details:", e); box.textContent = txt("Tag konnte nicht geladen werden.", "Dan nije moguće učitati.", "Day could not be loaded.") }
  };

  function loadFinalCss() {
    if (document.querySelector('link[data-ea-final]')) return;
    const link = document.createElement("link"); link.rel = "stylesheet"; link.href = "css/ea-final.css"; link.dataset.eaFinal = "1"; document.head.appendChild(link);
  }

  window.addEventListener("load", () => {
    loadFinalCss(); installLogoutHook(); installUserHooks(); installCalendarPullRefresh(); enhanceUsageStats(); reorderMainActions(); installTodaySummary(); ensureCalendarDetails();
  });
})();
