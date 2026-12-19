(() => {
  const images = ["project-details.png", "project-team.png", "project-reports.png"];
  const copy = {
    hr: {
      back:"← Svi demo vodiči", eyebrow:"WERKREGIE · DEMO VODIČ", title:"Uređivanje projekta",
      lead:"Od postavljanja projekta i rasporeda ekipe do pregleda radnih sati.",
      previous:"← Prethodno", next:"Sljedeće →", app:"Otvori Werkregie →", step:"Slajd",
      note:"Snimke prikazuju primjer s izmišljenim podacima. Klikni sliku za puni prikaz.",
      slides:[
        ["Podaci projekta","1. Uredi podatke projekta","Otvori projekt i provjeri interne podatke, opis posla i planirano razdoblje.","Postavi radne dane, početak i završetak rada te pauze. Plaćenu pauzu označi u rasporedu.","Ovdje su vidljivi i potreban broj ljudi, očekivani tjedni sati i način suradnje."],
        ["Raspored ekipe","2. Dodijeli zaposlenike","U rasporedu projekta dodijeli supervizora, voditelje, grupovođe i radnike.","Povuci karticu zaposlenika na odredište ili klikni osobu pa naslov odredišta.","Provjeri sastav grupa i spremi promjene."],
        ["Izvještaji projekta","3. Pregledaj radne sate","Odaberi tjedni ili mjesečni izvještaj i datum. Tablica prikazuje sate po radniku i danu.","Stvarni START i STOP ostaju vidljivi. Žuta oznaka prikazuje kašnjenje od 1 do 14 minuta, crvena od 15 minuta.","Crveno kašnjenje traži odobrenje. Projektni sati ostaju evidentirani. Izvještaj možeš preuzeti u Excelu."]]
    },
    de: {
      back:"← Alle Demo-Anleitungen", eyebrow:"WERKREGIE · DEMO-ANLEITUNG", title:"Projekt bearbeiten",
      lead:"Von den Projektdaten und der Teameinteilung bis zur Stundenübersicht.",
      previous:"← Zurück", next:"Weiter →", app:"Werkregie öffnen →", step:"Folie",
      note:"Die Aufnahmen zeigen Beispieldaten. Klicke auf das Bild für die volle Größe.",
      slides:[
        ["Projektdaten","1. Projektdaten bearbeiten","Öffne das Projekt und prüfe interne Nummer, Arbeitsbeschreibung und geplanten Zeitraum.","Lege Arbeitstage, Arbeitsbeginn, Arbeitsende und Pausen fest. Markiere bezahlte Pausen im Zeitplan.","Auch Personalbedarf, erwartete Wochenstunden und Zusammenarbeitsart sind sichtbar."],
        ["Teameinteilung","2. Mitarbeitende zuweisen","Weise Aufsicht, Projektleitung, Gruppenleitung und Mitarbeitende dem Projekt zu.","Ziehe eine Karte zum Ziel oder klicke zuerst auf die Person und dann auf die Zielüberschrift.","Prüfe die Gruppen und speichere die Änderungen."],
        ["Projektberichte","3. Arbeitsstunden prüfen","Wähle Wochen- oder Monatsbericht und Datum. Die Tabelle zeigt Stunden pro Person und Tag.","Der tatsächliche START und STOP bleiben sichtbar. Gelb markiert 1 bis 14 Minuten Verspätung, Rot ab 15 Minuten.","Rote Verspätungen benötigen eine Freigabe. Die Projektstunden bleiben erfasst. Der Bericht lässt sich als Excel-Datei herunterladen."]]
    },
    en: {
      back:"← All demo guides", eyebrow:"WERKREGIE · DEMO GUIDE", title:"Editing a project",
      lead:"From project setup and team assignments to reviewing working hours.",
      previous:"← Previous", next:"Next →", app:"Open Werkregie →", step:"Slide",
      note:"Screenshots use fictional data. Select an image to view it at full size.",
      slides:[
        ["Project details","1. Edit project details","Open the project and review its internal number, work description and planned dates.","Set working days, start and end times, and breaks. Mark paid breaks in the schedule.","The required headcount, expected weekly hours and collaboration type are also visible."],
        ["Team assignments","2. Assign employees","Assign supervisors, project managers, team leads and workers to the project.","Drag a card to its destination or select the person and then the destination heading.","Review the groups and save your changes."],
        ["Project reports","3. Review working hours","Choose a weekly or monthly report and a date. The table shows hours by worker and day.","Actual START and STOP times remain visible. Yellow marks 1–14 minutes late, red marks 15 minutes or more.","Red lateness requires approval. Project hours remain recorded. Download the report as an Excel file."]]
    }
  };
  let lang = "hr", index = 0;
  const get = id => document.getElementById(id);
  const steps = get("slideSteps");
  function render() {
    const words = copy[lang], slide = words.slides[index];
    document.documentElement.lang = lang;
    document.title = "Werkregie | " + words.title;
    document.querySelectorAll("[data-text]").forEach(node => { node.textContent = words[node.dataset.text]; });
    document.querySelectorAll("[data-lang]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.lang === lang)));
    get("slideCount").textContent = String(index+1).padStart(2,"0") + " / 03";
    get("slideTopic").textContent = slide[0];
    get("slideImage").src = "/demo/" + images[index];
    get("slideImage").alt = slide[0];
    get("slideImageLink").href = "/demo/" + images[index];
    get("slideTitle").textContent = slide[1];
    get("slideDescription").textContent = slide[2];
    get("slidePoints").replaceChildren(...slide.slice(3).map(text => {
      const item = document.createElement("li"); item.textContent = text; return item;
    }));
    get("previous").disabled = index === 0;
    get("next").disabled = index === images.length-1;
    Array.from(steps.children).forEach((button,i) => {
      button.setAttribute("aria-label", words.step + " " + (i+1));
      button.setAttribute("aria-current", i === index ? "step" : "false");
    });
  }
  function go(to) { index = Math.max(0, Math.min(images.length-1,to)); render(); }
  images.forEach((_,i) => {
    const button = document.createElement("button"); button.type="button"; button.textContent=String(i+1);
    button.addEventListener("click",()=>go(i)); steps.append(button);
  });
  get("previous").addEventListener("click",()=>go(index-1));
  get("next").addEventListener("click",()=>go(index+1));
  document.querySelector(".slideshow").addEventListener("keydown",event => {
    if(event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault(); go(index+(event.key === "ArrowRight"?1:-1));
    }
  });
  document.querySelectorAll("[data-lang]").forEach(button => button.addEventListener("click",()=>{lang=button.dataset.lang; render();}));
  const requested = new URLSearchParams(location.search).get("lang");
  if (Object.hasOwn(copy,requested)) lang=requested;
  render();
})();
