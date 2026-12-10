/* Central de Auditoria RH · Visão Executiva da folha escolhida (10/12/2026)
   Pedido da Auditoria de RH: a Visão Executiva abre sempre na ÚLTIMA folha importada e tem um campo de busca
   para escolher qualquer outra folha carregada.
   Roda dentro do módulo RH (injetado por rh-folhas-patch.js) e usa as folhas mensais já carregadas
   (FOLHAS, folhasOrdenadas, resumoFolha, compLabel, FX) e os apontamentos (rhapFolhasCalcular, de apontamentos.js).
   - Barra "Folha em análise": busca (11/2026, nov, 10/26…), ◀ ▶, "Última" e chips de todas as folhas.
   - Parecer da folha escolhida (LIBERAR / COM RESSALVAS / NÃO LIBERAR) pelos apontamentos automáticos,
     com comparação com a folha anterior, principais riscos e lojas prioritárias.
   - A auditoria completa 06/2026 (13 agentes) continua logo abaixo, recolhida, com o mesmo conteúdo. */
(function () {
  'use strict';
  if (window.__rhvFolha) return; window.__rhvFolha = 1;
  var d = document;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var R0 = function (v) { return 'R$ ' + Math.round(+v || 0).toLocaleString('pt-BR'); };
  var N0 = function (v) { return Math.round(+v || 0).toLocaleString('pt-BR'); };
  var lbl = function (c) { return typeof compLabel === 'function' ? compLabel(c) : c; };
  var pronto = function () { return typeof folhasOrdenadas === 'function' && typeof resumoFolha === 'function' && typeof FX === 'object'; };
  var carregado = function () { return typeof FOLHAS_READY === 'undefined' || FOLHAS_READY; };
  var MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var LIMIAR = 10; // acima de 10 casos de gravidade alta = NÃO LIBERAR (mesmo critério da auditoria completa)

  var CSS = '.rhv-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;padding:12px 14px;margin:0 0 14px;border:1px solid var(--neon-blue,#4fa8ff);border-radius:12px;background:rgba(79,168,255,.08)}' +
    '.rhv-bar b.t{font-size:14px}.rhv-bar input{min-width:250px;padding:8px 11px;border-radius:9px;border:1px solid var(--border,#2a3c55);background:var(--surface2,#0e1a2c);color:var(--ink,#e5eef9);font-size:13px}' +
    '.rhv-bar .s{font-size:12px;color:var(--ink2,#9fb2c8)}.rhv-chips{display:flex;flex-wrap:wrap;gap:6px;flex-basis:100%}' +
    '.rhv-chip{font-size:12px;padding:4px 10px;border-radius:999px;background:var(--surface2,#0e1a2c);border:1px solid var(--border,#2a3c55);cursor:pointer;color:var(--ink,#e5eef9)}' +
    '.rhv-chip:hover{border-color:var(--neon-blue,#4fa8ff)}.rhv-chip.on{background:var(--blue,#2563eb);border-color:var(--blue,#2563eb);color:#fff;font-weight:700}.rhv-chip.ult::after{content:" · última";opacity:.75;font-weight:500}' +
    '.rhv-cmp{display:block;font-size:11px;margin-top:3px;font-weight:600}.rhv-cmp.up{color:var(--critical,#ff526b)}.rhv-cmp.dn{color:var(--good,#18b982)}.rhv-cmp.eq{color:var(--ink2,#9fb2c8)}' +
    '.rhv-old{margin:0 0 16px}.rhv-old>summary{cursor:pointer;font-size:13px;color:var(--neon-blue,#4fa8ff);margin:4px 0 10px;font-weight:700}' +
    '.rhv-nota{font-size:12px;color:var(--ink2,#9fb2c8);margin-top:8px}';

  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }
  function mesAno(comp) { var m = String(comp || '').match(/^(\d{1,2})\/(\d{2,4})/); if (!m) return null; var a = +m[2]; if (a < 100) a += 2000; return { m: +m[1], a: a }; }
  function chaves(comp) { // tudo que o usuário pode digitar para achar a folha
    var x = mesAno(comp); if (!x) return norm(comp + ' ' + lbl(comp));
    var mm = String(x.m).padStart(2, '0'), aa = String(x.a).slice(2);
    return norm([comp, lbl(comp), mm + '/' + x.a, mm + '/' + aa, x.m + '/' + x.a, mm + '-' + x.a, MES[x.m - 1], MES[x.m - 1] + '/' + aa, MES[x.m - 1] + ' ' + x.a, MES[x.m - 1] + '/' + x.a].join(' | '));
  }
  function achar(q) {
    var L = folhasOrdenadas(), t = norm(q); if (!t) return null;
    var hit = L.filter(function (c) { return chaves(c.comp).indexOf(t) >= 0; });
    return hit.length ? hit[hit.length - 1].comp : null;
  }

  // ---------- estado ----------
  var SEL = null, SEGUIR_ULTIMA = true, ASS = '';
  function lista() { return pronto() ? folhasOrdenadas() : []; }
  function escolhida() {
    var L = lista(); if (!L.length) return null;
    var ult = L[L.length - 1].comp;
    if (SEGUIR_ULTIMA || !SEL || !L.some(function (c) { return c.comp === SEL; })) SEL = ult;
    return SEL;
  }
  window.rhvEscolher = function (comp) {
    var L = lista(); if (!L.some(function (c) { return c.comp === comp; })) return;
    SEL = comp; SEGUIR_ULTIMA = comp === L[L.length - 1].comp; window.RHF_COMP_SEL = SEL;
    try { if (typeof FOLHA_SEL !== 'undefined') FOLHA_SEL = SEL; } catch (e) {}
    ASS = ''; render(true);
    if (typeof window.rhapFolhasRender === 'function') window.rhapFolhasRender();
    montar();
  };
  window.rhvPasso = function (k) { var L = lista(), i = L.findIndex(function (c) { return c.comp === escolhida(); }); var j = Math.max(0, Math.min(L.length - 1, i + k)); if (L[j]) window.rhvEscolher(L[j].comp); };
  window.rhvUltima = function () { var L = lista(); if (L.length) window.rhvEscolher(L[L.length - 1].comp); };
  window.rhvBusca = function (el, enter) {
    var q = el.value, chips = d.querySelectorAll('#rhv-bar .rhv-chip'), t = norm(q);
    chips.forEach(function (c) { c.style.display = !t || chaves(c.dataset.comp).indexOf(t) >= 0 ? '' : 'none'; });
    var c = achar(q); if (c && (enter || d.querySelectorAll('#rhv-bar .rhv-chip:not([style*="none"])').length === 1)) { el.value = ''; window.rhvEscolher(c); }
  };
  window.rhvAbrirFolha = function () { var c = escolhida(); if (!c) return; try { FOLHA_SEL = c; renderFolhaComp(); gotoPage('pg-folhas'); } catch (e) {} };
  window.rhvVerApontamentos = function () { var e = d.getElementById('rhap-folhas-top'); if (e) e.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  // ---------- montagem da tela ----------
  function montar() {
    var ban = d.getElementById('folhas-banner'), par = d.getElementById('parecer-card');
    if (!ban || !par) return false;
    if (!d.getElementById('rhv-css')) { var st = d.createElement('style'); st.id = 'rhv-css'; st.textContent = CSS; d.head.appendChild(st); }
    if (!d.getElementById('rhv-bar')) { var b = d.createElement('div'); b.id = 'rhv-bar'; b.className = 'rhv-bar'; ban.parentNode.insertBefore(b, ban); }
    if (!d.getElementById('rhv-parecer')) { var p = d.createElement('div'); p.id = 'rhv-parecer'; ban.parentNode.insertBefore(p, ban.nextSibling); }
    if (!d.getElementById('rhv-old')) { // a auditoria completa 06/2026 fica recolhida, com o mesmo conteúdo e as mesmas funções
      var dt = d.createElement('details'); dt.id = 'rhv-old'; dt.className = 'rhv-old';
      dt.innerHTML = '<summary></summary>'; par.parentNode.insertBefore(dt, par); dt.appendChild(par);
    }
    // ordem: barra · banner das folhas · parecer da folha · principais apontamentos · auditoria completa 06/2026
    var pe = d.getElementById('rhv-parecer'), top = d.getElementById('rhap-folhas-top');
    if (pe.previousElementSibling !== ban) ban.parentNode.insertBefore(pe, ban.nextSibling);
    if (top && top.previousElementSibling !== pe) pe.parentNode.insertBefore(top, pe.nextSibling);
    return true;
  }
  function cmp(a, b, pior) { // pior: 'alta' (subir é ruim) | 'baixa' | null
    if (b == null) return '<span class="rhv-cmp eq">sem folha anterior para comparar</span>';
    if (!b && !a) return '<span class="rhv-cmp eq">= igual à anterior</span>';
    if (!b) return '<span class="rhv-cmp ' + (pior === 'alta' ? 'up' : pior === 'baixa' ? 'dn' : 'eq') + '">novo vs anterior</span>';
    var p = (a - b) / Math.abs(b), cl = Math.abs(p) < 0.005 ? 'eq' : !pior ? 'eq' : (p > 0) === (pior === 'alta') ? 'up' : 'dn';
    return '<span class="rhv-cmp ' + cl + '">' + (p > 0.005 ? '▲ +' : p < -0.005 ? '▼ −' : '= ') + (Math.abs(p) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '% vs anterior</span>';
  }
  function renderBarra(L, sel) {
    var bar = d.getElementById('rhv-bar'); if (!bar) return;
    if (!L.length) { bar.innerHTML = '<b class="t">🗓️ Folha em análise</b><span class="s">' + (!carregado() ? 'carregando as folhas da nuvem…' : (typeof FOLHAS_ERRO !== 'undefined' && FOLHAS_ERRO) ? '⚠️ ' + esc(FOLHAS_ERRO) + ' Recarregue o Portal; se continuar, avise a Controladoria.' : 'nenhuma folha mensal importada ainda — use 📥 Importar folhas.') + '</span>'; return; }
    var ult = L[L.length - 1].comp, foco = d.activeElement && d.activeElement.id === 'rhv-busca', q = foco ? d.activeElement.value : '';
    bar.innerHTML = '<b class="t">🗓️ Folha em análise: ' + esc(lbl(sel)) + '</b>' +
      '<input id="rhv-busca" placeholder="🔎 buscar folha: 11/2026, nov, 10/26…" autocomplete="off" oninput="rhvBusca(this)" onkeydown="if(event.key===\'Enter\'){rhvBusca(this,true)}">' +
      '<button class="dash-btn" onclick="rhvPasso(-1)" title="folha anterior">◀</button><button class="dash-btn" onclick="rhvPasso(1)" title="próxima folha">▶</button>' +
      '<button class="dash-btn" onclick="rhvUltima()"' + (sel === ult ? ' disabled' : '') + '>⏭ Última (' + esc(lbl(ult)) + ')</button>' +
      '<span class="s">' + L.length + ' folha(s) carregada(s) · ' + esc(lbl(L[0].comp)) + ' a ' + esc(lbl(ult)) + ' · ao importar uma folha nova, a tela passa para ela</span>' +
      '<div class="rhv-chips">' + L.slice().reverse().map(function (c) { return '<span class="rhv-chip' + (c.comp === sel ? ' on' : '') + (c.comp === ult ? ' ult' : '') + '" data-comp="' + esc(c.comp) + '" onclick="rhvEscolher(this.dataset.comp)">' + esc(lbl(c.comp)) + '</span>'; }).join('') + '</div>';
    if (foco) { var i = d.getElementById('rhv-busca'); i.value = q; i.focus(); window.rhvBusca(i); }
  }
  function lojasPrioritarias(ap) {
    var M = {};
    ap.forEach(function (a) { (a.ps || []).forEach(function (p) { var k = p.loja || '—', o = M[k] || (M[k] = { loja: k, casos: 0, altas: 0, R: 0 }); o.casos++; if (a.g === 'alta') o.altas++; o.R += +p.v || 0; }); });
    return Object.values(M).sort(function (a, b) { return b.altas - a.altas || b.casos - a.casos || b.R - a.R; }).slice(0, 5);
  }
  function renderParecer(L, sel) {
    var el = d.getElementById('rhv-parecer'); if (!el) return;
    if (!L.length) { el.innerHTML = ''; return; }
    var i = L.findIndex(function (c) { return c.comp === sel; }), ant = i > 0 ? L[i - 1].comp : null;
    var r = resumoFolha(sel), ra = ant ? resumoFolha(ant) : null;
    var ap = typeof window.rhapFolhasCalcular === 'function' ? window.rhapFolhasCalcular(sel) : [];
    var apA = ant && typeof window.rhapFolhasCalcular === 'function' ? window.rhapFolhasCalcular(ant) : null;
    if (typeof window.rhapFolhasCalcular === 'function') window.rhapFolhasCalcular(sel); // deixa a lista dos apontamentos na folha escolhida
    var soma = function (A, g) { return (A || []).filter(function (a) { return !g || a.g === g; }).reduce(function (s, a) { return s + (a.n || 0); }, 0); };
    var crit = soma(ap, 'alta'), med = soma(ap, 'media'), val = ap.reduce(function (s, a) { return s + (a.R || 0); }, 0);
    var critA = apA ? soma(apA, 'alta') : null, valA = apA ? apA.reduce(function (s, a) { return s + (a.R || 0); }, 0) : null;
    var dec = crit > LIMIAR ? { cls: 'nao_liberar', t: '🛑 NÃO LIBERAR' } : (crit || med) ? { cls: 'ressalvas', t: '⚠️ LIBERAR COM RESSALVAS' } : { cls: 'liberar', t: '✅ LIBERAR' };
    var nLojas = Object.keys(r.lojas || {}).length, nLojasA = ra ? Object.keys(ra.lojas || {}).length : null;
    var ult = L[L.length - 1].comp;
    var item = function (k, v, c, onclick, cor) { return '<div class="pg-item' + (onclick ? ' clickable-card" onclick="' + onclick : '') + '"><div class="k">' + k + '</div><div class="v"' + (cor ? ' style="color:' + cor + '"' : '') + '>' + v + '</div>' + c + '</div>'; };
    var lj = lojasPrioritarias(ap);
    el.innerHTML = '<div class="parecer ' + dec.cls + '">' +
      '<div class="parecer-top"><div class="parecer-decisao">' + dec.t + ' · folha ' + esc(lbl(sel)) + '</div></div>' +
      '<div class="parecer-aviso">⏱️ ' + (sel === ult ? 'Última folha importada' : 'Folha escolhida na busca (a última é ' + esc(lbl(ult)) + ')') + ' · arquivo ' + esc(r.arquivo || '—') + (r.importado_em ? ' · importada em ' + esc(new Date(r.importado_em).toLocaleString('pt-BR')) : '') + '. Parecer pelas regras automáticas da folha (comparada com as anteriores): retrospectivo para a folha já paga, checklist para a próxima.</div>' +
      '<div style="font-size:13.5px;color:var(--ink2);">' + N0(crit) + ' caso(s) de gravidade ALTA e ' + N0(med) + ' de gravidade média (limiar para NÃO LIBERAR: acima de ' + LIMIAR + ' casos de gravidade alta).</div>' +
      '<div class="parecer-grid">' +
      item('Funcionários na folha', N0(r.n), cmp(r.n, ra && ra.n, null), 'rhvAbrirFolha()') +
      item('Lojas / centros de custo', N0(nLojas), cmp(nLojas, nLojasA, null), 'rhvAbrirFolha()') +
      item('Bruto da folha', R0(r.bruto), cmp(r.bruto, ra && ra.bruto, 'alta'), 'rhvAbrirFolha()') +
      item('Líquido da folha', R0(r.liq), cmp(r.liq, ra && ra.liq, 'alta'), 'rhvAbrirFolha()') +
      item('Casos de gravidade alta', N0(crit), cmp(crit, critA, 'alta'), 'rhvVerApontamentos()', crit ? 'var(--critical)' : '') +
      item('Valor sob análise', R0(val), cmp(val, valA, 'alta'), 'rhvVerApontamentos()') +
      '</div>' +
      '<div style="margin-top:10px;"><b style="font-size:12.5px;color:var(--ink);">Principais riscos:</b><ul>' +
      (ap.length ? ap.slice(0, 5).map(function (a) { return '<li><b>' + esc(a.t) + '</b>: ' + N0(a.n) + ' ' + esc(a.u || '') + (a.R ? ' · ' + R0(a.R) : '') + ' <span style="opacity:.7">(' + (a.g === 'alta' ? 'gravidade alta' : a.g === 'media' ? 'gravidade média' : 'atenção') + ')</span></li>'; }).join('') : '<li>Nenhum apontamento automático nesta folha.</li>') + '</ul></div>' +
      (lj.length ? '<div style="margin-top:10px;"><b style="font-size:12.5px;color:var(--ink);">Lojas prioritárias (mais casos):</b><ul>' + lj.map(function (o) { return '<li>' + esc(o.loja) + ' — ' + N0(o.casos) + ' caso(s), ' + N0(o.altas) + ' de gravidade alta' + (o.R ? ' · ' + R0(o.R) : '') + '</li>'; }).join('') + '</ul></div>' : '') +
      '<div class="rhv-nota">Clique em Funcionários, Lojas, Bruto ou Líquido para abrir a folha ' + esc(lbl(sel)) + '; em Casos ou Valor para ver os apontamentos com os nomes. Comparação: folha ' + (ant ? esc(lbl(ant)) : 'anterior (não há)') + '. Governança, agentes, lojas e funcionários mais abaixo são da auditoria completa ' + esc((typeof D !== 'undefined' && D && D.meta && D.meta.competencia_folha) || '06/2026') + '.</div>' +
      '</div>';
  }
  function renderCabecalho(sel) {
    var cf = d.getElementById('comp-folha'), comp0 = (typeof D !== 'undefined' && D && D.meta && D.meta.competencia_folha) || '06/26-1';
    if (cf && sel) { var t = lbl(sel); if (cf.textContent !== t) cf.textContent = t; var g = d.getElementById('gerado-em'); if (g && !g.dataset.rhv) { g.dataset.rhv = 1; g.insertAdjacentHTML('afterend', ' <span style="opacity:.75">· governança e agentes: auditoria completa ' + esc(comp0) + '</span>'); } }
    var sm = d.querySelector('#rhv-old>summary'); if (sm && !sm.textContent) sm.textContent = 'Auditoria completa ' + comp0 + ' (13 agentes) — parecer retrospectivo dessa competência · clique para abrir';
    var fs = d.querySelector('#folhas-banner .sub'); // o banner das folhas fica entre a barra e o parecer novo
    if (fs && sel && /O parecer abaixo é da auditoria completa/.test(fs.innerHTML)) fs.innerHTML = fs.innerHTML.replace(/O parecer abaixo é da auditoria completa [^.<]*\./, 'O parecer abaixo é da folha ' + esc(lbl(sel)) + '; a auditoria completa ' + esc(comp0) + ' fica recolhida mais abaixo.');
    var fb = d.getElementById('folhas-banner'); if (fb && !carregado() && /Nenhuma folha mensal/.test(fb.textContent)) fb.innerHTML = '<div class="folhas-banner"><div><b>🗓️ Carregando as folhas mensais da nuvem…</b></div></div>';
  }
  function render(forcar) {
    if (!pronto() || !montar()) return;
    var L = lista(), sel = escolhida(); window.RHF_COMP_SEL = sel;
    var sig = (carregado() ? 1 : 0) + '|' + sel + '|' + L.map(function (f) { return f.comp + ':' + (f.linhas || 0); }).join('|') + '|' + (typeof window.rhapFolhasCalcular);
    renderCabecalho(sel);
    if (!forcar && sig === ASS && d.getElementById('rhv-bar').childNodes.length) return; ASS = sig;
    renderBarra(L, sel); renderParecer(L, sel);
  }
  window.rhvRender = render;
  render(); setInterval(function () { try { render(); } catch (e) { console.warn('[RH] visão da folha:', e); } }, 1500);
})();
