// Auditoria de Despesas — requisições de material do almoxarifado × OS
// Lê a planilha "Requisição Material" (.xlsx exportada do sistema do almoxarifado), guarda em aud_req_material
// e confere, requisição por requisição, se o material combina com o tipo de serviço da OS.
// O nº da OS vem do campo Obs da requisição; sem ele, procura a OS compatível aberta na mesma loja.
'use strict';

let REQ = null;            // linhas de aud_req_material (null = ainda não carregou)
let RQF = {v: '', loja: '', q: '', rev: false}; // filtros da aba
const XLSX_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';

const nrm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

// produto -> categoria de material e os tipos de serviço de OS em que ele faz sentido (null = qualquer manutenção)
const CAT_REQ = [
  ['consumo', 'Consumo / limpeza / copa', [], /ACUCAR|ADOCANTE|ALCOOL|ALVEJANTE|COLHER|\bCOPO\b|DESINFETANTE|DESOD|DETERGENTE|GARFO|GUARDANAPO|LIMPADOR|\bMOP\b|PANO (DE )?LIMP|PAPEL HIG|PAPEL TOALHA|PRATO PLAST|PURIFICADOR|SABAO|SABONETE|SACO (LIXO|ALVEJADO)|TOALHA PAPEL|VASSOURA|\bRODO\b|PA PLAST|ESPONJA|BALDE|PULVERIZADOR|\bCAFE\b|DESENTUPIDOR|^CONSUMO\b|AGUA SANITARIA|\bCERA\b|LUSTRA|FILME PVC|COPA\b/],
  ['ilum', 'Iluminação', ['Iluminação', 'Elétrica (tomada, fiação, disjuntor)', 'Fachada e comunicação visual'], /LAMPADA|\bSPOT\b|LUMINARIA|PLAFON|REFLETOR|\bLED\b|BULBO|TUBULAR|REATOR|ARANDELA|FITA LED/],
  ['elet', 'Elétrica', ['Elétrica (tomada, fiação, disjuntor)', 'Iluminação', 'Ar-condicionado / refrigeração', 'Fachada e comunicação visual'], /TOMADA|DISJUNTOR|\bCABO (FLEX|PP|ELETR)|\bFIO\b|INTERRUPTOR|FITA ISOL|CONECTOR|EXTENSAO|\bPLUG\b|ELETRODUTO|QUADRO DE DISTR|BORNE|FUSIVEL|CONTATOR|\bTIMER\b|SENSOR DE PRES/],
  ['brt', 'Expositores e carrinhos', ['Expositores e carrinhos (BRT)', 'Marcenaria / móveis'], /CARRINHO|EXPOSITOR|CANALETAD|GANCHO|PAINEL CANAL|PRATELEIRA|\bARARA\b|\bCESTO\b|\(BRT\)/],
  ['mov', 'Móveis', ['Marcenaria / móveis', 'Expositores e carrinhos (BRT)', 'Cadeiras e equipamentos'], /MOVEL|BALCAO|ARMARIO|\bPDV\b|\bMDF\b|MADEIRA|COMPENSADO|GAVETEIRO|ESTANTE|CHECK.?OUT/],
  ['cad', 'Cadeiras e equipamentos', ['Cadeiras e equipamentos', 'Marcenaria / móveis'], /CADEIRA|LONGARINA|BANQUETA|\bBANCO\b|\bMESA\b|BEBEDOURO|MICRO.?ONDAS|GELADEIRA|FRIGOBAR|VENTILADOR|\bESCADA\b/],
  ['civil', 'Civil / piso', ['Piso / revestimento', 'Civil (parede, teto, escada, gesso)', 'Infiltração / telhado', 'Hidráulica / louças'], /\bARG\b|ARGAMASSA|REJUNTE|CERAMICA|\bPISO\b|PORCELANATO|CIMENTO|GESSO|\bAREIA\b|TIJOLO|DRYWALL|PLACA CIMENT|IMPERMEAB|\bMANTA\b|TELHA|CALHA|SILICONE|ESPACADOR|RODAPE/],
  ['pint', 'Pintura', ['Pintura', 'Civil (parede, teto, escada, gesso)', 'Fachada e comunicação visual', 'Serralheria / porta de aço'], /TINTA|SELADOR|\bROLO\b|PINCEL|\bLIXA\b|MASSA (CORRIDA|ACRIL)|THINNER|SOLVENTE|ESMALTE|VERNIZ|FUNDO PREP|\bSPRAY\b/],
  ['hidr', 'Hidráulica', ['Hidráulica / louças', 'Civil (parede, teto, escada, gesso)', 'Infiltração / telhado'], /TORNEIRA|SIFAO|VALVULA|\bCANO\b|TUBO PVC|\bPVC\b|REGISTRO|VASO SANIT|DESCARGA|ENGATE|\bBOIA\b|CAIXA (D AGUA|DAGUA|ACOPLADA)|JOELHO|VEDA ROSCA|ASSENTO SANIT|\bCUBA\b|MICTORIO|REPARO/],
  ['ar', 'Ar-condicionado', ['Ar-condicionado / refrigeração', 'Elétrica (tomada, fiação, disjuntor)'], /\bGAS\b|R.?410|R.?22\b|FILTRO (DE )?AR|CAPACITOR|\bSPLIT\b|CORTINA DE AR|COMPRESSOR|SERPENTINA|\bDRENO\b/],
  ['porta', 'Portas e fechaduras', ['Portas, vitrines e fechaduras', 'Serralheria / porta de aço', 'Marcenaria / móveis'], /FECHADURA|DOBRADICA|CADEADO|PUXADOR|\bMOLA\b|ROLDANA|LUBRIFICANTE|WD.?40|GRAXA|\bVIDRO\b|ESPELHO|TRINCO|FERROLHO|MACANETA|ESTEIRA/],
  ['serr', 'Serralharia', ['Serralheria / porta de aço', 'Portas, vitrines e fechaduras', 'Fachada e comunicação visual'], /SOLDA|ELETRODO|METALON|CANTONEIRA|\bFERRO\b|\bACO\b|CHAPA|BARRA ROSC/],
  ['fach', 'Comunicação visual', ['Fachada e comunicação visual', 'Iluminação'], /\bACM\b|ADESIVO|LETREIRO|\bLONA\b|BANNER|SINALIZ|ACRILICO/],
  ['fix', 'Fixação / ferramentas', null, /PARAFUSO|BUCHA|PREGO|REBITE|ABRACADEIRA|FITA (DUPLA|CREPE|ADESIVA)|\bCOLA\b|BROCA|\bDISCO\b|\bSERRA\b|ALICATE|CHAVE DE FENDA|\bTRENA\b|ESTILETE|LAMINA|\bEPI\b|\bLUVA\b|OCULOS|MASCARA/]
];
function catReq(produto) {
  const p = nrm(produto);
  const c = CAT_REQ.find(c => c[3].test(p));
  return c ? {k: c[0], nome: c[1], serv: c[2]} : {k: 'outros', nome: 'Outros', serv: null};
}
const servOK = (cat, servico) => !cat.serv || /Outros/i.test(servico || '') || cat.serv.includes(servico);

// ---------- leitura da planilha ----------
function carregarXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((ok, erro) => { const s = document.createElement('script'); s.src = XLSX_CDN; s.onload = () => ok(window.XLSX); s.onerror = () => erro(new Error('não foi possível carregar o leitor de Excel')); document.head.appendChild(s); });
}
const ehPlanilhaReq = f => /\.(xlsx|xls|csv)$/i.test(f.name);
async function lerPlanilhaReq(file) {
  const X = await carregarXLSX();
  const wb = X.read(await file.arrayBuffer(), {type: 'array', cellDates: true});
  for (const nome of wb.SheetNames) {
    const linhas = X.utils.sheet_to_json(wb.Sheets[nome], {header: 1, raw: true, defval: null});
    const hi = linhas.findIndex(l => l && l.some(c => nrm(c) === 'PRODUTO') && l.some(c => /^CODIGO$/.test(nrm(c))));
    if (hi < 0) continue;
    const H = linhas[hi].map(nrm), col = (...n) => H.findIndex(h => n.includes(h));
    const C = {cod: col('CODIGO'), data: col('DATA'), loja: col('EMPRESA SOLICITANTE'), sol: col('EMPRESA SOLICITADA'), quem: col('SOLICITANTE'), st: col('STATUS'), setor: col('SETOR'),
      cprod: col('CODIGO PRODUTO'), prod: col('PRODUTO'), ref: col('REFERENCIA'), q: col('QTDE'), qa: col('QTDE ATENDIDA'), cu: col('CUSTO ATENDIDO', 'CUSTO SOLICITADO'), cb: col('CUSTO BASE', 'CUSTO AQUISICAO'),
      obs: col('OBS'), obsa: col('OBS ATENDIDA')};
    if (C.cod < 0 || C.prod < 0) continue;
    const num = v => { if (v == null || v === '') return null; if (typeof v === 'number') return v; const s = String(v).trim().replace(/\./g, '').replace(',', '.'); const n = Number(s); return isFinite(n) ? n : null; };
    const txt = v => { const s = v == null ? '' : String(v).trim(); return s || null; };
    const dt = v => { if (!v) return null; if (v instanceof Date) return v.toISOString(); const m = /(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/.exec(String(v)); return m ? new Date(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).toISOString() : null; };
    const seq = {}, out = [];
    for (const l of linhas.slice(hi + 1)) {
      const cod = num(l[C.cod]); if (!cod || !txt(l[C.prod])) continue; // pula a linha "Total" e as vazias
      seq[cod] = (seq[cod] || 0) + 1;
      out.push({chave: cod + '-' + seq[cod], codigo: cod, seq: seq[cod], data: dt(l[C.data]), loja_solicitante: txt(l[C.loja]), empresa_solicitada: txt(l[C.sol]), solicitante: txt(l[C.quem]),
        status: txt(l[C.st]), setor: txt(l[C.setor]), cod_produto: num(l[C.cprod]), produto: txt(l[C.prod]), referencia: txt(l[C.ref]), qtde: num(l[C.q]), qtde_atendida: num(l[C.qa]),
        custo_unit: num(l[C.cb]), custo_atendido: num(l[C.cu]), obs: txt(l[C.obs]), obs_atendida: txt(l[C.obsa]), arquivo: file.name, importado_em: new Date().toISOString()});
    }
    if (out.length) return out;
  }
  throw new Error('planilha sem as colunas da requisição de material (Código, Produto, Qtde…)');
}
async function importarReq(file) {
  const L = await lerPlanilhaReq(file);
  for (let i = 0; i < L.length; i += 500) {
    const {error} = await sb.from('aud_req_material').upsert(L.slice(i, i + 500), {onConflict: 'chave'}); // a revisão do auditor não está no lote: fica como estava
    if (error) throw new Error(error.message);
  }
  await carregarReq(true);
  return {itens: L.length, req: new Set(L.map(r => r.codigo)).size};
}
async function importarReqArquivos(files) {
  files = [...(files || [])].filter(Boolean); const inp = $('fReq'); if (inp) inp.value = ''; if (!files.length) return;
  for (const f of files) { try { const r = await importarReq(f); toast(`${f.name}: ${r.req} requisição(ões), ${r.itens} item(ns) carregados`); } catch (e) { toast(`${f.name}: ${e.message || e}`, 7000); } }
  renderReq(); if (!$('tPainel').classList.contains('hidden')) renderPainel();
}
async function carregarReq(forcar) {
  if (REQ && !forcar) return REQ;
  const {data, error} = await sb.from('aud_req_material').select('*').order('data', {ascending: false}).limit(10000);
  REQ = error ? [] : (data || []); REQ.erro = error ? error.message : null;
  return REQ;
}

// ---------- cruzamento ----------
const dataOS = s => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(String(s || '')); return m ? new Date(+m[3], m[2] - 1, +m[1]) : null; };
const dataBR = s => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(String(s || '')); return m ? new Date(+m[3], m[2] - 1, +m[1]) : null; };
const osDoTexto = t => [...String(t || '').matchAll(/\b(20\d{7})\b|\bO\.?S\.?\s*(?:N[º°o.]?\s*)?[:#-]?\s*(\d{3,9})\b/gi)].map(m => m[1] || m[2]);
const ehCD = n => !n || n === 1;
function requisicoes() {
  const G = new Map();
  for (const r of (REQ || [])) {
    const g = G.get(r.codigo) || {codigo: r.codigo, data: r.data, loja: r.loja_solicitante, n: numLojaTxt(r.loja_solicitante), solicitada: r.empresa_solicitada, quem: r.solicitante, status: r.status, setor: r.setor, itens: [], valor: 0, rev: null, obs: []};
    g.itens.push({...r, cat: catReq(r.produto)}); g.valor += Number(r.custo_atendido) || 0;
    if (r.revisao && (!g.rev || String(r.revisao.em || '') > String(g.rev.em || ''))) g.rev = r.revisao;
    [r.obs, r.obs_atendida].forEach(o => o && o.trim() && !g.obs.includes(o.trim()) && g.obs.push(o.trim()));
    G.set(r.codigo, g);
  }
  const L = (OSD && OSD.payload && OSD.payload.os) || [], porOS = new Map([...((OSD && OSD.payload && OSD.payload.fechadas) || []), ...L].map(o => [String(o.os), o]));
  const lista = [...G.values()];
  // mesmo produto pedido de novo para a mesma loja em menos de 30 dias
  const ult = {};
  lista.slice().sort((a, b) => String(a.data).localeCompare(String(b.data))).forEach(g => g.itens.forEach(i => {
    if (i.cat.k === 'consumo' || ehCD(g.n) || !i.cod_produto) return;
    const k = g.n + '|' + i.cod_produto, p = ult[k];
    if (p && p.codigo !== g.codigo && (new Date(g.data) - new Date(p.data)) / 864e5 <= 30) (g.repetidas ||= []).push({item: i.produto.trim(), antes: p.codigo, em: p.data});
    ult[k] = g;
  }));
  for (const g of lista) avaliarReq(g, L, porOS);
  return lista.sort((a, b) => String(b.data).localeCompare(String(a.data)));
}
function avaliarReq(g, L, porOS) {
  const manut = g.itens.filter(i => i.cat.k !== 'consumo');
  g.cats = [...new Set(g.itens.map(i => i.cat.nome))];
  g.osInf = [...new Set([...g.obs.flatMap(osDoTexto), ...((g.rev && g.rev.os) ? [String(g.rev.os)] : [])])];
  g.ap = [];
  const ap = (k, gr, t, txt) => g.ap.push({k, g: gr, t, txt});
  if (!manut.length) { g.v = 'consumo'; g.vt = 'Consumo / limpeza'; return; }
  const dReq = g.data ? new Date(g.data) : null;
  if (g.osInf.length) {
    g.os = g.osInf.map(n => ({n, o: porOS.get(String(n).replace(/\D/g, ''))}));
    const fora = g.os.filter(x => !x.o), dentro = g.os.filter(x => x.o);
    if (dentro.length) {
      const outra = dentro.filter(x => !ehCD(g.n) && numLojaTxt(x.o.loja) && numLojaTxt(x.o.loja) !== g.n);
      const ruins = manut.filter(i => !dentro.some(x => servOK(i.cat, x.o.servico)));
      if (outra.length) ap('outra_loja', 'alta', 'Requisição com OS de outra loja', `OS ${outra.map(x => x.n + ' é da ' + x.o.loja).join('; ')}; a requisição é da ${g.loja}`);
      if (ruins.length) { g.v = 'incoerente'; g.vt = 'Não bate com a OS'; ap('incoerente', 'alta', 'Material não bate com o tipo da OS', `${ruins.map(i => i.produto.trim()).join(', ')} × OS ${dentro.map(x => x.n + ' (' + x.o.servico + ')').join(', ')}`); }
      else { g.v = 'coerente'; g.vt = 'Bate com a OS'; }
    } else { g.v = 'os_fora'; g.vt = 'OS fora da carteira'; }
    if (fora.length) ap('os_fora', 'atencao', 'OS da requisição fora da carteira', `OS ${fora.map(x => x.n).join(', ')} não está na carteira${OSD ? ' de ' + dBR(OSD.snapshot) : ''} (fechada antes ou aberta depois)`);
  } else if (ehCD(g.n)) {
    g.v = 'cd'; g.vt = 'Manutenção sem loja/OS';
    ap('cd_manut', 'media', 'Material de manutenção requisitado sem loja nem OS', `${manut.map(i => i.produto.trim()).join(', ')} pedido(s) para ${g.loja || 'o CD'} sem nº de OS`);
  } else {
    // sem nº de OS: procura a OS aberta da mesma loja, aberta antes da requisição, com serviço compatível
    const cand = L.filter(o => numLojaTxt(o.loja) === g.n).map(o => {
      const ab = dataOS(o.aberta_em), dias = ab && dReq ? (dReq - ab) / 864e5 : null;
      if (dias != null && (dias < -1 || dias > 240)) return null;
      const comp = manut.filter(i => servOK(i.cat, o.servico) && i.cat.serv);
      if (!comp.length) return null;
      const rec = nrm(o.reclamacao), tkR = tokens(o.reclamacao || '');
      let sc = 1, porque = [];
      manut.forEach(i => {
        const q = Number(i.qtde_atendida || i.qtde) || 0;
        if (q > 0 && new RegExp('\\b0*' + q + '\\b').test(rec)) { sc += 3; porque.push(q + ' na reclamação'); }
        const w = tokens(i.produto || '').filter(t => t.length >= 4 && tkR.some(r => casa(t, r)));
        if (w.length) { sc += Math.min(4, 2 * w.length); porque.push(w.slice(0, 3).join(', ').toLowerCase()); }
      });
      if (dias != null && dias <= 45) sc += 1;
      return {o, sc, dias, porque: [...new Set(porque)]};
    }).filter(Boolean).sort((a, b) => b.sc - a.sc || (a.dias ?? 999) - (b.dias ?? 999));
    g.cand = cand.slice(0, 3);
    if (cand.length) {
      const c = cand[0]; g.conf = c.sc >= 5 ? 'alta' : c.sc >= 3 ? 'média' : 'baixa';
      g.v = 'sem_os_ok'; g.vt = 'Sem nº de OS · há OS compatível';
      ap('sem_os_ok', 'atencao', 'Requisição sem nº da OS (há OS compatível na loja)', `provável OS ${c.o.os} · ${c.o.servico} · aberta ${String(c.o.aberta_em).slice(0, 10)}${c.porque.length ? ' · ' + c.porque.join('; ') : ''} (confiança ${g.conf})`);
    } else {
      const abertas = L.filter(o => numLojaTxt(o.loja) === g.n);
      g.v = 'sem_os'; g.vt = 'Sem OS compatível';
      ap('sem_os', 'media', 'Material de manutenção sem OS compatível na loja', `${manut.map(i => i.produto.trim() + ' (' + i.cat.nome + ')').join(', ')}; ${abertas.length ? 'a loja tem ' + abertas.length + ' OS aberta(s), de outro tipo: ' + [...new Set(abertas.map(o => o.servico))].slice(0, 4).join(', ') : 'nenhuma OS aberta da loja na carteira'}${OSD ? ' de ' + dBR(OSD.snapshot) : ''}`);
    }
  }
  (g.repetidas || []).forEach(x => ap('repetida', 'atencao', 'Mesmo material requisitado de novo para a loja em menos de 30 dias', `${x.item}: já saiu na requisição ${x.antes} (${new Date(x.em).toLocaleDateString('pt-BR')})`));
  // mesmo material também comprado por reembolso para a mesma loja (±30 dias)
  if (!ehCD(g.n) && typeof PAY === 'object') {
    const hits = [];
    for (const [rel, p] of Object.entries(PAY)) for (const d of (p.despesas || [])) {
      if (numLoja(d) !== g.n) continue;
      const dd = dataBR(d.data_doc); if (!dd || !dReq || Math.abs(dd - dReq) / 864e5 > 30) continue;
      const desc = [...((d.leitura && d.leitura.itens) || []).map(i => i.descricao), d.itens || '', d.obs || ''].join(' '), tkD = tokens(desc);
      const it = manut.find(i => { const t = tokens(i.produto || '').filter(x => x.length >= 4); return t.length && t.filter(x => tkD.some(r => casa(x, r))).length >= Math.min(2, t.length); });
      if (it) hits.push({rel, d, it});
    }
    if (hits.length) { g.reemb = hits; ap('reembolso', 'media', 'Material requisitado e também comprado por reembolso', hits.slice(0, 3).map(h => `${h.it.produto.trim()} × despesa #${h.d.id} (${h.d.fornecedor}, ${brl(h.d.valor)}, ${h.d.data_doc}, relatório #${h.rel})`).join('; ')); }
  }
}
const REQ_REC = {
  incoerente: 'Pedir à manutenção a OS certa ou a devolução do material ao almoxarifado.',
  outra_loja: 'Conferir para qual loja o material foi; corrigir a OS ou devolver o material.',
  sem_os: 'Exigir o nº da OS na requisição; sem OS compatível, o material não sai do almoxarifado.',
  cd_manut: 'Informar a loja e o nº da OS de destino; material de manutenção não fica no CD sem OS.',
  sem_os_ok: 'Lançar o nº da OS no campo Obs da requisição (ou vincular aqui).',
  os_fora: 'Importar a carteira de OS mais recente ou conferir o nº digitado.',
  repetida: 'Confirmar se a primeira remessa foi usada; se não, devolver ao estoque.',
  reembolso: 'Glosar um dos dois: o material já tinha saído do almoxarifado para a loja.'
};
function apontamentosReq(comAprovados) {
  if (!REQ || !REQ.length) return [];
  const G = {};
  requisicoes().forEach(g => {
    if (!comAprovados && g.rev && g.rev.s === 'aprovado') return;
    g.ap.forEach(a => {
      const x = G[a.k] ||= {id: 'q:' + a.k, g: a.g, t: a.t, rec: REQ_REC[a.k] || '', n: 0, R: 0, lst: []};
      x.n++; if (!(g.rev && g.rev.s === 'aprovado')) x.R += g.valor; x.lst.push(g.codigo);
    });
  });
  return Object.values(G).map(x => ({id: x.id, g: x.g, t: x.t, n: x.n, u: 'requisição(ões)', R: x.g === 'atencao' ? 0 : Math.round(x.R * 100) / 100, rec: x.rec,
    d: `Requisições do almoxarifado: ${x.lst.slice(0, 8).join(', ')}${x.lst.length > 8 ? '…' : ''}.`, abrir: () => { RQF.v = x.id.slice(2); aba('tReq'); }}));
}

// ---------- revisão do auditor ----------
async function revisarReq(codigo, s, ev) {
  if (ev) ev.stopPropagation();
  let obs = '';
  if (s === 'reprovado') { obs = prompt('Por que reprova? (fica registrado)', ''); if (obs === null) return; }
  const {data: u} = await sb.auth.getUser();
  const g = requisicoes().find(x => x.codigo === codigo), atual = (g && g.rev) || {};
  const rev = s ? {...atual, s, por: (u && u.user && u.user.email) || '', em: new Date().toISOString(), obs} : (atual.os ? {os: atual.os} : null);
  const {error} = await sb.from('aud_req_material').update({revisao: rev}).eq('codigo', codigo);
  if (error) return toast('Não foi possível salvar: ' + error.message, 6000);
  REQ.forEach(r => { if (r.codigo === codigo) r.revisao = rev; });
  toast(s ? `Requisição ${codigo} ${s}` : `Revisão da requisição ${codigo} desfeita`); renderReq();
}
async function vincularOSReq(codigo, ev) {
  if (ev) ev.stopPropagation();
  const inp = $('rqOS_' + codigo), n = String((inp && inp.value) || '').replace(/\D/g, '');
  const g = requisicoes().find(x => x.codigo === codigo), atual = (g && g.rev) || {};
  const rev = n ? {...atual, os: n} : (() => { const r = {...atual}; delete r.os; return Object.keys(r).length ? r : null; })();
  const {error} = await sb.from('aud_req_material').update({revisao: rev}).eq('codigo', codigo);
  if (error) return toast('Não foi possível salvar: ' + error.message, 6000);
  REQ.forEach(r => { if (r.codigo === codigo) r.revisao = rev; });
  toast(n ? `OS ${n} vinculada à requisição ${codigo}` : 'Vínculo removido'); renderReq();
}

// ---------- tela ----------
const VREQ = {coerente: ['Bate com a OS', 'r-baixo'], incoerente: ['Não bate com a OS', 'r-alto'], sem_os_ok: ['Sem nº de OS · há OS compatível', 'r-medio'], sem_os: ['Sem OS compatível', 'r-alto'],
  cd: ['Manutenção sem loja/OS', 'r-medio'], os_fora: ['OS fora da carteira', 'st'], consumo: ['Consumo / limpeza', 'st']};
function renderReq() {
  const el = $('tReq'); if (!el) return;
  if (REQ === null) { el.innerHTML = '<div class="card vazio" style="margin-top:16px">Carregando requisições…</div>'; carregarReq().then(renderReq); return; }
  const topo = `<div class="row" style="justify-content:space-between;margin-top:16px;align-items:center">
    <div class="small mut">Planilha <b>Requisição Material</b> exportada do almoxarifado (.xlsx). O nº da OS vem do campo <b>Obs</b>; sem ele, o sistema procura a OS compatível aberta na mesma loja.${OSD ? ` Carteira de OS de ${dBR(OSD.snapshot)}.` : ' <b>Importe a carteira de OS</b> para cruzar.'}</div>
    <span class="row"><button class="btn b-pri" onclick="$('fReq').click()">Carregar planilha de requisições</button><input id="fReq" type="file" multiple accept=".xlsx,.xls,.csv" class="hidden" onchange="importarReqArquivos(this.files)"></span></div>`;
  if (REQ.erro) { el.innerHTML = topo + `<div class="card vazio" style="margin-top:12px">Não foi possível carregar: ${esc(REQ.erro)}</div>`; return; }
  if (!REQ.length) { el.innerHTML = topo + '<div class="card vazio" style="margin-top:12px">Nenhuma requisição carregada. Use <b>Carregar planilha de requisições</b> ou arraste o .xlsx no quadro acima.</div>'; return; }
  const todas = requisicoes(), aps = RHAp.ordenar(apontamentosReq(RQF.rev));
  const lojas = [...new Set(todas.map(g => g.loja || '—'))].sort();
  const vis = todas.filter(g => (!RQF.v || (VREQ[RQF.v] ? g.v === RQF.v : g.ap.some(a => a.k === RQF.v))) && (!RQF.loja || (g.loja || '—') === RQF.loja)
    && (RQF.rev || !(g.rev && g.rev.s === 'aprovado') || !RQF.v)
    && (!RQF.q || nrm([g.codigo, g.loja, ...g.itens.map(i => i.produto), ...(g.osInf || []), ...((g.cand || []).map(c => c.o.os))].join(' ')).includes(nrm(RQF.q))));
  const manut = todas.filter(g => g.v !== 'consumo'), cont = k => todas.filter(g => g.v === k).length;
  const tot = todas.reduce((s, g) => s + g.valor, 0), totM = manut.reduce((s, g) => s + g.valor, 0);
  const comOS = manut.filter(g => g.osInf.length).length, nAp = todas.filter(g => g.rev && g.rev.s === 'aprovado').length, nRp = todas.filter(g => g.rev && g.rev.s === 'reprovado').length;
  const opts = [['', 'Todos'], ...Object.entries(VREQ).map(([k, v]) => [k, v[0]]), ['reembolso', 'Também comprado por reembolso'], ['repetida', 'Pedido de novo em < 30 dias'], ['outra_loja', 'OS de outra loja']];
  const lin = g => {
    const c = (g.cand || [])[0], vr = VREQ[g.v] || ['—', 'st'];
    const osCel = g.os ? g.os.map(x => x.o ? `<b>OS ${esc(x.n)}</b> <span class="small mut">${esc(x.o.servico)} · ${esc(x.o.loja)}</span>` : `<b>OS ${esc(x.n)}</b> <span class="small mut">fora da carteira</span>`).join('<br>')
      : c ? `<span class="small">provável <b>OS ${esc(c.o.os)}</b> · ${esc(c.o.servico)}<br><span class="mut">“${esc(String(c.o.reclamacao || '').slice(0, 90))}” · aberta ${esc(String(c.o.aberta_em).slice(0, 10))} · confiança ${g.conf}</span></span>` : '<span class="small mut">—</span>';
    const revCel = g.rev && g.rev.s ? `${chipRev(g.rev)}${g.rev.obs ? `<div class="small mut">${esc(g.rev.obs)}</div>` : ''}<button class="btn adp-mini" onclick="revisarReq(${g.codigo},null,event)">desfazer</button>`
      : g.v === 'consumo' || g.v === 'coerente' ? '' : `<button class="btn adp-mini adp-ok" onclick="revisarReq(${g.codigo},'aprovado',event)">✓ Aprovar</button><button class="btn adp-mini adp-no" onclick="revisarReq(${g.codigo},'reprovado',event)">✗ Reprovar</button>`;
    return `<tr class="${g.rev && g.rev.s ? 'adp-r-' + g.rev.s : ''}"><td><b>${g.codigo}</b><div class="small mut">${g.data ? new Date(g.data).toLocaleDateString('pt-BR') : ''}</div></td><td>${esc(g.loja || '—')}<div class="small mut">${esc(g.status || '')}</div></td>
      <td class="small">${g.itens.slice(0, 4).map(i => `${nf(Number(i.qtde_atendida ?? i.qtde) || 0, 0)} × ${esc(i.produto.trim())} <span class="mut">(${esc(i.cat.nome)})</span>`).join('<br>')}${g.itens.length > 4 ? `<br><span class="mut">+${g.itens.length - 4} item(ns)</span>` : ''}</td>
      <td class="n">${brl(g.valor)}</td><td>${osCel}${g.v !== 'consumo' ? `<div class="row" style="margin-top:4px;flex-wrap:nowrap"><input id="rqOS_${g.codigo}" placeholder="nº da OS" value="${esc((g.rev && g.rev.os) || '')}" style="width:110px;padding:3px 6px"><button class="btn adp-mini" onclick="vincularOSReq(${g.codigo},event)">Vincular</button></div>` : ''}</td>
      <td>${chip(vr[0], vr[1])}${g.ap.filter(a => a.k !== g.v && a.k !== 'sem_os_ok').map(a => `<div class="small" style="margin-top:4px;color:${a.g === 'alta' ? '#fca5a5' : a.g === 'media' ? '#fcd34d' : 'var(--mut)'}">${esc(a.t)}: ${esc(a.txt)}</div>`).join('')}${g.v === 'incoerente' || g.v === 'sem_os' || g.v === 'cd' ? `<div class="small mut" style="margin-top:4px">${esc((g.ap.find(a => a.k === g.v || (g.v === 'cd' && a.k === 'cd_manut')) || {}).txt || '')}</div>` : ''}</td>
      <td class="adp-revc">${revCel}</td></tr>`;
  };
  el.innerHTML = topo + `
  <div id="rqAp" style="margin-top:12px">${RHAp.bloco(aps, {aberto: true, lim: 8, titulo: 'Apontamentos — requisições de material × OS', nota: 'cada requisição do almoxarifado comparada com a OS (informada no campo Obs ou a compatível aberta na loja) e com as compras por reembolso; clique num achado para filtrar.'})}</div>
  <div class="grid">
    <div class="card kpi t-azul"><div class="l">Requisições</div><div class="v">${todas.length}</div><div class="n">${REQ.length} itens · ${brl(tot)} atendidos</div></div>
    <div class="card kpi ${comOS < manut.length ? 't-laranja' : 't-verde'}"><div class="l">De manutenção com nº de OS</div><div class="v">${comOS} de ${manut.length}</div><div class="n">${brl(totM)} em material de manutenção</div></div>
    <div class="card kpi ${cont('incoerente') ? 't-vermelho' : 't-verde'} clic" onclick="RQF.v=RQF.v==='incoerente'?'':'incoerente';renderReq()"><div class="l">Não bate com a OS</div><div class="v">${cont('incoerente')}</div><div class="n">${cont('coerente')} batem com a OS informada</div></div>
    <div class="card kpi ${cont('sem_os') + cont('cd') ? 't-laranja' : 't-verde'} clic" onclick="RQF.v=RQF.v==='sem_os'?'':'sem_os';renderReq()"><div class="l">Sem OS compatível</div><div class="v">${cont('sem_os') + cont('cd')}</div><div class="n">${cont('sem_os_ok')} sem nº, mas com OS compatível na loja</div></div>
    <div class="card kpi t-cinza clic" onclick="RQF.v=RQF.v==='consumo'?'':'consumo';renderReq()"><div class="l">Consumo / limpeza</div><div class="v">${cont('consumo')}</div><div class="n">${brl(todas.filter(g => g.v === 'consumo').reduce((s, g) => s + g.valor, 0))} · não é material de OS</div></div>
    <div class="card kpi ${nAp + nRp ? 't-verde' : 't-cinza'} clic" onclick="RQF.rev=!RQF.rev;renderReq()"><div class="l">Revisão do auditor</div><div class="v">${nAp + nRp}</div><div class="n">${nAp} aprovada(s) · ${nRp} reprovada(s) · <b>clique para ${RQF.rev ? 'esconder' : 'ver'} as aprovadas</b></div></div>
  </div>
  <div class="filtros" style="margin-top:14px">
    <div><label for="rqV">Resultado</label><select id="rqV" onchange="RQF.v=this.value;renderReq()">${opts.map(([k, t]) => `<option value="${k}"${RQF.v === k ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
    <div><label for="rqL">Loja</label><select id="rqL" onchange="RQF.loja=this.value;renderReq()"><option value="">Todas</option>${lojas.map(l => `<option${RQF.loja === l ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
    <div><label for="rqQ">Busca</label><input id="rqQ" placeholder="produto, nº da requisição ou da OS" value="${esc(RQF.q)}" onchange="RQF.q=this.value;renderReq()" onkeydown="if(event.key==='Enter'){RQF.q=this.value;renderReq()}"></div>
    ${RQF.v || RQF.loja || RQF.q ? `<button class="btn" onclick="RQF={v:'',loja:'',q:'',rev:RQF.rev};renderReq()">Limpar filtros</button>` : ''}
    <span class="small mut">${vis.length} requisição(ões) · ${brl(vis.reduce((s, g) => s + g.valor, 0))}</span>
  </div>
  ${vis.length ? `<div class="card tw" style="margin-top:8px"><table><thead><tr><th>Req.</th><th>Loja</th><th>Itens</th><th class="n">Valor</th><th>OS</th><th>Resultado</th><th>Revisão</th></tr></thead><tbody>${vis.map(lin).join('')}</tbody></table></div>`
    : '<div class="card vazio" style="margin-top:8px">Nenhuma requisição com esses filtros. <button class="btn" onclick="RQF={v:\'\',loja:\'\',q:\'\',rev:RQF.rev};renderReq()">limpar filtros</button></div>'}`;
  RHAp.ligar($('rqAp'), aps);
}
