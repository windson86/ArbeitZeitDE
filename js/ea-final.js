/* ArbeitZeitDE EA final task bundle.
   Loaded after auth.js; hooks are installed on window.load so module auth is ready. */
(function(){
  const lang=()=>window.currentLanguage||"de";
  const txt=(de,hr,en)=>lang()==="hr"?hr:lang()==="en"?en:de;

  function hideInternalUserFields(){
    document.querySelectorAll("#userEditFields .user-edit-row").forEach(row=>{
      const field=row.querySelector("[data-key]");
      if(["preferredLanguage","createdManually"].includes(field?.dataset?.key)) row.remove();
    });
  }

  async function refreshCompanyPositionSelect(){
    const select=document.querySelector('#userEditFields select[data-key="position"]');
    if(!select || !window.currentUserData?.company) return;
    try{
      const companiesRes=await window.firebaseFetch(`${FIREBASE_URL}/companies.json`,{cache:"no-store"});
      if(!companiesRes.ok) return;
      const companies=await companiesRes.json()||{};
      const companyName=window.currentUserData.company;
      const entry=Object.entries(companies).find(([k,v])=>k===companyName||v?.name===companyName||v?.value===companyName);
      if(!entry) return;
      const positions=entry[1]?.positions||{};
      const current=select.value;
      select.innerHTML="";
      const empty=document.createElement("option"); empty.value=""; empty.textContent=txt("Position auswählen","Odaberi poziciju","Choose position"); select.appendChild(empty);
      Object.values(positions).forEach(p=>{
        const value=typeof p==="object"?p.value:p;
        if(!value) return;
        const o=document.createElement("option"); o.value=value; o.textContent=value; if(value===current)o.selected=true; select.appendChild(o);
      });
    }catch(e){console.warn("Company position refresh:",e)}
  }

  function installUserHooks(){
    if(typeof window.openUserEdit==="function"){
      const original=window.openUserEdit;
      window.openUserEdit=async function(...args){const r=await original.apply(this,args);hideInternalUserFields();await refreshCompanyPositionSelect();return r}
    }
    if(typeof window.openNewUser==="function"){
      const original=window.openNewUser;
      window.openNewUser=async function(...args){const r=await original.apply(this,args);hideInternalUserFields();await refreshCompanyPositionSelect();return r}
    }
  }

  function installLogoutHook(){
    if(typeof window.logout!=="function") return;
    const original=window.logout;
    window.logout=async function(){
      const status=document.getElementById("loginStatus");
      if(status) status.textContent="";
      await original();
      await new Promise(r=>setTimeout(r,250));
      if(!window.currentUser){
        if(status){
          status.textContent=txt("Erfolgreich abgemeldet.","Uspješno ste odjavljeni.","Signed out successfully.");
          status.style.color="#259c55";
        }
      }else{
        console.warn("Logout did not clear currentUser; mobile browser/Firebase sign-out failure remains active.");
      }
    };
  }

  function installCalendarPullRefresh(){
    const content=document.querySelector(".time-calendar-content");
    const pull=document.getElementById("timeCalendarPull");
    if(!content||!pull) return;
    let y0=null, ready=false;
    content.addEventListener("touchstart",e=>{if(content.scrollTop<=0){y0=e.touches[0].clientY;ready=false}},{passive:true});
    content.addEventListener("touchmove",e=>{
      if(y0===null)return; const dy=e.touches[0].clientY-y0;
      ready=dy>65; pull.classList.toggle("ready",ready); pull.textContent=ready?"↻":"↓";
    },{passive:true});
    content.addEventListener("touchend",async()=>{
      if(ready && typeof window.openMyTimeCalendar==="function"){
        pull.textContent="↻";
        try{
          /* Re-open current personal calendar = fresh Firebase month read, while keeping feature simple. */
          await window.openMyTimeCalendar();
        }finally{pull.textContent="↓";pull.classList.remove("ready")}
      }
      y0=null;ready=false;
    },{passive:true});
  }

  function enhanceUsageStats(){
    if(!window.UsageTracker?.openStats)return;
    const original=window.UsageTracker.openStats;
    window.UsageTracker.openStats=async function(...args){
      const r=await original.apply(this,args);
      const summary=document.getElementById("usageSummary");
      const table=document.querySelector("#usageList table");
      if(!summary||!table)return r;
      const rows=[...table.querySelectorAll("tbody tr")];
      if(!rows.length)return r;
      let users=0,sessions=0,starts=0,stops=0,pauses=0;
      rows.forEach(row=>{const c=row.querySelectorAll("td");users+=Number(c[1]?.textContent)||0;sessions+=Number(c[2]?.textContent)||0;starts+=Number(c[3]?.textContent)||0;stops+=Number(c[4]?.textContent)||0;pauses+=Number(c[5]?.textContent)||0});
      const activeDays=rows.length;
      const k=document.createElement("div");k.className="usage-kpis";
      const cards=[
        [activeDays,txt("Aktive Tage","Aktivni dani","Active days")],
        [(sessions/activeDays).toFixed(1),txt("Sitzungen/Tag","Sesije/dan","Sessions/day")],
        [starts,txt("Arbeitsstarts","Pokretanja rada","Work starts")],
        [pauses,txt("Pausen","Pauze","Breaks")]
      ];
      cards.forEach(([v,l])=>{const d=document.createElement("div");d.className="usage-kpi";d.innerHTML=`<strong>${v}</strong><span>${l}</span>`;k.appendChild(d)});
      summary.insertAdjacentElement("afterend",k);
      return r;
    }
  }

  function loadFinalCss(){
    if(document.querySelector('link[data-ea-final]'))return;
    const link=document.createElement("link");link.rel="stylesheet";link.href="css/ea-final.css";link.dataset.eaFinal="1";document.head.appendChild(link);
  }

  window.addEventListener("load",()=>{
    loadFinalCss();
    installLogoutHook();
    installUserHooks();
    installCalendarPullRefresh();
    enhanceUsageStats();
  });
})();
