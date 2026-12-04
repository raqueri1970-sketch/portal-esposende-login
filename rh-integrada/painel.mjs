import {fontes,secoes,telas} from './fontes.mjs';
import {lerCobertura} from './cobertura.mjs';

const nav = document.getElementById('nav');
const main = document.getElementById('main');
const hubId = 'pg-rhi-visao';
const workspaceId = 'pg-rhi-fonte';
const baseUrl = new URL('../',import.meta.url);
const appointments = new Map();
const countStatus = {
  disponivel:'Disponível',
  'sem-registro':'Sem registros visíveis',
  indisponivel:'Acesso ou conexão indisponível',
  configurar:'Configuração pendente'
};
const dateFormat = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
let active, map, fetching = false;

function create(tag, text, attributes = {}) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  for (const [name,value] of Object.entries(attributes)) el.setAttribute(name,value);
  return el;
}
const formatDateTime = value => value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : '—';
const formatMonth = value => value ? value.split('-').reverse().join('/') : '';
const formatDate = value => value ? value.split('-').reverse().join('/') : '—';
function element(id) { return document.getElementById('rhi-' + id); }
function session() { return typeof sb === 'undefined' ? null : sb; }

function addButton(label,id,onclick) {
  const button = create('button',label,{type:'button','data-page':id});
  button.addEventListener('click',onclick);
  return button;
}
function buttonFor({title,view,go}) {
  const button = create('button',title,{type:'button',class:'dash-btn rhi-link'});
  if (view) button.dataset.view = view;
  if (go) button.dataset.go = go;
  return button;
}
function nativePage(id) {
  if (!document.getElementById(id)) {
    element('coverage-status').textContent = 'A tela solicitada ainda está carregando. Tente novamente.';
    return;
  }
  window.gotoPage(id);
}
function openHub() {
  nativePage(hubId);
  if (!map && !fetching) void refreshCoverage();
}
function portalUrl(source, item, context) {
  if (source.portal) return window.parent.getBlobUrl?.(source.portal) || '';
  const url = new URL(source.path,baseUrl);
  if (source.version) url.searchParams.set('v',source.version);
  if (item.source === 'ponto') {
    url.searchParams.set('menu',item.view);
    url.searchParams.set('comp',context?.competencia || 'ultimo');
  }
  if (item.source === 'crediario') url.hash = item.view;
  return url.href;
}

function applyContext(frameDoc,item,context) {
  if (!context) return;
  if (item.source === 'ponto' && typeof frameDoc.defaultView.pmApplyQ === 'function') {
    const field = frameDoc.getElementById('pmQ');
    if (!field) return;
    const [year,month] = String(context.competencia || '').split('-');
    const name = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][Number(month) - 1];
    const query = [context.matricula,name ? name + '/' + year : ''].filter(Boolean).join(' ');
    field.value = query;
    field.dispatchEvent(new frameDoc.defaultView.Event('input',{bubbles:true}));
  }
  if (item.source === 'crediario' && context.competencia) {
    const select = frameDoc.getElementById('selComp');
    if (!select) return;
    const pick = () => {
      if (active?.item !== item || active.context !== context || !select.isConnected) return true;
      if (!Array.from(select.options).some(option => option.value === context.competencia)) return false;
      select.value = context.competencia;
      select.dispatchEvent(new frameDoc.defaultView.Event('change',{bubbles:true}));
      return true;
    };
    if (!pick() && !select.options.length) {
      const observer = new MutationObserver(() => { if (pick() || select.options.length) observer.disconnect(); });
      observer.observe(select,{childList:true,subtree:true});
      setTimeout(() => observer.disconnect(),15000);
    }
  }
}
function restrictActions(doc, source) {
  if (doc.getElementById('rhi-embedded-rules')) return;
  const style = doc.createElement('style');
  style.id = 'rhi-embedded-rules';
  const unsafe = '[onclick*="Delete("], [onclick*="delete"], [onclick*="Excluir"], [onclick*="excluir"], [data-excluir], [data-delete]';
  style.textContent = unsafe + (source.hide ? ', ' + source.hide : '') + '{display:none!important}';
  doc.head.append(style);
}
function sync(frame, item, context, loaded = false) {
  try {
    const child = frame.contentDocument;
    if (!child || child.URL === 'about:blank') return;
    const source = fontes[item.source];
    restrictActions(child,source);
    if (source.method && typeof child.defaultView[source.method] === 'function') {
      child.defaultView[source.method](item.view);
    } else if (loaded && source.method && !child.querySelector(source.selector)) {
      element('source-status').textContent = 'A tela de origem retornou uma página diferente. Atualize e tente novamente.';
      return;
    }
    applyContext(child,item,context);
    element('source-status').textContent = '';
  } catch {
    if (active?.item === item) element('source-status').textContent = 'A sessão ou a tela de origem está indisponível.';
  }
}

function ensureFrame(item, context, reload) {
  const source = fontes[item.source];
  let state = appointments.get(item.source);
  if (!state) {
    const frame = create('iframe',null,{
      class:'rhi-frame',
      sandbox:'allow-scripts allow-same-origin allow-forms allow-downloads allow-modals allow-popups',
      title:item.title
    });
    state = {frame,item,context};
    state.frame.addEventListener('load',() => {
      if (active?.item.source === state.item.source) sync(state.frame,state.item,state.context,true);
      else {
        try { if (state.frame.contentDocument?.URL !== 'about:blank') restrictActions(state.frame.contentDocument,source); } catch {}
      }
      state.loading = false;
    });
    appointments.set(item.source,state);
    element('frames').append(frame);
  }
  state.item = item;
  state.context = context;
  state.frame.title = item.title;
  for (const frameState of appointments.values()) frameState.frame.hidden = state !== frameState;
  if (!state.frame.hasAttribute('src') || reload) {
    const url = portalUrl(source,item,context);
    if (!url) {
      element('source-status').textContent = 'Esta tela não está disponível na versão atual do Portal.';
      return;
    }
    element('source-status').textContent = 'Carregando a tela de origem…';
    state.loading = true;
    state.frame.src = url;
  } else if (state.loading) element('source-status').textContent = 'Carregando a tela de origem…';
  else sync(state.frame,item,context);
}

function openSource(key, context, reload = false) {
  const item = telas.get(key);
  if (!item) return;
  active = {item,context};
  window.gotoPage(workspaceId);
  nav.querySelector('[data-page="pg-rhi-' + key + '"]')?.classList.add('active');
  element('source-title').textContent = item.title;
  element('source-status').textContent = '';
  ensureFrame(item,context,reload);
}

function buildMenu() {
  const anchor = nav.querySelector('[data-page="pg-dashboard"]');
  anchor.before(addButton('Visão integrada',hubId,openHub));
  const people = nav.querySelector('[data-page="pg-funcionarios"]');
  const insertAfter = people || nav.lastElementChild;
  const menu = document.createDocumentFragment();
  for (const sec of secoes) {
    menu.append(create('div',sec.label,{class:'group-label'}));
    for (const item of sec.items) menu.append(addButton(item.title,'pg-rhi-' + item.id,() => openSource(item.id)));
  }
  insertAfter.after(menu);
}

function buildHub() {
  const section = create('section',null,{class:'page rhi',id:hubId});
  section.innerHTML = `
    <h1>Visão integrada de RH</h1>
    <p class="sub">Confira a cobertura das bases e abra as auditorias pelo menu de RH.</p>
    <div id="rhi-links" class="rhi-links"></div>
    <div class="rhi-block">
      <div class="rhi-bar">
        <h2>Cobertura por competência</h2>
        <label>Mês <select id="rhi-month" aria-label="Competência da cobertura"><option value="">Todas</option></select></label>
      </div>
      <p class="sub">A folha usa o mês da competência. O espelho usa o período de fechamento. A cobertura por mês não confirma o vínculo individual.</p>
      <div class="rhi-table" id="rhi-coverage"></div>
    </div>
    <div class="rhi-block">
      <div class="rhi-bar"><h2>Bases consultadas</h2><button class="dash-btn" type="button" id="rhi-reload">Atualizar cobertura</button></div>
      <p class="rhi-status" id="rhi-coverage-status" role="status"></p>
      <div class="rhi-table" id="rhi-sources"></div>
    </div>`;
  main.prepend(section);
  const links = [
    {title:'Folhas por competência',go:'pg-folhas'},
    {title:'Rescisões por PDF',go:'pg-rescisoes-auditoria'},
    {title:'Espelho de ponto',view:'espelho'},
    {title:'Crediário em folha',view:'crediario'},
    {title:'Central de casos',go:'pg-casos'}
  ];
  element('links').replaceChildren(...links.map(buttonFor));
  section.addEventListener('click',e => {
    const button = e.target.closest('button');
    if (button?.dataset.go) nativePage(button.dataset.go);
    if (button?.dataset.view) openSource(button.dataset.view,button.dataset.comp ? {competencia:button.dataset.comp} : null);
  });
  element('reload').addEventListener('click',refreshCoverage);
  element('month').addEventListener('change',renderMonths);
}
function buildWorkspace() {
  const section = create('section',null,{class:'page rhi',id:workspaceId});
  section.innerHTML = `
    <div class="rhi-bar">
      <h1 id="rhi-source-title"></h1>
      <button class="dash-btn" id="rhi-reload-source" type="button">Atualizar fonte</button>
    </div>
    <p class="rhi-status" id="rhi-source-status" role="status"></p>
    <div id="rhi-frames"></div>`;
  main.append(section);
  element('reload-source').addEventListener('click',() => { if (active) openSource(active.item.id,active.context,true); });
}

async function refreshCoverage() {
  if (fetching) return;
  fetching = true;
  element('reload').disabled = true;
  element('coverage-status').textContent = 'Consultando os registros de cada fonte…';
  try {
    map = await lerCobertura(session());
    const filter = element('month');
    const selected = filter.value;
    filter.replaceChildren(create('option','Todas',{value:''}),...map.meses.map(({month}) => create('option',formatMonth(month),{value:month})));
    filter.value = map.meses.some(row => row.month === selected) ? selected : '';
    renderMonths();
    renderSources();
    element('coverage-status').textContent = 'Consulta em ' + dateFormat.format(new Date()) + '.';
  } catch (error) {
    element('coverage-status').textContent = error.message || 'A cobertura está indisponível.';
  } finally {
    fetching = false;
    element('reload').disabled = false;
  }
}
function table(headers,body) {
  const t = create('table');
  const head = t.createTHead().insertRow();
  for (const label of headers) head.append(create('th',label,{scope:'col'}));
  const tbody = t.createTBody();
  for (const fields of body) {
    const row = tbody.insertRow();
    for (const value of fields) {
      const cell = row.insertCell();
      if (typeof value === 'string') cell.textContent = value;
      else cell.append(value);
    }
  }
  return t;
}
function semCobertura(source) {
  const status = map.cobertura[source];
  return ['indisponivel','configurar'].includes(status) ? countStatus[status] : 'Sem registro para o mês';
}
function renderMonths() {
  const filter = element('month').value;
  const months = map.meses.filter(row => !filter || row.month === filter);
  const rows = months.map(({month,folha,ponto,crediario}) => {
    const periods = ponto.map(row => formatDate(row.periodo_ini) + ' a ' + formatDate(row.periodo_fim)).join(' · ');
    const point = ponto.length ? buttonFor({title:periods,view:'espelho'}) : semCobertura('ponto');
    if (ponto.length) point.dataset.comp = month;
    const credit = crediario.length ? buttonFor({title:crediario.length + (crediario.length === 1 ? ' arquivo de folha' : ' arquivos de folha'),view:'crediario'}) : semCobertura('crediario');
    if (crediario.length) credit.dataset.comp = month;
    return [formatMonth(month),folha.length ? folha.map(x => x.competencia).join(', ') : semCobertura('folha'),point,credit];
  });
  element('coverage').replaceChildren(rows.length ? table(['Competência','Folha de RH','Período do espelho','Folha no Crediário'],rows) :
    create('p','Nenhuma competência visível nas fontes consultadas.'));
}
function renderSources() {
  const rows = map.fontes.map(source => [
    buttonFor({title:source.source,view:source.view,go:source.go}),
    create('span',countStatus[source.status],{class:'rhi-label rhi-' + source.status}),
    formatDateTime(source.updated)
  ]);
  element('sources').replaceChildren(table(['Fonte','Situação da consulta','Última atualização registrada'],rows));
}

function applyStyle() {
  document.head.append(create('link',null,{rel:'stylesheet',href:new URL('./painel.css',import.meta.url).href}));
}

if (nav && main && typeof window.gotoPage === 'function' && !document.getElementById(hubId)) {
  applyStyle();
  buildHub();
  buildWorkspace();
  const initial = nav.querySelector('[data-page].active')?.dataset.page;
  buildMenu();
  window.addEventListener('rh-auditoria-abrir',event => {
    if (event.detail?.view) openSource(event.detail.view,event.detail);
  });
  if (initial === 'pg-dashboard') openHub();
}
