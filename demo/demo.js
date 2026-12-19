(() => {
  const overview = document.getElementById("overview");
  const placeholder = document.getElementById("videoPlaceholder");
  function choose(lang) {
    if (!window.translations[lang]) return;
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-copy]").forEach(node => { node.textContent = window.translations[lang][node.dataset.copy]; });
    document.querySelectorAll("[data-label]").forEach(node => { node.setAttribute("aria-label", window.translations[lang][node.dataset.label]); });
    document.querySelectorAll("[data-lang]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.lang === lang)));
    const projectGuide = document.querySelector('a[href^="/demo/project-editing.html"]');
    if (projectGuide) projectGuide.href = "/demo/project-editing.html?lang=" + encodeURIComponent(lang);
  }
  document.querySelectorAll("[data-lang]").forEach(button => button.addEventListener("click", () => choose(button.dataset.lang)));
  choose(new URLSearchParams(location.search).get("lang") || "hr");
  const source = overview.dataset.source;
  if (source) {
    overview.src = source;
    overview.addEventListener("error", () => { overview.hidden = true; placeholder.hidden = false; });
    overview.hidden = false;
    placeholder.hidden = true;
  }
})();
