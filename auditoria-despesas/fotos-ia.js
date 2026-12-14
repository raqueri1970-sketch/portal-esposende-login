// Auditoria de Despesas — fotos dos comprovantes, leitura das fotos por IA, cruzamento com o almoxarifado
// e o painel de apontamentos. Usa as variáveis da página (sb, $, esc, brl, nf, dBR, chip, LISTA, PAY, ATUAL, OSD).
// Classes CSS novas com prefixo adp- (regra do Portal).

const FOTOS_BUCKET = 'aud-despesas-comprovantes';
const FN_LER = 'aud-despesas-ler-comprovante';
let IA = null;            // {ia: true|false, modelo} — a função diz se a chave da IA está cadastrada
let ALMOX = null;         // itens do almoxarifado (estoque + o que cada loja recebeu nos últimos 180 dias)
const URLS = new Map();   // caminho da foto -> {url assinada, validade}

// ===================== 1. fotos: pixels do PDF -> JPEG -> Storage =====================
function fotoBlob(im) {
  return new Promise(ok => {
    try {
      const W = im.width, H = im.height, c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d');
      if (im.bitmap) x.drawImage(im.bitmap, 0, 0);
      else {
        const img = x.createImageData(W, H), s = im.data, d = img.data, n = W * H, k = im.kind === 3 ? 4 : 3;
        for (let i = 0, j = 0; i < n; i++, j += k) { d[i * 4] = s[j]; d[i * 4 + 1] = s[j + 1]; d[i * 4 + 2] = s[j + 2]; d[i * 4 + 3] = 255; }
        x.putImageData(img, 0, 0);
      }
      let out = c; const M = 1600;
      if (Math.max(W, H) > M) { const e = M / Math.max(W, H); out = document.createElement('canvas'); out.width = Math.round(W * e); out.height = Math.round(H * e); out.getContext('2d').drawImage(c, 0, 0, out.width, out.height); }
      out.toBlob(b => ok(b), 'image/jpeg', 0.85);
    } catch (e) { ok(null); }
  });
}
async function emLotes(itens, n, fn) {
  let i = 0;
  await Promise.all(Array.from({length: Math.min(n, itens.length)}, async () => { while (i < itens.length) { const k = i++; await fn(itens[k], k); } }));
}
async function enviarFotos(p, blobs, prog) {
  const tarefas = [];
  p.despesas.forEach(d => { d.fotos_paths = []; (d.fotos_ref || []).forEach((k, j) => { const b = blobs.get(k); if (b) tarefas.push({d, j, b, path: `${p.relatorio}/${d.id}_${j + 1}.jpg`}); }); });
  let feitas = 0, erros = 0, msg = '';
  await emLotes(tarefas, 6, async t => {
    const {error} = await sb.storage.from(FOTOS_BUCKET).upload(t.path, t.b, {contentType: 'image/jpeg', upsert: true, cacheControl: '31536000'});
    if (error) { erros++; msg = error.message; } else t.d.fotos_paths[t.j] = t.path;
    prog && prog(++feitas, tarefas.length);
  });
  p.despesas.forEach(d => { d.fotos_paths = d.fotos_paths.filter(Boolean); });
  return {enviadas: feitas - erros, erros, total: tarefas.length, msg};
}
async function urlsFotos(paths) {
  const agora = Date.now(), faltam = [...new Set(paths)].filter(p => !((URLS.get(p) || {}).ate > agora + 60e3));
  for (let i = 0; i < faltam.length; i += 100) {
    const {data} = await sb.storage.from(FOTOS_BUCKET).createSignedUrls(faltam.slice(i, i + 100), 3600);
    (data || []).forEach(x => { if (x.signedUrl && x.path) URLS.set(x.path, {url: x.signedUrl, ate: agora + 3500e3}); });
  }
}
async function preencherFotos(raiz) {
  const imgs = [...(raiz || document).querySelectorAll('img[data-foto]')].filter(i => !i.getAttribute('src'));
  if (!imgs.length) return;
  try { await urlsFotos(imgs.map(i => i.dataset.foto)); } catch (e) {}
  imgs.forEach(i => { const u = URLS.get(i.dataset.foto); if (u) i.src = u.url; else { i.alt = 'foto indisponível'; i.classList.add('adp-x'); } });
}
function miniFotos(d, max = 6) {
  const ps = d.fotos_paths || [];
  if (!ps.length) return d.fotos ? `<div class="adp-semfoto">${d.fotos} foto(s) no PDF — importe o PDF de novo para guardar e ver as fotos aqui</div>` : '';
  return `<div class="adp-fotos">${ps.slice(0, max).map((p, i) => `<img data-foto="${esc(p)}" loading="lazy" alt="Comprovante ${i + 1} da despesa #${esc(d.id)}" title="Clique para ampliar" onclick="verFoto('${esc(p)}','${esc(d.id)}')">`).join('')}</div>`;
}
function verFoto(path, id) {
  let lb = $('adpLb');
  if (!lb) {
    lb = document.createElement('div'); lb.id = 'adpLb'; lb.className = 'adp-lb';
    lb.innerHTML = '<div class="adp-lbbar"><b id="adpLbT"></b><button class="btn" onclick="girarFoto()">⟳ Girar</button><a class="btn" id="adpLbA" target="_blank" rel="noopener">Abrir em outra aba</a><button class="btn" onclick="fecharFoto()" aria-label="Fechar">✕</button></div><div class="adp-lbimg"><img id="adpLbI" alt="Comprovante"></div>';
    lb.addEventListener('click', e => { if (e.target === lb || e.target.classList.contains('adp-lbimg')) fecharFoto(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharFoto(); });
    document.body.appendChild(lb);
  }
  const u = URLS.get(path), i = $('adpLbI');
  i.src = u ? u.url : ''; i.dataset.r = '0'; i.style.transform = ''; $('adpLbA').href = u ? u.url : '#'; $('adpLbT').textContent = 'Despesa #' + id;
  lb.classList.add('on');
}
function girarFoto() { const i = $('adpLbI'), r = (Number(i.dataset.r) + 90) % 360; i.dataset.r = r; i.style.transform = `rotate(${r}deg)`; i.classList.toggle('adp-de-lado', r % 180 !== 0); }
function fecharFoto() { const lb = $('adpLb'); if (lb) lb.classList.remove('on'); }

// ===================== 2. leitura das fotos por IA =====================
async function iaStatus() {
  if (IA) return IA;
  try { const {data, error} = await sb.functions.invoke(FN_LER, {body: {acao: 'status'}}); IA = !error && data ? data : {ia: false, erro: true}; } catch (e) { IA = {ia: false, erro: true}; }
  return IA;
}
async function lerFoto(rel, id) {
  const {data, error} = await sb.functions.invoke(FN_LER, {body: {relatorio: String(rel), despesa: String(id)}});
  if (error) { let m = error.message; try { const j = await error.context.json(); m = j.detalhe || j.erro || m; } catch (e) {} throw new Error(m); }
  if (!data || !data.leitura) throw new Error((data && (data.detalhe || data.erro)) || 'sem resposta da IA');
  return data.leitura;
}
// Traduz os erros da conta da IA para o que o usuário precisa fazer.
function erroIA(m) {
  if (/cota gratuita do google esgotada/i.test(m)) return 'a cota gratuita do Google acabou por hoje em todos os modelos. As fotos que faltam podem ser lidas amanhã (a cota volta sozinha).';
  if (/GEMINI_API_KEY recusada/i.test(m)) return 'a chave GEMINI_API_KEY cadastrada no Supabase foi recusada pelo Google. Gere outra em aistudio.google.com/apikey e troque em Edge Functions → Secrets.';
  if (/credit balance|billing|purchase credits/i.test(m)) return 'a conta da IA está sem créditos. Compre créditos em console.anthropic.com → Plans & Billing e tente de novo.';
  if (/x-api-key|invalid.*api.?key|authentication_error|\b401\b/i.test(m)) return 'a chave ANTHROPIC_API_KEY cadastrada no Supabase é inválida. Gere uma nova em console.anthropic.com e troque em Edge Functions → Secrets.';
  if (/rate.?limit|\b429\b|overloaded|\b529\b/i.test(m)) return 'a IA está ocupada no momento; aguarde um minuto e tente de novo.';
  return m;
}
const FILA_SALVAR = {};
function salvarDepois(rel) {
  const p = PAY[rel];
  FILA_SALVAR[rel] = (FILA_SALVAR[rel] || Promise.resolve())
    .then(() => sb.from('aud_despesas_relatorios').update({payload: p, atualizado_em: new Date().toISOString()}).eq('relatorio', rel))
    .then(({error}) => { if (error) toast('Não foi possível salvar a leitura: ' + error.message, 6000); });
  return FILA_SALVAR[rel];
}
function redesenhar() {
  const y = scrollY;
  if (ATUAL && ATUAL.payload) render(ATUAL);
  if (!$('tPainel').classList.contains('hidden')) renderPainel();
  scrollTo(0, y);
}
async function lerUma(id, bt) {
  const rel = ATUAL.relatorio, d = (PAY[rel].despesas || []).find(x => String(x.id) === String(id));
  if (!d) return;
  if (bt) { bt.disabled = true; bt.textContent = 'Lendo…'; }
  try { d.leitura = await lerFoto(rel, id); await salvarDepois(rel); toast('Foto da despesa #' + id + ' lida.'); }
  catch (e) { toast('Leitura da #' + id + ': ' + erroIA(e.message), 10000); }
  redesenhar();
}
let LENDO = null;
async function lerTodas() {
  if (LENDO) { LENDO.parar = true; toast('Parando depois das leituras em andamento…'); return; }
  const rel = ATUAL.relatorio, D = (PAY[rel].despesas || []).filter(d => (d.fotos_paths || []).length && !d.leitura);
  if (!D.length) return toast('Todas as fotos deste relatório já foram lidas.');
  LENDO = {rel, feitas: 0, total: D.length, erros: 0, parar: false, erro: ''}; progresso();
  await emLotes(D, 3, async d => {
    if (LENDO.parar) return;
    try { d.leitura = await lerFoto(rel, d.id); }
    catch (e) { LENDO.erros++; LENDO.erro = erroIA(e.message); if (/chave|ANTHROPIC|permiss|sem_permissao|ia_nao|credit|billing|api.?key|authentication|\b40[13]\b/i.test(e.message)) LENDO.parar = true; else if (/cota gratuita|GEMINI_API_KEY recusada/i.test(e.message)) LENDO.parar = true; }
    LENDO.feitas++; progresso();
    if (LENDO.feitas % 3 === 0) salvarDepois(rel);
  });
  await salvarDepois(rel);
  const L = LENDO; LENDO = null;
  toast(L.erros && L.feitas === L.erros ? `Nenhuma foto lida: ${L.erro}` : `${L.feitas - L.erros} foto(s) lida(s)${L.erros ? ` · ${L.erros} com erro: ${L.erro}` : ''}.`, 12000);
  redesenhar();
}
function progresso() { const e = $('adpLerTodas'); if (e && LENDO) e.textContent = `Lendo ${LENDO.feitas}/${LENDO.total}… (parar)`; }
function botaoLerTodas(p) {
  const D = p.despesas || [], com = D.filter(d => (d.fotos_paths || []).length), lidas = com.filter(d => d.leitura).length, falta = com.length - lidas;
  if (!com.length) return D.some(d => d.fotos) ? `<span class="small mut">Fotos ainda não guardadas: importe o PDF de novo.</span>` : '';
  const off = !(IA && IA.ia);
  return `<button class="btn ${falta ? 'b-pri' : ''}" id="adpLerTodas" ${off || !falta ? 'disabled' : ''} title="${off ? 'A leitura por IA ainda não foi ligada no Supabase (falta cadastrar a chave gratuita GEMINI_API_KEY).' : 'Lê a OS escrita, os itens, o total e a coerência com a manutenção'}" onclick="lerTodas()">${LENDO && LENDO.rel === ATUAL.relatorio ? `Lendo ${LENDO.feitas}/${LENDO.total}… (parar)` : falta ? `🔎 Ler ${falta} foto(s) com IA` : '✓ Fotos lidas'}</button><span class="small mut">${lidas} de ${com.length} lidas</span>`;
}

// ===================== 3. almoxarifado =====================
const STOP = new Set('DE DA DO DAS DOS COM PARA EM E P C X UN UND UNID PC PCS PECA KG CX PCT PACOTE KIT REF COD UNIDADE TIPO MOD'.split(' '));
const tokens = s => [...new Set(LeitorVExpenses.norm(s).split(' ').filter(t => t.length >= 2 && !STOP.has(t) && !/^\d+$/.test(t)))];
const casa = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));
async function carregarAlmox() {
  if (ALMOX) return ALMOX;
  const {data, error} = await sb.rpc('aud_almox_itens');
  if (error || !data) { ALMOX = {erro: error ? error.message : 'sem dados', est: [], cons: {}, cache: new Map()}; return ALMOX; }
  ALMOX = {atualizado: data.atualizado, est: (data.estoque || []).map(e => ({...e, tk: tokens(e.i)})).filter(e => e.tk.length), cons: {}, cache: new Map()};
  (data.consumo || []).forEach(c => (ALMOX.cons[c.i] ||= []).push(c));
  return ALMOX;
}
// cruzamento com o Sallamo (Contas a Pagar): a função do banco usa a última carga feita pela Auditoria Financeira
let SAL = null;           // {cache, relatorios, despesas: {"rel:id": {...}}, porId: Map, solicitante_outros} | {erro}
async function carregarSallamo(forcar) {
  if (SAL && !forcar && !SAL.erro) return SAL;
  SAL = {carregando: true, porId: new Map()};
  const {data, error} = await sb.rpc('aud_despesas_cruzar_sallamo');
  if (error || !data) SAL = {erro: error ? error.message : 'sem dados', porId: new Map()};
  else SAL = {...data, porId: new Map(Object.entries(data.despesas || {}).map(([k, v]) => [k.split(':').pop(), v]))};
  if (typeof redesenhar === 'function' && document.getElementById('tPainel')) redesenhar();
  return SAL;
}
const dtBR = s => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—';
const titTxt = t => `cód. ${t.cod} · ${t.forn ? t.forn.trim() + ' · ' : ''}${brl(t.v)} · ${t.st || ''} ${dtBR(t.pag || t.venc)}${t.conta ? ' · ' + t.conta : ''}`;
// item do cupom -> item do almoxarifado (a 1ª palavra tem de bater; 2 palavras quando houver; medida igual quando as duas tiverem)
function noAlmox(desc) {
  if (!ALMOX || !ALMOX.est.length || !desc) return null;
  if (ALMOX.cache.has(desc)) return ALMOX.cache.get(desc);
  const t = tokens(desc), W = t.filter(x => !/\d/.test(x)), M = t.filter(x => /\d/.test(x));
  let best = null;
  if (W.length) for (const e of ALMOX.est) {
    if (!e.tk.some(b => casa(W[0], b))) continue;
    const n = W.filter(a => e.tk.some(b => casa(a, b))).length;
    if (n < Math.min(2, W.length) || (W.length >= 3 && n / W.length < 0.6)) continue;
    const Me = e.tk.filter(x => /\d/.test(x));
    if (M.length && Me.length && !M.some(a => Me.includes(a))) continue;
    const sc = n / W.length + (M.length && Me.length ? 0.2 : 0) - Math.max(0, e.tk.length - t.length) * 0.02;
    if (!best || sc > best.sc) best = {e, sc};
  }
  const r = best ? {codigo: best.e.c, insumo: best.e.i, estoque: Number(best.e.e) || 0, custo: Number(best.e.u) || 0, ti: best.e.ti, ultima: best.e.uc, entregas: ALMOX.cons[best.e.i] || []} : null;
  ALMOX.cache.set(desc, r);
  return r;
}
const SEM_ALMOX = /combustivel|estacionamento|alimentacao|hospedagem|transporte|servico_mao_de_obra|uso_pessoal/;

// ===================== 4. apontamentos da foto (recalculados na tela) =====================
const numLojaTxt = t => { const m = /^\s*(\d{1,3})/.exec(String(t || '')); if (!m) return null; const n = Number(m[1]); return n >= 900 ? n - 900 : n; };
function apFoto(d) {
  const L = d.leitura, out = [];
  if (!L) return out;
  const add = (k, g, t, txt, R = 0) => out.push({k, g, t, txt, R});
  if (L.legivel === false) add('ilegivel', 'media', 'Foto ilegível', 'A IA não conseguiu ler o comprovante.', d.valor);
  if (L.total != null && d.valor > 0) {
    const dif = Math.round((d.valor - L.total) * 100) / 100;
    if (Math.abs(dif) > 0.5 && Math.abs(dif) > d.valor * 0.01) dif > 0 ? add('total_maior', 'alta', 'Lançado acima do comprovante', `lançado ${brl(d.valor)} × comprovante ${brl(L.total)} (+${brl(dif)})`, dif)
      : add('total_menor', 'atencao', 'Lançado abaixo do comprovante', `lançado ${brl(d.valor)} × comprovante ${brl(L.total)}`);
  }
  if (L.data && d.data_doc && L.data !== d.data_doc) add('data', 'atencao', 'Data do comprovante diferente da lançada', `lançada ${d.data_doc} × comprovante ${L.data}`);
  const osF = osDaFoto(d), lanc = [...new Set([...(d.os_manual || []), ...(Array.isArray(d.os) ? d.os : [])].map(String))], info = L.os_info || {};
  if (osF.length && lanc.length && !osF.some(o => lanc.includes(o))) add('os_dif', 'media', 'OS escrita na foto diferente da OS lançada', `foto ${osF.join(', ')} × lançada ${lanc.join(', ')}`, d.valor);
  osF.forEach(o => {
    const x = info[o];
    if (!x || typeof x !== 'object') add('os_fora', 'atencao', 'OS da foto fora da carteira de OS', `OS ${o} não está na carteira${info.carteira_de ? ' de ' + dBR(info.carteira_de) : ''} (fechada antes ou aberta depois)`);
    else if (d.loja_num && numLojaTxt(x.loja) && numLojaTxt(x.loja) !== d.loja_num) add('os_loja', 'media', 'OS da foto é de outra loja', `OS ${o} é da ${x.loja}; a despesa diz loja ${String(d.loja_num).padStart(2, '0')}`, d.valor);
  });
  const co = (L.coerencia || {}).veredito;
  if (co === 'incoerente') add('incoerente', 'alta', 'Compra incoerente com a manutenção', L.coerencia.motivo || '', d.valor);
  else if (co === 'parcial') add('parcial', 'media', 'Compra só em parte ligada à manutenção', L.coerencia.motivo || '', d.valor);
  (L.itens || []).forEach(i => {
    if (i.categoria === 'uso_pessoal') add('pessoal', 'alta', 'Item de uso pessoal no cupom', `${i.descricao}${i.valor != null ? ' · ' + brl(i.valor) : ''}`, Number(i.valor) || 0);
    if (SEM_ALMOX.test(i.categoria || '')) return;
    const m = noAlmox(i.descricao);
    if (!m) return;
    if (m.estoque > 0) add('almox_estoque', 'media', 'Comprado por reembolso, mas o almoxarifado tinha', `${i.descricao} → ${m.insumo} (cód. ${m.codigo}): ${nf(m.estoque, 0)} em estoque a ${brl(m.custo)}`, Number(i.valor) || 0);
    else if (d.loja_num && m.entregas.some(e => e.l === d.loja_num)) { const e = m.entregas.find(e => e.l === d.loja_num); add('almox_entregue', 'atencao', 'Item que o almoxarifado já entregou para a loja', `${i.descricao} → ${m.insumo}: ${nf(e.q, 0)} entregue(s) à loja ${String(d.loja_num).padStart(2, '0')} até ${dBR(e.ult)}`, Number(i.valor) || 0); }
  });
  (L.alertas || []).forEach(a => add('ia_alerta', 'atencao', 'Alertas na leitura das fotos', a));
  return out;
}
const osDaFoto = d => ((d.leitura && d.leitura.os_escritas) || []).filter(o => o.confianca !== 'baixa').map(o => String(o.numero).replace(/\D/g, '')).filter(o => o.length >= 6);

const TIPO_DOC = {cupom_fiscal: 'Cupom fiscal', nota_fiscal: 'Nota fiscal', recibo: 'Recibo', ticket_estacionamento: 'Ticket de estacionamento', comprovante_cartao_pix: 'Comprovante de cartão/Pix', orcamento: 'Orçamento', outro: 'Outro documento', sem_foto: 'Sem foto'};
const COER = {coerente: ['Coerente com a manutenção', 'r-baixo'], parcial: ['Em parte coerente', 'r-medio'], incoerente: ['Incoerente com a manutenção', 'r-alto'], sem_referencia: ['Sem OS para comparar', 'st']};
const GCLS = {alta: 'r-alto', media: 'r-medio', atencao: 'st'}, GTXT = {alta: 'Alta', media: 'Média', atencao: 'Atenção'};

function blocoIA(d) {
  const L = d.leitura, id = esc(d.id);
  if (!(d.fotos_paths || []).length) return '';
  if (!L) {
    const off = !(IA && IA.ia);
    return `<div class="adp-ia adp-ia0"><button class="btn adp-mini" ${off ? 'disabled title="A leitura por IA ainda não foi ligada no Supabase (falta cadastrar a chave gratuita GEMINI_API_KEY)."' : ''} onclick="lerUma('${id}', this)">🔎 Ler foto com IA</button><span class="small mut">OS escrita, itens, total e coerência com a manutenção</span></div>`;
  }
  const co = L.coerencia || {}, ap = apFoto(d), osI = L.os_info || {};
  const osChips = (L.os_escritas || []).map(o => { const x = osI[String(o.numero).replace(/\D/g, '')]; return chip('OS ' + o.numero + (o.onde === 'manuscrito' ? ' ✍' : '') + (o.confianca === 'baixa' ? ' ?' : ''), x && typeof x === 'object' ? 'r-baixo' : 'st') + (x && typeof x === 'object' ? ` <span class="small mut">${esc(x.servico)} · ${esc((x.reclamacao || '').slice(0, 80))}</span>` : ''); }).join(' ');
  const itens = (L.itens || []).map(i => { const m = SEM_ALMOX.test(i.categoria || '') ? null : noAlmox(i.descricao);
    return `<tr><td>${esc(i.descricao)}${m ? `<div class="adp-alm ${m.estoque > 0 ? 'tem' : ''}">almox: ${esc(m.insumo)} · ${m.estoque > 0 ? nf(m.estoque, 0) + ' em estoque' : 'sem estoque'}${m.custo ? ' · ' + brl(m.custo) + '/un' : ''}</div>` : ''}</td><td class="n">${i.qtd != null ? nf(i.qtd, i.qtd % 1 ? 2 : 0) : ''}</td><td class="n">${i.valor != null ? brl(i.valor) : ''}</td></tr>`; }).join('');
  return `<div class="adp-ia">
    <div class="adp-iahd"><b>Leitura da foto</b>${chip(TIPO_DOC[L.tipo_documento] || 'Documento', 'st')}${co.veredito ? chip(COER[co.veredito][0], COER[co.veredito][1]) : ''}<button class="btn adp-mini" title="Ler de novo" onclick="lerUma('${id}', this)" ${IA && IA.ia ? '' : 'disabled'}>↻</button></div>
    <dl>${L.fornecedor ? `<dt>Emitente</dt><dd>${esc(L.fornecedor)}${L.cnpj ? ' · ' + esc(L.cnpj) : ''}</dd>` : ''}
    <dt>No cupom</dt><dd>${L.total != null ? '<b>' + brl(L.total) + '</b>' : 'total não lido'}${L.data ? ' · ' + esc(L.data) : ''}${L.hora ? ' ' + esc(L.hora) : ''}${L.placa ? ' · placa ' + esc(L.placa) : ''}</dd>
    ${osChips ? `<dt>OS na foto</dt><dd>${osChips}</dd>` : ''}${L.anotacoes ? `<dt>Escrito à mão</dt><dd>${esc(L.anotacoes)}</dd>` : ''}</dl>
    ${co.motivo ? `<div class="small">${esc(co.motivo)}</div>` : ''}
    ${itens ? `<table class="adp-it"><thead><tr><th>Item</th><th class="n">Qtd</th><th class="n">Valor</th></tr></thead><tbody>${itens}</tbody></table>` : ''}
    ${ap.length ? `<ul class="adp-ap">${ap.map(a => `<li>${chip(GTXT[a.g], GCLS[a.g])} <b>${esc(a.t)}</b> <span class="mut">${esc(a.txt)}</span></li>`).join('')}</ul>` : '<div class="small" style="color:#86efac">Sem apontamento na leitura da foto.</div>'}
  </div>`;
}

// ===================== 5. painel: apontamentos primeiro =====================
const REGRA = {
  'sem comprovante': ['alta', 'Despesas sem comprovante', 'Não pagar sem o cupom/nota.'],
  'foto repetida': ['alta', 'Mesma foto de comprovante em duas despesas', 'Glosar a segunda: o mesmo cupom não justifica duas despesas.'],
  'relançada': ['alta', 'Despesa já paga em outro relatório', 'Glosar: a mesma despesa não pode ser paga duas vezes.'],
  'duplicada outro': ['alta', 'Duplicadas com outro relatório', 'Conferir os comprovantes dos dois relatórios.'],
  duplicada: ['alta', 'Duplicadas no relatório', 'Conferir os dois comprovantes; se for o mesmo cupom, glosar um.'],
  adiantamento: ['alta', 'Adiantamento pago como reembolso', 'Exigir contrato, NF e prestação de contas; pagar pelo Contas a Pagar.'],
  'serviço alto': ['alta', 'Serviço de terceiro acima de R$ 1.000 por reembolso', 'Exigir NF/RPA, orçamento aprovado e a OS.'],
  'valor zerado': ['media', 'Lançamentos com valor zerado', 'Conferir o valor do cupom e corrigir.'],
  'serviço': ['media', 'Serviços de terceiros por reembolso', 'Anexar RPA/NF e a OS atendida.'],
  'combustível sem placa': ['media', 'Abastecimentos sem placa/hodômetro', 'Exigir placa e km do hodômetro em todo abastecimento.'],
  'conta de imóvel': ['media', 'Contas de imóvel/consumo por reembolso', 'Confirmar contrato e autorização; contas fixas vão para Contas a Pagar.'],
  'data impossível': ['media', 'Data do documento depois do envio', 'Corrigir a data pela do cupom.'],
  antiga: ['media', 'Despesas com mais de 30 dias', 'Confirmar que não foram reembolsadas antes.'],
  fracionada: ['media', 'Compras fracionadas no mesmo dia', 'Comprar de uma vez, com orçamento.'],
  'abastecimento repetido': ['media', 'Mais de um abastecimento no dia', 'Informar veículo e trajeto de cada um.'],
  hospedagem: ['atencao', 'Hospedagem', 'Conferir a OS da viagem e as diárias.'],
  'alimentação': ['atencao', 'Alimentação', 'Ligar à OS ou à viagem; conferir a política de diárias.'],
  'sem loja': ['atencao', 'Sem loja/OS informada', 'Exigir loja e nº da OS na observação.'],
  domingo: ['atencao', 'Despesas em domingo', 'Confirmar o atendimento do dia.']
};
const RECF = {ilegivel: 'Pedir foto legível ou a 2ª via do cupom.', total_maior: 'Glosar a diferença e corrigir o valor lançado.', total_menor: 'Corrigir o lançamento pelo cupom.', data: 'Corrigir a data e conferir se o cupom é do período.',
  os_dif: 'Confirmar qual OS foi atendida e corrigir o lançamento.', os_fora: 'Importar uma carteira de OS mais nova ou conferir se a OS existe.', os_loja: 'Confirmar a loja atendida: OS e despesa não batem.',
  incoerente: 'Reter até o técnico explicar o uso; sem explicação, glosar.', parcial: 'Glosar os itens sem relação com a OS.', pessoal: 'Glosar o item de uso pessoal.',
  almox_estoque: 'Usar o estoque do almoxarifado; compra local só com falta registrada.', almox_entregue: 'Conferir se a loja já não tinha o item entregue pelo almoxarifado.', ia_alerta: 'Conferir cada alerta na foto.',
  sem_leitura: 'Ler as fotos com IA para conferir OS, itens e coerência.', sem_os: 'Exigir o nº da OS em toda compra de manutenção.'};
const PESO = {alta: 3, media: 2, atencao: 1};

let PF = {rel: '', loja: '', g: '', todos: false, rev: false}; // filtros do painel (rev: mostrar também os aprovados)

// ---------- revisão do auditor ----------
// d.revisoes = {chave: {s: 'aprovado'|'reprovado', por, em, obs}}. chave = id do apontamento ('r:regra', 'f:tipo')
// ou '*' (a despesa inteira, botão no card). Aprovado = apurado e aceito: sai dos apontamentos, da fila e do retido.
// Reprovado = irregularidade confirmada: continua aparecendo, marcado em vermelho.
let EU = '';
const revDe = (d, k) => (d.revisoes || {})[k] || (k !== '*' && (d.revisoes || {})['*']) || null;
const aprovado = (d, k) => (revDe(d, k) || {}).s === 'aprovado';
const REVTXT = {aprovado: ['Aprovado', 'r-baixo'], reprovado: ['Reprovado', 'r-alto']};
function chipRev(r) { if (!r) return ''; const [t, c] = REVTXT[r.s] || ['', 'st']; return `<span class="chip ${c}" title="${esc((r.por || '') + ' · ' + (r.em ? new Date(r.em).toLocaleString('pt-BR') : '') + (r.obs ? ' · ' + r.obs : ''))}">${t}</span>`; }
// Todos os apontamentos de uma despesa (regras do PDF + leitura das fotos), já sem os aprovados
function apsDaDespesa(d, comAprovados = false) {
  const out = [], vistos = new Set();
  const add = (id, g, t, rec, txt, R) => { if (vistos.has(id)) return; vistos.add(id); if (!comAprovados && aprovado(d, id)) return; out.push({id, g, t, rec, txt, R, rev: revDe(d, id)}); };
  (d.regras || []).forEach(rg => { const m = REGRA[rg] || [d.risco === 'Alto' ? 'alta' : d.risco === 'Médio' ? 'media' : 'atencao', rg, d.acao]; add('r:' + rg, m[0], m[1], m[2], d.achado, Number(d.valor) || 0); });
  apFoto(d).forEach(a => add('f:' + a.k, a.g, a.t, RECF[a.k] || '', a.txt, a.R));
  const sl = SAL && SAL.porId && SAL.porId.get(String(d.id));
  if (sl) { const mesmos = sl.tit.filter(t => t.mesmo);
    if (mesmos.length) add('s:mesmo', 'alta', 'Pago também no Contas a Pagar (Sallamo)', 'Conferir se é o mesmo documento; se for, glosar o reembolso ou cobrar o estorno do fornecedor.', 'Mesmo fornecedor e mesmo valor no Sallamo: ' + mesmos.map(titTxt).join('; '), Number(d.valor) || 0);
    else add('s:forn', 'atencao', 'Fornecedor também pago pelo Contas a Pagar', 'Perguntar por que este fornecedor foi pago por reembolso; compra recorrente deve ir pelo fluxo de compras, com pedido e NF.', `${sl.n} título(s) do mesmo fornecedor no Sallamo (±60 dias), ${brl(sl.tot)}: ` + sl.tit.slice(0, 3).map(titTxt).join('; ') + (sl.n > 3 ? '…' : ''), Number(d.valor) || 0); }
  if ((d.fotos_paths || []).length && !d.leitura) add('f:sem_leitura', 'atencao', 'Fotos ainda não lidas pela IA', RECF.sem_leitura, 'aguardando leitura', 0);
  if (!osNums(d).length && !osDaFoto(d).length && !/combust|estacion|taxi|uber|aliment|hosped/i.test(d.conta || '') && d.valor > 0) add('f:sem_os', 'atencao', 'Compra sem número de OS', RECF.sem_os, 'nem na observação, nem na foto, nem vinculada', Number(d.valor) || 0);
  return out;
}
const pior = d => Math.max(0, ...apsDaDespesa(d).map(a => PESO[a.g]));
let AP_ABERTO = null; // id do apontamento aberto no quadro, para reabrir depois de revisar
async function revisar(rel, id, k, s, ev) {
  if (ev) ev.stopPropagation();
  const p = PAY[rel], d = p && (p.despesas || []).find(x => String(x.id) === String(id));
  if (!d) return;
  let obs = '';
  if (s === 'reprovado') { obs = prompt('Reprovar: qual a irregularidade? (opcional, fica registrado)', ''); if (obs === null) return; }
  if (!EU) { try { EU = (await sb.auth.getUser()).data.user.email || ''; } catch (e) { EU = ''; } }
  d.revisoes = {...(d.revisoes || {})};
  if (s) d.revisoes[k] = {s, por: EU, em: new Date().toISOString(), obs: String(obs || '').trim()};
  else delete d.revisoes[k];
  await salvarDepois(rel);
  toast(s === 'aprovado' ? `Despesa #${id} aprovada${k === '*' ? '' : ' neste apontamento'}: sai dos apontamentos.` : s === 'reprovado' ? `Despesa #${id} reprovada: irregularidade confirmada.` : `Revisão da despesa #${id} desfeita.`);
  redesenhar();
  if (AP_ABERTO && $('adpMod') && $('adpMod').classList.contains('on')) {
    const a = apontamentosPainel(despesasPainel()).find(x => x.id === AP_ABERTO);
    if (a) abrirApontamento(a); else { $('adpMod').classList.remove('on'); toast('Todas as despesas deste apontamento foram revisadas.'); }
  }
}
async function aprovarTodas(ev) {
  if (ev) ev.stopPropagation();
  const a = apontamentosPainel(despesasPainel()).find(x => x.id === AP_ABERTO); if (!a) return;
  const pend = a.itens.filter(i => !i.rev);
  if (!pend.length || !confirm(`Aprovar as ${pend.length} despesa(s) pendentes de “${a.t}”? Elas saem dos apontamentos.`)) return;
  if (!EU) { try { EU = (await sb.auth.getUser()).data.user.email || ''; } catch (e) { EU = ''; } }
  const rels = new Set();
  pend.forEach(i => { i.d.revisoes = {...(i.d.revisoes || {}), [a.id]: {s: 'aprovado', por: EU, em: new Date().toISOString(), obs: ''}}; rels.add(i.rel); });
  await Promise.all([...rels].map(salvarDepois));
  toast(`${pend.length} despesa(s) aprovadas.`); $('adpMod').classList.remove('on'); redesenhar();
}
// Barra de revisão no card da despesa (vale para todos os apontamentos dela)
function barraRevisao(d) {
  const rel = ATUAL && ATUAL.relatorio, r = (d.revisoes || {})['*'], id = esc(d.id);
  const parc = Object.entries(d.revisoes || {}).filter(([k]) => k !== '*');
  return `<div class="adp-rev${r ? ' ' + r.s : ''}"><b>Revisão</b> ${r ? chipRev(r) + `<span class="small mut">${esc(r.por || '')} · ${r.em ? new Date(r.em).toLocaleDateString('pt-BR') : ''}${r.obs ? ' · ' + esc(r.obs) : ''}</span><button class="btn adp-mini" onclick="revisar('${esc(rel)}','${id}','*',null,event)">desfazer</button>`
    : `<button class="btn adp-mini adp-ok" onclick="revisar('${esc(rel)}','${id}','*','aprovado',event)">✓ Aprovar</button><button class="btn adp-mini adp-no" onclick="revisar('${esc(rel)}','${id}','*','reprovado',event)">✗ Reprovar</button>${parc.length ? `<span class="small mut">${parc.filter(([, v]) => v.s === 'aprovado').length} apontamento(s) aprovado(s), ${parc.filter(([, v]) => v.s === 'reprovado').length} reprovado(s)</span>` : '<span class="small mut">pendente</span>'}`}</div>`;
}
function despesasPainel() {
  const out = [];
  for (const r of LISTA) {
    if (PF.rel && r.relatorio !== PF.rel) continue;
    for (const d of (r.payload.despesas || [])) { const n = numLoja(d); if (PF.loja && String(n || 0) !== PF.loja) continue; out.push({r, d, n}); }
  }
  return out;
}
function apontamentosPainel(base) {
  const G = {};
  for (const x of base) apsDaDespesa(x.d, PF.rev).forEach(ap => {
    const a = G[ap.id] ||= {id: ap.id, g: ap.g, t: ap.t, rec: ap.rec, n: 0, R: 0, itens: [], rels: new Set()};
    if (PESO[ap.g] > PESO[a.g]) a.g = ap.g;
    a.n++; if ((ap.rev || {}).s !== 'aprovado') a.R += ap.R; a.itens.push({rel: x.r.relatorio, d: x.d, txt: ap.txt, rev: ap.rev}); a.rels.add(x.r.relatorio);
  });
  // atenção é para conferir, não é perda: não entra no impacto em R$ (senão soma mais que o total auditado)
  return Object.values(G).map(a => ({id: a.id, g: a.g, t: a.t, n: a.n, u: 'despesa(s)', R: a.g === 'atencao' ? 0 : Math.round(a.R * 100) / 100, rec: a.rec,
    d: `${a.n} despesa(s) em ${a.rels.size} relatório(s)${a.itens.some(i => i.rev) ? ` (${a.itens.filter(i => (i.rev || {}).s === 'reprovado').length} reprovada(s), ${a.itens.filter(i => (i.rev || {}).s === 'aprovado').length} aprovada(s))` : ''}; maior: #${a.itens.slice().sort((p, q) => q.d.valor - p.d.valor)[0].d.id} de ${brl(Math.max(...a.itens.map(i => i.d.valor)))}.`,
    itens: a.itens, abrir: abrirApontamento}))
    .filter(a => !PF.g || a.g === PF.g);
}
function abrirApontamento(a) {
  let m = $('adpMod');
  if (!m) { m = document.createElement('div'); m.id = 'adpMod'; m.className = 'adp-lb'; m.addEventListener('click', e => { if (e.target === m) m.classList.remove('on'); }); document.body.appendChild(m); }
  AP_ABERTO = a.id;
  const it = a.itens.slice().sort((p, q) => (p.rev ? 1 : 0) - (q.rev ? 1 : 0) || q.d.valor - p.d.valor), pend = it.filter(i => !i.rev).length;
  const k = esc(a.id), dup = DUP_RX.test(a.id), imp = typeof botoesImpressao === 'function';
  if (imp) IMP_AP = {a, it};
  m.innerHTML = `<div class="card adp-modal"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(a.t)}</h3><span class="row">${imp ? botoesImpressao("imprimirApontamento('print')", "imprimirApontamento('pdf')", dup ? ' (os dois de cada par, lado a lado)' : '') : ''}${pend > 1 ? `<button class="btn adp-ok" onclick="aprovarTodas(event)">✓ Aprovar todas (${pend})</button>` : ''}<button class="btn" onclick="$('adpMod').classList.remove('on')">✕</button></span></div>
    <div class="small mut" style="margin:6px 0 10px">${esc(a.d)} → ${esc(a.rec)}</div>
    <div class="tw"><table><thead><tr><th>Relatório</th><th>Despesa</th><th>Fornecedor</th><th>Loja</th><th class="n">Valor</th><th>Por quê</th><th>Revisão</th></tr></thead><tbody>
    ${it.map((i, ix) => { const r = esc(i.rel), id = esc(i.d.id); return `<tr class="adp-lin${i.rev ? ' adp-r-' + i.rev.s : ''}" onclick="irPara('${r}','${id}')"><td>#${r}</td><td>#${id}</td><td>${esc(i.d.fornecedor)}</td><td>${esc(i.d.loja || '—')}</td><td class="n">${brl(i.d.valor)}</td><td class="small">${esc(String(i.txt || '').slice(0, 160))}</td>
      <td class="adp-revc">${i.rev ? `${chipRev(i.rev)}${i.rev.obs ? `<div class="small mut">${esc(i.rev.obs)}</div>` : ''}<button class="btn adp-mini" onclick="revisar('${r}','${id}','${(i.d.revisoes || {})[a.id] ? k : '*'}',null,event)">desfazer</button>`
        : `<button class="btn adp-mini adp-ok" title="Apurado e aceito: sai dos apontamentos" onclick="revisar('${r}','${id}','${k}','aprovado',event)">✓ Aprovar</button><button class="btn adp-mini adp-no" title="Irregularidade confirmada" onclick="revisar('${r}','${id}','${k}','reprovado',event)">✗ Reprovar</button>`}${imp ? `<div class="adp-impl"><button class="btn adp-mini" title="Imprimir só esta divergência${dup ? ', com os dois comprovantes' : ''}" onclick="event.stopPropagation();imprimirApontamento('print',${ix})">🖨</button><button class="btn adp-mini" title="PDF só desta divergência${dup ? ', com os dois comprovantes' : ''}" onclick="event.stopPropagation();imprimirApontamento('pdf',${ix})">⬇ PDF</button></div>` : ''}</td></tr>${dup ? `<tr class="adp-parl"><td colspan="7">${blocoParDup(i.rel, i.d, true) || '<span class="small mut">Não achei a outra despesa do par no texto do apontamento.</span>'}</td></tr>` : ''}`; }).join('')}</tbody></table></div>
    <div class="small mut" style="margin-top:8px">${dup ? 'Abaixo de cada linha, as fotos das duas despesas do par, lado a lado: se for o mesmo cupom, reprove (glosar uma). ' : ''}Clique na linha para ver a despesa e a foto. <b>Aprovar</b> = apurado e aceito (sai deste apontamento). <b>Reprovar</b> = irregularidade confirmada (continua aparecendo, em vermelho).</div></div>`;
  m.classList.add('on'); preencherFotos(m);
}
function irPara(rel, id) {
  const m = $('adpMod'); if (m) m.classList.remove('on');
  aba('tDesp'); abrir(rel, true);
  setTimeout(() => { const e = $('dsp_' + id); if (e) { e.hidden = false; e.scrollIntoView({behavior: 'smooth', block: 'center'}); e.classList.add('adp-pisca'); setTimeout(() => e.classList.remove('adp-pisca'), 2400); } }, 60);
}
function salRelatorios() {
  if (!SAL || !SAL.relatorios) return [];
  return LISTA.filter(r => !PF.rel || r.relatorio === PF.rel).map(r => { const x = SAL.relatorios[r.relatorio] || {tit: [], tot: r.total}; return {rel: r.relatorio, r, tot: Number(x.tot) || 0, tit: x.tit || []}; });
}
function blocoSallamo(salR) {
  if (!SAL || SAL.carregando) return '<div class="card small mut" id="adpSal" style="margin-top:14px">Cruzando com o Sallamo (Contas a Pagar)…</div>';
  if (SAL.erro) return `<div class="card small mut" id="adpSal" style="margin-top:14px">Cruzamento com o Sallamo indisponível: ${esc(SAL.erro)} <button class="btn adp-mini" onclick="carregarSallamo(true)">tentar de novo</button></div>`;
  if (!SAL.cache) return '<div class="card small mut" id="adpSal" style="margin-top:14px">Sem carga do Sallamo: abra a Auditoria Financeira e baixe o Contas a Pagar para cruzar os reembolsos.</div>';
  const ids = new Set(despesasPainel().map(x => String(x.d.id)));
  const desp = [...SAL.porId.entries()].filter(([id]) => ids.has(id)), mesmo = desp.filter(([, v]) => v.mesmo), outros = SAL.solicitante_outros || [];
  const st = x => !x.tit.length ? chip('não localizado', 'r-medio') : x.tit.length > 1 ? chip(`pago ${x.tit.length}×`, 'r-alto') : chip('pago 1×', 'r-baixo');
  return `<div class="card" id="adpSal" style="margin-top:14px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Cruzamento com o Sallamo · Contas a Pagar</h3>
    <span class="small mut">carga de ${new Date(SAL.cache.recebido_em).toLocaleString('pt-BR', {dateStyle: 'short', timeStyle: 'short'})} <button class="btn adp-mini" onclick="carregarSallamo(true)" title="Refaz o cruzamento com a última carga do Sallamo">↻</button></span></div>
    <div class="small mut" style="margin:4px 0 10px">Cada reembolso deve aparecer pago uma única vez ao solicitante, pelo valor do relatório; e as compras do reembolso não podem ter sido pagas de novo, direto ao fornecedor.</div>
    <div class="tw"><table><thead><tr><th>Relatório</th><th class="n">Valor</th><th>No Sallamo</th><th>Título(s)</th></tr></thead><tbody>
    ${salR.map(x => `<tr${x.tit.length > 1 ? ' class="adp-r-reprovado"' : ''}><td>#${esc(x.rel)} <span class="mut">${dBR(x.r.periodo_fim)}</span></td><td class="n">${brl(x.tot)}</td><td>${st(x)}</td><td class="small">${x.tit.length ? x.tit.map(t => esc(titTxt(t))).join('<br>') : 'ainda sem título com este valor (não pago ou pago com outro valor)'}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="grid" style="margin-top:10px">
      <div class="card kpi ${mesmo.length ? 't-vermelho' : 't-verde'}"><div class="l">Compra paga também ao fornecedor</div><div class="v">${mesmo.length}</div><div class="n">mesmo fornecedor e mesmo valor no Sallamo</div></div>
      <div class="card kpi ${desp.length - mesmo.length ? 't-laranja' : 't-cinza'}"><div class="l">Fornecedor também no Contas a Pagar</div><div class="v">${desp.length - mesmo.length}</div><div class="n">despesa(s) de fornecedor que também recebe título direto</div></div>
      <div class="card kpi ${outros.length ? 't-azul' : 't-cinza'}"><div class="l">Outros pagamentos ao solicitante</div><div class="v">${outros.length}</div><div class="n">${brl(outros.reduce((s, t) => s + Number(t.v || 0), 0))} sem relatório importado aqui</div></div>
    </div>
    ${outros.length ? `<details style="margin-top:8px"><summary class="small">Ver os ${outros.length} pagamentos ao solicitante sem relatório importado (importe esses PDFs para auditar)</summary><div class="tw" style="max-height:260px"><table><thead><tr><th>Cód.</th><th>Data</th><th class="n">Valor</th><th>Conta</th><th>Status</th></tr></thead><tbody>${outros.map(t => `<tr><td>${esc(t.cod)}</td><td>${dtBR(t.pag || t.venc)}</td><td class="n">${brl(t.v)}</td><td>${esc(t.conta || '')}</td><td>${esc(t.st || '')}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
  </div>`;
}
function filtroPainel(k, v) { PF[k] = PF[k] === v ? '' : v; renderPainel(); }

function renderPainel() {
  const el = $('tPainel'); if (!el) return;
  if (!LISTA.length) { el.innerHTML = '<div class="card vazio" style="margin-top:16px">Nenhum relatório ainda. Arraste os PDFs do VExpenses no quadro acima.</div>'; return; }
  const base = despesasPainel(), D = base.map(x => x.d);
  const apsD = apontamentosPainel(base), salR = salRelatorios();
  const dupl = salR.filter(x => x.tit.length > 1);
  if (dupl.length && (!PF.g || PF.g === 'alta')) apsD.push({id: 's:relpago2', g: 'alta', t: 'Reembolso pago em duplicidade no Sallamo', n: dupl.length, u: 'relatório(s)', R: dupl.reduce((s, x) => s + x.tot * (x.tit.length - 1), 0),
    rec: 'Bloquear novos pagamentos ao solicitante e pedir o estorno do valor pago a mais.', d: dupl.map(x => `#${x.rel} pago ${x.tit.length}× (${x.tit.map(t => 'cód. ' + t.cod).join(', ')})`).join('; ') + '.',
    abrir: () => { const e = $('adpSal'); if (e) { e.scrollIntoView({behavior: 'smooth', block: 'start'}); e.classList.add('adp-pisca'); setTimeout(() => e.classList.remove('adp-pisca'), 2400); } }});
  // requisições do almoxarifado × OS (não pertencem a um relatório: entram sem filtro de relatório/loja)
  if (typeof apontamentosReq === 'function' && !PF.rel && !PF.loja) apsD.push(...apontamentosReq(PF.rev).filter(a => !PF.g || a.g === PF.g));
  const aps = RHAp.ordenar(apsD);
  const tot = D.reduce((s, d) => s + Number(d.valor || 0), 0), ret = D.filter(d => d.reter && !aprovado(d, '*')).reduce((s, d) => s + Number(d.valor || 0), 0);
  const revs = D.flatMap(d => Object.values(d.revisoes || {})), nAp = revs.filter(r => r.s === 'aprovado').length, nRp = revs.filter(r => r.s === 'reprovado').length;
  const pendentes = D.filter(d => apsDaDespesa(d).some(a => a.g !== 'atencao' && !a.rev)).length;
  const comFoto = D.filter(d => (d.fotos_paths || []).length), lidas = comFoto.filter(d => d.leitura);
  const comOS = D.filter(d => osNums(d).length || osDaFoto(d).length).length;
  const coer = {coerente: 0, parcial: 0, incoerente: 0, sem_referencia: 0}; lidas.forEach(d => { const v = (d.leitura.coerencia || {}).veredito; if (v in coer) coer[v]++; });
  const alm = []; base.forEach(x => apFoto(x.d).filter(a => a.k === 'almox_estoque').forEach(a => alm.push({...x, a})));
  const ordem = LISTA.slice().sort((a, b) => String(a.periodo_fim).localeCompare(String(b.periodo_fim)));
  const ult = ordem[ordem.length - 1], ant = ordem[ordem.length - 2];
  const pctRet = r => Number(r.total) ? Number(r.retido) / Number(r.total) * 100 : 0;
  const comp = !PF.rel && ult && ant ? `último #${ult.relatorio}: ${nf(pctRet(ult), 0)}% retido ${pctRet(ult) > pctRet(ant) ? '▲' : '▼'} vs ${nf(pctRet(ant), 0)}% no anterior` : '';
  // gravidade por relatório e valor em apontamento por loja
  const porRel = {}, porLoja = {};
  base.forEach(x => {
    const g = pior(x.d);
    const pr = porRel[x.r.relatorio] ||= {alta: 0, media: 0, atencao: 0, ok: 0, r: x.r};
    pr[g === 3 ? 'alta' : g === 2 ? 'media' : g === 1 ? 'atencao' : 'ok']++;
    if (g >= 2) { const k = String(x.n || 0), l = porLoja[k] ||= {k, nome: x.n ? 'Loja ' + String(x.n).padStart(2, '0') : 'Sem loja', v: 0, q: 0}; l.v += Number(x.d.valor) || 0; l.q++; }
  });
  const semLoja = porLoja['0'], lojasTop = Object.values(porLoja).filter(l => l.k !== '0').sort((a, b) => b.v - a.v).slice(0, 10), mxL = Math.max(1, ...lojasTop.map(l => l.v));
  // fila: só o que ainda não foi revisado (reprovado já está decidido; aprovado saiu)
  const fila = base.map(x => { const ap = apsDaDespesa(x.d).filter(a => !a.rev), g = Math.max(0, ...ap.map(a => PESO[a.g]));
    return {...x, g, sc: g * 1e7 + (x.d.reter ? 5e6 : 0) + Number(x.d.valor || 0), motivo: (ap.find(a => PESO[a.g] === g) || {}).t || ''}; })
    .filter(x => x.g >= 2 && !(x.d.revisoes || {})['*']).sort((a, b) => b.sc - a.sc).slice(0, 12);
  const lojasSel = [...new Set(LISTA.flatMap(r => (r.payload.despesas || []).map(d => numLoja(d) || 0)))].sort((a, b) => a - b);
  const seg = (o, k, c) => o[k] ? `<i class="${c}" style="flex:${o[k]}" title="${o[k]} ${k}"></i>` : '';
  el.innerHTML = `
  <div class="filtros adp-f" style="margin-top:16px">
    <div><label for="pfRel">Relatório</label><select id="pfRel" onchange="PF.rel=this.value;renderPainel()"><option value="">Todos (${LISTA.length})</option>${ordem.slice().reverse().map(r => `<option value="${esc(r.relatorio)}"${PF.rel === r.relatorio ? ' selected' : ''}>#${esc(r.relatorio)} · ${dBR(r.periodo_fim)} · ${brl(r.total)}</option>`).join('')}</select></div>
    <div><label for="pfLoja">Loja</label><select id="pfLoja" onchange="PF.loja=this.value;renderPainel()"><option value="">Todas</option>${lojasSel.map(n => `<option value="${n}"${PF.loja === String(n) ? ' selected' : ''}>${n ? 'Loja ' + String(n).padStart(2, '0') : 'Sem loja'}</option>`).join('')}</select></div>
    <div><label for="pfG">Gravidade</label><select id="pfG" onchange="PF.g=this.value;renderPainel()"><option value="">Todas</option>${['alta', 'media', 'atencao'].map(g => `<option value="${g}"${PF.g === g ? ' selected' : ''}>${GTXT[g]}</option>`).join('')}</select></div>
    <label class="small" style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" ${PF.rev ? 'checked' : ''} onchange="PF.rev=this.checked;renderPainel()"> mostrar aprovados${nAp ? ` (${nAp})` : ''}</label>
    ${PF.rel || PF.loja || PF.g ? `<button class="btn" onclick="PF={rel:'',loja:'',g:'',todos:false,rev:PF.rev};renderPainel()">Limpar filtros</button>` : ''}
    <span class="small mut">${D.length} despesas · ${brl(tot)}${IA && !IA.ia ? ' · leitura por IA desligada (falta a chave no Supabase)' : ''}${ALMOX && ALMOX.atualizado ? ' · almoxarifado de ' + dBR(ALMOX.atualizado) : ''}</span>
  </div>
  <div id="adpAp">${RHAp.bloco(aps, {aberto: true, lim: PF.todos ? 999 : 8, titulo: 'Apontamentos de auditoria — reembolsos de facilities', nota: 'gerados das despesas, das fotos lidas por IA, da carteira de OS, do almoxarifado (requisições) e do Sallamo; clique num achado para ver as despesas. Achado é indício para apurar, não conclusão.'})}
    ${aps.length > 8 ? `<button class="btn" style="margin:-4px 0 12px" onclick="PF.todos=!PF.todos;renderPainel()">${PF.todos ? 'Mostrar só os 8 principais' : `Ver todos os ${aps.length} apontamentos`}</button>` : ''}</div>
  <div class="grid">
    <div class="card kpi t-vermelho"><div class="l">Reter até comprovar</div><div class="v">${brl(ret)}</div><div class="n">${tot ? nf(ret / tot * 100, 1) + '% de ' + brl(tot) : '—'}${comp ? '<br>' + comp : ''}</div></div>
    <div class="card kpi t-laranja clic" onclick="filtroPainel('g','alta')"><div class="l">Apontamentos de gravidade alta</div><div class="v">${aps.filter(a => a.g === 'alta').reduce((s, a) => s + a.n, 0)}</div><div class="n">${brl(aps.filter(a => a.g === 'alta').reduce((s, a) => s + a.R, 0))} envolvidos · <b>clique para filtrar</b></div></div>
    <div class="card kpi ${pendentes ? 't-laranja' : 't-verde'} clic" onclick="PF.rev=!PF.rev;renderPainel()"><div class="l">Revisão do auditor</div><div class="v">${pendentes} pendente(s)</div><div class="n">${nAp} aprovado(s) · ${nRp} reprovado(s) · <b>clique para ${PF.rev ? 'esconder' : 'ver'} os aprovados</b></div></div>
    <div class="card kpi t-azul"><div class="l">Fotos lidas pela IA</div><div class="v">${lidas.length} de ${comFoto.length}</div><div class="n">${comFoto.length < D.length ? (D.length - comFoto.length) + ' despesa(s) sem foto guardada' : 'todas as despesas com foto guardada'}</div></div>
    <div class="card kpi ${comOS < D.length / 2 ? 't-laranja' : 't-verde'}"><div class="l">Despesas com OS</div><div class="v">${comOS} de ${D.length}</div><div class="n">pela observação, pela foto ou vinculada</div></div>
    <div class="card kpi ${coer.incoerente ? 't-vermelho' : 't-verde'}"><div class="l">Compras × manutenção</div><div class="v">${lidas.length ? nf(coer.coerente / lidas.length * 100, 0) + '%' : '—'}</div><div class="n">${lidas.length ? `coerentes · ${coer.parcial} em parte · ${coer.incoerente} incoerentes` : 'aguardando a leitura das fotos'}</div></div>
    <div class="card kpi ${alm.length ? 't-laranja' : 't-cinza'}"><div class="l">Tinha no almoxarifado</div><div class="v">${alm.length}</div><div class="n">${alm.length ? brl(alm.reduce((s, x) => s + x.a.R, 0)) + ' comprados por reembolso' : ALMOX && ALMOX.erro ? 'almoxarifado indisponível' : 'itens do cupom × estoque'}</div></div>
  </div>
  <div class="g2" style="margin-top:14px">
    <div class="card"><h3>Onde estão os apontamentos</h3><div class="small mut" style="margin-bottom:8px">Despesas por pior gravidade em cada relatório. Clique para filtrar.</div>
      ${ordem.slice().reverse().filter(r => porRel[r.relatorio]).map(r => { const o = porRel[r.relatorio]; return `<div class="adp-rel${PF.rel === r.relatorio ? ' on' : ''}" onclick="filtroPainel('rel','${esc(r.relatorio)}')"><span>#${esc(r.relatorio)} <span class="mut">${dBR(r.periodo_fim)}</span></span><span class="adp-st">${seg(o, 'alta', 'g-a')}${seg(o, 'media', 'g-m')}${seg(o, 'atencao', 'g-t')}${seg(o, 'ok', 'g-o')}</span><span class="bv">${o.alta} alta</span></div>`; }).join('')}
      <div class="adp-leg"><span><i class="g-a"></i>alta</span><span><i class="g-m"></i>média</span><span><i class="g-t"></i>atenção</span><span><i class="g-o"></i>sem apontamento</span></div></div>
    <div class="card"><h3>Lojas com mais valor em apontamento</h3><div class="small mut" style="margin-bottom:8px">Gravidade alta ou média. Clique para filtrar.</div>
      ${semLoja ? `<div class="small adp-clic${PF.loja === '0' ? ' on' : ''}" style="margin:-2px 0 8px;padding:3px 4px;color:#fcd34d" onclick="filtroPainel('loja','0')">Sem loja informada: ${brl(semLoja.v)} em ${semLoja.q} despesa(s) com apontamento — clique para ver</div>` : ''}
      ${lojasTop.length ? lojasTop.map(l => `<div class="hbar adp-clic${PF.loja === l.k ? ' on' : ''}" onclick="filtroPainel('loja','${l.k}')"><span>${esc(l.nome)} <span class="mut">(${l.q})</span></span><span class="bt"><i style="width:${Math.max(l.v / mxL * 100, 1)}%;background:var(--bad)"></i></span><span class="bv">${brl(l.v)}</span></div>`).join('') : '<div class="small mut">Nenhuma loja com apontamento alto ou médio.</div>'}</div>
  </div>
  <div class="g2" style="margin-top:14px">
    <div class="card"><h3>As compras servem para a manutenção?</h3><div class="small mut" style="margin-bottom:8px">Itens do cupom × serviço/reclamação da OS (ou a observação, quando não há OS).</div>
      ${lidas.length ? `<div class="adp-st adp-big">${seg(coer, 'coerente', 'g-o')}${seg(coer, 'parcial', 'g-m')}${seg(coer, 'incoerente', 'g-a')}${seg(coer, 'sem_referencia', 'g-t')}</div>
      <div class="adp-leg"><span><i class="g-o"></i>coerente ${coer.coerente}</span><span><i class="g-m"></i>em parte ${coer.parcial}</span><span><i class="g-a"></i>incoerente ${coer.incoerente}</span><span><i class="g-t"></i>sem OS ${coer.sem_referencia}</span></div>`
      : `<div class="small mut">${IA && IA.ia ? 'Abra um relatório e use “Ler fotos com IA”.' : 'A leitura por IA ainda não foi ligada no Supabase: falta cadastrar a chave gratuita GEMINI_API_KEY nas Edge Functions. As fotos já aparecem em cada despesa.'}</div>`}</div>
    <div class="card"><h3>Comprado por reembolso, mas o almoxarifado tinha</h3>
      ${alm.length ? `<div class="tw" style="max-height:300px"><table><thead><tr><th>Item do cupom</th><th>Loja</th><th class="n">Pago</th><th>No almoxarifado</th></tr></thead><tbody>${alm.sort((a, b) => b.a.R - a.a.R).slice(0, 40).map(x => `<tr class="adp-lin" onclick="irPara('${esc(x.r.relatorio)}','${esc(x.d.id)}')"><td>${esc(x.a.txt.split(' → ')[0])}</td><td>${esc(x.d.loja || '—')}</td><td class="n">${brl(x.a.R)}</td><td class="small">${esc(x.a.txt.split(' → ')[1] || '')}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="small mut">${lidas.length ? 'Nenhum item lido nas fotos existe com saldo no almoxarifado.' : 'Aparece depois da leitura das fotos: cada item do cupom é procurado no estoque do almoxarifado.'}</div>`}</div>
  </div>
  ${blocoSallamo(salR)}
  ${blocoVeiculos(base)}
  <h2 style="margin-top:18px">Fila de auditoria · comece por aqui</h2>
  <div class="pgrid">${fila.length ? fila.map(x => `<div class="card adp-fila ${x.g === 3 ? 'alta' : 'media'}" onclick="irPara('${esc(x.r.relatorio)}','${esc(x.d.id)}')" tabindex="0" onkeydown="if(event.key==='Enter')this.click()">
      ${(x.d.fotos_paths || [])[0] ? `<img data-foto="${esc(x.d.fotos_paths[0])}" alt="Comprovante da despesa #${esc(x.d.id)}" loading="lazy">` : '<div class="adp-sem">sem foto</div>'}
      <div><div class="small mut">#${esc(x.r.relatorio)} · #${esc(x.d.id)} · ${esc(x.d.data_doc)}</div><b>${esc(x.d.fornecedor)}</b><div class="adp-v">${brl(x.d.valor)}</div>
      <div>${chip(x.g === 3 ? 'Alta' : 'Média', x.g === 3 ? 'r-alto' : 'r-medio')} <span class="small">${esc(x.motivo)}</span></div><div class="small mut">${esc(x.d.loja || '—')}</div>
      <div class="row" style="margin-top:6px"><button class="btn adp-mini adp-ok" onclick="revisar('${esc(x.r.relatorio)}','${esc(x.d.id)}','*','aprovado',event)">✓ Aprovar</button><button class="btn adp-mini adp-no" onclick="revisar('${esc(x.r.relatorio)}','${esc(x.d.id)}','*','reprovado',event)">✗ Reprovar</button></div></div></div>`).join('') : '<div class="card vazio">Nenhuma despesa pendente de revisão com apontamento alto ou médio neste filtro.</div>'}</div>`;
  RHAp.ligar($('adpAp'), aps);
  preencherFotos(el);
}

// ---------- Duplicadas: as fotos das duas despesas lado a lado ----------
const DUP_RX = /^r:(duplicada|duplicada outro|relançada|foto repetida)$/;
function achaDespesa(rel, id) { const p = PAY[rel]; return p ? (p.despesas || []).find(y => String(y.id) === String(id)) || null : null; }
// O par vem do texto do apontamento ("da despesa #X deste relatório", "#X do relatório #Y", "já está no relatório #Y")
// Índice dos pares, montado uma vez por carga: ida (o texto do apontamento cita a outra) e volta (a outra cita esta)
let DUPIDX = null;
function idxDup() {
  const sig = LISTA.map(r => r.relatorio + ':' + (r.payload.despesas || []).length).join(',');
  if (DUPIDX && DUPIDX.lista === LISTA && DUPIDX.sig === sig) return DUPIDX.m;
  const m = new Map(), liga = (r1, id1, r2, id2) => { if (String(r1) === String(r2) && String(id1) === String(id2)) return; const k = r1 + '|' + id1, s2 = m.get(k) || new Map(); s2.set(r2 + '|' + id2, {rel: String(r2), id: String(id2)}); m.set(k, s2); };
  for (const r of LISTA) for (const d of (r.payload.despesas || [])) {
    const t = String(d.achado || ''), rel = r.relatorio, par = [];
    for (const x of t.matchAll(/despesa #(\d+) deste relat[óo]rio/gi)) par.push([rel, x[1]]);
    for (const x of t.matchAll(/despesa #(\d+) do relat[óo]rio #(\d+)/gi)) par.push([x[2], x[1]]);
    for (const x of t.matchAll(/despesa #(\d+) j[áa] est[áa] no relat[óo]rio #(\d+)/gi)) par.push([x[2], x[1]]);
    for (const x of t.matchAll(/mesmo cupom da despesa #(\d+)/gi)) par.push([rel, x[1]]);
    for (const [r2, id2] of par) { liga(rel, d.id, r2, id2); liga(r2, id2, rel, d.id); }
  }
  DUPIDX = {lista: LISTA, sig, m}; return m;
}
function parceirosDup(rel, d) {
  const s2 = idxDup().get(rel + '|' + d.id);
  return s2 ? [...s2.values()].map(p => ({...p, d: achaDespesa(p.rel, p.id)})) : [];
}
function cartaoPar(rel, id, d, titulo) {
  if (!d) return `<div class="adp-parc"><div class="small"><b>${esc(titulo)}</b> · #${esc(rel)} · #${esc(id)}</div><div class="small mut">Despesa não encontrada: o relatório #${esc(rel)} não está importado aqui.</div></div>`;
  return `<div class="adp-parc"><div class="row" style="justify-content:space-between;gap:6px"><span class="small"><b>${esc(titulo)}</b> · relatório #${esc(rel)} · despesa #${esc(id)}</span><button class="btn adp-mini" onclick="irPara('${esc(rel)}','${esc(id)}')">ver despesa</button></div>
    <div><b>${esc(d.fornecedor || '')}</b> · ${brl(d.valor)}</div><div class="small mut">${esc(d.data_doc || '')} ${esc(d.hora_doc || '')} · ${esc(d.conta || '')}${d.documento ? ' · doc. ' + esc(d.documento) : ''}${(d.leitura || {}).total != null ? ' · cupom lido ' + brl(d.leitura.total) : ''}</div>
    ${d.obs ? `<div class="small mut">${esc(String(d.obs).slice(0, 140))}</div>` : ''}
    ${miniFotos(d, 4) || '<div class="adp-semfoto">sem foto guardada</div>'}</div>`;
}
function blocoParDup(rel, d, comEsta) {
  const ps = parceirosDup(rel, d); if (!ps.length) return '';
  return `<div class="adp-par">${comEsta ? cartaoPar(rel, d.id, d, 'Esta despesa') : ''}${ps.map(p => cartaoPar(p.rel, p.id, p.d, comEsta ? 'Duplicada com' : 'Comparar com a despesa duplicada')).join('')}</div>`;
}

// ---------- Despesas por veículo (placa do relatório, da foto ou da observação) ----------
const PLACA_RX = /\b([A-Z]{3})[\s-]?(\d[A-Z0-9]\d{2})\b/i, PLACA_RX6 = /\b([A-Z]{3})[\s-]?(\d[A-Z0-9]?\d{1,2})\b/i;
const fmtPlaca = p => p.slice(0, 3) + '-' + p.slice(3);
function placaDe(d) {
  const L = d.leitura || {};
  for (const [s, fonte] of [[d.placa, 'relatório'], [L.placa, 'foto'], [d.obs, 'observação']]) {
    const t = String(s || ''); if (!t || t === '—') continue;
    const m = PLACA_RX.exec(t); if (m) return {p: (m[1] + m[2]).toUpperCase(), fonte, prov: /prov[áa]vel/i.test(t)};
    if (fonte !== 'observação') { const m6 = PLACA_RX6.exec(t); if (m6) return {p: (m6[1] + m6[2]).toUpperCase(), fonte, prov: true, inc: true}; }
  }
  return null;
}
function lev1(a, b) { // distância de edição até 1 (leitura com um caractere trocado/faltando)
  if (a === b) return true; if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, dif = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++dif > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return dif + (a.length - i) + (b.length - j) <= 1;
}
const CAT_V = c => /combust/i.test(c) ? 'comb' : /estacion|ped[áa]g/i.test(c) ? 'estac' : /ve[íi]cul|pneu|borrach|mec[âa]n/i.test(c) ? 'manut' : 'outros';
function veiculos(base) {
  const V = {}, sem = {n: 0, v: 0, itens: []};
  for (const x of base) {
    const pl = placaDe(x.d), cat = CAT_V(x.d.conta || '');
    if (!pl) { if (cat !== 'outros') { sem.n++; sem.v += Number(x.d.valor) || 0; sem.itens.push({...x, pl: null}); } continue; }
    (V[pl.p] ||= {p: pl.p, itens: []}).itens.push({...x, pl});
  }
  // junta leituras aproximadas (um caractere a mais/menos/trocado) na placa mais usada
  const ks = Object.keys(V).sort((a, b) => V[b].itens.length - V[a].itens.length || b.length - a.length);
  for (const k of ks.slice().reverse()) { const alvo = ks.find(o => o !== k && V[o] && o.length === 7 && V[o].itens.length >= V[k].itens.length && lev1(k, o) && k.slice(0, 3) === o.slice(0, 3)); if (alvo && V[k]) { V[k].itens.forEach(i => { i.pl = {...i.pl, aprox: k}; }); V[alvo].itens.push(...V[k].itens); delete V[k]; } }
  const out = Object.values(V).map(v => {
    const it = v.itens.sort((a, b) => isoBR(a.d.data_doc).localeCompare(isoBR(b.d.data_doc)));
    const s = {comb: 0, estac: 0, manut: 0, outros: 0}, nComb = it.filter(i => CAT_V(i.d.conta || '') === 'comb').length;
    it.forEach(i => { s[CAT_V(i.d.conta || '')] += Number(i.d.valor) || 0; });
    const porDia = {}; it.filter(i => CAT_V(i.d.conta || '') === 'comb').forEach(i => { porDia[i.d.data_doc] = (porDia[i.d.data_doc] || 0) + 1; });
    const maxDia = Math.max(0, ...Object.values(porDia));
    const datas = it.map(i => i.d.data_doc).filter(Boolean);
    return {p: v.p, it, n: it.length, tot: it.reduce((t, i) => t + (Number(i.d.valor) || 0), 0), s, nComb, maxDia, ini: datas[0] || '', fim: datas[datas.length - 1] || '',
      rels: [...new Set(it.map(i => i.r.relatorio))], fontes: [...new Set(it.map(i => i.pl.fonte))], prov: it.every(i => i.pl.prov), aprox: it.some(i => i.pl.aprox || i.pl.inc)};
  }).sort((a, b) => b.tot - a.tot);
  return {lista: out, sem};
}
function isoBR(br) { const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(String(br || '')); return m ? `${m[3]}-${m[2]}-${m[1]}` : String(br || ''); }
let VEIC = null;
function blocoVeiculos(base) {
  VEIC = veiculos(base); const {lista, sem} = VEIC;
  if (!lista.length && !sem.n) return '';
  const tot = lista.reduce((s, v) => s + v.tot, 0);
  return `<div class="card" id="adpVeic" style="margin-top:14px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Despesas por veículo</h3><span class="small mut">${lista.length} placa(s) · ${brl(tot)}</span></div>
    <div class="small mut" style="margin:4px 0 10px">Placa da despesa no relatório, lida na foto do cupom ou escrita na observação. Clique na placa para ver as despesas e as fotos.</div>
    ${lista.length ? `<div class="tw"><table><thead><tr><th>Placa</th><th class="n">Despesas</th><th class="n">Total</th><th class="n">Combustível</th><th class="n">Estac./pedágio</th><th class="n">Manutenção</th><th class="n">Outras</th><th>Período</th><th>Relatórios</th><th>Alerta</th></tr></thead><tbody>
    ${lista.map(v => `<tr class="adp-lin" onclick="abrirVeiculo('${v.p}')"><td><b>${fmtPlaca(v.p)}</b>${v.prov ? ' <span class="small mut">provável</span>' : ''}${v.aprox ? ' <span class="small mut" title="Leitura com um caractere diferente juntada a esta placa">≈</span>' : ''}<div class="small mut">${esc(v.fontes.join(', '))}</div></td>
      <td class="n">${v.n}</td><td class="n"><b>${brl(v.tot)}</b></td><td class="n">${v.s.comb ? brl(v.s.comb) + `<div class="small mut">${v.nComb} abast.</div>` : '—'}</td><td class="n">${v.s.estac ? brl(v.s.estac) : '—'}</td><td class="n">${v.s.manut ? brl(v.s.manut) : '—'}</td><td class="n">${v.s.outros ? brl(v.s.outros) : '—'}</td>
      <td class="small">${esc(v.ini)}${v.fim && v.fim !== v.ini ? ' a ' + esc(v.fim) : ''}</td><td class="small">${v.rels.map(r => '#' + esc(r)).join(' ')}</td>
      <td>${v.maxDia >= 2 ? chip(v.maxDia + ' abast. no mesmo dia', 'r-alto') : ''}${v.nComb >= 4 ? chip(v.nComb + ' abastecimentos', 'r-medio') : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="small mut">Nenhuma despesa com placa.</div>'}
    ${sem.n ? `<div class="small adp-clic" style="margin-top:8px;padding:3px 4px;color:#fcd34d" onclick="abrirVeiculo('')">Sem placa: ${sem.n} despesa(s) de veículo (combustível, estacionamento, pedágio, manutenção) · ${brl(sem.v)} — clique para ver</div>` : ''}
  </div>`;
}
function abrirVeiculo(p) {
  if (!VEIC) return;
  const v = p ? VEIC.lista.find(x => x.p === p) : {p: '', it: VEIC.sem.itens, n: VEIC.sem.n, tot: VEIC.sem.v};
  if (!v) return;
  let m = $('adpMod');
  if (!m) { m = document.createElement('div'); m.id = 'adpMod'; m.className = 'adp-lb'; m.addEventListener('click', e => { if (e.target === m) m.classList.remove('on'); }); document.body.appendChild(m); }
  AP_ABERTO = null;
  m.innerHTML = `<div class="card adp-modal"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${p ? 'Veículo ' + fmtPlaca(p) : 'Despesas de veículo sem placa'}</h3><span class="row">${typeof botoesImpressao === 'function' ? botoesImpressao(`imprimirVeiculo('print','${esc(p || '')}')`, `imprimirVeiculo('pdf','${esc(p || '')}')`) : ''}<button class="btn" onclick="$('adpMod').classList.remove('on')">✕</button></span></div>
    <div class="small mut" style="margin:6px 0 10px">${v.n} despesa(s) · ${brl(v.tot)}${p ? '' : ' → exigir placa e km do hodômetro em todo abastecimento'}</div>
    <div class="tw"><table><thead><tr><th>Data</th><th>Relatório</th><th>Despesa</th><th>Tipo</th><th>Fornecedor</th><th class="n">Valor</th>${p ? '<th>Placa lida</th>' : ''}<th>Fotos</th></tr></thead><tbody>
    ${v.it.map(i => `<tr class="adp-lin" onclick="if(!event.target.closest('img'))irPara('${esc(i.r.relatorio)}','${esc(i.d.id)}')"><td>${esc(i.d.data_doc || '')} <span class="small mut">${esc(i.d.hora_doc || '')}</span></td><td>#${esc(i.r.relatorio)}</td><td>#${esc(i.d.id)}</td><td>${esc(i.d.conta || '')}</td><td>${esc(i.d.fornecedor || '')}</td><td class="n">${brl(i.d.valor)}</td>
      ${p ? `<td class="small">${esc(i.pl.fonte)}${i.pl.aprox ? ' (lido ' + esc(i.pl.aprox) + ')' : ''}${i.pl.prov && !i.pl.aprox ? ' (provável)' : ''}</td>` : ''}<td>${miniFotos(i.d, 2)}</td></tr>`).join('')}</tbody></table></div>
    <div class="small mut" style="margin-top:8px">Clique na linha para abrir a despesa; clique na foto para ampliar.</div></div>`;
  m.classList.add('on'); preencherFotos(m);
}
