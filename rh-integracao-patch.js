/* Carrega os menus integrados somente dentro da Central de Auditoria RH. */
(function () {
  'use strict';
  if (window.__rhIntegradaPatch) return;
  window.__rhIntegradaPatch = true;
  const entry = new URL(document.currentScript.src);
  const moduleUrl = new URL('rh-integrada/painel.mjs' + entry.search, entry);
  let current;

  function instalar() {
    try {
      const doc = current.contentDocument;
      // O iframe pode expor o HTML antes de o script nativo definir a navegação.
      if (!doc || doc.readyState === 'loading' || typeof doc.defaultView?.gotoPage !== 'function' ||
          !doc.querySelector('#nav [data-page="pg-dashboard"]') || !doc.getElementById('pg-casos') ||
          doc.getElementById('rh-integrada-module')) return;
      const script = doc.createElement('script');
      script.type = 'module';
      script.id = 'rh-integrada-module';
      script.src = moduleUrl.href;
      doc.head.append(script);
    } catch {
      // A primeira página do iframe pode ser trocada durante a abertura do RH.
    }
  }

  function encontrar() {
    const frame = document.getElementById('ifr-rh');
    if (!frame || frame === current) return;
    current = frame;
    frame.addEventListener('load', instalar);
    instalar();
  }

  new MutationObserver(encontrar).observe(document.documentElement,{childList:true,subtree:true});
  encontrar();
})();
