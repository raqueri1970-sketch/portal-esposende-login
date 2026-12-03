/* Apontamentos de auditoria — componente comum dos módulos de RH (03/12/2026).
   Regra do Portal (CLAUDE.md): todo painel de auditoria traz "⚑ Apontamentos de auditoria" com achado, gravidade,
   quantidade, impacto em R$, motivo (critério/base legal), recomendação e lista clicável; também na visão geral,
   na 1ª seção do relatório impresso e numa aba do Excel. Achado é indício para apurar, nunca conclusão.

   Uso: cada módulo monta a lista e chama RHAp.
     item = {id, g:'alta'|'media'|'atencao', t:'título', n:quantidade, u:'colaboradores', R:valor R$ (ou 0),
             d:'por que é apontamento (números)', lei:'base legal/regra (opcional)', rec:'recomendação',
             abrir: () => {...} (opcional: abre a lista do módulo), nomes: ['Fulano (123) …'] (opcional: Excel/relatório)}
     RHAp.html(lista, {lim, vazio})       → blocos clicáveis (prefixo CSS rap-)
     RHAp.ligar(elemento, lista)          → liga os cliques (chama item.abrir)
     RHAp.resumo(lista)                   → {n, alta, media, atencao, R, Ralta}
     RHAp.relatorio(lista, {nomes:20})    → HTML claro para impressão (tabela + quem compõe)
     RHAp.excel(lista)                    → linhas para XLSX.utils.json_to_sheet (aba "Apontamentos")
     RHAp.ordenar(lista)                  → alta › média › atenção, maior R$ primeiro */
(function (root) {
  'use strict';
  if (root.RHAp) return;
  var G = { alta: ['Alta', '#ff526b'], media: ['Média', '#f3ad38'], atencao: ['Atenção', '#38bdf8'] }, ORD = { alta: 0, media: 1, atencao: 2 };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nf = function (v) { return Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 }); };
  var brl0 = function (v) { return (v < -0.5 ? '−' : '') + 'R$ ' + nf(Math.abs(Math.round(v || 0))); };
  var CSS = '.rap-box{border:1px solid rgba(120,150,190,.28);border-radius:12px;padding:12px 14px;margin:12px 0;background:rgba(11,20,34,.55)}' +
    '.rap-box h3{margin:0 0 3px;font-size:14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}.rap-box>summary{list-style:none;cursor:pointer}.rap-box>summary::-webkit-details-marker{display:none}' +
    '.rap-sum{font-size:11.5px;font-weight:600;opacity:.85}.rap-tog{margin-left:auto;font-size:11px;font-weight:700;color:#7fb2ff}.rap-tog::after{content:"▸ clique para ver"}.rap-box[open] .rap-tog::after{content:"▾ recolher"}.rap-box[open]>summary{margin-bottom:6px}' +
    '.rap-box .rap-nota{font-size:11px;opacity:.75;margin-bottom:8px}' +
    '.rap-it{border:1px solid rgba(120,150,190,.25);border-left:4px solid var(--rap-g);border-radius:10px;padding:10px 13px;margin:7px 0;display:grid;grid-template-columns:84px 1fr 130px 140px;gap:12px;align-items:center;background:rgba(8,15,28,.35)}' +
    '.rap-it.rap-click{cursor:pointer}.rap-it.rap-click:hover{border-color:#4a76a8}' +
    '.rap-g{font-size:10px;font-weight:800;text-transform:uppercase;color:var(--rap-g)}.rap-it h4{margin:0 0 3px;font-size:13px}' +
    '.rap-d{font-size:11px;opacity:.82}.rap-lei{font-size:10.5px;opacity:.7;margin-top:2px}.rap-rec{font-size:11px;margin-top:4px}' +
    '.rap-v{text-align:right;font-size:18px;font-weight:800}.rap-v small{display:block;font-size:9.5px;opacity:.65;font-weight:600;text-transform:uppercase}' +
    '.rap-cont{display:inline-block;min-width:18px;padding:0 6px;border-radius:10px;background:#ff526b;color:#fff;font-size:10px;font-weight:800;margin-left:4px;text-align:center}.rap-cont:empty{display:none}' +
    '@media(max-width:900px){.rap-it{grid-template-columns:1fr 1fr}.rap-it>div:nth-child(2){grid-column:1/-1}}';
  function css(doc) { doc = doc || document; if (doc.getElementById('rap-css')) return; var s = doc.createElement('style'); s.id = 'rap-css'; s.textContent = CSS; (doc.head || doc.documentElement).appendChild(s); }
  function ordenar(L) { return (L || []).filter(function (a) { return a && a.n > 0; }).sort(function (a, b) { return ORD[a.g] - ORD[b.g] || (b.R || 0) - (a.R || 0); }); }
  function resumo(L) {
    var r = { n: 0, alta: 0, media: 0, atencao: 0, R: 0, Ralta: 0 };
    (L || []).forEach(function (a) { r.n++; r[a.g]++; r.R += a.R || 0; if (a.g === 'alta') r.Ralta += a.R || 0; });
    return r;
  }
  function html(L, o) {
    o = o || {}; css();
    if (!L || !L.length) return '<div class="rap-nota">' + esc(o.vazio || 'Nenhum apontamento nesta visão.') + '</div>';
    return L.slice(0, o.lim || 999).map(function (a, i) {
      var g = G[a.g] || G.atencao;
      return '<div class="rap-it' + (a.abrir ? ' rap-click' : '') + '" data-rap="' + i + '" style="--rap-g:' + g[1] + '"' + (a.abrir ? ' title="Clique para ver quem compõe este apontamento"' : '') + '>' +
        '<div class="rap-g">● ' + g[0] + '</div><div><h4>' + esc(a.t) + '</h4><div class="rap-d">' + esc(a.d) + '</div>' +
        (a.lei ? '<div class="rap-lei">Base: ' + esc(a.lei) + '</div>' : '') + '<div class="rap-rec">→ ' + esc(a.rec) + '</div></div>' +
        '<div class="rap-v">' + nf(a.n) + '<small>' + esc(a.u || '') + '</small></div><div class="rap-v">' + (a.R ? brl0(a.R) : '—') + '<small>impacto estimado</small></div></div>';
    }).join('');
  }
  function bloco(L, o) {
    o = o || {}; var r = resumo(L);
    /* sempre recolhível (pedido da Auditoria, 03/12/2026): fechado mostra o resumo; clicar abre os achados */
    return '<details class="rap-box"' + (o.aberto ? ' open' : '') + '><summary><h3>⚑ ' + esc(o.titulo || 'Apontamentos de auditoria') +
      (L.length ? ' <span class="rap-sum">' + nf(r.n) + ' achado(s)' + (r.alta ? ' · <b style="color:' + G.alta[1] + '">' + nf(r.alta) + ' alta</b>' : '') + ' · ' + brl0(r.R) + '</span>' : ' <span class="rap-sum">nenhum</span>') +
      '<span class="rap-tog"></span></h3></summary><div class="rap-nota">' +
      (L.length ? nf(r.n) + ' achado(s) · ' + nf(r.alta) + ' de gravidade alta · impacto estimado ' + brl0(r.R) + ' (pode haver sobreposição entre achados) · ' : '') +
      esc(o.nota || 'gerados a partir dos dados carregados; clique para ver quem compõe cada achado. Achado é indício para apurar, não conclusão.') + '</div>' + html(L, o) + '</details>';
  }
  function ligar(el, L) {
    if (!el) return;
    el.querySelectorAll('[data-rap]').forEach(function (b) {
      var a = L[+b.dataset.rap]; if (a && a.abrir) b.addEventListener('click', function () { a.abrir(a); });
    });
  }
  function relatorio(L, o) {
    o = o || {}; var lim = o.nomes == null ? 20 : o.nomes;
    if (!L || !L.length) return '<p>Nenhum apontamento no período/filtro do relatório.</p>';
    var h = '<table><thead><tr><th style="text-align:left">Gravidade</th><th style="text-align:left">Achado</th><th>Qtd.</th><th>Impacto R$</th><th style="text-align:left">Recomendação</th></tr></thead><tbody>';
    L.forEach(function (a) {
      var g = G[a.g] || G.atencao;
      h += '<tr><td style="text-align:left"><b style="color:' + g[1] + '">' + g[0] + '</b></td><td style="text-align:left;white-space:normal"><b>' + esc(a.t) + '</b><br><span style="color:#666">' + esc(a.d) + (a.lei ? ' · Base: ' + esc(a.lei) : '') + '</span></td><td>' + nf(a.n) + ' ' + esc(a.u || '') + '</td><td>' + (a.R ? brl0(a.R) : '—') + '</td><td style="text-align:left;white-space:normal;max-width:320px">' + esc(a.rec) + '</td></tr>';
    });
    h += '</tbody></table>';
    if (lim) L.forEach(function (a) { if (a.nomes && a.nomes.length) h += '<div style="font-size:9px;margin:2px 0 6px"><b>' + esc(a.t) + ':</b> ' + a.nomes.slice(0, lim).map(esc).join(' · ') + (a.nomes.length > lim ? ' … (+' + nf(a.nomes.length - lim) + ')' : '') + '</div>'; });
    return h;
  }
  function excel(L) {
    return (L || []).map(function (a) {
      return { 'Gravidade': (G[a.g] || G.atencao)[0], 'Achado': a.t, 'Quantidade': a.n, 'Unidade': a.u || '', 'Impacto R$': Math.round((a.R || 0) * 100) / 100,
        'Por que é apontamento': a.d, 'Base legal / regra': a.lei || '', 'Recomendação': a.rec, 'Quem compõe': (a.nomes || []).join('; ') };
    });
  }
  root.RHAp = { G: G, css: css, ordenar: ordenar, resumo: resumo, html: html, bloco: bloco, ligar: ligar, relatorio: relatorio, excel: excel };
})(typeof window !== 'undefined' ? window : globalThis);
