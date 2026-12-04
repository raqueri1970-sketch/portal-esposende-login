import {auditar, brl, campoRubrica, centavos, chaveVinculo, cnpjValido, cpfValido, dataISO, digitos, normalizar, safeDifference} from './core.mjs';
import {criarLeitorBases} from './bases.mjs';
import {colunas, lerEvidencias, tabelaEvidencias} from './evidencias.mjs';
import {lerArquivoPDF} from './pdf.mjs';

const page = document.getElementById('pg-rescisoes-auditoria');
const asset = file => new URL(file, import.meta.url).href;
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const label = {confere:'Conferido', divergencia:'Divergência', pendente:'Pendente', informativo:'Informativo'};
const decimal = amount => amount == null ? '' : (amount / 100).toFixed(2).replace('.',',');
const statusTitle = {confere:'Conferida', divergencia:'Com divergências', pendente:'Com pendências'};
const dedupe = (list, key) => [...new Map(list.map(item => [item[key],item])).values()];
const docs = [], files = new Set(), failures = [];
const byId = id => page.querySelector('#ra-' + id);
let active, busy = false, findings = [];
const date = value => value ? value.split('-').reverse().join('/') : '—';
const db = () => typeof sb === 'undefined' ? null : sb;
const mask = value => value?.length === 11 ? '•••.•••.•••-' + value.slice(-2) : '';
const now = () => new Date().toLocaleString('pt-BR', {timeZone:'America/Sao_Paulo'});
const status = (text, error = false) => { byId('message').textContent = text; byId('message').classList.toggle('ra-error',error); };

function css() {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = asset('./painel.css');
  document.head.append(link);
}
function shell() {
  page.innerHTML = `
    <h1>Auditoria de rescisões</h1>
    <p class="sub">Importe os termos de rescisão. Confira cada verba, as divergências e a comprovação do pagamento.</p>
    <section class="ra-intake" aria-labelledby="ra-intake-title">
      <div>
        <h2 id="ra-intake-title">Importar PDFs de rescisão</h2>
        <p>Selecione ou arraste os TRCTs. O portal cruza os documentos com as bases disponíveis.</p>
      </div>
      <button class="dash-btn ra-primary" id="ra-select" type="button">Selecionar PDFs</button>
      <input type="file" id="ra-pdfs" accept="application/pdf,.pdf" multiple hidden>
    </section>
    <p class="ra-message" id="ra-message" role="status" aria-live="polite"></p>
    <details class="ra-settings">
      <summary>Bases complementares</summary>
      <p>Vincule o retorno bancário, a memória de cálculo do DP e as evidências de FGTS pelo CNPJ, CPF e data de desligamento. As próximas auditorias usam os registros salvos no RH.</p>
      <div class="ra-buttons">
        <button class="dash-btn" id="ra-model" type="button">Baixar modelo CSV</button>
        <button class="dash-btn" id="ra-sources" type="button">Importar evidências CSV</button>
        <input type="file" id="ra-evidence" accept=".csv,text/csv" hidden>
      </div>
      <p class="ra-help">O modelo aceita pagamento liquidado, estornado ou pendente. Use uma referência exclusiva do banco por movimento. A memória do DP informa a rubrica do TRCT e o valor esperado.</p>
    </details>
    <div id="ra-findings"></div>
    <section class="ra-queue" aria-labelledby="ra-queue-title">
      <div class="ra-queuebar">
        <div><h2 id="ra-queue-title">Lote de rescisões</h2><p id="ra-count"></p></div>
        <div class="ra-buttons">
          <button class="dash-btn" id="ra-rerun" type="button">Atualizar cruzamentos</button>
          <button class="dash-btn" id="ra-export" type="button">Exportar Excel</button>
          <button class="dash-btn" id="ra-print" type="button">Imprimir / PDF</button>
        </div>
      </div>
      <div class="ra-filters">
        <label>Buscar <input id="ra-query" type="search" placeholder="Nome, matrícula ou arquivo"></label>
        <label>Resultado <select id="ra-filter"><option value="">Todos</option><option value="divergencia">Com divergências</option><option value="pendente">Com pendências</option><option value="confere">Conferidas</option></select></label>
      </div>
      <div id="ra-errors"></div>
      <div class="ra-table" id="ra-results"></div>
    </section>
    <dialog id="ra-detail" class="ra-dialog" aria-labelledby="ra-detail-title"></dialog>`;
}

function setBusy(value) {
  busy = value;
  ['select','sources','rerun','export','print'].forEach(id => { byId(id).disabled = value || (['rerun','export','print'].includes(id) && !docs.length); });
  page.setAttribute('aria-busy',String(value));
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
function model() {
  const example = [
    ['11222333000181','52998224725','31/10/2026','pagamento','RET-001','','','06/11/2026','4700,00','','liquidado','Exemplo fictício · retorno bancário'],
    ['11222333000181','52998224725','31/10/2026','rubrica','MEM-001','Saldo de salário','provento/50','','2500,00','','validada','Exemplo fictício · memória do DP'],
    ['11222333000181','52998224725','31/10/2026','cobertura','MEM-001','','','','','','validada','Exemplo fictício · memória com cobertura de todas as verbas'],
    ['11222333000181','52998224725','31/10/2026','fgts','GUIA-001','','','06/11/2026','1200,00','1200,00','liquidado','Exemplo fictício · FGTS Digital']
  ];
  download(new Blob(['\uFEFF',[colunas,...example].map(row => row.join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'modelo-evidencias-rescisao.csv');
}
async function importEvidence(file) {
  if (!file || busy) return;
  setBusy(true);
  status('Validando evidências…');
  try {
    if (file.size > 2 * 1024 * 1024) throw new Error('O limite é de 2 MB.');
    const evidence = await lerEvidencias(await file.text());
    if (!db()) throw new Error('A sessão do Portal está indisponível.');
    const {error} = await db().from(tabelaEvidencias).upsert(evidence,{onConflict:'chave,tipo,referencia'});
    if (error) throw new Error(error.code === 'PGRST205' ? 'A tabela privada de evidências ainda precisa ser habilitada no Portal.' : 'A base recusou a gravação. Confirme a permissão de RH e os dados da planilha.');
    if (docs.length) await analyze();
    status(evidence.length + ' evidência(s) salvas.');
  } catch(error) {
    status('Falha na importação. ' + error.message,true);
  } finally { setBusy(false); }
}

async function analyze() {
  const seen = new Map();
  for (const doc of docs) {
    const key = chaveVinculo(doc);
    if (key && (!doc.ocr || doc.ocrConfirmed)) seen.set(key,1 + (seen.get(key) || 0));
  }
  const reader = criarLeitorBases(db(),{
    folhas:() => typeof folhasOrdenadas === 'function' ? folhasOrdenadas() : [],
    mask:cpf => typeof cpfMascarado === 'function' ? cpfMascarado(cpf) : null
  });
  for (let index = 0; index < docs.length; index += 4) {
    status('Cruzando bases · ' + Math.min(index + 4,docs.length) + ' de ' + docs.length + ' termos…');
    await Promise.all(docs.slice(index,index + 4).map(async doc => {
      const key = chaveVinculo(doc);
      doc.versions = seen.get(key) || 0;
      let data = {};
      if (key && doc.versions === 1 && (!doc.ocr || doc.ocrConfirmed)) {
        try { data = await reader(doc); }
        catch {
          data.checks = [{group:'Bases',title:'Falha no cruzamento',status:'pendente',source:'Portal',detail:'Atualize os cruzamentos para tentar novamente.'}];
        }
      }
      doc.audit = auditar(doc,data);
    }));
  }
  page.dataset.auditedAt = now();
  render();
}
async function importPDFs(input) {
  if (busy || !input.length) return;
  setBusy(true);
  let imported = 0;
  try {
    for (const file of Array.from(input).slice(0,100)) {
      status('Lendo ' + file.name + '…');
      try {
        const {hash,docs:newDocs} = await lerArquivoPDF(file,(page,total,ocr) => status(file.name + ' · página ' + page + ' de ' + total + (ocr ? ' · OCR' : '')));
        if (files.has(hash)) continue;
        files.add(hash);
        for (const doc of newDocs) docs.push({...doc, id:crypto.randomUUID(), hash, original:file});
        imported += newDocs.length;
        for (let index = failures.length - 1; index >= 0; index--) if (failures[index].filename === file.name) failures.splice(index,1);
      } catch (error) {
        failures.push({filename:file.name, message:error.message || 'Falha na leitura do PDF.'});
      }
    }
    if (docs.length) await analyze();
    else render();
    status(imported + ' termo(s) importados · ' + failures.length + ' falha(s) de leitura.' + (input.length > 100 ? ' Foram processados os primeiros 100 PDFs da seleção.' : ''),failures.length > 0);
  } finally { setBusy(false); }
}

function displayName(doc) { return doc.nome || doc.file; }
function selectedRows() {
  const query = normalizar(byId('query').value);
  return docs.filter(doc => doc.audit && (!byId('filter').value || doc.audit.status === byId('filter').value) && normalizar([doc.nome,doc.matricula,doc.file].join(' ')).includes(query));
}
function findingsOf(selection) {
  const groups = new Map();
  for (const doc of selection) for (const issue of doc.audit.checks.filter(check => ['divergencia','pendente'].includes(check.status))) {
    const key = [issue.group,issue.title,issue.status].join('|');
    const prior = groups.get(key) || {issue, docs:[], delta:0};
    prior.docs.push(doc);
    if (issue.group === 'Banco' && issue.title === 'Líquido efetivamente creditado') prior.delta += Math.abs(safeDifference(issue) || 0);
    groups.set(key,prior);
  }
  return [...groups.values()].map(({issue,docs:affected,delta}) => {
    const cases = dedupe(affected,'id');
    return {
      t:issue.group + ' · ' + issue.title, n:cases.length, u:'termos', g:issue.status === 'divergencia' ? 'alta' : 'atencao', R:delta / 100,
      d:issue.detail || 'Compare as evidências na ficha do termo.', lei:issue.group === 'Banco' ? 'CLT, art. 477, § 6º, quando aplicável ao prazo' : issue.group,
      rec:issue.status === 'pendente' ? 'Complete a evidência ou revise o vínculo.' : 'Revise a origem da diferença antes de aprovar.',
      nomes:cases.map(displayName), abrir:() => openFinding(cases,issue.title)
    };
  });
}

function render() {
  const list = selectedRows();
  const counts = Object.keys(statusTitle).map(key => docs.filter(doc => doc.audit?.status === key).length + ' ' + statusTitle[key].toLowerCase());
  byId('count').textContent = docs.length ? docs.length + ' termo(s) · ' + counts.join(' · ') + ' · conferência em ' + page.dataset.auditedAt : 'Nenhum PDF importado.';
  byId('errors').innerHTML = failures.length ? '<details class="ra-fail" open><summary>Arquivos que precisam de revisão</summary><ul>' +
    failures.map(f => '<li><strong>' + escape(f.filename) + '</strong> · ' + escape(f.message) + '</li>').join('') + '</ul></details>' : '';
  byId('results').innerHTML = list.length ? `<table><thead><tr><th scope="col">Colaborador / arquivo</th><th scope="col">Desligamento</th><th scope="col">Líquido no TRCT</th><th scope="col">Resultado</th></tr></thead><tbody>${list.map(doc => `<tr><td><button type="button" class="ra-link" data-doc="${doc.id}">${escape(displayName(doc))}</button><small>${escape(doc.file)} · p. ${doc.pages.join(', ')}</small></td><td>${date(doc.saida)}</td><td>${brl(doc.totals.liquido)}</td><td><span class="ra-tag ra-${doc.audit.status}">${statusTitle[doc.audit.status]}</span></td></tr>`).join('')}</tbody></table>` : '<p class="ra-empty">' + (docs.length ? 'Nenhuma rescisão corresponde ao filtro.' : 'O resultado de cada termo aparecerá aqui após a importação.') + '</p>';
  findings = window.RHAp?.ordenar(findingsOf(list)) || findingsOf(list);
  const wasOpen = byId('findings').querySelector('details')?.open;
  byId('findings').innerHTML = !docs.length ? '' : window.RHAp?.bloco(findings,{aberto:wasOpen}) || fallback(findings);
  if (window.RHAp) window.RHAp.ligar(byId('findings'),findings);
}

function fallback(items) {
  return '<details class="ra-settings"><summary>Apontamentos de auditoria · ' + items.length + '</summary>' +
    items.map((item,index) => '<p><button class="ra-link" type="button" data-finding="' + index + '">' + escape(item.t) + '</button> · ' + item.n + ' termo(s)</p>').join('') + '</details>';
}
function modal(html) {
  const dialog = byId('detail');
  dialog.innerHTML = '<form method="dialog" class="ra-close"><button class="dash-btn" type="submit">Fechar</button></form>' + html;
  if (!dialog.open) dialog.showModal();
}
function openFinding(cases,title) {
  modal('<h2 id="ra-detail-title">' + escape(title) + '</h2><ul>' + cases.map(doc => `<li><button type="button" class="ra-link" data-doc="${doc.id}">${escape(displayName(doc))}</button> · ${date(doc.saida)}</li>`).join('') + '</ul>');
}
function tableChecks(checks, atalhos = false) {
  return `<div class="ra-table"><table><thead><tr><th>Conferência e fonte</th><th>TRCT / pago</th><th>Base / devido</th><th>Diferença</th><th>Resultado</th></tr></thead><tbody>${checks.map(check => `<tr><td><strong>${escape(check.group + ' · ' + check.title)}</strong><small>${escape([check.source,check.detail].filter(Boolean).join(' · '))}</small>${atalhos && check.atalho ? `<button class="ra-link" type="button" data-bases-view="${escape(check.atalho.view)}" data-competencia="${escape(check.atalho.competencia)}" data-matricula="${escape(check.atalho.matricula)}">Abrir fonte no RH</button>` : ''}</td><td>${brl(check.pdf)}</td><td>${brl(check.base)}</td><td>${brl(safeDifference(check))}</td><td><span class="ra-tag ra-${check.status}">${label[check.status]}</span></td></tr>`).join('')}</tbody></table></div>`;
}
function openDoc(doc) {
  active = doc;
  const review = doc.ocr ? '<label class="ra-check"><input type="checkbox" name="confirmed" ' + (doc.ocrConfirmed ? 'checked' : '') + '> Conferi a leitura do OCR no documento original</label>' : '';
  const totals = ['bruto','descontos','liquido'].map((key,index) => `<label>${['Bruto','Deduções','Líquido'][index]}<input name="total-${key}" value="${decimal(doc.totals[key])}" placeholder="0,00" inputmode="decimal"></label>`).join('');
  const items = doc.items.map(item => [item.kind,item.code,item.title.replace(/\|/g,' '),decimal(item.value),item.page].join(' | ')).join('\n');
  const ocrFields = doc.ocr ? `${totals}<label class="ra-wide">Rubricas lidas. Use uma linha por verba no formato categoria | código | descrição | valor | página
    <textarea name="rubricas" rows="6" spellcheck="false">${escape(items)}</textarea></label>` : '';
  modal(`<h2 id="ra-detail-title">${escape(displayName(doc))}</h2>
    <p>${escape(doc.file)} · páginas ${doc.pages.join(', ')} · desligamento ${date(doc.saida)} · CPF ${mask(doc.cpf)}</p>
    <p><button type="button" class="dash-btn" id="ra-original">Baixar PDF original</button> <button type="button" class="dash-btn" id="ra-remove">Remover deste lote</button></p>
    <details class="ra-settings"><summary>Revisar identificação e leitura</summary>
      <form id="ra-review" class="ra-review">
        <label>Nome<input name="nome" value="${escape(doc.nome)}" maxlength="150"></label>
        <label>CNPJ<input name="cnpj" value="${escape(doc.cnpj)}" inputmode="numeric" required></label>
        <label>CPF<input name="cpf" value="${escape(doc.cpf)}" inputmode="numeric" required></label>
        <label>Matrícula<input name="matricula" value="${escape(doc.matricula)}" maxlength="50"></label>
        <label>Desligamento<input name="saida" value="${escape(doc.saida)}" type="date" required></label>
        ${ocrFields}${review}<button class="dash-btn" type="submit">Revisar e cruzar novamente</button><p id="ra-review-error" role="alert"></p>
      </form>
    </details>
    ${tableChecks(doc.audit.checks,true)}
    <details class="ra-settings"><summary>Rubricas lidas no PDF · ${doc.items.length}</summary><div class="ra-table"><table><thead><tr><th>Rubrica</th><th>Categoria</th><th>Página</th><th>Valor</th></tr></thead><tbody>${doc.items.map(row => `<tr><td>${escape(row.title)}</td><td>${row.kind}</td><td>${row.page}</td><td>${brl(row.value)}</td></tr>`).join('')}</tbody></table></div></details>`);
}
function exportRows() {
  return selectedRows().flatMap(doc => doc.audit.checks.map(check => ({
    Colaborador:displayName(doc), Matrícula:doc.matricula || '', CPF:mask(doc.cpf), Desligamento:doc.saida || '', PDF:doc.file, Páginas:doc.pages.join(', '),
    Grupo:check.group, Conferência:check.title, Resultado:label[check.status], 'TRCT ou pago':check.pdf == null ? null : check.pdf / 100,
    'Base ou devido':check.base == null ? null : check.base / 100, Diferença:safeDifference(check) == null ? null : safeDifference(check) / 100,
    Fonte:check.source, Evidência:check.detail
  })));
}
async function xlsxExport() {
  try {
    const excel = await import('https://cdn.jsdelivr.net/npm/exceljs@4.4.0/+esm');
    const workbook = new excel.default.Workbook();
    const logo = await fetch(asset('../faltas-atrasos/logo-esposende.jpg')).then(response => response.arrayBuffer());
    const image = workbook.addImage({buffer:new Uint8Array(logo),extension:'jpeg'});
    const add = (title, rows) => {
      const sheet = workbook.addWorksheet(title);
      sheet.addImage(image,{tl:{col:0,row:0},ext:{width:130,height:32}});
      sheet.getRow(3).getCell(1).value = 'Esposende · Auditoria de rescisões · ' + page.dataset.auditedAt;
      if (!rows.length) return;
      const cols = Object.keys(rows[0]);
      sheet.columns = cols.map(key => ({key,width:key === 'Evidência' || key === 'Quem compõe' ? 55 : 21}));
      sheet.getRow(5).values = cols;
      sheet.getRow(5).font = {bold:true,color:{argb:'FFFFFFFF'}};
      sheet.getRow(5).fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FF102648'}};
      rows.forEach(row => sheet.addRow(row));
    };
    add('Apontamentos',window.RHAp?.excel(findings) || findings.map(item => ({Achado:item.t, Gravidade:item.g, Quantidade:item.n, Recomendação:item.rec})));
    add('Conferências',exportRows());
    download(new Blob([await workbook.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'auditoria-rescisoes.xlsx');
  } catch { status('Falha ao montar o Excel. Recarregue o Portal e tente novamente.',true); }
}
function print() {
  const printWindow = window.open('','_blank','popup,width=1000,height=750');
  if (!printWindow) return status('Permita a janela de impressão para gerar o relatório.',true);
  const items = selectedRows();
  printWindow.document.write(`<!doctype html><html lang="pt-BR"><title>Auditoria de rescisões</title><meta charset="utf-8">
    <style>body{font:13px system-ui;color:#152135;margin:32px}table{border-collapse:collapse;width:100%;margin:8px 0 22px}th,td{text-align:left;padding:7px;border-bottom:1px solid #ddd}th{background:#eef1f6}small{display:block;color:#475569}h1,h2,h3{break-after:avoid}tr{break-inside:avoid}img{max-width:140px;max-height:48px}.ra-tag{white-space:nowrap}</style>
    <img src="${escape(asset('../faltas-atrasos/logo-esposende.jpg'))}" alt="Esposende"><h1>Auditoria de rescisões</h1><p>Esposende · Central de Auditoria &amp; Controle · ${escape(page.dataset.auditedAt)}</p>
    <h2>Apontamentos de auditoria</h2>${window.RHAp?.relatorio(findings) || '<ul>' + findings.map(item => '<li>' + escape(item.t) + '</li>').join('') + '</ul>'}
    ${items.map(doc => `<h2>${escape(displayName(doc))} · ${date(doc.saida)} · ${statusTitle[doc.audit.status]}</h2><p>${escape(doc.file)} · páginas ${doc.pages.join(', ')}</p>${tableChecks(doc.audit.checks)}`).join('')}</html>`);
  printWindow.document.close();
  Promise.all([...printWindow.document.images].map(img => img.decode().catch(() => {}))).then(() => { printWindow.focus(); printWindow.print(); });
}

css();
shell();
setBusy(false);
render();
byId('select').onclick = () => byId('pdfs').click();
byId('sources').onclick = () => byId('evidence').click();
byId('model').onclick = model;
byId('export').onclick = xlsxExport;
byId('print').onclick = print;
byId('pdfs').onchange = event => { const selected = [...event.target.files]; event.target.value = ''; void importPDFs(selected); };
byId('evidence').onchange = event => { const [file] = event.target.files; event.target.value = ''; void importEvidence(file); };
byId('rerun').onclick = async () => {
  if (busy) return;
  setBusy(true);
  try { await analyze(); status('Cruzamentos atualizados.'); }
  finally { setBusy(false); }
};
byId('query').addEventListener('input',render);
byId('filter').addEventListener('change',render);
const intake = page.querySelector('.ra-intake');
intake.addEventListener('dragover',event => { event.preventDefault(); intake.classList.toggle('ra-drag',!busy); });
intake.addEventListener('dragleave',() => intake.classList.remove('ra-drag'));
intake.addEventListener('drop',event => { event.preventDefault(); intake.classList.remove('ra-drag'); void importPDFs([...event.dataTransfer.files]); });
page.addEventListener('click',async event => {
  const item = event.target.closest('[data-doc]');
  if (item) openDoc(docs.find(doc => doc.id === item.dataset.doc));
  const found = event.target.closest('[data-finding]');
  if (found) findings[Number(found.dataset.finding)]?.abrir();
  const base = event.target.closest('[data-bases-view]');
  if (base) {
    const {basesView,competencia,matricula} = base.dataset;
    byId('detail').close();
    window.dispatchEvent(new CustomEvent('rh-auditoria-abrir',{detail:{view:basesView,competencia,matricula}}));
  }
  if (event.target.id === 'ra-original' && active) download(active.original,active.file);
  if (event.target.id === 'ra-remove' && active && !busy) {
    const doc = active;
    active = undefined;
    docs.splice(docs.indexOf(doc),1);
    if (!docs.some(other => other.hash === doc.hash)) files.delete(doc.hash);
    byId('detail').close();
    setBusy(true);
    try { await analyze(); status('Termo removido do lote.'); }
    finally { setBusy(false); }
  }
});
page.addEventListener('submit',async event => {
  if (event.target.id !== 'ra-review') return;
  event.preventDefault();
  if (busy || !active) return;
  const doc = active;
  const form = new FormData(event.target);
  const cpf = digitos(form.get('cpf')), cnpj = digitos(form.get('cnpj')), saida = dataISO(form.get('saida'));
  if (!cpfValido(cpf) || !cnpjValido(cnpj) || !saida) {
    byId('review-error').textContent = 'Confira o CPF, CNPJ e a data de saída.';
    return;
  }
  if (doc.ocr && form.has('confirmed')) {
    const totals = Object.fromEntries(['bruto','descontos','liquido'].map(key => [key,centavos(form.get('total-' + key))]));
    const items = String(form.get('rubricas') || '').trim().split(/\r?\n/).filter(line => line.trim()).map(line => {
      const [kind,code,title,amount,pageNumber] = line.split('|').map(part => part.trim());
      return {kind,code,title,value:centavos(amount),page:Number(pageNumber),key:campoRubrica(title)};
    });
    const invalidItems = items.some(item => !['provento','desconto'].includes(item.kind) || !/^\d{2,4}(?:\.\d+)?$/.test(item.code) || !item.title || item.value == null || !doc.pages.includes(item.page));
    if (Object.values(totals).some(value => value == null) || !items.length || invalidItems) {
      byId('review-error').textContent = 'Preencha os três totais e revise categoria, código, valor e página de cada rubrica.';
      return;
    }
    doc.totals = totals;
    doc.items = items;
    doc.warnings = doc.warnings.filter(warning => !/três totais|sem rubrica identificada|Nenhuma rubrica foi extraída|Totais repetidos/.test(warning));
  }
  Object.assign(doc,{cpf,cnpj,saida,nome:String(form.get('nome')).trim(),matricula:String(form.get('matricula')).trim(),ocrConfirmed:form.has('confirmed')});
  doc.warnings = doc.warnings.filter(warning => !warning.startsWith('Confira CNPJ') && !warning.startsWith('Página digitalizada'));
  if (doc.ocr && !doc.ocrConfirmed) doc.warnings.push('Página digitalizada. Confira a leitura no PDF original.');
  setBusy(true);
  try { await analyze(); openDoc(doc); status('Identificação revisada e cruzamentos atualizados.'); }
  finally { setBusy(false); }
});
