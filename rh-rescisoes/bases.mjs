import {brl, campoRubrica, compare, dataISO, matricula, normalizar, note, soma} from './core.mjs';
import {camposEvidencias, chaveEvidencia, tabelaEvidencias} from './evidencias.mjs';

const tenant = 'esposende';
const cents = amount => amount == null || amount === '' || !Number.isFinite(Number(amount)) ? null : Math.round(Number(amount) * 100);
const cpfBase = (record, doc) => String(record || '') === doc.cpf;
const yrMonth = value => {
  const part = String(value || '').match(/^(\d{1,2})\/(\d{2}|\d{4})(?:-|$)/);
  return part ? part[2].padStart(4,'20') + '-' + part[1].padStart(2,'0') : '';
};
const formatDate = value => dataISO(value) || dataISO(String(value || '').slice(0,10));
const countLabel = count => count.toLocaleString('pt-BR');

async function rows(query) {
  const result = await query;
  if (result.error) throw new Error(result.error.message);
  return result.data || [];
}

async function unpack(base64) {
  const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).json();
}

function sourceFailure(group) {
  return note(group, 'Fonte indisponível', 'pendente', group, 'Não foi possível ler a base com a sessão atual. Verifique a cobertura e a conexão do Portal.');
}

function encontradoFolha(data, doc, known, mask) {
  return Object.entries(data.f || {}).filter(([mat, entry]) => {
    const sameMat = known && matricula(mat) === known;
    const cpf = String(entry[1] || '');
    const sameCpf = cpfBase(cpf,doc) || Boolean(mask && cpf === mask);
    return sameCpf || (!cpf && sameMat && doc.nome && normalizar(entry[0]) === normalizar(doc.nome));
  });
}

function auditarFolha(bases, doc, known, mask) {
  const matches = bases.flatMap(base => encontradoFolha(base, doc, known, mask).map(([mat, entry]) => ({base, mat, entry})));
  const latest = matches.at(-1);
  if (!latest) return [note('Folha', 'Vínculo na folha', 'pendente', 'Folhas por Competência', 'Nenhum registro seguro desta pessoa na competência de desligamento e na imediatamente anterior.')];
  const same = matches.filter(({base, entry}) => yrMonth(base.comp) === doc.saida.slice(0,7) && formatDate(entry[7]) === doc.saida);
  const id = [...new Set(matches.map(row => matricula(row.mat)))];
  if (id.length > 1 && !known) return [note('Folha', 'Matrícula ambígua', 'pendente', 'Folhas por Competência', 'O CPF aparece em mais de uma matrícula. Revise o vínculo.')];
  const {base,entry} = same.at(-1) || latest;
  const detail = base.comp + ' · matrícula ' + (same.at(-1) || latest).mat + ' · salário contratual ' + brl(cents(entry[10]));
  const checks = [note('Folha', 'Vínculo e salário de referência', same.length ? 'confere' : 'pendente', base.arquivo, detail + (same.length ? '' : ' · confirme o registro do desligamento nessa competência.'))];
  const folhaAdm = formatDate(entry[6]);
  if (doc.admissao && folhaAdm && doc.admissao !== folhaAdm) checks.push(note('Folha','Data de admissão divergente','divergencia',base.arquivo,'TRCT ' + doc.admissao + ' · folha ' + folhaAdm));
  if (known && id.every(value => value !== known)) checks.push(note('Folha','Matrícula divergente','divergencia',base.arquivo,'TRCT/cadastro ' + known + ' · folha ' + id.join(', ')));

  const resc = same.filter(x => /rescis|rescisorio|desligament/.test(normalizar(x.base.arquivo + ' ' + Object.keys(x.entry[11] || {}).map(code => x.base.cat?.[code]?.[0] || '').join(' '))));
  if (resc.length !== 1) {
    checks.push(note('Folha', 'Verbas da folha rescisória', 'pendente', 'Folhas por Competência', 'A comparação por verba exige um único lançamento identificado como rescisório desse vínculo.'));
    return checks;
  }

  const term = resc[0];
  const grouped = new Map();
  for (const [code,value] of Object.entries(term.entry[11] || {})) {
    const [label,type] = term.base.cat?.[code] || [];
    if (!label || cents(value) == null) continue;
    const key = normalizar(type) + '/' + campoRubrica(label);
    const items = grouped.get(key) || [];
    items.push({label, value:cents(value), code});
    grouped.set(key, items);
  }
  const groupedPdf = new Map();
  for (const item of doc.items.filter(item => item.value !== 0)) {
    const key = item.kind + '/' + item.key;
    const items = groupedPdf.get(key) || [];
    items.push(item);
    groupedPdf.set(key, items);
  }
  for (const [key,pdf] of groupedPdf) {
    const source = grouped.get(key);
    if (!source) {
      checks.push(note('Folha', 'Rubrica sem correspondência · ' + pdf[0].title, 'pendente', term.base.arquivo, 'Confira o código equivalente no cadastro de rubricas do DP.'));
      continue;
    }
    checks.push(compare('Folha', pdf[0].title, soma(pdf.map(item => item.value)), soma(source.map(item => Math.abs(item.value))), term.base.arquivo, source.map(item => item.code + ' ' + item.label).join('; ')));
  }
  checks.push(compare('Folha','Total bruto',doc.totals.bruto,cents(term.entry[8]),term.base.arquivo,term.base.comp));
  checks.push(compare('Folha','Total de descontos',doc.totals.descontos,cents(term.entry[9]) == null ? null : Math.abs(cents(term.entry[9])),term.base.arquivo,term.base.comp));
  return checks;
}

function atalho(check, view, competencia, matricula = '') {
  return {...check,atalho:{view,competencia,matricula}};
}

export function pontosAteSaida(person, header, saida) {
  const ultimaData = header.periodo_fim < saida ? header.periodo_fim : saida;
  const [year,endMonth] = header.periodo_fim.split('-').map(Number);
  const before = value => String(value || '').split(/\s+/).filter(day => {
    const match = day.match(/^(\d{2})\/(\d{2})$/);
    if (!match) return false;
    const occYear = Number(match[2]) > endMonth ? year - 1 : year;
    const occurrence = dataISO(occYear + '-' + match[2] + '-' + match[1]);
    return occurrence && occurrence >= header.periodo_ini && occurrence <= ultimaData;
  });
  return {faltas:before(person.dF),banco:before(person.dFb),atrasos:before(person.dA),atestados:before(person.dT),afastamentos:before(person.dX)};
}

async function auditarPonto(sb, doc, known, getData) {
  const base = 'Espelho de ponto · AbsisRH';
  if (!known || !doc.nome) return [note('Ponto','Identificação no espelho','pendente',base,'O espelho exige matrícula identificada e nome compatível.')];
  const readHeaders = () => sb.from('rh_ponto_mensal').select('competencia,periodo_ini,periodo_fim,arquivo').eq('tenant_id',tenant);
  const [covering,earlier] = await Promise.all([
    rows(readHeaders().lte('periodo_ini',doc.saida).gte('periodo_fim',doc.saida).order('periodo_fim').limit(4)),
    rows(readHeaders().lt('periodo_fim',doc.saida).order('periodo_fim',{ascending:false}).limit(2))
  ]);
  const month = doc.saida.slice(0,7);
  const checks = [];
  for (const header of [...covering,...earlier]) {
    const people = await getData(header.competencia);
    const found = people.filter(row => matricula(row.c) === known && normalizar(row.n) === normalizar(doc.nome));
    if (found.length > 1) return [atalho(note('Ponto','Identificação no espelho','pendente',header.arquivo,'Há mais de um registro com o mesmo nome e matrícula.'),'espelho',header.competencia,known)];
    if (!found.length) continue;
    const person = found[0];
    const x = pontosAteSaida(person,header,doc.saida);
    const format = (name,days) => name + ' ' + countLabel(days.length) + (days.length ? ' (' + days.join(', ') + ')' : '');
    const summary = [format('faltas',x.faltas),format('faltas no banco',x.banco),format('atrasos',x.atrasos),format('datas com atestado',x.atestados),format('afastamentos',x.afastamentos)].join(' · ');
    checks.push(atalho(note('Ponto','Ocorrências do espelho','informativo',header.arquivo,
      header.periodo_ini + ' a ' + header.periodo_fim + ' · ' + summary),'espelho',header.competencia,known));
    if (header.periodo_fim === doc.saida && person.sd != null) checks.push(note('Ponto','Saldo do banco na saída','informativo',header.arquivo,person.sd + ' minutos registrados em ' + doc.saida + '.'));
    else checks.push(note('Ponto','Saldo do banco na saída','pendente',header.arquivo,'O espelho disponível tem saldo de fechamento em ' + header.periodo_fim + '. Confira a posição na data do desligamento.'));
    if (header.periodo_fim < doc.saida) checks.push(note('Ponto','Cobertura até o desligamento','pendente',base,'O vínculo foi encontrado em um espelho anterior. O período até a saída precisa de evidência individual.'));
    const pointAmounts = doc.items.filter(row => row.value && ['faltas','dsr','banco-horas','hora-extra'].includes(row.key));
    if (pointAmounts.length || x.faltas.length || x.banco.length || x.atrasos.length || person.sd) {
      checks.push(note('Ponto','Reflexo do ponto nas verbas','pendente',header.arquivo,'Valide os valores com a jornada, os lançamentos de compensação e a memória de cálculo.'));
    }
    return checks;
  }
  return [atalho(note('Ponto','Vínculo ou competência no espelho','pendente',base,
    covering.length ? 'O espelho cobre a data da saída, mas o vínculo não foi encontrado com segurança.' : 'Nenhum espelho mensal desse vínculo cobre a saída.'),'espelho',month,known)];
}

function parcelaKey(row) {
  const document = String(row.documento ?? '').trim().toUpperCase();
  const part = matricula(row.parcela);
  return document && /^\d+$/.test(part) ? document + '/' + part : '';
}
const valorParcela = rows => soma(rows.map(item => Math.abs(cents(item.valor) || 0)));
const eventoCrediario = value => Number(value) === 1260 || campoRubrica(value) === 'crediario' || /^(1260\b|compra loja)/.test(normalizar(value));

export function cruzarCrediario(doc, {parcelas,baixas,resc,folha,arquivos}) {
  const base = 'Desconto em Folha · Crediário';
  const month = doc.saida.slice(0,7);
  const result = [];
  const credits = doc.items.filter(item => item.kind === 'desconto' && item.key === 'crediario');
  const amount = soma(credits.map(item => item.value));
  const summary = resc.filter(item => !item.documento);
  const parcelEntries = resc.filter(item => parcelaKey(item));
  const uniqueResc = new Set(parcelEntries.map(parcelaKey));
  if (resc.length) {
    if (summary.length === 1 || (resc.length === uniqueResc.size && summary.length === 0)) {
      const logged = summary.length ? summary : parcelEntries;
      result.push(compare('Crediário','Desconto rescisório registrado',amount,valorParcela(logged),base,'Rubrica 1260 ou descrição equivalente na base de rescisões.'));
    } else result.push(note('Crediário','Desconto rescisório ambíguo','pendente',base,'Há parcelas repetidas ou registros sem identificação suficiente.'));
  } else if (amount) result.push(note('Crediário','Desconto sem lançamento rescisório localizado','pendente',base,'O TRCT informa ' + brl(amount) + ' em compras. Confira o lançamento 1260 no extrato.'));

  const due = parcelas.filter(item => item.lancamento && item.lancamento <= doc.saida &&
    !(/^BRA\d/i.test(item.documento) && item.vencimento?.slice(0,7) > month));
  const purchases = new Map();
  const overlaps = new Set();
  for (const item of due) {
    const key = parcelaKey(item);
    if (!key) continue;
    if (purchases.has(key)) overlaps.add(key);
    else purchases.set(key,item);
  }
  const paid = new Map();
  for (const item of baixas) {
    const key = parcelaKey(item);
    const purchase = purchases.get(key);
    const value = cents(item.valor);
    if (!purchase || overlaps.has(key) || !item.data_baixa || item.data_baixa < purchase.lancamento || item.data_baixa > doc.saida || value == null || value <= 0) continue;
    const previous = paid.get(key);
    if (!previous) paid.set(key,{value,day:item.data_baixa,count:1});
    else { previous.count++; if (item.data_baixa < previous.day) Object.assign(previous,{value,day:item.data_baixa}); }
  }
  const confirmedOpen = due.filter(item => {
    const recorded = paid.get(parcelaKey(item));
    return !recorded || recorded.count !== 1 || recorded.value !== cents(item.valor);
  });
  const amountOpen = valorParcela(confirmedOpen);
  const limit = atalho(note('Crediário','Parcelas sem baixa integral identificada até a saída',amountOpen || amount ? 'pendente' : 'informativo',base,
    countLabel(confirmedOpen.length) + ' parcela(s) no recorte · ' + brl(amountOpen) + '. Confira o saldo final, a competência do lote e a autorização do desconto.'),'crediario-ex',month);
  result.push(limit);
  if (overlaps.size || [...paid.values()].some(item => item.count > 1)) result.push(note('Crediário','Parcelas ou baixas com mais de um registro','pendente',base,'Confirme os registros repetidos no extrato antes de apurar o saldo.'));

  const alreadyPaid = parcelEntries.filter(item => {
    const key = parcelaKey(item), original = purchases.get(key), baixa = paid.get(key);
    return uniqueResc.size === parcelEntries.length && original && baixa?.count === 1 &&
      baixa.day < month + '-01' && baixa.value === cents(original.valor) && baixa.value === cents(item.valor);
  });
  if (alreadyPaid.length) result.push(atalho(note('Crediário','Possível desconto repetido na rescisão','pendente',base,
    alreadyPaid.map(item => parcelaKey(item) + ' · baixa de ' + paid.get(parcelaKey(item)).day + ' · ' + brl(cents(item.valor))).join('; ')),'crediario-ex',month));

  const origin = new Map(arquivos.map(row => [row.id, row.origem]));
  const previous = folha.filter(item => origin.has(item.arquivo_id) && origin.get(item.arquivo_id) !== 'trct' &&
    item.competencia < month && eventoCrediario(item.evento));
  if (previous.length) {
    const details = new Map();
    for (const item of previous) {
      if (!details.has(item.competencia)) details.set(item.competencia,[]);
      details.get(item.competencia).push(item);
    }
    const trail = [...details].map(([comp,items]) => {
      const totals = items.filter(item => !item.documento);
      return comp + ' · ' + (totals.length === 1 ? brl(valorParcela(totals)) : totals.length ? 'lançamentos consolidados sobrepostos' : countLabel(items.length) + ' parcela(s) lançadas');
    });
    result.push(atalho(note('Crediário','Histórico de compras descontadas em folha','informativo',base,trail.join(' | ')),'crediario',month));
  }
  return result;
}

async function auditarCrediario(sb, doc, known, desligados) {
  const same = desligados.filter(row => row.saida === doc.saida);
  const base = 'Desconto em Folha · Crediário';
  if (same.length !== 1 || (known && matricula(same[0].matricula) !== known)) {
    return [note('Crediário','Vínculo no desligamento','pendente',base,'Confirme a saída e a matrícula na base de desligados.')];
  }
  const [parcelas,baixas,resc,folha] = await Promise.all([
    rows(sb.from('cred_parcelas').select('documento,parcela,lancamento,vencimento,valor,valor_anterior').eq('cpf',doc.cpf).order('chave').limit(1000)),
    rows(sb.from('cred_baixas').select('documento,parcela,data_baixa,valor').eq('cpf',doc.cpf).order('chave').limit(1000)),
    rows(sb.from('cred_rescisoes').select('matricula,evento,descricao_evento,valor,documento,parcela').eq('cpf',doc.cpf).eq('data_rescisao',doc.saida).order('id').limit(1000)),
    rows(sb.from('cred_folha').select('matricula,competencia,evento,documento,parcela,valor,arquivo_id').eq('cpf',doc.cpf).lte('competencia',doc.saida.slice(0,7)).order('id').limit(1000))
  ]);
  if ([parcelas,baixas,resc,folha].some(x => x.length === 1000)) return [note('Crediário','Cobertura do extrato','pendente',base,'O extrato chegou ao limite da consulta. Confirme as parcelas na tela de origem.')];
  const idFiles = [...new Set(folha.map(item => item.arquivo_id).filter(Boolean))];
  const fileGroups = Array.from({length:Math.ceil(idFiles.length / 80)},(_,index) => idFiles.slice(index * 80,(index + 1) * 80));
  const arquivos = (await Promise.all(fileGroups.map(ids => rows(sb.from('cred_arquivos').select('id,origem').in('id',ids))))).flat();
  const account = item => !item.matricula || !known || matricula(item.matricula) === known;
  const matching = resc.filter(item => account(item) && (eventoCrediario(item.evento) || eventoCrediario(item.descricao_evento)));
  return cruzarCrediario(doc,{parcelas,baixas,resc:matching,folha:folha.filter(account),arquivos});
}

function auditarComissoes(cache, doc) {
  const source = 'Fechamento de Rescisão · Meias e Grendene';
  const matches = (cache?.[0]?.payload?.RESULT || []).filter(row => cpfBase(String(row.cpf || '').replace(/\D/g,''),doc) && formatDate(row.saida) === doc.saida && row.encontrado);
  if (matches.length !== 1) return [note('Comissões','Campanhas do desligamento','pendente',source,'Não há fechamento único por CPF e data de saída. Confira as campanhas e as demais comissões devidas.')];
  const row = matches[0];
  const paid = soma(doc.items.filter(item => item.key === 'comissoes' && item.kind === 'provento').map(item => item.value));
  const minimum = cents(row.total);
  if (minimum != null && minimum > paid) return [compare('Comissões','TRCT abaixo do fechamento identificado',paid,minimum,source,'O fechamento cobre as campanhas localizadas. Confira o período e a quitação.')];
  return [note('Comissões','Fechamento das campanhas','informativo',source,'Campanhas identificadas ' + brl(minimum) + ' · comissões no TRCT ' + brl(paid) + '. Outras comissões exigem memória independente.')];
}

export function criarLeitorBases(sb, app = {}) {
  const pointCache = new Map();
  const payrollCache = new Map();
  function folhaOficial(comp) {
    if (!payrollCache.has(comp)) {
      const [year,month] = comp.split('-').map(Number);
      const firstOrder = year * 1000 + month * 10;
      payrollCache.set(comp, rows(sb.from('rh_folhas_competencias').select('competencia,arquivo,dados_gz').eq('tenant_id',tenant)
        .gte('ordem',firstOrder).lt('ordem',firstOrder + 10).order('ordem').limit(10))
        .then(results => Promise.all(results.map(async record => ({...(await unpack(record.dados_gz)), comp:record.competencia, arquivo:record.arquivo})))));
    }
    return payrollCache.get(comp);
  }
  let campaign;
  const point = comp => {
    if (!pointCache.has(comp)) {
      pointCache.set(comp, rows(sb.from('rh_ponto_mensal').select('dados_gz').eq('tenant_id',tenant).eq('competencia',comp).limit(2))
        .then(result => {
          if (result.length !== 1) throw new Error('Espelho indisponível.');
          return unpack(result[0].dados_gz);
        }));
    }
    return pointCache.get(comp);
  };
  return async doc => {
    if (!sb) return {checks:['Folha','Ponto','Crediário','Comissões','Evidências'].map(sourceFailure)};
    const member = await rows(sb.from('cred_desligados').select('matricula,saida,natureza').eq('cpf',doc.cpf).order('saida').limit(100)).catch(() => []);
    const link = member.filter(row => row.saida === doc.saida);
    const mask = app.mask?.(doc.cpf);
    const previous = new Date(Date.parse(doc.saida.slice(0,7) + '-01') - 864e5).toISOString().slice(0,7);
    const allPayroll = app.folhas?.() || [];
    const months = [previous,doc.saida.slice(0,7)];
    const payrollResults = await Promise.allSettled(months.map(async comp => {
      const local = allPayroll.filter(row => yrMonth(row.comp) === comp);
      return local.length ? local : folhaOficial(comp);
    }));
    const payroll = payrollResults.flatMap(result => result.status === 'fulfilled' ? result.value : []);
    const workers = [...new Set(payroll.flatMap(base => encontradoFolha(base,doc,'',mask).map(([mat]) => matricula(mat))))];
    const known = matricula(doc.matricula || (link.length === 1 ? link[0].matricula : '') || (workers.length === 1 ? workers[0] : ''));
    const key = await chaveEvidencia(doc);
    const evidencePromise = rows(sb.from(tabelaEvidencias).select(camposEvidencias).eq('chave',key).order('tipo').order('referencia').limit(1000));
    campaign ||= rows(sb.from('portal_sync').select('payload').eq('tenant_id',tenant).eq('module_id','resc').limit(1));
    const groups = ['Folha','Ponto','Crediário','Comissões','Evidências'];
    const results = await Promise.allSettled([
      Promise.resolve().then(() => auditarFolha(payroll,doc,known,mask)),
      auditarPonto(sb,doc,known,point),
      auditarCrediario(sb,doc,known,member),
      campaign.then(cache => auditarComissoes(cache,doc)),
      evidencePromise
    ]);
    const checks = results.slice(0,4).flatMap((result,i) => result.status === 'fulfilled' ? result.value : [sourceFailure(groups[i])]);
    if (payrollResults.some(result => result.status === 'rejected')) checks.push(sourceFailure('Folha'));
    const loaded = results[4];
    if (loaded.status !== 'fulfilled' || loaded.value.length >= 1000) checks.push(sourceFailure('Evidências'));
    return {checks, evidence:loaded.status === 'fulfilled' && loaded.value.length < 1000 ? loaded.value : []};
  };
}
