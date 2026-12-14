/* Casamento de Saci — "Remessas das Lojas" (Direito × Esquerdo × base D1) — 20261214-1
 *
 * Pedido da Auditoria (14/12/2026). O módulo Casamento de Saci (iframe ifr-saci) ganha o bloco
 * "📦 Remessas das Lojas", que recebe as planilhas simples que vêm das lojas/D1:
 *   - "Pés Direitos"  (CÓDIGO | LOJA)            → pés direitos avulsos, com a loja que mandou;
 *   - "Pés Esquerdos" (CÓDIGO | LOJA)            → pés esquerdos avulsos, com a loja que mandou;
 *   - "Casados na Mesma Loja" (Códigos | Lojas | Observações) → pares que a separação manual achou
 *     dentro da própria loja (a loja mandou os dois pés sem conferir).
 * (Antes, essas planilhas caíam no "Saci por Loja" do módulo e eram gravadas com 0 linhas: o leitor
 *  só aceitava a coluna "Produto", e elas usam "CÓDIGO".)
 *
 * Cruzamento (um pé só casa uma vez; ordem de prioridade):
 *   1. MESMA LOJA  — direito e esquerdo do mesmo código vindos da MESMA loja em envios separados:
 *                    a loja tinha o par e, se tivesse buscado no estoque, não mandaria saci.
 *   2. ENTRE LOJAS — direito de uma loja com esquerdo de outra (casamento normal no D1).
 *   3. BASE D1     — pé novo que acha o outro pé na base D1 já carregada no módulo (D1.xlsx;
 *                    essa base não traz a loja, então aqui não dá para dizer se é a mesma loja).
 *   O que sobra fica "aguardando par".
 * Todo casamento entra como "A confirmar": a equipe confere fisicamente e marca ✅ Confirmado ou
 * ✖ Não confere. Remessas e marcações ficam no Supabase (portal_sync, module_id "saci_remessas"),
 * valem para todos os usuários e acumulam: a remessa do mês que vem cruza com as anteriores.
 *
 * Relatórios: ⚑ Apontamentos de auditoria (rh-apontamentos.js), ranking de lojas, impressão com a
 * logo oficial, PDF e Excel (aba Apontamentos primeiro).
 * Uso no index.html do Portal:
 *   inserirAntesDoFimDoBody(html,'<scr'+'ipt src="'+new URL('saci-remessas-patch.js?v=20261214-1',location.href).href+'"></scr'+'ipt>');
 */

/* ======================= motor (navegador e Node) ======================= */
(function (root) {
  'use strict';
  function semAcento(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function norm(s) { return semAcento(s).toUpperCase().replace(/\s+/g, ' ').trim(); }

  /* código de barras: só dígitos → sem zeros à esquerda (mesmo critério do normCode do módulo) */
  function cod(v) {
    if (v == null) return '';
    var s = String(v).trim();
    if (!s) return '';
    if (/^\d+(\.0+)?$/.test(s)) return s.replace(/\.0+$/, '').replace(/^0+(?=\d)/, '');
    if (/^\d+(\.\d+)?e\+?\d+$/i.test(s)) { var n = Number(s); if (isFinite(n)) return String(Math.round(n)); }
    return norm(s);
  }
  /* loja: "13", 13, "13 - PAULISTA", "Loja 013" → "13" */
  function loja(v) {
    if (v == null) return '';
    var s = String(v).trim();
    if (!s) return '';
    var m = s.match(/\d+/);
    return m ? m[0].replace(/^0+(?=\d)/, '') : norm(s);
  }

  /* tipo da planilha pelo título (1ª linha), nome da aba e nome do arquivo */
  function tipoPlanilha(titulo, aba, arquivo) {
    var t = [titulo, aba, arquivo].map(function (x) { return norm(x); });
    for (var i = 0; i < t.length; i++) {
      if (/CASAD/.test(t[i])) return 'CML';
      if (/ESQUERD/.test(t[i])) return 'E';
      if (/DIREIT/.test(t[i])) return 'D';
    }
    return null;
  }

  /* aoa = linhas da aba (sheet_to_json header:1). Acha o cabeçalho CÓDIGO + LOJA nas 15 primeiras linhas. */
  function lerAba(aoa, aba, arquivo) {
    var hi = -1, cC = -1, cL = -1, cO = -1, cQ = -1, titulo = '';
    for (var i = 0; i < Math.min(15, aoa.length); i++) {
      var r = aoa[i] || [];
      if (!titulo) for (var t = 0; t < r.length; t++) if (String(r[t] == null ? '' : r[t]).trim()) { titulo = String(r[t]).trim(); break; }
      var c = -1, l = -1, o = -1, q = -1;
      r.forEach(function (h, j) {
        var n = norm(h);
        if (c < 0 && /^(COD|CODIGO|CODIGOS|COD\.? ?BARRAS|CODIGO DE BARRAS|EAN|PRODUTO)\b/.test(n)) c = j;
        else if (l < 0 && /^(LOJA|LOJAS|ORIGEM|LOJA ORIGEM|FILIAL|EMP)\b/.test(n)) l = j;
        else if (o < 0 && /^OBS/.test(n)) o = j;
        else if (q < 0 && /^(QTD|QTDE|QUANT)/.test(n)) q = j;
      });
      if (c >= 0 && l >= 0) { hi = i; cC = c; cL = l; cO = o; cQ = q; break; }
    }
    if (hi < 0) return null;
    var tipo = tipoPlanilha(titulo, aba, arquivo);
    var linhas = [], semLoja = 0, ignoradas = 0;
    for (var k = hi + 1; k < aoa.length; k++) {
      var row = aoa[k] || [];
      var cd = cod(row[cC]);
      if (!cd || /^TOTAL/.test(cd)) { if (row.some(function (x) { return String(x == null ? '' : x).trim(); })) ignoradas++; continue; }
      var lj = loja(row[cL]);
      if (!lj) semLoja++;
      var qt = cQ >= 0 ? Math.max(1, Math.round(Number(String(row[cQ]).replace(',', '.')) || 1)) : 1;
      var ob = cO >= 0 ? String(row[cO] == null ? '' : row[cO]).trim() : '';
      for (var u = 0; u < qt; u++) linhas.push(ob ? [cd, lj, ob] : [cd, lj]);
    }
    return { tipo: tipo, titulo: titulo, linhas: linhas, semLoja: semLoja, ignoradas: ignoradas };
  }

  function assinatura(tipo, linhas) {
    var s = tipo + '|' + linhas.length + '|' + linhas.map(function (l) { return l[0] + ':' + l[1]; }).sort().join(',');
    var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return tipo + linhas.length + '-' + (h >>> 0).toString(36);
  }

  /* base D1 do módulo (D1_FILES): código → pés D/E disponíveis + descrição/marca/custo unitário */
  function indexarBase(d1Files) {
    var B = {};
    function pega(c) { return B[c] || (B[c] = { D: 0, E: 0, descr: '', marca: '', cu: 0, cn: 0 }); }
    (d1Files || []).forEach(function (f) {
      [['dirRows', 'D'], ['esqRows', 'E'], ['casadosRows', ''], ['descarteRows', '']].forEach(function (p) {
        (f[p[0]] || []).forEach(function (r) {
          var c = cod(r.produto); if (!c) return;
          var b = pega(c), q = Number(r.qtde) || 0;
          if (p[1] && q > 0) b[p[1]] += q;
          if (!b.descr && r.descricao) b.descr = String(r.descricao);
          if (!b.marca && r.marca) b.marca = String(r.marca);
          var cu = Number(r.custo) || 0;
          if (p[1] && q > 0 && cu > 0) { b.cu += cu / q; b.cn++; }
        });
      });
    });
    Object.keys(B).forEach(function (c) { var b = B[c]; b.custoUnit = b.cn ? b.cu / b.cn : 0; delete b.cu; delete b.cn; });
    return B;
  }

  /* estado = {lotes:[{id,tipo,arquivo,em,por,linhas:[[cod,loja,obs?]]}], decisoes:{chave:{s:'c'|'r',em,por}}} */
  function cruzar(estado, base) {
    base = base || {};
    var lotes = (estado.lotes || []).filter(function (l) { return l && l.id && l.id !== '_'; })
      .slice().sort(function (a, b) { return String(a.em).localeCompare(String(b.em)) || String(a.id).localeCompare(String(b.id)); });
    var dec = estado.decisoes || {};
    var D = [], E = [], M = [];
    lotes.forEach(function (lt) {
      (lt.linhas || []).forEach(function (l, i) {
        var u = { cod: l[0], loja: l[1] || '', obs: l[2] || '', lote: lt.id, arquivo: lt.arquivo, em: lt.em, i: i };
        if (lt.tipo === 'D') D.push(u); else if (lt.tipo === 'E') E.push(u); else if (lt.tipo === 'CML') M.push(u);
      });
    });
    function info(c) { var b = base[c]; return { descr: b ? b.descr : '', marca: b ? (b.marca || '') : '', custoUnit: b ? (b.custoUnit || 0) : 0, naBase: !!b }; }
    var pares = [], cont = {};
    function novoPar(cat, d, e, extra) {
      var c = (d || e).cod;
      var pre = cat + '|' + c + '|' + (d ? d.loja : '') + '|' + (e ? e.loja : '') + '|' + (extra && extra.lado || '');
      cont[pre] = (cont[pre] || 0) + 1;
      var chave = pre + '|' + cont[pre];
      var inf = info(c), dc = dec[chave] && dec[chave].s !== 'x' ? dec[chave] : null;
      var p = {
        chave: chave, cat: cat, cod: c, descr: inf.descr, marca: inf.marca, naBase: inf.naBase,
        lojaD: d ? d.loja : '', lojaE: e ? e.loja : '', remD: d ? d.arquivo : 'Base D1', remE: e ? e.arquivo : 'Base D1',
        emD: d ? d.em : '', emE: e ? e.em : '', ladoNovo: extra && extra.lado || '',
        custo: inf.custoUnit * 2, status: dc ? (dc.s === 'c' ? 'confirmado' : 'rejeitado') : 'pendente', decisao: dc
      };
      pares.push(p); return p;
    }
    function agrupa(lista, chaveFn) { var g = {}; lista.forEach(function (u) { var k = chaveFn(u); (g[k] = g[k] || []).push(u); }); return g; }

    // 1. mesma loja (código + loja)
    var gd = agrupa(D, function (u) { return u.cod + '#' + u.loja; }), ge = agrupa(E, function (u) { return u.cod + '#' + u.loja; });
    var usadoD = {}, usadoE = {};
    Object.keys(gd).sort().forEach(function (k) {
      var a = gd[k], b = ge[k]; if (!b || !a[0].loja) return;
      for (var i = 0; i < Math.min(a.length, b.length); i++) { usadoD[a[i].lote + ':' + a[i].i] = 1; usadoE[b[i].lote + ':' + b[i].i] = 1; novoPar('LOJA', a[i], b[i]); }
    });
    // 2. entre lojas (só código)
    var rD = D.filter(function (u) { return !usadoD[u.lote + ':' + u.i]; }), rE = E.filter(function (u) { return !usadoE[u.lote + ':' + u.i]; });
    var gd2 = agrupa(rD, function (u) { return u.cod; }), ge2 = agrupa(rE, function (u) { return u.cod; });
    Object.keys(gd2).sort().forEach(function (k) {
      var a = gd2[k], b = ge2[k]; if (!b) return;
      for (var i = 0; i < Math.min(a.length, b.length); i++) { usadoD[a[i].lote + ':' + a[i].i] = 1; usadoE[b[i].lote + ':' + b[i].i] = 1; novoPar('ENTRE', a[i], b[i]); }
    });
    // 3. base D1 (o outro pé já está no D1.xlsx carregado; cada pé da base casa uma vez)
    var dispE = {}, dispD = {};
    Object.keys(base).forEach(function (c) { dispE[c] = base[c].E || 0; dispD[c] = base[c].D || 0; });
    var semPar = [];
    D.forEach(function (u) {
      if (usadoD[u.lote + ':' + u.i]) return;
      if (dispE[u.cod] > 0) { dispE[u.cod]--; novoPar('BASE', u, null, { lado: 'D' }); } else semPar.push({ lado: 'Direito', u: u });
    });
    E.forEach(function (u) {
      if (usadoE[u.lote + ':' + u.i]) return;
      if (dispD[u.cod] > 0) { dispD[u.cod]--; novoPar('BASE', null, u, { lado: 'E' }); } else semPar.push({ lado: 'Esquerdo', u: u });
    });
    semPar = semPar.map(function (s) { var inf = info(s.u.cod); return { cod: s.u.cod, loja: s.u.loja, lado: s.lado, arquivo: s.u.arquivo, em: s.u.em, descr: inf.descr, marca: inf.marca, custo: inf.custoUnit, naBase: inf.naBase }; });

    // casados na mesma loja (separação manual): cada linha = 1 par que a loja mandou sem conferir
    var manual = M.map(function (u) {
      var inf = info(u.cod), b = base[u.cod];
      var avulso = b ? [b.D ? 'Direito' : '', b.E ? 'Esquerdo' : ''].filter(Boolean).join(' + ') : '';
      return { cod: u.cod, loja: u.loja, obs: u.obs, arquivo: u.arquivo, em: u.em, descr: inf.descr, marca: inf.marca, custo: inf.custoUnit * 2, naBase: inf.naBase, avulsoNaBase: avulso };
    });

    // por loja
    var L = {};
    function lj(k) { k = k || '(sem loja)'; return L[k] || (L[k] = { loja: k, pesD: 0, pesE: 0, mesma: 0, mesmaC: 0, manual: 0, manualC: 0, entre: 0, base: 0, semPar: 0, semParC: 0 }); }
    D.forEach(function (u) { lj(u.loja).pesD++; });
    E.forEach(function (u) { lj(u.loja).pesE++; });
    pares.forEach(function (p) {
      if (p.status === 'rejeitado') return;
      if (p.cat === 'LOJA') { var x = lj(p.lojaD); x.mesma++; x.mesmaC += p.custo; }
      else if (p.cat === 'ENTRE') { lj(p.lojaD).entre++; if (p.lojaE !== p.lojaD) lj(p.lojaE).entre++; }
      else lj(p.lojaD || p.lojaE).base++;
    });
    manual.forEach(function (m) { var x = lj(m.loja); x.manual++; x.manualC += m.custo; });
    semPar.forEach(function (s) { var x = lj(s.loja); x.semPar++; x.semParC += s.custo; });
    var lojas = Object.keys(L).map(function (k) { var x = L[k]; x.falhas = x.mesma + x.manual; x.falhasC = x.mesmaC + x.manualC; return x; })
      .sort(function (a, b) { return b.falhas - a.falhas || b.falhasC - a.falhasC || (b.pesD + b.pesE) - (a.pesD + a.pesE); });

    function soma(lista, f) { return lista.reduce(function (s, x) { return s + (f ? f(x) : 1); }, 0); }
    function cat(c) { return pares.filter(function (p) { return p.cat === c; }); }
    var R = {
      lotes: lotes.map(function (l) { return { id: l.id, tipo: l.tipo, arquivo: l.arquivo, em: l.em, por: l.por || '', n: (l.linhas || []).length }; }),
      pesD: D.length, pesE: E.length, manualN: M.length,
      pares: pares, mesma: cat('LOJA'), entre: cat('ENTRE'), base: cat('BASE'), manual: manual, semPar: semPar, lojas: lojas,
      pendentes: pares.filter(function (p) { return p.status === 'pendente'; }).length,
      confirmados: pares.filter(function (p) { return p.status === 'confirmado'; }).length,
      rejeitados: pares.filter(function (p) { return p.status === 'rejeitado'; }).length,
      semCadastro: D.concat(E, M).filter(function (u) { return !base[u.cod]; }).length,
      semLoja: D.concat(E, M).filter(function (u) { return !u.loja; }).length
    };
    R.custoMesma = soma(R.mesma.filter(function (p) { return p.status !== 'rejeitado'; }), function (p) { return p.custo; });
    R.custoManual = soma(manual, function (m) { return m.custo; });
    R.custoSemPar = soma(semPar, function (s) { return s.custo; });
    R.manualAvulso = manual.filter(function (m) { return m.avulsoNaBase; });
    var pesCasados = 2 * (R.mesma.length + R.entre.length) + R.base.length;
    R.taxa = (D.length + E.length) ? pesCasados / (D.length + E.length) * 100 : 0;
    R.pesCasados = pesCasados;
    return R;
  }

  /* junta duas versões do estado (local × nuvem): lotes por id (menos os removidos), decisões pela mais recente */
  function mesclar(a, b) {
    a = a || {}; b = b || {};
    var rem = {};
    (a.removidos || []).concat(b.removidos || []).forEach(function (id) { if (id && id !== '_') rem[id] = 1; });
    var lotes = {}, dec = {};
    (a.lotes || []).concat(b.lotes || []).forEach(function (l) { if (l && l.id && l.id !== '_' && !rem[l.id] && !lotes[l.id]) lotes[l.id] = l; });
    [a.decisoes || {}, b.decisoes || {}].forEach(function (o) {
      Object.keys(o).forEach(function (k) { var x = o[k]; if (!x) return; if (!dec[k] || String(x.em || '') > String(dec[k].em || '')) dec[k] = x; });
    });
    return { versao: 1, lotes: Object.keys(lotes).map(function (k) { return lotes[k]; }), decisoes: dec, removidos: Object.keys(rem), atualizadoEm: [a.atualizadoEm, b.atualizadoEm].filter(Boolean).sort().pop() || '' };
  }
  /* nuvem: o gatilho portal_sync_preserva_cargas não deixa lista vazia apagar lista cheia e mescla
     objetos — por isso tudo vai como lista e sempre com um item "_" (sentinela). Desfazer = decisão 's:x'. */
  function paraNuvem(E) {
    return {
      versao: 1, atualizadoEm: E.atualizadoEm || new Date().toISOString(),
      lotes: [{ id: '_' }].concat(E.lotes || []),
      decisoes: [['_', { s: '_' }]].concat(Object.keys(E.decisoes || {}).map(function (k) { return [k, E.decisoes[k]]; })),
      removidos: ['_'].concat(E.removidos || [])
    };
  }
  function deNuvem(P) {
    if (!P || !P.versao) return null;
    var dec = {};
    (P.decisoes || []).forEach(function (e) { if (Array.isArray(e) && e[0] !== '_' && e[1]) dec[e[0]] = e[1]; });
    return { versao: 1, atualizadoEm: P.atualizadoEm || '', lotes: (P.lotes || []).filter(function (l) { return l && l.id !== '_'; }), decisoes: dec, removidos: (P.removidos || []).filter(function (x) { return x !== '_'; }) };
  }

  var API = { cod: cod, loja: loja, tipoPlanilha: tipoPlanilha, lerAba: lerAba, assinatura: assinatura, indexarBase: indexarBase, cruzar: cruzar, mesclar: mesclar, paraNuvem: paraNuvem, deNuvem: deNuvem };
  root.SaciRemessas = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);

/* ======================= tela no módulo ======================= */
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__saciRemessasPatch) return;
  window.__saciRemessasPatch = '20261214-1';
  var SR = window.SaciRemessas;
  var LS_KEY = 'saci_remessas_v1', MOD_ID = 'saci_remessas';
  var BASE_URL = (document.currentScript && document.currentScript.src) || location.href;

  function fInt(v) { return Math.round(v || 0).toLocaleString('pt-BR'); }
  function fMoney(v) { return 'R$ ' + (v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fMoney0(v) { return 'R$ ' + Math.round(v || 0).toLocaleString('pt-BR'); }
  function fPct(v) { return (v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function dataBR(iso) { try { return iso ? new Date(iso).toLocaleDateString('pt-BR') : ''; } catch (e) { return ''; } }
  function quando(iso) { try { return iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''; } catch (e) { return ''; } }
  function nomeArq(s) { return String(s || '').replace(/\.(xlsx|xls|csv)$/i, ''); }
  var CAT = { LOJA: 'Mesma loja (envios separados)', ENTRE: 'Entre lojas', BASE: 'Com a base D1' };
  var ST = { pendente: 'A confirmar', confirmado: 'Confirmado', rejeitado: 'Não confere' };

  var CSS = [
    '#saciRemSec{margin-bottom:28px}',
    '#saciRemSec .rmhd{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:12px}',
    '#saciRemSec .rmhd h2{font-size:16px;font-weight:800;margin:0 0 3px}#saciRemSec .rmhd .s{font-size:11.5px;color:var(--tx3);max-width:820px;line-height:1.5}',
    '#saciRemSec .rmbt{display:flex;gap:6px;flex-wrap:wrap}',
    '#saciRemSec .rmbtn{border:1px solid var(--b2);background:var(--bg2);color:var(--tx1);padding:7px 12px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit}',
    '#saciRemSec .rmbtn:hover{border-color:var(--b3)}#saciRemSec .rmbtn:disabled{opacity:.45;cursor:not-allowed}',
    '#saciRemSec .rmbtn.g{border-color:var(--gbdr);background:var(--gbg);color:var(--grn)}#saciRemSec .rmbtn.r{border-color:var(--rbdr);background:var(--rbg);color:var(--red)}',
    '#saciRemSec .rmbtn.p{border-color:var(--pbdr);background:var(--pbg);color:var(--pur)}#saciRemSec .rmbtn.sm{padding:3px 8px;font-size:11px}',
    '#saciRemSec .rmlotes{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}',
    '#saciRemSec .rmlote{display:flex;align-items:center;gap:7px;background:var(--bg2);border:1px solid var(--b2);border-radius:8px;padding:5px 9px;font-size:11.5px;color:var(--tx2)}',
    '#saciRemSec .rmlote b{color:var(--tx1)}#saciRemSec .rmlote .x{cursor:pointer;color:var(--tx3);font-weight:800}#saciRemSec .rmlote .x:hover{color:var(--red)}',
    '#saciRemSec .rmtag{font-size:9.5px;font-weight:800;padding:1px 6px;border-radius:5px;text-transform:uppercase}',
    '#saciRemSec .rmtag.D{background:rgba(244,114,182,.15);color:#f472b6}#saciRemSec .rmtag.E{background:rgba(59,130,246,.15);color:var(--blu)}#saciRemSec .rmtag.CML{background:var(--gbg);color:var(--grn)}',
    '#saciRemSec .rmav{padding:9px 13px;border-radius:8px;border:1px solid var(--abdr);background:var(--abg);color:var(--amb);font-size:12px;margin-bottom:8px;line-height:1.5}',
    '#saciRemSec .rmav.info{border-color:var(--b2);background:var(--bg2);color:var(--tx2)}',
    '#saciRemSec .rmcards{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin:12px 0}',
    '#saciRemSec .rmc{background:linear-gradient(135deg,var(--bg2),var(--bg3));border:1px solid var(--b2);border-top:3px solid var(--c);border-radius:12px;padding:11px 10px;cursor:pointer;min-width:0}',
    '#saciRemSec .rmc:hover{border-color:var(--c)}#saciRemSec .rmc.on{box-shadow:0 0 0 2px var(--c) inset}',
    '#saciRemSec .rmc .l{font-size:10px;font-weight:700;color:var(--tx3);text-transform:uppercase;letter-spacing:.3px;line-height:1.3;min-height:26px}',
    '#saciRemSec .rmc .q{font:800 25px "JetBrains Mono",monospace;color:var(--c);margin-top:5px;line-height:1.1}',
    '#saciRemSec .rmc .u{font-size:10.5px;color:var(--tx2);margin-top:4px;line-height:1.45;font-family:"JetBrains Mono",monospace}',
    '#saciRemSec .rmtabs{display:flex;gap:4px;flex-wrap:wrap;margin:14px 0 8px;border-bottom:1px solid var(--b2)}',
    '#saciRemSec .rmtab{padding:7px 11px;font-size:12px;font-weight:700;color:var(--tx3);cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px}',
    '#saciRemSec .rmtab.on{color:var(--tx1);border-color:var(--pur)}#saciRemSec .rmtab .n{font-family:"JetBrains Mono",monospace;font-size:10.5px;margin-left:4px;opacity:.75}',
    '#saciRemSec .rmtool{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px}',
    '#saciRemSec .rmtool input,#saciRemSec .rmtool select{background:var(--bg2);border:1px solid var(--b2);color:var(--tx1);border-radius:7px;padding:6px 9px;font-size:12px;font-family:inherit}',
    '#saciRemSec .rmtool input{min-width:240px}#saciRemSec .rmtool .cnt{font-size:11.5px;color:var(--tx3);margin-left:auto}',
    '#saciRemSec .rmtw{overflow:auto;max-height:520px;border:1px solid var(--b1);border-radius:10px}',
    '#saciRemSec table{width:100%;border-collapse:collapse;font-size:11.5px}',
    '#saciRemSec th{position:sticky;top:0;z-index:1;background:var(--bg3);color:var(--tx3);font-weight:700;font-size:10px;text-transform:uppercase;padding:7px;text-align:left;white-space:nowrap}',
    '#saciRemSec td{padding:6px 7px;border-top:1px solid var(--b1);color:var(--tx2);vertical-align:top}',
    '#saciRemSec td.n{text-align:right;font-family:"JetBrains Mono",monospace;white-space:nowrap}#saciRemSec th.n{text-align:right}',
    '#saciRemSec td.m{font-family:"JetBrains Mono",monospace;white-space:nowrap}#saciRemSec td b{color:var(--tx1)}',
    '#saciRemSec .st{font-size:10px;font-weight:800;padding:2px 7px;border-radius:5px;white-space:nowrap}',
    '#saciRemSec .st.pendente{background:var(--abg);color:var(--amb)}#saciRemSec .st.confirmado{background:var(--gbg);color:var(--grn)}#saciRemSec .st.rejeitado{background:var(--rbg);color:var(--red)}',
    '#saciRemSec .rd{color:var(--red);font-weight:800}#saciRemSec .gr{color:var(--grn);font-weight:700}',
    '#saciRemSec .rmfonte{font-size:10.5px;color:var(--tx3);margin-top:10px;line-height:1.5}',
    '@media(max-width:1200px){#saciRemSec .rmcards{grid-template-columns:repeat(3,minmax(0,1fr))}}',
    '@media(max-width:640px){#saciRemSec .rmcards{grid-template-columns:repeat(2,minmax(0,1fr))}#saciRemSec .rmtool input{min-width:0;flex:1}}'
  ].join('\n');

  /* ---------- estado local + nuvem ---------- */
  function vazio() { return { versao: 1, lotes: [], decisoes: {}, removidos: [], atualizadoEm: '' }; }
  function lerLocal(w) { try { var x = JSON.parse(w.localStorage.getItem(LS_KEY) || 'null'); return x && x.versao ? x : null; } catch (e) { return null; } }
  function gravarLocal(w, E) { try { w.localStorage.setItem(LS_KEY, JSON.stringify(E)); } catch (e) { } }
  function clienteSb(d) {
    var w = d.defaultView;
    if (w.__saciRemSb !== undefined) return w.__saciRemSb;
    try { var s = d.createElement('script'); s.textContent = 'try{window.__saciRemSb=(typeof sb!=="undefined"&&sb)?sb:null}catch(e){window.__saciRemSb=null}'; d.body.appendChild(s); s.remove(); } catch (e) { w.__saciRemSb = null; }
    return w.__saciRemSb || null;
  }
  function usuario(d) {
    try { var t = window.top.__PORTAL_SESSION || window.__PORTAL_SESSION; if (t && t.email) return t.email; } catch (e) { }
    try { var s = d.defaultView.__PORTAL_SESSION; if (s && s.email) return s.email; } catch (e) { }
    return '';
  }
  function puxarNuvem(d) {
    var c = clienteSb(d);
    if (!c) return Promise.resolve(null);
    return c.from('portal_sync').select('payload,updated_at').eq('module_id', MOD_ID).maybeSingle()
      .then(function (r) { return r && !r.error && r.data ? SR.deNuvem(r.data.payload) : null; }, function () { return null; });
  }
  function enviarNuvem(d, E) {
    var c = clienteSb(d);
    if (!c) { d.__saciRemNuvem = 'sem conexão com a nuvem — gravado só neste navegador'; return Promise.resolve(false); }
    return c.from('portal_sync').upsert({ module_id: MOD_ID, payload: SR.paraNuvem(E), updated_at: new Date().toISOString() })
      .then(function (r) { d.__saciRemNuvem = r && r.error ? 'falha ao gravar na nuvem: ' + r.error.message : ''; render(d); return !(r && r.error); },
        function (e) { d.__saciRemNuvem = 'falha ao gravar na nuvem'; render(d); return false; });
  }
  /* toda gravação: puxa a nuvem, mescla com a mudança e envia — dois usuários ao mesmo tempo não se apagam */
  function salvar(d, mudar) {
    var w = d.defaultView;
    mudar(d.__saciRemE);
    d.__saciRemE.atualizadoEm = new Date().toISOString();
    gravarLocal(w, d.__saciRemE); recalcular(d);
    var meu = JSON.parse(JSON.stringify(d.__saciRemE));
    return puxarNuvem(d).then(function (N) {
      var E = SR.mesclar(N || vazio(), meu);
      E.atualizadoEm = meu.atualizadoEm;
      d.__saciRemE = E;
      gravarLocal(w, d.__saciRemE); recalcular(d);
      return enviarNuvem(d, E);
    });
  }

  /* ---------- base D1 do módulo ---------- */
  function baseD1(d) {
    var w = d.defaultView, f = null;
    try { if (Array.isArray(w.D1_FILES) && w.D1_FILES.length) f = w.D1_FILES; } catch (e) { }
    if (!f) try { var x = JSON.parse(w.localStorage.getItem('saci_d1_v1') || 'null'); if (Array.isArray(x)) f = x; } catch (e) { }
    f = f || [];
    var sig = f.length + ':' + f.map(function (x) { return x.id + '/' + (x.dirRows || []).length + '/' + (x.esqRows || []).length; }).join(',');
    if (d.__saciRemBaseSig !== sig) {
      d.__saciRemBaseSig = sig;
      d.__saciRemBase = SR.indexarBase(f);
      var per = {};
      f.forEach(function (x) { if (x.periodo) per[x.periodo] = 1; [].concat(x.dirRows || [], x.esqRows || []).slice(0, 50).forEach(function (r) { if (r.periodo) per[r.periodo] = 1; }); });
      d.__saciRemBaseInfo = { arquivos: f.map(function (x) { return x.name; }), periodos: Object.keys(per), D: f.reduce(function (s, x) { return s + (x.dirRows || []).reduce(function (a, r) { return a + (Number(r.qtde) || 0); }, 0); }, 0), E: f.reduce(function (s, x) { return s + (x.esqRows || []).reduce(function (a, r) { return a + (Number(r.qtde) || 0); }, 0); }, 0) };
    }
    return d.__saciRemBase;
  }
  function recalcular(d) { d.__saciRemR = SR.cruzar(d.__saciRemE, baseD1(d)); render(d); }

  /* ---------- upload ---------- */
  function toast(d, msg, tipo) { var w = d.defaultView; if (typeof w.toast === 'function') try { w.toast(msg, tipo || 'g'); return; } catch (e) { } }
  function lerPlanilha(d, file) {
    var w = d.defaultView;
    return new Promise(function (ok) {
      if (!/\.(xlsx|xls|csv)$/i.test(file.name) || !w.XLSX) return ok(null);
      var fr = new w.FileReader();
      fr.onerror = function () { ok(null); };
      fr.onload = function (ev) {
        try {
          var wb = /\.csv$/i.test(file.name) ? w.XLSX.read(ev.target.result, { type: 'string' }) : w.XLSX.read(ev.target.result, { type: 'array' });
          var achados = [];
          wb.SheetNames.forEach(function (sn) {
            var aoa = w.XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '', raw: true, blankrows: false });
            var r = SR.lerAba(aoa, sn, file.name);
            // só é "remessa" se não tiver cara de D1 completo (descrição/custo) — esse continua no fluxo do módulo
            if (r && r.linhas.length) {
              var cab = (aoa.slice(0, 15).map(function (l) { return (l || []).join(' '); }).join(' ')).toUpperCase();
              if (/DESCRI|CUSTO|VENDA|PDV/.test(cab)) return;
              r.aba = sn; achados.push(r);
            }
          });
          ok(achados.length ? achados : null);
        } catch (e) { ok(null); }
      };
      if (/\.csv$/i.test(file.name)) fr.readAsText(file, 'UTF-8'); else fr.readAsArrayBuffer(file);
    });
  }
  function receber(d, files) {
    var arr = Array.prototype.slice.call(files || []);
    var resto = [];
    return Promise.all(arr.map(function (f) { return lerPlanilha(d, f).then(function (a) { return { f: f, a: a }; }); })).then(function (res) {
      var novos = [], avisos = [];
      res.forEach(function (x) {
        if (!x.a || !x.a.some(function (r) { return r.tipo; })) { resto.push(x.f); return; }
        x.a.forEach(function (r) {
          if (!r.tipo) { avisos.push('"' + x.f.name + '" (aba ' + r.aba + '): não deu para saber se é Pé Direito, Pé Esquerdo ou Casados na Mesma Loja — coloque isso no título ou no nome do arquivo.'); return; }
          var sig = SR.assinatura(r.tipo, r.linhas), id = sig + '-' + Date.now().toString(36) + novos.length;
          var ja = (d.__saciRemE.lotes || []).some(function (l) { return l.sig === sig; }) || novos.some(function (l) { return l.sig === sig; });
          if (ja) { avisos.push('"' + x.f.name + '" já estava carregada (mesmo conteúdo) — não foi somada de novo.'); return; }
          novos.push({ id: id, sig: sig, tipo: r.tipo, arquivo: x.f.name + (x.a.length > 1 ? ' · ' + r.aba : ''), em: new Date().toISOString(), por: usuario(d), linhas: r.linhas });
        });
      });
      d.__saciRemAvisosUp = avisos;
      if (novos.length) {
        salvar(d, function (E) {
          E.lotes = (E.lotes || []).concat(novos);
        });
        limparLojaVazia(d, novos.map(function (n) { return n.arquivo; }));
        var R = d.__saciRemR;
        toast(d, '📦 ' + novos.length + ' remessa(s) carregada(s): ' + fInt(R.mesma.length) + ' par(es) da mesma loja · ' + fInt(R.entre.length) + ' entre lojas · ' + fInt(R.base.length) + ' com a base D1', 'g');
        var sec = d.getElementById('saciRemSec'); if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else render(d);
      if (avisos.length && !novos.length) toast(d, '⚠ ' + avisos[0], 'a');
      return resto;
    });
  }
  /* a tentativa anterior (antes deste patch) deixou entradas com 0 linhas no "Saci por Loja" do módulo */
  function limparLojaVazia(d, nomes) {
    var w = d.defaultView;
    try {
      if (!Array.isArray(w.LJ_FILES) || typeof w.removeFileLoja !== 'function') return;
      w.LJ_FILES.slice().forEach(function (f) {
        if ((f.dirRows || []).length || (f.esqRows || []).length) return;
        if (nomes.some(function (n) { return n.indexOf(f.name) === 0; }) || /p[ée]s (direitos|esquerdos)|casados na mesma loja/i.test(f.name)) w.removeFileLoja(f.id);
      });
    } catch (e) { }
  }
  function removerLote(d, id) {
    var l = (d.__saciRemE.lotes || []).filter(function (x) { return x.id === id; })[0];
    if (!l || !d.defaultView.confirm('Tirar a remessa "' + l.arquivo + '" (' + fInt(l.linhas.length) + ' pés) do cruzamento? Vale para todos os usuários.')) return;
    salvar(d, function (E) { E.lotes = E.lotes.filter(function (x) { return x.id !== id; }); E.removidos = (E.removidos || []).concat([id]); });
  }
  function decidir(d, chaves, s) {
    if (!chaves.length) return;
    var em = new Date().toISOString(), por = usuario(d);
    salvar(d, function (E) {
      E.decisoes = E.decisoes || {};
      chaves.forEach(function (k) { E.decisoes[k] = { s: s, em: em, por: por }; });
    });
    toast(d, s === 'c' ? '✅ ' + chaves.length + ' casamento(s) confirmado(s)' : s === 'r' ? '✖ ' + chaves.length + ' marcado(s) como "não confere"' : '↺ ' + chaves.length + ' voltou(aram) para "a confirmar"', s === 'r' ? 'a' : 'g');
  }

  /* ---------- apontamentos ---------- */
  function regional(d, lj) { try { var m = d.defaultView.REGIONAL_MAP || {}; return m[lj] || m[String(lj)] || ''; } catch (e) { return ''; } }
  function top(lista, n, f) { return lista.slice(0, n).map(f).join(', '); }
  function apontamentos(d) {
    var R = d.__saciRemR, A = [];
    var lojasM = R.lojas.filter(function (l) { return l.mesma > 0; }).sort(function (a, b) { return b.mesma - a.mesma; });
    if (R.mesma.length) A.push({
      id: 'mesma', g: 'alta', t: 'Loja tinha o par e mandou os pés separados', n: R.mesma.filter(function (p) { return p.status !== 'rejeitado'; }).length, u: 'pares', R: R.custoMesma,
      d: 'O pé direito e o esquerdo do mesmo código saíram da MESMA loja em envios diferentes, em ' + lojasM.length + ' loja(s). Maiores: ' + top(lojasM, 5, function (l) { return 'Loja ' + l.loja + ' (' + l.mesma + ')'; }) + '.',
      lei: 'Regra do Casamento de Saci: antes de enviar um pé avulso ao D1 a loja busca o outro pé no próprio estoque.',
      rec: 'Conferir fisicamente e confirmar; cobrar das lojas listadas a busca no estoque antes de enviar ao D1; o par volta para venda.',
      abrir: function () { abrirAba(d, 'LOJA'); }, nomes: R.mesma.map(function (p) { return 'Loja ' + p.lojaD + ' · ' + (p.marca || '') + ' ' + (p.descr || p.cod); })
    });
    var lojasMan = R.lojas.filter(function (l) { return l.manual > 0; }).sort(function (a, b) { return b.manual - a.manual; });
    if (R.manual.length) A.push({
      id: 'manual', g: 'media', t: 'Pares casados na própria loja na separação manual (enviados sem conferência)', n: R.manual.length, u: 'pares', R: R.custoManual,
      d: R.manual.length + ' par(es) chegaram como saci mas estavam completos na mesma loja, em ' + lojasMan.length + ' loja(s): ' + top(lojasMan, 5, function (l) { return 'Loja ' + l.loja + ' (' + l.manual + ')'; }) + '.',
      lei: 'Planilha "Casados na Mesma Loja" (separação manual do D1).',
      rec: 'Retornar o par para venda e orientar as lojas a conferir antes de enviar.',
      abrir: function () { abrirAba(d, 'MANUAL'); }, nomes: R.manual.map(function (m) { return 'Loja ' + m.loja + ' · ' + (m.marca || '') + ' ' + (m.descr || m.cod) + (m.obs ? ' — ' + m.obs : ''); })
    });
    if (R.manualAvulso.length) A.push({
      id: 'avulso', g: 'media', t: 'Par já casado na loja ainda aparece como pé avulso na base D1', n: R.manualAvulso.length, u: 'códigos', R: R.manualAvulso.reduce(function (s, m) { return s + m.custo; }, 0),
      d: 'Código da planilha "Casados na Mesma Loja" que continua na aba Direito/Esquerdo do D1.xlsx — conta duas vezes como saci.',
      rec: 'Dar baixa do pé avulso no D1 para não ficar saci fantasma.',
      abrir: function () { abrirAba(d, 'MANUAL'); }, nomes: R.manualAvulso.map(function (m) { return m.cod + ' · Loja ' + m.loja + ' · ' + m.avulsoNaBase; })
    });
    if (R.pendentes) A.push({
      id: 'pend', g: 'atencao', t: 'Casamentos apontados aguardando conferência física', n: R.pendentes, u: 'pares',
      R: R.pares.filter(function (p) { return p.status === 'pendente'; }).reduce(function (s, p) { return s + p.custo; }, 0),
      d: 'O sistema achou o outro pé pelo código, mas ninguém conferiu ainda (mesma loja, entre lojas e com a base D1).',
      rec: 'Separar os dois pés, conferir tamanho/cor e marcar ✅ Confirmado ou ✖ Não confere.',
      abrir: function () { abrirAba(d, 'PEND'); }, nomes: []
    });
    if (R.rejeitados) A.push({
      id: 'rej', g: 'atencao', t: 'Casamento pelo código que não conferiu fisicamente', n: R.rejeitados, u: 'pares', R: 0,
      d: 'Mesmo código de barras, mas na conferência não formou par — possível etiqueta trocada ou código reaproveitado.',
      rec: 'Verificar a etiquetagem desses itens.', abrir: function () { abrirAba(d, 'REJ'); }, nomes: []
    });
    if (R.semCadastro) A.push({
      id: 'semcad', g: 'atencao', t: 'Código das remessas sem cadastro na base D1 (sem descrição e custo)', n: R.semCadastro, u: 'pés', R: 0,
      d: 'Esses códigos não aparecem no D1.xlsx carregado — o relatório sai sem marca/descrição e sem custo para eles.',
      rec: 'Carregar o D1.xlsx mais recente no módulo ou conferir o código.', abrir: function () { abrirAba(d, 'SEM'); }, nomes: []
    });
    var ORD = { alta: 0, media: 1, atencao: 2 };
    A.forEach(function (a) { if (a.nomes && a.nomes.length > 300) a.nomes = a.nomes.slice(0, 300).concat(['… +' + (a.nomes.length - 300)]); });
    return A.filter(function (a) { return a.n > 0; }).sort(function (a, b) { return ORD[a.g] - ORD[b.g] || (b.R || 0) - (a.R || 0); });
  }

  /* ---------- tela ---------- */
  function abrirAba(d, t) { d.__saciRemAba = t; d.__saciRemBusca = ''; render(d); var el = d.getElementById('saciRemTab'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  function linhasAba(d, t) {
    var R = d.__saciRemR;
    if (t === 'LOJA') return R.mesma;
    if (t === 'ENTRE') return R.entre;
    if (t === 'BASE') return R.base;
    if (t === 'PEND') return R.pares.filter(function (p) { return p.status === 'pendente'; });
    if (t === 'CONF') return R.pares.filter(function (p) { return p.status === 'confirmado'; });
    if (t === 'REJ') return R.pares.filter(function (p) { return p.status === 'rejeitado'; });
    if (t === 'MANUAL') return R.manual;
    if (t === 'SEM') return R.semPar;
    if (t === 'LOJAS') return R.lojas;
    return [];
  }
  var ABAS = [['LOJA', '🏬 Mesma loja'], ['MANUAL', '🧤 Casados na loja (manual)'], ['ENTRE', '🔁 Entre lojas'], ['BASE', '🗄 Com a base D1'], ['SEM', '⏳ Aguardando par'], ['LOJAS', '🏆 Ranking de lojas'], ['PEND', 'A confirmar'], ['CONF', 'Confirmados'], ['REJ', 'Não confere']];
  function porMarca(a, b) { return (a.marca ? 0 : 1) - (b.marca ? 0 : 1) || String(a.marca || '').localeCompare(String(b.marca || '')) || String(a.descr || a.cod).localeCompare(String(b.descr || b.cod)) || String(a.lojaD || a.loja || '').localeCompare(String(b.lojaD || b.loja || ''), 'pt', { numeric: true }); }
  function filtra(d, lista, t) {
    var q = String(d.__saciRemBusca || '').toLowerCase().trim(), fl = d.__saciRemLoja || '';
    return lista.filter(function (x) {
      if (fl && t !== 'LOJAS' && x.lojaD !== fl && x.lojaE !== fl && x.loja !== fl) return false;
      if (fl && t === 'LOJAS' && x.loja !== fl) return false;
      if (!q) return true;
      return [x.cod, x.descr, x.marca, x.lojaD, x.lojaE, x.loja, x.obs, x.remD, x.remE, x.arquivo].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function produto(x) { return '<b>' + esc(x.marca || '') + '</b> ' + esc(x.descr || '') + (x.naBase === false ? ' <span class="rd" title="Código não está no D1.xlsx carregado">(sem cadastro na base)</span>' : '') + '<div class="m" style="font-size:10.5px;color:var(--tx3)">' + esc(x.cod) + '</div>'; }
  function tabela(d, t) {
    var lista = filtra(d, linhasAba(d, t), t);
    if (t !== 'LOJAS') lista = lista.slice().sort(porMarca);
    var LIM = d.__saciRemTudo ? 1e9 : 400, mostra = lista.slice(0, LIM), h = '', foot = '';
    if (t === 'LOJAS') {
      h = '<thead><tr><th>#</th><th>Loja</th><th>Regional</th><th class="n">Pés D enviados</th><th class="n">Pés E enviados</th><th class="n" title="Direito e esquerdo do mesmo código mandados separados pela mesma loja">Pares mandados separados</th><th class="n">Casados na loja (manual)</th><th class="n">Total de falhas</th><th class="n">Custo parado</th><th class="n">Casou entre lojas</th><th class="n">Casou com base D1</th><th class="n">Sem par</th></tr></thead><tbody>' +
        mostra.map(function (l, i) {
          return '<tr><td class="n">' + (i + 1) + '</td><td><b>' + (/^\d+$/.test(l.loja) ? 'Loja ' : '') + esc(l.loja) + '</b></td><td>' + esc(regional(d, l.loja) || '—') + '</td><td class="n">' + fInt(l.pesD) + '</td><td class="n">' + fInt(l.pesE) + '</td><td class="n ' + (l.mesma ? 'rd' : '') + '">' + fInt(l.mesma) + '</td><td class="n ' + (l.manual ? 'rd' : '') + '">' + fInt(l.manual) + '</td><td class="n rd">' + fInt(l.falhas) + '</td><td class="n">' + fMoney(l.falhasC) + '</td><td class="n">' + fInt(l.entre) + '</td><td class="n">' + fInt(l.base) + '</td><td class="n">' + fInt(l.semPar) + '</td></tr>';
        }).join('');
      var s = function (k) { return lista.reduce(function (a, l) { return a + l[k]; }, 0); };
      foot = '<tfoot><tr><td></td><td><b>Total (' + fInt(lista.length) + ' lojas)</b></td><td></td><td class="n">' + fInt(s('pesD')) + '</td><td class="n">' + fInt(s('pesE')) + '</td><td class="n rd">' + fInt(s('mesma')) + '</td><td class="n rd">' + fInt(s('manual')) + '</td><td class="n rd">' + fInt(s('falhas')) + '</td><td class="n">' + fMoney(s('falhasC')) + '</td><td class="n" title="par entre lojas conta nas duas">' + fInt(s('entre')) + '</td><td class="n">' + fInt(s('base')) + '</td><td class="n">' + fInt(s('semPar')) + '</td></tr></tfoot>';
    } else if (t === 'MANUAL') {
      h = '<thead><tr><th>Loja</th><th>Produto</th><th>Observação</th><th>Ainda avulso na base D1?</th><th class="n">Custo do par</th><th>Planilha</th></tr></thead><tbody>' +
        mostra.map(function (m) { return '<tr><td><b>Loja ' + esc(m.loja) + '</b></td><td>' + produto(m) + '</td><td>' + esc(m.obs || '—') + '</td><td>' + (m.avulsoNaBase ? '<span class="rd">Sim — ' + esc(m.avulsoNaBase) + '</span>' : 'Não') + '</td><td class="n">' + (m.custo ? fMoney(m.custo) : '—') + '</td><td>' + esc(nomeArq(m.arquivo)) + '<div style="font-size:10px;color:var(--tx3)">' + esc(dataBR(m.em)) + '</div></td></tr>'; }).join('');
      foot = '<tfoot><tr><td><b>Total</b></td><td>' + fInt(lista.length) + ' par(es)</td><td></td><td></td><td class="n">' + fMoney(lista.reduce(function (a, m) { return a + m.custo; }, 0)) + '</td><td></td></tr></tfoot>';
    } else if (t === 'SEM') {
      h = '<thead><tr><th>Loja</th><th>Lado</th><th>Produto</th><th class="n">Custo</th><th>Remessa</th></tr></thead><tbody>' +
        mostra.map(function (s) { return '<tr><td><b>Loja ' + esc(s.loja || '—') + '</b></td><td>' + esc(s.lado) + '</td><td>' + produto(s) + '</td><td class="n">' + (s.custo ? fMoney(s.custo) : '—') + '</td><td>' + esc(nomeArq(s.arquivo)) + '<div style="font-size:10px;color:var(--tx3)">' + esc(dataBR(s.em)) + '</div></td></tr>'; }).join('');
      foot = '<tfoot><tr><td><b>Total</b></td><td>' + fInt(lista.length) + ' pé(s)</td><td></td><td class="n">' + fMoney(lista.reduce(function (a, s) { return a + s.custo; }, 0)) + '</td><td></td></tr></tfoot>';
    } else {
      h = '<thead><tr><th><input type="checkbox" data-rm="all" title="Marcar todos desta lista"></th><th>Situação</th><th>Tipo</th><th>Produto</th><th>Pé Direito — veio de</th><th>Pé Esquerdo — veio de</th><th class="n">Custo do par</th><th>Ação</th></tr></thead><tbody>' +
        mostra.map(function (p) {
          var lado = function (lj, rem, em) { return lj ? '<b>Loja ' + esc(lj) + '</b><div style="font-size:10px;color:var(--tx3)">' + esc(nomeArq(rem)) + (em ? ' · ' + esc(dataBR(em)) : '') + '</div>' : '<b>' + esc(rem) + '</b><div style="font-size:10px;color:var(--tx3)">' + esc((d.__saciRemBaseInfo.periodos || []).join(', ') || 'loja não informada na base') + '</div>'; };
          var dec = p.decisao ? '<div style="font-size:10px;color:var(--tx3);margin-top:3px">' + esc(quando(p.decisao.em)) + (p.decisao.por ? ' · ' + esc(p.decisao.por) : '') + '</div>' : '';
          var acao = p.status === 'pendente' ? '<button class="rmbtn sm g" data-rmc="' + esc(p.chave) + '">✅ Confirmar</button> <button class="rmbtn sm r" data-rmr="' + esc(p.chave) + '">✖ Não confere</button>' : '<button class="rmbtn sm" data-rmx="' + esc(p.chave) + '">↺ Desfazer</button>';
          return '<tr><td><input type="checkbox" data-rmk="' + esc(p.chave) + '"></td><td><span class="st ' + p.status + '">' + ST[p.status] + '</span>' + dec + '</td><td>' + (p.cat === 'LOJA' ? '<span class="rd">' + CAT[p.cat] + '</span>' : CAT[p.cat]) + '</td><td>' + produto(p) + '</td><td>' + lado(p.lojaD, p.remD, p.emD) + '</td><td>' + lado(p.lojaE, p.remE, p.emE) + '</td><td class="n">' + (p.custo ? fMoney(p.custo) : '—') + '</td><td style="white-space:nowrap">' + acao + '</td></tr>';
        }).join('');
      foot = '<tfoot><tr><td></td><td colspan="5"><b>Total: ' + fInt(lista.length) + ' par(es)</b> · a confirmar ' + fInt(lista.filter(function (p) { return p.status === 'pendente'; }).length) + ' · confirmados ' + fInt(lista.filter(function (p) { return p.status === 'confirmado'; }).length) + '</td><td class="n">' + fMoney(lista.reduce(function (a, p) { return a + p.custo; }, 0)) + '</td><td></td></tr></tfoot>';
    }
    if (!mostra.length) h += '<tr><td colspan="12" style="text-align:center;color:var(--tx3);padding:18px">Nada nesta lista' + (d.__saciRemBusca || d.__saciRemLoja ? ' com esse filtro' : '') + '.</td></tr>';
    return { html: '<table>' + h + '</tbody>' + foot + '</table>', total: lista.length, mostrando: mostra.length };
  }

  function card(cor, rot, q, u, aba, d) {
    return '<div class="rmc' + (d.__saciRemAba === aba ? ' on' : '') + '" style="--c:' + cor + '" data-rma="' + aba + '" title="Clique para ver a lista"><div class="l">' + rot + '</div><div class="q">' + q + '</div><div class="u">' + u + '</div></div>';
  }

  function render(d) {
    var sec = d.getElementById('saciRemSec');
    if (!sec || !d.__saciRemR) return;
    var w = d.defaultView, R = d.__saciRemR, B = d.__saciRemBaseInfo || { arquivos: [], periodos: [] };
    var aba = d.__saciRemAba || 'LOJA';
    var temLote = R.lotes.length > 0;
    var ultima = R.lotes.reduce(function (m, l) { return !m || l.em > m ? l.em : m; }, '');
    var avisos = (d.__saciRemAvisosUp || []).slice();
    if (!B.arquivos.length) avisos.push('Base D1 (D1.xlsx) não carregada neste módulo — o cruzamento "com a base D1", a marca/descrição e o custo ficam de fora. Carregue o D1.xlsx no upload do módulo.');
    if (d.__saciRemNuvem) avisos.push('Nuvem: ' + d.__saciRemNuvem + '.');
    if (temLote && R.semLoja) avisos.push(fInt(R.semLoja) + ' pé(s) sem loja nas planilhas — não entram na apuração "mesma loja".');
    if (temLote && !R.pesD) avisos.push('Nenhuma planilha de Pés Direitos carregada — só dá para cruzar os esquerdos com a base D1.');
    if (temLote && !R.pesE) avisos.push('Nenhuma planilha de Pés Esquerdos carregada — só dá para cruzar os direitos com a base D1.');

    var lotesHtml = R.lotes.map(function (l) {
      return '<span class="rmlote"><span class="rmtag ' + l.tipo + '">' + (l.tipo === 'D' ? 'Direito' : l.tipo === 'E' ? 'Esquerdo' : 'Casados na loja') + '</span><b>' + esc(nomeArq(l.arquivo)) + '</b> · ' + fInt(l.n) + (l.tipo === 'CML' ? ' pares' : ' pés') + ' · ' + esc(quando(l.em)) + (l.por ? ' · ' + esc(l.por) : '') + '<span class="x" data-rmdel="' + esc(l.id) + '" title="Tirar esta remessa do cruzamento">✕</span></span>';
    }).join('');

    var TT = tabela(d, aba);
    var lojasOpt = R.lojas.map(function (l) { return l.loja; }).sort(function (a, b) { return String(a).localeCompare(String(b), 'pt', { numeric: true }); });
    var AP = apontamentos(d);
    var apHtml = '';
    if (temLote) {
      if (w.RHAp && w.RHAp.bloco) { apHtml = w.RHAp.bloco(AP, { titulo: 'Apontamentos de auditoria — Remessas das Lojas', nota: 'Base: remessas carregadas até ' + dataBR(ultima) + '. Achado é indício para apurar, não conclusão; clique para ver a lista.' }); }
      else apHtml = '<details class="rmav info"><summary><b>⚑ Apontamentos de auditoria</b> — ' + AP.length + ' achado(s)</summary>' + AP.map(function (a) { return '<div style="margin-top:8px"><b>' + esc(a.t) + '</b> · ' + fInt(a.n) + ' ' + esc(a.u) + (a.R ? ' · ' + fMoney0(a.R) : '') + '<br>' + esc(a.d) + '<br>→ ' + esc(a.rec) + '</div>'; }).join('') + '</details>';
    }

    sec.innerHTML =
      '<div class="rmhd"><div><h2>📦 Remessas das Lojas — Direito × Esquerdo × Base D1</h2><div class="s">Carregue as planilhas <b>Pés Direitos</b>, <b>Pés Esquerdos</b> (CÓDIGO + LOJA) e <b>Casados na Mesma Loja</b>. O sistema casa pelo código: primeiro <b>na mesma loja</b> (a loja mandou um pé numa remessa e o outro em outra — se tivesse buscado no estoque, não precisava mandar), depois <b>entre lojas</b> e por fim <b>com a base D1</b>. Todo casamento entra como <b>A confirmar</b> até a conferência física.</div></div>' +
      '<div class="rmbt"><button class="rmbtn p" data-rm="up">📤 Carregar planilhas</button><input type="file" data-rm="file" multiple accept=".xlsx,.xls,.csv" style="display:none">' +
      '<button class="rmbtn" data-rm="print"' + (temLote ? '' : ' disabled') + '>🖨 Relatório</button><button class="rmbtn" data-rm="pdf"' + (temLote ? '' : ' disabled') + '>⬇ PDF</button><button class="rmbtn g" data-rm="xls"' + (temLote ? '' : ' disabled') + '>📥 Excel</button></div></div>' +
      (lotesHtml ? '<div class="rmlotes">' + lotesHtml + '</div>' : '') +
      avisos.map(function (a) { return '<div class="rmav">⚠️ ' + esc(a) + '</div>'; }).join('') +
      (!temLote ? '<div class="rmav info">Nenhuma remessa carregada ainda. Use <b>📤 Carregar planilhas</b> (ou o upload normal do módulo — as planilhas de remessa são reconhecidas sozinhas).</div>' :
        '<div class="rmcards">' +
        card('var(--red)', 'Pares da mesma loja mandados separados', fInt(R.mesma.length), fMoney0(R.custoMesma) + ' parados<br>' + fInt(R.lojas.filter(function (l) { return l.mesma; }).length) + ' loja(s)', 'LOJA', d) +
        card('#f472b6', 'Casados na loja na separação manual', fInt(R.manual.length), fMoney0(R.custoManual) + '<br>enviados sem conferência', 'MANUAL', d) +
        card('var(--blu)', 'Pares casados entre lojas', fInt(R.entre.length), 'direito de uma loja ×<br>esquerdo de outra', 'ENTRE', d) +
        card('var(--pur)', 'Pés que acharam o par na base D1', fInt(R.base.length), 'base: ' + esc(B.periodos.join(', ') || (B.arquivos.length ? B.arquivos.join(', ') : 'não carregada')), 'BASE', d) +
        card('var(--amb)', 'Pés das remessas aguardando par', fInt(R.semPar.length), fMoney0(R.custoSemPar) + '<br>de ' + fInt(R.pesD + R.pesE) + ' pés recebidos', 'SEM', d) +
        card('var(--grn)', 'Taxa de casamento das remessas', fPct(R.taxa), fInt(R.pendentes) + ' a confirmar · ' + fInt(R.confirmados) + ' confirmados' + (R.rejeitados ? '<br>' + fInt(R.rejeitados) + ' não conferem' : ''), 'PEND', d) +
        '</div>' + apHtml +
        '<div class="rmtabs" id="saciRemTab">' + ABAS.map(function (a) { return '<div class="rmtab' + (a[0] === aba ? ' on' : '') + '" data-rmt="' + a[0] + '">' + a[1] + '<span class="n">' + fInt(linhasAba(d, a[0]).length) + '</span></div>'; }).join('') + '</div>' +
        '<div class="rmtool"><input type="text" data-rm="busca" placeholder="🔎 Buscar código, marca, produto, loja…" value="' + esc(d.__saciRemBusca || '') + '">' +
        '<select data-rm="loja"><option value="">Todas as lojas</option>' + lojasOpt.map(function (l) { return '<option value="' + esc(l) + '"' + (l === d.__saciRemLoja ? ' selected' : '') + '>Loja ' + esc(l) + '</option>'; }).join('') + '</select>' +
        (/^(LOJA|ENTRE|BASE|PEND|CONF|REJ)$/.test(aba) ? '<button class="rmbtn sm g" data-rm="confsel">✅ Confirmar marcados</button><button class="rmbtn sm r" data-rm="rejsel">✖ Não confere (marcados)</button>' : '') +
        '<span class="cnt">' + (TT.mostrando < TT.total ? 'mostrando ' + fInt(TT.mostrando) + ' de ' + fInt(TT.total) + ' · <a href="#" data-rm="tudo">ver todos</a>' : fInt(TT.total) + ' linha(s)') + '</span></div>' +
        '<div class="rmtw">' + TT.html + '</div>') +
      '<div class="rmfonte">Casamento pelo código de barras (mesmo modelo, cor e numeração). Cada pé casa uma vez: 1º mesma loja, 2º entre lojas, 3º com a base D1 carregada no módulo' + (B.arquivos.length ? ' (' + esc(B.arquivos.join(', ')) + ' — ' + fInt(B.D) + ' direitos e ' + fInt(B.E) + ' esquerdos; essa base não traz a loja, então ali não dá para apontar "mesma loja")' : '') + '. Planilha "Casados na Mesma Loja": cada linha é um par. Custo = custo unitário do D1.xlsx × 2 pés. Listas ordenadas por marca. Remessas e conferências ficam na nuvem e valem para todos' + (R.lotes.length ? ' · última remessa em ' + esc(quando(ultima)) : '') + '.</div>';

    // eventos
    var q = function (s) { return sec.querySelector(s); };
    q('[data-rm="up"]').onclick = function () { q('[data-rm="file"]').click(); };
    q('[data-rm="file"]').onchange = function () { var f = this.files; var arr = Array.prototype.slice.call(f || []); this.value = ''; receber(d, arr).then(function (resto) { if (resto.length) toast(d, '⚠ "' + resto[0].name + '" não tem as colunas CÓDIGO e LOJA', 'a'); }); };
    var bp = q('[data-rm="print"]'); if (bp) bp.onclick = function () { imprimir(d); };
    var bpdf = q('[data-rm="pdf"]'); if (bpdf) bpdf.onclick = function () { pdf(d); };
    var bx = q('[data-rm="xls"]'); if (bx) bx.onclick = function () { excel(d); };
    [].forEach.call(sec.querySelectorAll('[data-rmdel]'), function (b) { b.onclick = function () { removerLote(d, b.getAttribute('data-rmdel')); }; });
    [].forEach.call(sec.querySelectorAll('[data-rma]'), function (b) { b.onclick = function () { abrirAba(d, b.getAttribute('data-rma')); }; });
    [].forEach.call(sec.querySelectorAll('[data-rmt]'), function (b) { b.onclick = function () { d.__saciRemAba = b.getAttribute('data-rmt'); d.__saciRemTudo = false; render(d); }; });
    [].forEach.call(sec.querySelectorAll('[data-rmc]'), function (b) { b.onclick = function () { decidir(d, [b.getAttribute('data-rmc')], 'c'); }; });
    [].forEach.call(sec.querySelectorAll('[data-rmr]'), function (b) { b.onclick = function () { decidir(d, [b.getAttribute('data-rmr')], 'r'); }; });
    [].forEach.call(sec.querySelectorAll('[data-rmx]'), function (b) { b.onclick = function () { decidir(d, [b.getAttribute('data-rmx')], 'x'); }; });
    var all = q('[data-rm="all"]'); if (all) all.onchange = function () { [].forEach.call(sec.querySelectorAll('[data-rmk]'), function (c) { c.checked = all.checked; }); };
    function marcados() { return [].map.call(sec.querySelectorAll('[data-rmk]:checked'), function (c) { return c.getAttribute('data-rmk'); }); }
    var cs = q('[data-rm="confsel"]'); if (cs) cs.onclick = function () { var k = marcados(); if (!k.length) return toast(d, 'Marque as linhas primeiro', 'a'); decidir(d, k, 'c'); };
    var rs = q('[data-rm="rejsel"]'); if (rs) rs.onclick = function () { var k = marcados(); if (!k.length) return toast(d, 'Marque as linhas primeiro', 'a'); decidir(d, k, 'r'); };
    var bu = q('[data-rm="busca"]'); if (bu) bu.oninput = function () { var v = bu.value, pos = bu.selectionStart; d.__saciRemBusca = v; clearTimeout(d.__saciRemT); d.__saciRemT = setTimeout(function () { render(d); var n = sec.querySelector('[data-rm="busca"]'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { } } }, 250); };
    var sl = q('[data-rm="loja"]'); if (sl) sl.onchange = function () { d.__saciRemLoja = sl.value; render(d); };
    var td = q('[data-rm="tudo"]'); if (td) td.onclick = function (e) { e.preventDefault(); d.__saciRemTudo = true; render(d); };
    if (w.RHAp && w.RHAp.ligar) { var box = sec.querySelector('.rap-box'); if (box) try { w.RHAp.ligar(box, AP); } catch (e) { } }
  }

  /* ---------- relatórios ---------- */
  function linhasRelatorio(d) {
    var R = d.__saciRemR, B = d.__saciRemBaseInfo || {};
    var par = function (p) { return [ST[p.status], p.marca || '', p.descr || '(sem cadastro na base)', p.cod, p.lojaD ? 'Loja ' + p.lojaD : 'Base D1', p.lojaE ? 'Loja ' + p.lojaE : 'Base D1', p.custo ? fMoney(p.custo) : '—', '☐']; };
    return [
      { t: '1. Pares da MESMA LOJA mandados separados (a loja tinha o par)', h: ['Situação', 'Marca', 'Produto', 'Código', 'Direito veio de', 'Esquerdo veio de', 'Custo do par', 'Conferido'], r: R.mesma.slice().sort(porMarca).map(par) },
      { t: '2. Casados na própria loja na separação manual (enviados sem conferência)', h: ['Loja', 'Marca', 'Produto', 'Código', 'Observação', 'Avulso na base D1?', 'Custo do par'], r: R.manual.slice().sort(porMarca).map(function (m) { return ['Loja ' + m.loja, m.marca || '', m.descr || '(sem cadastro na base)', m.cod, m.obs || '', m.avulsoNaBase || 'Não', m.custo ? fMoney(m.custo) : '—']; }) },
      { t: '3. Pares casados entre lojas', h: ['Situação', 'Marca', 'Produto', 'Código', 'Direito veio de', 'Esquerdo veio de', 'Custo do par', 'Conferido'], r: R.entre.slice().sort(porMarca).map(par) },
      { t: '4. Pés que acharam o par na base D1 (' + ((B.periodos || []).join(', ') || 'D1.xlsx') + ')', h: ['Situação', 'Marca', 'Produto', 'Código', 'Direito veio de', 'Esquerdo veio de', 'Custo do par', 'Conferido'], r: R.base.slice().sort(porMarca).map(par) },
      { t: '5. Ranking de lojas', h: ['Loja', 'Regional', 'Pés D', 'Pés E', 'Pares mandados separados', 'Casados na loja (manual)', 'Total de falhas', 'Custo parado', 'Sem par'], r: R.lojas.map(function (l) { return [(/^\d+$/.test(l.loja) ? 'Loja ' : '') + l.loja, regional(d, l.loja) || '—', fInt(l.pesD), fInt(l.pesE), fInt(l.mesma), fInt(l.manual), fInt(l.falhas), fMoney(l.falhasC), fInt(l.semPar)]; }) },
      { t: '6. Pés das remessas aguardando par', h: ['Loja', 'Lado', 'Marca', 'Produto', 'Código', 'Custo'], r: R.semPar.slice().sort(porMarca).map(function (s) { return ['Loja ' + (s.loja || '—'), s.lado, s.marca || '', s.descr || '(sem cadastro na base)', s.cod, s.custo ? fMoney(s.custo) : '—']; }) }
    ];
  }
  function resumoTxt(d) {
    var R = d.__saciRemR;
    return fInt(R.pesD) + ' pés direitos e ' + fInt(R.pesE) + ' esquerdos em ' + fInt(R.lotes.filter(function (l) { return l.tipo !== 'CML'; }).length) + ' remessa(s) · ' +
      fInt(R.mesma.length) + ' pares da mesma loja mandados separados (' + fMoney0(R.custoMesma) + ') · ' + fInt(R.manual.length) + ' casados na loja na separação manual · ' +
      fInt(R.entre.length) + ' entre lojas · ' + fInt(R.base.length) + ' com a base D1 · ' + fInt(R.semPar.length) + ' pés aguardando par · taxa ' + fPct(R.taxa);
  }
  function imprimir(d) {
    var w = d.defaultView, R = d.__saciRemR, AP = apontamentos(d);
    var win = w.open('', '_blank');
    if (!win) return toast(d, '⚠ Pop-up bloqueado — permita pop-ups para imprimir', 'a');
    var e = esc, logo = w.LOGO_B64 || '';
    var apH = (w.RHAp && w.RHAp.relatorio) ? w.RHAp.relatorio(AP, { nomes: 15 }) :
      '<table><thead><tr><th>Gravidade</th><th>Achado</th><th>Qtde</th><th>Impacto</th><th>Por que / recomendação</th></tr></thead><tbody>' + AP.map(function (a) { return '<tr><td>' + e(a.g) + '</td><td><b>' + e(a.t) + '</b></td><td>' + fInt(a.n) + ' ' + e(a.u) + '</td><td>' + (a.R ? fMoney0(a.R) : '—') + '</td><td>' + e(a.d) + '<br>→ ' + e(a.rec) + '</td></tr>'; }).join('') + '</tbody></table>';
    var secs = linhasRelatorio(d).map(function (s) {
      return '<h2>' + e(s.t) + ' <small>(' + fInt(s.r.length) + ')</small></h2>' + (s.r.length ? '<table><thead><tr>' + s.h.map(function (h) { return '<th>' + e(h) + '</th>'; }).join('') + '</tr></thead><tbody>' + s.r.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + e(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>' : '<p class="v">Nada nesta seção.</p>');
    }).join('');
    win.document.write('<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Remessas das Lojas — Casamento de Saci</title><style>' +
      '*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;padding:24px;color:#000;background:#fff;font-size:12px}' +
      '.bar{display:flex;justify-content:flex-end;margin-bottom:10px}.bar button{border:1px solid #ccc;background:#f4f4f4;padding:9px 16px;border-radius:8px;font-weight:700;cursor:pointer}' +
      '.hd{display:flex;align-items:center;gap:14px;margin-bottom:10px}.hd img{height:48px}h1{font-size:19px;margin:0 0 4px}.sub{color:#444;font-size:11.5px}' +
      '.res{border:1px solid #999;border-radius:8px;padding:9px 12px;margin:10px 0 16px;background:#f7f7f7;line-height:1.5}' +
      'h2{font-size:14px;margin:20px 0 6px;page-break-after:avoid}h2 small{color:#555;font-weight:400}table{width:100%;border-collapse:collapse;margin-bottom:6px}' +
      'th,td{border:1px solid #999;padding:5px 7px;text-align:left;vertical-align:top}th{background:#eee}tr:nth-child(even) td{background:#fafafa}.v{color:#666}' +
      '@media print{.bar{display:none}body{padding:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}' +
      '</style></head><body><div class="bar"><button onclick="window.print()">🖨 Imprimir / Salvar PDF</button></div>' +
      '<div class="hd">' + (logo ? '<img src="' + logo + '" alt="Esposende">' : '') + '<div><h1>Casamento de Saci — Remessas das Lojas</h1><div class="sub">Direito × Esquerdo × Base D1 · Gerado em ' + e(new Date().toLocaleString('pt-BR')) + '</div></div></div>' +
      '<div class="res">' + e(resumoTxt(d)) + '</div>' +
      '<h2>⚑ Apontamentos de auditoria</h2>' + apH + secs +
      '<p class="v" style="margin-top:16px">Casamento pelo código de barras; cada pé casa uma vez (1º mesma loja, 2º entre lojas, 3º base D1). Achado é indício para apurar, não conclusão. Listas ordenadas por marca.</p></body></html>');
    win.document.close(); win.focus();
  }
  function pdf(d) {
    var w = d.defaultView;
    if (!w.jspdf || !w.jspdf.jsPDF) return toast(d, '⚠ PDF ainda carregando — tente de novo em 2 segundos ou use 🖨 Relatório → Salvar PDF', 'a');
    var doc = new w.jspdf.jsPDF({ orientation: 'landscape', unit: 'pt' });
    if (typeof doc.autoTable !== 'function') return toast(d, '⚠ Gerador de tabelas do PDF não carregou — use 🖨 Relatório → Salvar PDF', 'a');
    try { if (w.LOGO_B64) doc.addImage(w.LOGO_B64, 'JPEG', 40, 22, 42, 42); } catch (e) { }
    doc.setFontSize(15); doc.text('Casamento de Saci — Remessas das Lojas', 94, 40);
    doc.setFontSize(8.5); doc.setTextColor(80); doc.text(doc.splitTextToSize(resumoTxt(d) + ' · Gerado em ' + new Date().toLocaleString('pt-BR'), 700), 94, 54); doc.setTextColor(0);
    var AP = apontamentos(d), y = 92;
    doc.setFontSize(11); doc.text('Apontamentos de auditoria', 40, y);
    doc.autoTable({ startY: y + 6, head: [['Gravidade', 'Achado', 'Qtde', 'Impacto', 'Por que / recomendação']], body: AP.map(function (a) { return [{ alta: 'Alta', media: 'Média', atencao: 'Atenção' }[a.g], a.t, fInt(a.n) + ' ' + a.u, a.R ? fMoney0(a.R) : '—', a.d + '\n→ ' + a.rec]; }), styles: { fontSize: 7.5 }, headStyles: { fillColor: [30, 30, 40] }, columnStyles: { 4: { cellWidth: 330 } } });
    linhasRelatorio(d).forEach(function (s) {
      y = doc.lastAutoTable.finalY + 22; if (y > 520) { doc.addPage(); y = 40; }
      doc.setFontSize(11); doc.text(s.t + ' (' + s.r.length + ')', 40, y);
      doc.autoTable({ startY: y + 6, head: [s.h], body: s.r.length ? s.r : [[{ content: 'Nada nesta seção', colSpan: s.h.length }]], styles: { fontSize: 7 }, headStyles: { fillColor: [30, 30, 40] } });
    });
    doc.save('Saci_Remessas_das_Lojas_' + new Date().toISOString().slice(0, 10) + '.pdf');
    toast(d, '📄 PDF baixado', 'g');
  }
  function excel(d) {
    var w = d.defaultView, X = w.XLSX, R = d.__saciRemR;
    if (!X) return;
    var AP = apontamentos(d);
    var wb = X.utils.book_new();
    var ap = (w.RHAp && w.RHAp.excel) ? w.RHAp.excel(AP) : AP.map(function (a) { return { Gravidade: a.g, Achado: a.t, Quantidade: a.n, Unidade: a.u, 'Impacto (R$)': Math.round(a.R || 0), 'Por que': a.d, Recomendação: a.rec, 'Quem compõe': (a.nomes || []).slice(0, 200).join(' | ') }; });
    X.utils.book_append_sheet(wb, X.utils.json_to_sheet(ap.length ? ap : [{ Achado: 'Nenhum apontamento' }]), 'Apontamentos');
    function pares(lista) { return lista.slice().sort(porMarca).map(function (p) { return { Situação: ST[p.status], Tipo: CAT[p.cat], Marca: p.marca, Produto: p.descr, Código: p.cod, 'Loja do Direito': p.lojaD || 'Base D1', 'Remessa do Direito': p.remD, 'Loja do Esquerdo': p.lojaE || 'Base D1', 'Remessa do Esquerdo': p.remE, 'Custo do par': Math.round(p.custo * 100) / 100, 'Conferido em': p.decisao ? quando(p.decisao.em) : '', 'Conferido por': p.decisao ? p.decisao.por || '' : '' }; }); }
    function aba(nome, linhas) { X.utils.book_append_sheet(wb, X.utils.json_to_sheet(linhas.length ? linhas : [{ '': 'Nada nesta lista' }]), nome); }
    aba('Mesma loja', pares(R.mesma));
    aba('Casados na loja (manual)', R.manual.slice().sort(porMarca).map(function (m) { return { Loja: m.loja, Marca: m.marca, Produto: m.descr, Código: m.cod, Observação: m.obs, 'Avulso na base D1': m.avulsoNaBase || 'Não', 'Custo do par': Math.round(m.custo * 100) / 100, Planilha: m.arquivo }; }));
    aba('Entre lojas', pares(R.entre));
    aba('Com base D1', pares(R.base));
    aba('Ranking lojas', R.lojas.map(function (l) { return { Loja: l.loja, Regional: regional(d, l.loja), 'Pés D enviados': l.pesD, 'Pés E enviados': l.pesE, 'Pares mandados separados': l.mesma, 'Casados na loja (manual)': l.manual, 'Total de falhas': l.falhas, 'Custo parado': Math.round(l.falhasC * 100) / 100, 'Casou entre lojas': l.entre, 'Casou com base D1': l.base, 'Sem par': l.semPar }; }));
    aba('Aguardando par', R.semPar.slice().sort(porMarca).map(function (s) { return { Loja: s.loja, Lado: s.lado, Marca: s.marca, Produto: s.descr, Código: s.cod, Custo: Math.round(s.custo * 100) / 100, Remessa: s.arquivo }; }));
    aba('Remessas', R.lotes.map(function (l) { return { Tipo: l.tipo === 'D' ? 'Pés Direitos' : l.tipo === 'E' ? 'Pés Esquerdos' : 'Casados na Mesma Loja', Arquivo: l.arquivo, Linhas: l.n, 'Carregado em': quando(l.em), Por: l.por }; }));
    X.writeFile(wb, 'Saci_Remessas_das_Lojas_' + new Date().toISOString().slice(0, 10) + '.xlsx');
  }

  /* ---------- instalação no módulo ---------- */
  function ehSaci(d) { return d.readyState !== 'loading' && d.getElementById('gTotalSaci') && d.getElementById('finpUnified') && d.defaultView && d.defaultView.XLSX; }
  function carregarRHAp(d) {
    var w = d.defaultView;
    if (w.RHAp || d.__saciRemRHAp) return;
    d.__saciRemRHAp = 1;
    try { var s = d.createElement('script'); s.src = new URL('rh-apontamentos.js?v=20261214-1', BASE_URL).href; s.onload = function () { render(d); }; d.head.appendChild(s); } catch (e) { }
  }
  function instalar(d) {
    if (d.__saciRem || !ehSaci(d)) return;
    d.__saciRem = 1;
    var w = d.defaultView;
    var st = d.createElement('style'); st.setAttribute('data-saci-remessas', '1'); st.textContent = CSS; d.head.appendChild(st);
    var sec = d.createElement('div'); sec.className = 'section'; sec.id = 'saciRemSec';
    var ancora = d.getElementById('saciRedeSec');
    if (ancora) ancora.parentNode.insertBefore(sec, ancora.nextSibling);
    else { var hero = d.getElementById('gTotalSaci').closest('.section') || d.getElementById('gTotalSaci').parentNode; hero.parentNode.insertBefore(sec, hero); }
    carregarRHAp(d);
    // upload normal do módulo: planilhas de remessa (CÓDIGO + LOJA) ficam aqui; o resto segue para o módulo
    if (typeof w.handleFilesUnified === 'function' && !w.handleFilesUnified.__rem) {
      var origUp = w.handleFilesUnified;
      w.handleFilesUnified = function (fl) {
        var self = this, arr = Array.prototype.slice.call(fl || []);
        try { var inp = d.getElementById('finpUnified'); if (inp) inp.value = ''; } catch (e) { }
        receber(d, arr).then(function (resto) { if (resto.length) origUp.call(self, resto); });
      };
      w.handleFilesUnified.__rem = 1;
    }
    // base D1 mudou (upload/remoção/sincronização) → refaz o cruzamento
    ['recomputeD1', 'loadD1State'].forEach(function (nome) {
      if (typeof w[nome] !== 'function' || w[nome].__rem) return;
      var f = w[nome];
      w[nome] = function () { var r = f.apply(this, arguments); try { if (d.__saciRemE) recalcular(d); } catch (e) { } return r; };
      w[nome].__rem = 1;
    });
    d.__saciRemE = lerLocal(w) || vazio();
    recalcular(d);
    puxarNuvem(d).then(function (N) {
      if (!N) return;
      d.__saciRemE = SR.mesclar(N, d.__saciRemE);
      gravarLocal(w, d.__saciRemE); recalcular(d);
    });
  }
  function docs(w, a, p) { if (p > 4) return a; try { if (w.document) a.push(w.document); } catch (e) { return a; } for (var i = 0; i < w.frames.length; i++) try { docs(w.frames[i], a, p + 1); } catch (e) { } return a; }
  function varrer() {
    docs(window, [], 0).forEach(function (d) {
      try {
        instalar(d);
        if (d.__saciRem && d.__saciRemE) { var sig = d.__saciRemBaseSig; baseD1(d); if (sig !== d.__saciRemBaseSig) recalcular(d); }
      } catch (e) { console.warn('[Portal] Saci Remessas:', e); }
    });
  }
  varrer(); setInterval(varrer, 1500);
})();
