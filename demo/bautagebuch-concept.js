(function () {
  "use strict";
  const key = "werkregie-bautagebuch-concept-v1";
  const $ = id => document.getElementById(id);
  const today = new Date();
  const localDay = [today.getFullYear(), String(today.getMonth()+1).padStart(2,"0"),
    String(today.getDate()).padStart(2,"0")].join("-");
  const emptyBook = () => ({title:"", location:"", description:"", material:"", workers:"", sources:[]});
  let books = Array.from({length:6}, emptyBook);
  let entries = [];
  $("day").value = localDay;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function updateCount() {
    const filled = books.filter(b => b.title.trim() || b.location.trim() || b.description.trim() ||
      b.material.trim() || b.workers.trim()).length;
    $("count").textContent = filled + " / 6 popunjeno";
  }
  function field(parent, label, name, index, multiline, placeholder) {
    const wrap = element("label", label);
    const input = element(multiline ? "textarea" : "input");
    input.value = books[index][name] || "";
    input.placeholder = placeholder;
    if (multiline) input.rows = 3;
    input.addEventListener("input", () => { books[index][name] = input.value; updateCount(); });
    wrap.append(input);
    parent.append(wrap);
  }
  function addEntry(index, entryId) {
    const entry = entries.find(e => e.id === entryId);
    if (!entry || !books[index]) return;
    const book = books[index];
    if (book.sources.includes(entry.id)) {
      $("status").textContent = "Taj je zapis već u ovoj knjizi.";
      return;
    }
    book.sources.push(entry.id);
    book.description = [book.description, entry.description].filter(Boolean).join("\n");
    book.material = [book.material, entry.material].filter(Boolean).join(", ");
    const names = book.workers.split(",").map(s => s.trim()).filter(Boolean);
    if (!names.includes(entry.worker)) names.push(entry.worker);
    book.workers = names.join(", ");
    renderBooks();
    $("status").textContent = "Zapis je dodan u knjigu " + (index+1) + ".";
  }
  function renderBooks() {
    const grid = $("books");
    grid.replaceChildren();
    books.forEach((book, index) => {
      const card = element("article", undefined, "book");
      const head = element("div", undefined, "book-heading");
      head.append(element("h3", "Knjiga " + (index+1)), element("span", "Nacrt", "tag"));
      card.append(head);
      field(card, "Naziv knjige", "title", index, false, "npr. Elektro radovi");
      field(card, "Kat / pozicija / lokacija", "location", index, false, "npr. 2. kat · Zona A");
      field(card, "Radnici u dokumentu", "workers", index, true, "Imena odvojena zarezom");
      field(card, "Službeni opis radova", "description", index, true, "Upiši opis ili dodaj ulazni zapis");
      field(card, "Materijal", "material", index, true, "Neobavezno");
      if (book.sources.length) {
        card.append(element("p", "Dodani izvori", "eyebrow"));
        for (const id of book.sources) {
          const entry = entries.find(e => e.id === id);
          if (entry) card.append(element("span", entry.worker, "chip"));
        }
      }
      const select = element("select");
      select.setAttribute("aria-label", "Odaberi zapis za knjigu " + (index+1));
      select.append(new Option("Odaberi ulazni zapis", ""));
      entries.filter(e => !book.sources.includes(e.id)).forEach(e =>
        select.append(new Option(e.worker + " · " + e.location, e.id)));
      const add = element("button", "Dodaj zapis");
      add.type = "button";
      add.disabled = true;
      select.addEventListener("change", () => { add.disabled = !select.value; });
      add.addEventListener("click", () => addEntry(index, select.value));
      card.append(select, add);
      card.addEventListener("dragover", event => { event.preventDefault(); card.classList.add("dragover"); });
      card.addEventListener("dragleave", event => {
        if (!card.contains(event.relatedTarget)) card.classList.remove("dragover");
      });
      card.addEventListener("drop", event => {
        event.preventDefault();
        card.classList.remove("dragover");
        addEntry(index, event.dataTransfer.getData("text/plain"));
      });
      grid.append(card);
    });
    updateCount();
  }
  function renderEntries() {
    const list = $("workerEntries");
    list.replaceChildren();
    if (!entries.length) list.append(element("p", "Nema radničkih unosa. Knjige možeš popuniti ručno.", "muted"));
    entries.forEach(entry => {
      const card = element("article", undefined, "entry");
      card.draggable = true;
      card.append(element("strong", entry.worker), element("p", entry.location, "muted"),
        element("p", entry.description));
      if (entry.material) card.append(element("p", "Materijal · " + entry.material, "muted"));
      const select = element("select");
      select.setAttribute("aria-label", "Knjiga za " + entry.worker);
      books.forEach((book, i) => select.append(new Option("Knjiga " + (i+1) + (book.title ? " · " + book.title : ""), String(i))));
      const add = element("button", "Dodaj u knjigu");
      add.type = "button";
      add.addEventListener("click", () => addEntry(Number(select.value), entry.id));
      card.addEventListener("dragstart", event => event.dataTransfer.setData("text/plain", entry.id));
      card.append(select, add);
      list.append(card);
    });
  }
  $("sample").addEventListener("click", () => {
    entries = [
      {id:"a",worker:"Ivan Horvat",location:"1. kat · Zona A",description:"Postavljanje kabelskih polica u hodniku.",material:"Kabelske police"},
      {id:"b",worker:"Marko Marić",location:"1. kat · Zona A",description:"Provlačenje kabela do razvodnog ormara.",material:"Instalacijski kabel"},
      {id:"c",worker:"Amir Kovač",location:"Prizemlje · Ulaz",description:"Montaža rasvjetnih tijela na ulazu.",material:"LED rasvjeta"},
      {id:"d",worker:"Luka Babić",location:"2. kat · Zona B",description:"Ugradnja utičnica u uredima.",material:"Utičnice"}
    ];
    renderEntries();
    renderBooks();
    $("status").textContent = "Ogledni zapisi su učitani.";
  });
  $("save").addEventListener("click", () => {
    try {
      localStorage.setItem(key, JSON.stringify({project:$("project").value, day:$("day").value, books, entries}));
      $("status").textContent = "Nacrt je spremljen u ovom pregledniku.";
    } catch (_) { $("status").textContent = "Spremanje u preglednik nije dostupno."; }
  });
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (saved && Array.isArray(saved.books) && saved.books.length === 6) {
      books = saved.books.map(b => ({...emptyBook(), ...b, sources:Array.isArray(b.sources) ? b.sources : []}));
      entries = Array.isArray(saved.entries) ? saved.entries : [];
      $("project").value = saved.project || "";
      $("day").value = saved.day || localDay;
      $("status").textContent = "Učitan je lokalni nacrt.";
    }
  } catch (_) { /* Start with an empty board when no local draft can be read. */ }
  renderEntries();
  renderBooks();
})();
