/* Central de Auditoria RH · ⚑ Apontamentos de auditoria da folha (03/12/2026)
   Regra do Portal (CLAUDE.md): todo painel de auditoria traz apontamentos com gravidade, quantidade, R$, motivo/base e recomendação.
   Roda dentro do módulo RH (injetado por rh-folhas-patch.js) e usa as folhas mensais já carregadas (FOLHAS, folhasOrdenadas, FX, resumoFolha).
   Mostra: bloco completo na página Anomalias (pg-anomalias) e os 3 principais no Dashboard (antes do banner das folhas); relatório com logo e Excel. */
(function () {
  'use strict';
  if (window.__rhapFolhas) return; window.__rhapFolhas = 1;
  var BASE = window.__RHAP_BASE || (location.origin + '/portal-esposende-login/');
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var R$ = function (v) { return 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var pronto = function () { return typeof folhasOrdenadas === 'function' && typeof FX === 'object' && typeof FOLHAS === 'object' && window.RHAp; };
  var lbl = function (c) { return typeof compLabel === 'function' ? compLabel(c) : c; };
  var HE = function (t) { return /hora[s]?\s*extra|\bh\.?\s?e\.?\b|\bhe\s?\d|extra\s*\d{2,3}\s*%/i.test(t || ''); };
  function iso(d) { var s = String(d || ''); var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/) || null; if (m) return s.slice(0, 10); m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  function compIni(c) { var m = String(c || '').match(/^(\d{1,2})\/(\d{2,4})/); if (!m) return ''; var a = +m[2]; if (a < 100) a += 2000; return a + '-' + String(+m[1]).padStart(2, '0') + '-01'; }
  function heDe(e, cat) { var v = 0, rub = e[FX.rub] || {}; for (var k in rub) { var mt = cat[k]; if (mt && mt[1] === 'Provento' && HE(mt[0])) v += +rub[k] || 0; } return v; }
  function pessoa(m, e, extra) { return { m: m, nome: e[FX.nome], loja: e[FX.cct] || e[FX.cc] || '', cargo: e[FX.cargo] || '', sit: e[FX.sit] || '', x: extra || '' }; }

  var LISTA = [], ULT = null;
  function calcular(comp) {
    var L = folhasOrdenadas(); if (!L.length) return [];
    comp = comp || window.RHF_COMP_SEL; // folha escolhida na Visão Executiva (visao-folha.js); sem escolha = a última
    if (comp) { var ix = L.findIndex(function (f) { return f.comp === comp; }); if (ix >= 0) L = L.slice(0, ix + 1); }
    var at = L[L.length - 1], ant = L.length > 1 ? L[L.length - 2] : null, refs = L.slice(-4, -1), cat = at.cat || {}, out = [], ini = compIni(at.comp), c = lbl(at.comp);
    var add = function (o, ps, val) { if (!ps.length) return; o.n = ps.length; o.u = o.u || 'funcionário(s)'; o.R = ps.reduce(function (s, p) { return s + (val(p) || 0); }, 0); o.ps = ps; o.nomes = ps.map(function (p) { return p.nome + ' (' + p.m + ' · ' + p.loja + ')' + (p.x ? ' — ' + p.x : ''); }); o.abrir = function () { abrirLista(o); }; out.push(o); };
    var F = at.f || {}, ents = Object.keys(F).map(function (m) { return [m, F[m]]; });
    // 1. pagamento depois do desligamento
    var ps = ents.filter(function (x) { var e = x[1], d = iso(e[FX.desl]); return d && ini && d < ini && (+e[FX.b] || 0) > 0; }).map(function (x) { var p = pessoa(x[0], x[1], 'desligado em ' + iso(x[1][FX.desl]).split('-').reverse().join('/') + ' · bruto ' + R$(x[1][FX.b])); p.v = +x[1][FX.b]; return p; });
    add({ id: 'posdesl', g: 'alta', t: 'Pagamento na folha depois do mês do desligamento', d: 'folha ' + c + ' com valor bruto para quem saiu antes do início do mês', lei: 'CLT art. 477 (verbas rescisórias pagas uma vez, no TRCT)', rec: 'Conferir se é diferença de rescisão/retroativo documentado; sem documento, é pagamento indevido — suspender e reaver.' }, ps, function (p) { return p.v; });
    // 2. CPF em mais de uma matrícula ativa
    var porCpf = {}; ents.forEach(function (x) { var e = x[1], cpf = e[FX.cpf]; if (!cpf || e[FX.sit] === 'Desligado') return; (porCpf[cpf] = porCpf[cpf] || []).push(x); });
    ps = []; Object.keys(porCpf).forEach(function (k) { if (porCpf[k].length > 1) porCpf[k].forEach(function (x) { var p = pessoa(x[0], x[1], porCpf[k].length + ' matrículas no mesmo CPF'); p.v = +x[1][FX.b] || 0; ps.push(p); }); });
    add({ id: 'cpfdup', g: 'alta', t: 'Mesmo CPF em mais de uma matrícula ativa', d: 'duas ou mais matrículas ativas na folha ' + c + ' com o mesmo CPF', lei: 'cadastro de empregados (CLT art. 41) · risco de pagamento em duplicidade', rec: 'Confirmar se é transferência entre CNPJ/readmissão; encerrar a matrícula antiga e conferir se não houve dois salários no mesmo mês.' }, ps, function (p) { return p.v; });
    // 3. redução de salário contratual
    if (ant) {
      ps = ents.filter(function (x) { var e = x[1], o = (ant.f || {})[x[0]]; return o && e[FX.sit] !== 'Desligado' && (+o[FX.sal] || 0) > 0 && (+e[FX.sal] || 0) > 0 && (+e[FX.sal]) < (+o[FX.sal]) - 1; })
        .map(function (x) { var o = ant.f[x[0]], p = pessoa(x[0], x[1], R$(o[FX.sal]) + ' → ' + R$(x[1][FX.sal])); p.v = (+o[FX.sal]) - (+x[1][FX.sal]); return p; });
      add({ id: 'reducao', g: 'alta', t: 'Salário contratual reduzido de um mês para o outro', d: lbl(ant.comp) + ' → ' + c, lei: 'CF art. 7º, VI (irredutibilidade) e CLT art. 468 (alteração lesiva)', rec: 'Conferir o motivo (troca de cargo, jornada reduzida com acordo, erro de cadastro); redução sem acordo formal gera passivo — corrigir e pagar a diferença.' }, ps, function (p) { return p.v; });
      ps = ents.filter(function (x) { var e = x[1], o = (ant.f || {})[x[0]]; return o && e[FX.sit] !== 'Desligado' && (+o[FX.sal] || 0) > 0 && (+e[FX.sal]) >= (+o[FX.sal]) * 1.2 && String(o[FX.cargo]) === String(e[FX.cargo]); })
        .map(function (x) { var o = ant.f[x[0]], p = pessoa(x[0], x[1], R$(o[FX.sal]) + ' → ' + R$(x[1][FX.sal]) + ' (mesmo cargo)'); p.v = ((+x[1][FX.sal]) - (+o[FX.sal])) * 12; return p; });
      add({ id: 'aumento', g: 'media', t: 'Aumento de salário de 20% ou mais sem mudança de cargo', d: lbl(ant.comp) + ' → ' + c + ' · impacto = diferença × 12 meses', lei: 'política salarial / alçada de aprovação', rec: 'Pedir a aprovação formal (alçada) e o motivo do aumento; sem aprovação, revisar.' }, ps, function (p) { return p.v; });
    }
    // 4. hora extra habitual (todas as 3 últimas folhas)
    var tres = L.slice(-3);
    if (tres.length === 3) {
      ps = ents.filter(function (x) { return x[1][FX.sit] !== 'Desligado' && tres.every(function (f) { var e = (f.f || {})[x[0]]; return e && heDe(e, f.cat || {}) > 0; }); })
        .map(function (x) { var vs = tres.map(function (f) { return heDe(f.f[x[0]], f.cat || {}); }), p = pessoa(x[0], x[1], 'HE ' + vs.map(R$).join(' · ')); p.v = vs.reduce(function (s, v) { return s + v; }, 0); return p; })
        .filter(function (p) { return p.v >= 300; });
      add({ id: 'hehab', g: 'media', t: 'Hora extra habitual (3 folhas seguidas)', d: 'hora extra paga em ' + tres.map(function (f) { return lbl(f.comp); }).join(', ') + ' (mín. R$ 300 no trimestre) · impacto = HE dos 3 meses', lei: 'CLT art. 59 (máx. 2h extras/dia) · Súmula 291 TST e reflexos (DSR, férias, 13º, FGTS)', rec: 'Rever escala/quadro da loja; HE habitual integra a remuneração e gera reflexos — avaliar contratação ou banco de horas formal.' }, ps, function (p) { return p.v; });
    }
    // 5. descontos maiores que 70% do bruto
    ps = ents.filter(function (x) { var b = +x[1][FX.b] || 0, d = +x[1][FX.ds] || 0; return x[1][FX.sit] !== 'Desligado' && b > 0 && d > b * 0.7; })
      .map(function (x) { var b = +x[1][FX.b], d = +x[1][FX.ds], p = pessoa(x[0], x[1], 'descontos ' + R$(d) + ' de ' + R$(b) + ' (' + Math.round(d / b * 100) + '%)'); p.v = d; return p; });
    add({ id: 'desc70', g: 'media', t: 'Descontos acima de 70% do bruto', d: 'folha ' + c + ' · funcionário ativo quase sem líquido', lei: 'CLT art. 462 (só descontos legais/autorizados) · Lei 10.820/03 (consignado até 35%)', rec: 'Conferir cada desconto (crediário, adiantamento, faltas, consignado); acima do limite, reprogramar parcelas e devolver o que for indevido.' }, ps, function (p) { return p.v; });
    // 6. ativo sem pagamento
    ps = ents.filter(function (x) { return x[1][FX.sit] === 'Ativo' && !((+x[1][FX.b] || 0) > 0); }).map(function (x) { var p = pessoa(x[0], x[1], 'situação Ativo e bruto zero'); p.v = +x[1][FX.sal] || 0; return p; });
    add({ id: 'ativo0', g: 'media', t: 'Ativo na folha sem nenhum pagamento', d: 'folha ' + c + ' · impacto = salário contratual não pago', lei: 'CLT art. 459 (pagamento até o 5º dia útil)', rec: 'Conferir se está afastado/licença com situação errada no cadastro ou se o pagamento ficou de fora; corrigir a situação ou pagar.' }, ps, function (p) { return p.v; });
    // 7. bruto muito acima da própria média
    if (refs.length >= 2) {
      ps = ents.filter(function (x) { var e = x[1]; if (e[FX.sit] === 'Desligado') return false; var h = refs.map(function (f) { return (f.f || {})[x[0]]; }).filter(Boolean).map(function (y) { return +y[FX.b] || 0; }); if (h.length < 2) return false; var mu = h.reduce(function (s, v) { return s + v; }, 0) / h.length; x.mu = mu; return mu > 0 && (+e[FX.b]) - mu >= 1500 && (+e[FX.b]) >= mu * 1.6; })
        .map(function (x) { var p = pessoa(x[0], x[1], 'média ' + R$(x.mu) + ' → ' + R$(x[1][FX.b])); p.v = (+x[1][FX.b]) - x.mu; return p; });
      add({ id: 'bruto', g: 'atencao', t: 'Bruto muito acima da própria média', d: 'folha ' + c + ' ≥ 1,6× a média das ' + refs.length + ' anteriores e +R$ 1.500 · impacto = valor acima da média', lei: 'conferência de proventos (férias, rescisão, retroativo, comissão)', rec: 'Conferir as rubricas que subiram; sem evento que explique (férias, dissídio, retroativo), apurar o lançamento.' }, ps, function (p) { return p.v; });
    }
    ULT = at; return (LISTA = RHAp.ordenar(out));
  }

  function abrirLista(a) {
    var d = document, m = d.getElementById('rhap-modal');
    if (!m) { m = d.createElement('div'); m.id = 'rhap-modal'; m.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,14,.75);z-index:9999;display:flex;align-items:flex-start;justify-content:center;padding:28px 14px;overflow:auto'; m.addEventListener('click', function (e) { if (e.target === m) m.remove(); }); d.body.appendChild(m); }
    var tot = a.ps.reduce(function (s, p) { return s + (p.v || 0); }, 0);
    m.innerHTML = '<div style="width:min(1150px,100%);background:#0b1422;border:1px solid #2a3c55;border-radius:12px;padding:16px 18px;color:#e5eef9;font:12px Arial">' +
      '<div style="display:flex;justify-content:space-between;gap:10px"><h2 style="margin:0;font-size:16px">⚑ ' + esc(a.t) + ' · ' + a.n + '</h2><button class="dash-btn" onclick="document.getElementById(\'rhap-modal\').remove()">Fechar ✕</button></div>' +
      '<div style="background:#0e1a2c;border:1px solid #1f3150;border-radius:9px;padding:9px 11px;margin:8px 0"><b>Por que é apontamento:</b> ' + esc(a.d) + (a.lei ? '<br><b>Base:</b> ' + esc(a.lei) : '') + '<br><b>Recomendação da auditoria:</b> ' + esc(a.rec) + '</div>' +
      '<div style="max-height:62vh;overflow:auto"><table style="width:100%;border-collapse:collapse"><thead><tr>' + ['Funcionário', 'Matrícula', 'Loja', 'Cargo', 'Situação', 'Detalhe', 'Impacto'].map(function (h, i) { return '<th style="text-align:' + (i === 6 ? 'right' : 'left') + ';padding:6px;border-bottom:1px solid #2a3c55;color:#9fb2c8;font-size:10px;text-transform:uppercase">' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
      a.ps.map(function (p) { return '<tr style="cursor:pointer" onclick="try{document.getElementById(\'rhap-modal\').remove();FOLHA_SEL=\'' + esc(ULT.comp) + '\';abrirHistoricoFunc(\'' + esc(p.m) + '\')}catch(e){}"><td style="padding:5px 6px;border-bottom:1px solid #132036"><b>' + esc(p.nome) + '</b></td><td style="padding:5px 6px;border-bottom:1px solid #132036">' + esc(p.m) + '</td><td style="padding:5px 6px;border-bottom:1px solid #132036">' + esc(p.loja) + '</td><td style="padding:5px 6px;border-bottom:1px solid #132036">' + esc(p.cargo) + '</td><td style="padding:5px 6px;border-bottom:1px solid #132036">' + esc(p.sit) + '</td><td style="padding:5px 6px;border-bottom:1px solid #132036">' + esc(p.x) + '</td><td style="padding:5px 6px;border-bottom:1px solid #132036;text-align:right">' + R$(p.v) + '</td></tr>'; }).join('') +
      '<tr><td colspan="6" style="padding:6px;font-weight:800;border-top:2px solid #2a3c55">Total (' + a.n + ')</td><td style="padding:6px;font-weight:800;text-align:right;border-top:2px solid #2a3c55">' + R$(tot) + '</td></tr></tbody></table></div></div>';
  }
  function imprimir() {
    var w = window.open('', '_blank'); if (!w) { alert('Libere pop-ups para imprimir.'); return; }
    w.document.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Apontamentos de auditoria · Folha ' + esc(lbl(ULT.comp)) + '</title><style>@page{size:A4 landscape;margin:9mm}body{font:10px Arial;color:#111}header{display:flex;gap:12px;align-items:center;border-bottom:2px solid #1d3c6e;padding-bottom:6px;margin-bottom:10px}header img{height:36px}table{width:100%;border-collapse:collapse}th{background:#eef2f7;font-size:8.5px;text-transform:uppercase;padding:4px;text-align:right}td{padding:3px 4px;border-bottom:1px solid #e3e7ee;text-align:right;vertical-align:top}</style></head><body>' +
      '<header><img src="' + BASE + 'faltas-atrasos/logo-esposende.jpg" alt="Esposende"><div><b style="font-size:14px">Central de Auditoria RH · Apontamentos de auditoria da folha</b><br><span style="color:#555">Folha ' + esc(lbl(ULT.comp)) + ' (comparada com as anteriores) · gerado em ' + new Date().toLocaleString('pt-BR') + '</span></div></header>' +
      RHAp.relatorio(LISTA, { nomes: 40 }) + '<p style="color:#666;font-size:9px">Achado é indício para apurar, não conclusão.</p><script>window.onload=function(){setTimeout(function(){print()},400)}<\/script></body></html>');
    w.document.close();
  }
  function excel() {
    var go = function () { var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(RHAp.excel(LISTA)), 'Apontamentos'); XLSX.writeFile(wb, 'Apontamentos_folha_' + String(ULT.comp).replace(/\W+/g, '-') + '.xlsx'); };
    if (window.XLSX) go(); else if (typeof ensureXLSX === 'function') Promise.resolve(ensureXLSX()).then(go); else alert('Planilha indisponível neste módulo.');
  }
  window.rhapFolhasImprimir = imprimir; window.rhapFolhasExcel = excel;

  var ASS = '';
  function render() {
    if (!pronto()) return;
    var L = folhasOrdenadas(), sig = (window.RHF_COMP_SEL || '') + '#' + L.map(function (f) { return f.comp + ':' + (f.linhas || 0); }).join('|');
    if (sig === ASS && document.getElementById('rhap-folhas-full')) return; ASS = sig;
    var lista = L.length ? calcular() : [];
    var botoes = '<div style="display:flex;gap:8px;margin:6px 0 8px"><button class="dash-btn" onclick="rhapFolhasImprimir()">🖨 Relatório</button><button class="dash-btn" onclick="rhapFolhasExcel()">⬇ Excel</button></div>';
    var full = document.getElementById('rhap-folhas-full'), anc = document.getElementById('anomalias-content');
    if (!full && anc) { full = document.createElement('div'); full.id = 'rhap-folhas-full'; anc.parentNode.insertBefore(full, anc); }
    if (full) { full.innerHTML = L.length ? RHAp.bloco(lista, { titulo: 'Apontamentos de auditoria · folha ' + lbl(ULT.comp), nota: (ULT.comp === L[L.length - 1].comp ? 'folha mais recente' : 'folha escolhida na Visão Executiva') + ' comparada com as anteriores · clique para ver quem compõe e abrir o histórico do funcionário.' }) + botoes : ''; RHAp.ligar(full, lista); }
    var top = document.getElementById('rhap-folhas-top'), ban = document.getElementById('folhas-banner');
    if (!top && ban) { top = document.createElement('div'); top.id = 'rhap-folhas-top'; ban.parentNode.insertBefore(top, ban.nextSibling); }
    if (top) { top.innerHTML = lista.length ? RHAp.bloco(lista, { lim: 3, titulo: 'Principais apontamentos de auditoria · folha ' + lbl(ULT.comp), nota: 'os 3 mais graves — todos em Anomalias.' }) + botoes : ''; RHAp.ligar(top, lista); }
  }
  function carregarComum(ok) { if (window.RHAp) return ok(); var s = document.createElement('script'); s.src = BASE + 'rh-apontamentos.js?v=20261203-1'; s.onload = ok; document.head.appendChild(s); }
  carregarComum(function () { render(); setInterval(function () { try { render(); } catch (e) { console.warn('[RH] apontamentos:', e); } }, 3000); });
  window.rhapFolhasCalcular = function (comp) { return pronto() ? calcular(comp) : []; };
  window.rhapFolhasRender = function () { ASS = ''; try { render(); } catch (e) {} };
})();
