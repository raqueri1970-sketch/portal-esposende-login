// Impressão e PDF das divergências, com os comprovantes lado a lado.
// Usa o que o fotos-ia.js já tem: URLS/urlsFotos (fotos do Storage), parceirosDup/DUP_RX (pares de duplicadas),
// apontamentosPainel/despesasPainel, EU (auditor), brl/esc/$ e toast do index.html.
// Dois caminhos a partir do mesmo documento:
//   - Imprimir: monta uma página A4 num iframe oculto e abre o diálogo de impressão do navegador;
//   - Salvar PDF: gera o arquivo com o jsPDF (carregado só quando pedido) e baixa direto.

let IMP_AP = null;      // apontamento aberto no quadro (a) e a lista na ordem da tela (it)
let IMP_OCUPADO = false;

// ---------- documento (modelo único para impressão e PDF) ----------
// {titulo, sub: [linhas], blocos: [{cab, valor, porque, rev, cards: [{titulo, rel, id, d}]}]}
function impAuditor() { return typeof EU === 'string' ? EU : ''; }
function impDocApontamento(a, it, soIdx) {
  const dup = DUP_RX.test(a.id), vistos = new Set(), blocos = [];
  const lista = soIdx == null ? it : [it[soIdx]].filter(Boolean);
  const revDo = new Map(it.map(i => [i.rel + '|' + i.d.id, i.rev || null])); // revisão de cada lado do par
  for (const i of lista) {
    const cards = [{titulo: dup ? 'Esta despesa' : 'Despesa', rel: String(i.rel), id: String(i.d.id), d: i.d}];
    if (dup) parceirosDup(i.rel, i.d).forEach(p => cards.push({titulo: 'Duplicada com', rel: String(p.rel), id: String(p.id), d: p.d}));
    if (dup) cards.forEach(c => { const k = c.rel + '|' + c.id; if (revDo.has(k)) c.rev = revDo.get(k); });
    // na lista de duplicadas o par aparece duas vezes (A→B e B→A): imprime uma vez só
    const chave = cards.map(c => c.rel + '|' + c.id).sort().join(',');
    if (soIdx == null && vistos.has(chave)) continue;
    vistos.add(chave);
    blocos.push({cab: `${i.d.fornecedor || 'Despesa'} · relatório #${i.rel} · despesa #${i.d.id}`, valor: Number(i.d.valor) || 0,
      porque: String(i.txt || ''), rev: i.rev || null, cards});
  }
  const sub = [a.d ? String(a.d) : '', a.rec ? 'Recomendação: ' + a.rec : ''].filter(Boolean);
  if (soIdx != null) sub.unshift('Divergência selecionada');
  return {titulo: a.t, gravidade: a.g, sub, blocos, arquivo: a.t};
}
function impDocVeiculo(p) {
  if (typeof VEIC === 'undefined' || !VEIC) return null;
  const v = p ? VEIC.lista.find(x => x.p === p) : {p: '', it: VEIC.sem.itens, n: VEIC.sem.n, tot: VEIC.sem.v};
  if (!v) return null;
  const tit = p ? 'Veículo ' + fmtPlaca(p) : 'Despesas de veículo sem placa';
  return {titulo: tit, sub: [`${v.n} despesa(s) · ${brl(v.tot)}`], arquivo: tit,
    blocos: v.it.map(i => ({cab: `${i.d.fornecedor || 'Despesa'} · relatório #${i.r.relatorio} · despesa #${i.d.id}`, valor: Number(i.d.valor) || 0,
      porque: i.pl ? 'Placa: ' + (i.pl.fonte || '') + (i.pl.aprox ? ' (lido ' + i.pl.aprox + ')' : '') : '', rev: null,
      cards: [{titulo: 'Despesa', rel: String(i.r.relatorio), id: String(i.d.id), d: i.d}]}))};
}
// Quando o relatório foi apresentado: o PDF do VExpenses só tem a data de cada despesa (a da compra, informada pelo
// técnico) e a Linha do Tempo do relatório (Criado, Enviado, Aprovado, Pago). A data de apresentação é o "Enviado".
const impDia = s => { const m = /^(\d\d)\/(\d\d)\/(\d{4})/.exec(String(s || '')); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; };
const impDH = s => String(s || '').slice(0, 16); // dd/mm/aaaa hh:mm
function impEnvio(rel, d) {
  const lt = ((typeof PAY !== 'undefined' && PAY[rel]) || {}).linha_tempo || [];
  if (!lt.length) return [];
  const de = a => lt.filter(x => x.acao === a), env = de('Enviado'), cri = de('Criado')[0], apr = de('Aprovado').slice(-1)[0], pag = de('Pago').slice(-1)[0];
  const out = [];
  if (env.length) {
    const dc = impDia(d && d.data_doc), de1 = impDia(env[0].data), dias = dc && de1 ? Math.round((de1 - dc) / 864e5) : null;
    out.push(`Enviado (apresentado) em ${impDH(env[0].data)}${env[0].usuario ? ' por ' + env[0].usuario : ''}`
      + (dias != null ? ` · ${dias < 0 ? 'ANTES da data da despesa (' + -dias + ' dia(s))' : dias === 0 ? 'no mesmo dia da despesa' : dias + ' dia(s) após a despesa'}` : '')
      + (env.length > 1 ? ` · reenviado ${env.length - 1}x, último em ${impDH(env[env.length - 1].data)}` : ''));
  } else out.push('Relatório sem registro de envio na Linha do Tempo do VExpenses');
  const extra = [cri ? 'criado em ' + impDH(cri.data) : '', apr ? 'aprovado' + (apr.usuario ? ' por ' + apr.usuario : '') + ' em ' + impDH(apr.data) : '', pag ? 'pago em ' + impDH(pag.data) : ''].filter(Boolean);
  if (extra.length) out.push('Relatório ' + extra.join(' · '));
  return out;
}
function impLinhasCard(c) {
  const d = c.d; if (!d) return [`Despesa não encontrada: o relatório #${c.rel} não está importado aqui.`];
  const L = d.leitura || {};
  return [
    'Data da despesa: ' + (`${d.data_doc || ''} ${d.hora_doc || ''}`.trim() || 'não informada') + (d.conta ? ' · ' + d.conta : ''),
    ...impEnvio(c.rel, d),
    [d.documento ? 'Doc. ' + d.documento : '', d.loja && d.loja !== '—' ? d.loja : ''].filter(Boolean).join(' · '),
    L.total != null ? 'Cupom lido: ' + brl(L.total) + (L.data ? ' · ' + L.data : '') + (L.hora ? ' ' + L.hora : '') + (L.placa ? ' · placa ' + L.placa : '') : '',
    d.obs ? 'Obs.: ' + String(d.obs).slice(0, 220) : '',
    c.rev !== undefined ? 'Revisão: ' + impRevTxt(c.rev) : ''
  ].filter(Boolean);
}
const IMP_MAXFOTOS = 4;
// Logo oficial da Esposende no topo de todo relatório (regra do Portal; mesma arte de LOGO_B64 do almoxarifado)
const IMP_LOGO = new URL('logo-esposende.jpg', location.href).href;
let IMP_LOGO_DATA;
async function impLogo() {
  if (IMP_LOGO_DATA !== undefined) return IMP_LOGO_DATA;
  try {
    const b = await (await fetch(IMP_LOGO)).blob();
    IMP_LOGO_DATA = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ok(null); r.readAsDataURL(b); });
    if (!/^data:image\//.test(IMP_LOGO_DATA || '')) IMP_LOGO_DATA = null;
  } catch (e) { IMP_LOGO_DATA = null; }
  return IMP_LOGO_DATA;
}
const impFotos = c => ((c.d && c.d.fotos_paths) || []).slice(0, IMP_MAXFOTOS);
const impRevTxt = r => r ? `${r.s === 'aprovado' ? 'Aprovado' : 'Reprovado'}${r.por ? ' por ' + r.por : ''}${r.em ? ' em ' + new Date(r.em).toLocaleDateString('pt-BR') : ''}${r.obs ? ' · ' + r.obs : ''}` : 'Pendente de revisão';
const impAgora = () => new Date().toLocaleString('pt-BR', {dateStyle: 'short', timeStyle: 'short'});
const impSlug = s => String(s || 'divergencias').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 50);

// ---------- botões ----------
function botoesImpressao(onPrint, onPdf, extra = '') {
  return `<button class="btn" title="Imprimir com os comprovantes${extra}" onclick="event.stopPropagation();${onPrint}">🖨 Imprimir</button><button class="btn" title="Baixar PDF com os comprovantes${extra}" onclick="event.stopPropagation();${onPdf}">⬇ PDF</button>`;
}
async function imprimirApontamento(modo, idx) {
  if (!IMP_AP) return;
  await impGerar(impDocApontamento(IMP_AP.a, IMP_AP.it, idx == null ? null : Number(idx)), modo);
}
async function imprimirVeiculo(modo, p) {
  const doc = impDocVeiculo(p); if (doc) await impGerar(doc, modo);
}
async function impGerar(doc, modo) {
  if (IMP_OCUPADO) { toast('Aguarde: ainda gerando o documento anterior.'); return; }
  if (!doc || !doc.blocos.length) { toast('Nada para imprimir neste quadro.'); return; }
  IMP_OCUPADO = true;
  try {
    const paths = doc.blocos.flatMap(b => b.cards.flatMap(impFotos));
    if (paths.length) { toast(`Preparando ${paths.length} comprovante(s)…`); try { await urlsFotos(paths); } catch (e) {} }
    if (modo === 'pdf') await impPDF(doc); else await impPrint(doc);
  } catch (e) {
    console.error(e); toast('Não consegui gerar: ' + (e.message || e));
  } finally { IMP_OCUPADO = false; }
}

// ---------- Imprimir (HTML A4 num iframe oculto) ----------
function impHTML(doc) {
  const e = s => esc(s), foto = p => { const u = URLS.get(p); return u ? `<img src="${e(u.url)}" alt="Comprovante">` : '<div class="sf">foto indisponível</div>'; };
  const card = c => `<div class="cd"><div class="ct">${e(c.titulo)} · relatório #${e(c.rel)} · despesa #${e(c.id)}</div>
    ${c.d ? `<div class="cf"><b>${e(c.d.fornecedor || '')}</b> · <b>${brl(c.d.valor)}</b></div>` : ''}
    ${impLinhasCard(c).map(l => `<div class="cl">${e(l)}</div>`).join('')}
    <div class="fs">${c.d ? (impFotos(c).map(foto).join('') || `<div class="sf">${c.d.fotos ? c.d.fotos + ' foto(s) no PDF, não guardadas' : 'sem foto guardada'}</div>`) : ''}</div></div>`;
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${e(doc.titulo)}</title><style>
    @page{size:A4;margin:10mm}*{box-sizing:border-box}body{font:11px/1.35 Arial,Helvetica,sans-serif;color:#111;margin:0}
    .lg{height:12mm;display:block;margin-bottom:5px;border-radius:2px}h1{font-size:17px;margin:0 0 2px}.mt{color:#555;font-size:10px;margin-bottom:6px}.sb{margin:2px 0;color:#333}
    .bl{border:1px solid #bbb;border-radius:6px;padding:8px;margin:10px 0;break-inside:avoid;page-break-inside:avoid}
    .bh{display:flex;justify-content:space-between;gap:8px;background:#f1f1f1;margin:-8px -8px 6px;padding:6px 8px;border-radius:6px 6px 0 0;font-weight:bold}
    .pq{margin-bottom:6px}.rv{font-size:10px;color:#444}.rv.reprovado{color:#b91c1c;font-weight:bold}.rv.aprovado{color:#15803d}
    .pr{display:grid;gap:8px}
    .cd{border:1px solid #ddd;border-radius:5px;padding:6px}.ct{font-size:10px;color:#555;font-weight:bold;text-transform:uppercase}.cf{font-size:12px;margin:2px 0}.cl{font-size:10px;color:#333}
    .fs{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}.fs img{max-width:100%;max-height:120mm;object-fit:contain;border:1px solid #ccc;flex:1 1 45%}.sf{color:#888;font-style:italic;padding:10px;border:1px dashed #ccc;width:100%;text-align:center}
    .as{margin-top:22px;display:flex;gap:30px;break-inside:avoid}.as div{flex:1;border-top:1px solid #333;padding-top:3px;font-size:10px;text-align:center}
  </style></head><body>
    <img class="lg" src="${e(IMP_LOGO)}" alt="Esposende" onerror="this.remove()">
    <h1>${e(doc.titulo)}</h1><div class="mt">Auditoria de Despesas · gerado em ${e(impAgora())}${impAuditor() ? ' por ' + e(impAuditor()) : ''} · ${doc.blocos.length} divergência(s)</div>
    ${doc.sub.map(s => `<div class="sb">${e(s)}</div>`).join('')}
    ${doc.blocos.map((b, n) => `<div class="bl"><div class="bh"><span>${n + 1}. ${e(b.cab)}</span><span>${brl(b.valor)}</span></div>
      ${b.porque ? `<div class="pq"><b>Por quê:</b> ${e(b.porque)}</div>` : ''}
      ${b.cards.some(c => c.rev !== undefined) ? '' : `<div class="rv ${b.rev ? b.rev.s : ''}">Revisão: ${e(impRevTxt(b.rev))}</div>`}
      <div class="pr" style="grid-template-columns:repeat(${Math.min(2, b.cards.length)},1fr)">${b.cards.map(card).join('')}</div></div>`).join('')}
    <div class="as"><div>Auditor</div><div>Responsável pela despesa</div><div>Data</div></div>
  </body></html>`;
}
function impPrint(doc) {
  return new Promise(resolve => {
    const old = $('impFrame'); if (old) old.remove();
    const f = document.createElement('iframe');
    f.id = 'impFrame'; f.setAttribute('aria-hidden', 'true');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(f);
    const w = f.contentWindow, d = w.document;
    d.open(); d.write(impHTML(doc)); d.close();
    const imgs = [...d.images];
    const esperar = Promise.all(imgs.map(i => i.complete ? 1 : new Promise(r => { i.onload = i.onerror = r; })));
    const limite = new Promise(r => setTimeout(r, 20000)); // não trava se alguma foto não responder
    Promise.race([esperar, limite]).then(() => {
      setTimeout(() => {
        try { w.focus(); w.print(); } catch (e) { toast('O navegador bloqueou a impressão.'); }
        setTimeout(() => f.remove(), 60000);
        resolve();
      }, 150);
    });
  });
}

// ---------- Salvar PDF (jsPDF) ----------
let IMP_JSPDF = null;
function impCarregaJsPDF() {
  if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  return IMP_JSPDF ||= new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js';
    s.onload = () => window.jspdf && window.jspdf.jsPDF ? ok(window.jspdf.jsPDF) : erro(new Error('jsPDF não carregou'));
    s.onerror = () => { IMP_JSPDF = null; erro(new Error('sem acesso à biblioteca de PDF (internet?)')); };
    document.head.appendChild(s);
  });
}
// A fonte padrão do PDF só tem o alfabeto latino: troca o que ficaria como lixo
const impT = s => String(s ?? '').replace(/[→⇒]/g, '->').replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...').replace(/[•●]/g, '·')
  .replace(/[✓✔]/g, 'ok').replace(/[✗✕✖]/g, 'x').replace(/\u00a0|\u202f/g, ' ').replace(/[^\x20-\x7e\u00a0-\u00ff]/g, '');
// Foto do Storage → JPEG reduzido (até 1600 px), respeitando a orientação da câmera
async function impImagem(path) {
  const u = URLS.get(path); if (!u) return null;
  try {
    const r = await fetch(u.url); if (!r.ok) return null;
    const b = await r.blob();
    let src, w, h;
    try { src = await createImageBitmap(b, {imageOrientation: 'from-image'}); w = src.width; h = src.height; }
    catch (e) { src = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(b); }); w = src.naturalWidth; h = src.naturalHeight; }
    const k = Math.min(1, 1600 / Math.max(w, h)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(src, 0, 0, cv.width, cv.height);
    if (src.close) src.close();
    return {data: cv.toDataURL('image/jpeg', 0.85), w: cv.width, h: cv.height};
  } catch (e) { return null; }
}
async function impPDF(doc) {
  const JsPDF = await impCarregaJsPDF();
  // baixa e reduz as fotos antes de montar (6 de cada vez)
  const paths = [...new Set(doc.blocos.flatMap(b => b.cards.flatMap(impFotos)))], IMG = new Map();
  let feitas = 0;
  for (let i = 0; i < paths.length; i += 6) {
    await Promise.all(paths.slice(i, i + 6).map(async p => { IMG.set(p, await impImagem(p)); feitas++; }));
    if (paths.length > 6) toast(`Montando o PDF: ${feitas}/${paths.length} comprovante(s)…`);
  }
  const pdf = new JsPDF({unit: 'mm', format: 'a4', compress: true});
  const PW = 210, PH = 297, M = 12, W = PW - 2 * M, BOT = PH - 14, GAP = 5;
  let y = M;
  const fonte = (tam, estilo = 'normal', cor = 20) => { pdf.setFont('helvetica', estilo); pdf.setFontSize(tam); pdf.setTextColor(cor); };
  const quebra = (txt, larg) => pdf.splitTextToSize(impT(txt), larg);
  const alt = tam => tam * 0.3528 * 1.25; // altura da linha em mm
  const novaPag = () => { pdf.addPage(); y = M; };
  const cabe = h => { if (y + h > BOT) { novaPag(); return false; } return true; };
  const texto = (txt, x, larg, tam, estilo, cor) => { fonte(tam, estilo, cor); const ls = quebra(txt, larg); ls.forEach(l => { cabe(alt(tam)); pdf.text(l, x, y + alt(tam) * 0.8); y += alt(tam); }); };

  // cabeçalho: logo oficial e título
  const logo = await impLogo();
  if (logo) { try { pdf.addImage(logo, 'JPEG', M, y, 44, 12); y += 15; } catch (e) {} }
  texto(doc.titulo, M, W, 15, 'bold', 10);
  texto(`Auditoria de Despesas · gerado em ${impAgora()}${impAuditor() ? ' por ' + impAuditor() : ''} · ${doc.blocos.length} divergência(s)`, M, W, 8.5, 'normal', 90);
  y += 1;
  doc.sub.forEach(s => texto(s, M, W, 9, 'normal', 40));
  y += 3;

  // altura das linhas de texto de um cartão
  const linhasCard = (c, larg) => {
    const out = [{t: impT(`${c.titulo} · relatório #${c.rel} · despesa #${c.id}`).toUpperCase(), tam: 7.5, st: 'bold', cor: 90}];
    if (c.d) out.push({t: `${c.d.fornecedor || ''} · ${brl(c.d.valor)}`, tam: 10, st: 'bold', cor: 10});
    impLinhasCard(c).forEach(l => out.push({t: l, tam: 8, st: 'normal', cor: 50}));
    return out.flatMap(o => { fonte(o.tam, o.st); return quebra(o.t, larg).map(l => ({...o, t: l})); });
  };
  const altLinhas = ls => ls.reduce((s, l) => s + alt(l.tam), 0);

  for (let n = 0; n < doc.blocos.length; n++) {
    const b = doc.blocos[n], cols = Math.min(2, b.cards.length), cw = (W - GAP * (cols - 1)) / cols;
    // cabeçalho do bloco + por quê + revisão
    fonte(10, 'bold'); const cab = quebra(`${n + 1}. ${b.cab}`, W - 40);
    fonte(8.5); const pq = b.porque ? quebra('Por quê: ' + b.porque, W - 4) : [];
    const comRev = !b.cards.some(c => c.rev !== undefined);
    const hCab = cab.length * alt(10) + 3, hTop = hCab + pq.length * alt(8.5) + (comRev ? alt(8) : 0) + 3;
    // monta as linhas de cartões antes, para saber a altura de cada uma
    const linhas = [];
    for (let i = 0; i < b.cards.length; i += cols) {
      const linha = b.cards.slice(i, i + cols).map(c => ({c, ls: linhasCard(c, cw - 4), fotos: impFotos(c)}));
      const hTxt = Math.max(...linha.map(x => altLinhas(x.ls)));
      const nF = Math.max(1, ...linha.map(x => x.fotos.length));
      // altura de cada foto: a linha inteira sempre cabe numa página (até 125 mm por foto)
      const livre = BOT - M - hTop - hTxt - 10, hFoto = Math.max(30, Math.min(125, (livre - (nF - 1) * 3) / nF));
      const hImgs = linha.map(x => !x.c.d ? 0 : x.fotos.length ? x.fotos.reduce((s, p) => { const im = IMG.get(p); return s + (im ? Math.min(hFoto, (cw - 4) * im.h / im.w) : 10) + 3; }, 0) : 12);
      linhas.push({linha, hTxt, hFoto, hRow: 2 + hTxt + 2 + Math.max(...hImgs) + 1});
    }
    // o topo do bloco vai junto com a primeira linha de comprovantes
    if (y + hTop + linhas[0].hRow > BOT && y > M + 1) novaPag();
    pdf.setFillColor(238, 240, 243); pdf.setDrawColor(190); pdf.roundedRect(M, y, W, hCab, 1.5, 1.5, 'F');
    fonte(10, 'bold', 10); cab.forEach((l, j) => pdf.text(l, M + 2, y + 1.5 + alt(10) * (j + 0.8)));
    pdf.text(impT(brl(b.valor)), M + W - 2, y + 1.5 + alt(10) * 0.8, {align: 'right'});
    y += hCab + 1.5;
    if (pq.length) { fonte(8.5, 'normal', 30); pq.forEach(l => { cabe(alt(8.5)); pdf.text(l, M + 1, y + alt(8.5) * 0.8); y += alt(8.5); }); }
    if (comRev) {
    const rv = b.rev ? b.rev.s : '';
    fonte(8, rv === 'reprovado' ? 'bold' : 'normal'); pdf.setTextColor(...(rv === 'reprovado' ? [185, 28, 28] : rv === 'aprovado' ? [21, 128, 61] : [90, 90, 90]));
    cabe(alt(8)); pdf.text(impT('Revisão: ' + impRevTxt(b.rev)), M + 1, y + alt(8) * 0.8); y += alt(8);
    }
    y += 2.5;

    // cartões em linhas de até 2 colunas, com as fotos embaixo do texto
    for (const {linha, hTxt, hFoto, hRow} of linhas) {
      if (y + hRow > BOT && y > M + 1) novaPag();
      const y0 = y;
      linha.forEach((x, j) => {
        const x0 = M + j * (cw + GAP);
        let yy = y0 + 2;
        x.ls.forEach(l => { fonte(l.tam, l.st, l.cor); pdf.text(l.t, x0 + 2, yy + alt(l.tam) * 0.8); yy += alt(l.tam); });
        yy = y0 + 2 + hTxt + 2;
        const vazio = t => { fonte(8, 'italic', 140); pdf.setDrawColor(200); pdf.rect(x0 + 2, yy, cw - 4, 9); pdf.text(impT(t), x0 + cw / 2, yy + 5.8, {align: 'center'}); yy += 12; };
        if (!x.c.d) return;
        if (!x.fotos.length) vazio(x.c.d.fotos ? x.c.d.fotos + ' foto(s) no PDF, não guardadas' : 'sem foto guardada');
        x.fotos.forEach(p => {
          const im = IMG.get(p); if (!im) { vazio('foto indisponível'); return; }
          let iw = cw - 4, ih = iw * im.h / im.w;
          if (ih > hFoto) { ih = hFoto; iw = ih * im.w / im.h; }
          const xi = x0 + 2 + (cw - 4 - iw) / 2;
          pdf.addImage(im.data, 'JPEG', xi, yy, iw, ih, undefined, 'FAST');
          pdf.setDrawColor(210); pdf.rect(xi, yy, iw, ih);
          yy += ih + 3;
        });
      });
      linha.forEach((x, j) => { pdf.setDrawColor(200); pdf.roundedRect(M + j * (cw + GAP), y0, cw, hRow, 1.5, 1.5, 'S'); });
      y = y0 + hRow + 4;
    }
    y += 3;
  }
  // assinaturas
  if (y + 22 > BOT) novaPag();
  y += 14; pdf.setDrawColor(60); fonte(8, 'normal', 60);
  const aw = (W - 2 * 10) / 3;
  ['Auditor', 'Responsável pela despesa', 'Data'].forEach((t, j) => { const x = M + j * (aw + 10); pdf.line(x, y, x + aw, y); pdf.text(impT(t), x + aw / 2, y + 4, {align: 'center'}); });
  // rodapé com paginação
  const tot = pdf.getNumberOfPages();
  for (let p = 1; p <= tot; p++) { pdf.setPage(p); fonte(7.5, 'normal', 120); pdf.text(impT(`${doc.titulo} · Auditoria de Despesas`), M, PH - 7); pdf.text(`página ${p} de ${tot}`, PW - M, PH - 7, {align: 'right'}); }
  const nome = `${impSlug(doc.arquivo)}-${new Date().toISOString().slice(0, 10)}.pdf`;
  pdf.save(nome);
  toast(`PDF salvo: ${nome}`);
}
