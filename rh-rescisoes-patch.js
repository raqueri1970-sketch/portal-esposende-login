/* Portal Esposende: Rescisões no menu da Central de Auditoria RH. */
(function () {
  'use strict';
  if (window.__rhRescisoesPatch) return;
  window.__rhRescisoesPatch = true;
  const root = new URL('./', document.currentScript.src);
  const version = new URL(document.currentScript.src).search;
  let frame;

  function instalar() {
    try {
      const rh = frame.contentDocument;
      const cases = rh?.querySelector('#nav button[data-page="pg-casos"]');
      if (!cases || !rh.getElementById('pg-casos') || rh.getElementById('pg-rescisoes-auditoria')) return;
      const nav = rh.createElement('button');
      nav.type = 'button';
      nav.dataset.page = 'pg-rescisoes-auditoria';
      nav.textContent = 'Rescisões';
      cases.after(nav);
      const page = rh.createElement('section');
      page.id = nav.dataset.page;
      page.className = 'page';
      page.textContent = 'Carregando auditoria de rescisões…';
      rh.getElementById('pg-casos').after(page);
      nav.addEventListener('click', () => rh.defaultView.gotoPage(page.id));
      const script = rh.createElement('script');
      script.type = 'module';
      script.src = new URL('rh-rescisoes/painel.mjs' + version, root);
      script.onerror = () => { page.textContent = 'Falha ao carregar Rescisões. Reabra o Portal para tentar novamente.'; };
      rh.head.append(script);
    } catch {
      // O carregamento original pode trocar o iframe antes de abrir o módulo RH.
    }
  }

  function descobrir() {
    const current = document.getElementById('ifr-rh');
    if (!current || current === frame) return;
    frame = current;
    frame.addEventListener('load', instalar);
    instalar();
  }

  new MutationObserver(descobrir).observe(document.documentElement, {subtree:true, childList:true});
  descobrir();
})();
