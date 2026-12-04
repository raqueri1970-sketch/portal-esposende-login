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

async function auditarPonto(sb, doc, known, getData) {
  if (!known || !doc.nome) return [note('Ponto', 'Identificação no espelho', 'pendente', 'Faltas e Atrasos', 'O espelho exige matrícula identificada e nome compatível.')];
  const periods = await rows(sb.from('rh_ponto_mensal').select('competencia,periodo_ini,periodo_fim,arquivo').eq('tenant_id',tenant)
    .lte('periodo_ini',doc.saida).gte('periodo_fim',doc.saida).order('periodo_fim').limit(4));
  const header = periods.find(x => x.periodo_fim === doc.saida) || periods[0];
  if (!header) return [note('Ponto', 'Cobertura até o desligamento', 'pendente', 'Faltas e Atrasos', 'Nenhum espelho mensal cobre a data de saída.')];
  const people = await getData(header.competencia);
  const found = people.filter(row => matricula(row.c) === known && normalizar(row.n) === normalizar(doc.nome));
  if (found.length !== 1) return [note('Ponto', 'Registro do desligado', 'pendente', header.arquivo, 'O espelho também pode excluir desligados. Solicite o ponto individual quando o vínculo não aparecer.')];
  const person = found[0];
  const included = day => {
    const suffix = doc.saida.slice(5);
    const reversed = day.split('/').reverse().join('-');
    return (header.periodo_ini.slice(0,4) !== header.periodo_fim.slice(0,4) && reversed >= header.periodo_ini.slice(5)) || reversed <= suffix;
  };
  const before = value => String(value || '').split(/\s+/).filter(day => /^\d\d\/\d\d$/.test(day) && included(day));
  const faltas = before(person.dF), atrasos = before(person.dA), afastamentos = before(person.dX);
  const summary = countLabel(faltas.length) + ' registro(s) de falta, ' + countLabel(atrasos.length) + ' de atraso e ' + countLabel(afastamentos.length) + ' de afastamento até a saída.';
  const pointAmounts = doc.items.filter(row => row.value && ['faltas','dsr','banco-horas','hora-extra'].includes(row.key));
  const result = [note('Ponto', 'Ocorrências do espelho', 'informativo', header.arquivo, header.periodo_ini + ' a ' + header.periodo_fim + ' · ' + summary)];
  if (header.periodo_fim !== doc.saida || person.sd == null) result.push(note('Ponto','Saldo de horas na saída','pendente',header.arquivo,'O saldo do espelho está na posição do fechamento. Para validar o TRCT, use a posição na data de desligamento.'));
  else result.push(note('Ponto','Saldo de horas na saída','informativo',header.arquivo,person.sd + ' minutos registrados em ' + doc.saida + '.'));
  if (pointAmounts.length || faltas.length || atrasos.length || person.sd) {
    result.push(note('Ponto', 'Reflexo do ponto nas verbas', 'pendente', header.arquivo, 'Confirme os valores com a jornada, a compensação, a convenção e a memória de cálculo rescisória.'));
  }
  return result;
}

async function auditarCrediario(sb, doc, known, desligados) {
  const same = desligados.filter(row => row.saida === doc.saida);
  const current = same.length === 1 && (!known || matricula(same[0].matricula) === known);
  const [parcelas, baixas, resc] = await Promise.all([
    rows(sb.from('cred_parcelas').select('documento,parcela,lancamento,vencimento,valor,valor_anterior').eq('cpf',doc.cpf).order('chave').limit(1000)),
    rows(sb.from('cred_baixas').select('documento,parcela,data_baixa,valor').eq('cpf',doc.cpf).order('chave').limit(1000)),
    rows(sb.from('cred_rescisoes').select('matricula,evento,descricao_evento,valor,documento,parcela').eq('cpf',doc.cpf).eq('data_rescisao',doc.saida).order('id').limit(1000))
  ]);
  const base = 'Desconto em Folha · Crediário';
  const result = [];
  if (!current || [parcelas,baixas,resc].some(x => x.length === 1000)) return [note('Crediário','Vínculo ou cobertura incompleta','pendente',base,'Confirme a saída na base de desligados e a cobertura do extrato.')];
  const credits = doc.items.filter(item => item.key === 'crediario' && item.kind === 'desconto');
  const amount = soma(credits.map(item => item.value));
  const matching = resc.filter(item => (!item.matricula || !known || matricula(item.matricula) === known) && (Number(item.evento) === 1260 || campoRubrica(item.descricao_evento) === 'crediario'));
  if (matching.length) {
    const registry = matching.filter(item => !item.documento);
    const ids = matching.map(item => item.documento + '/' + item.parcela);
    if (registry.length === 1 || (!registry.length && new Set(ids).size === ids.length && ids.every(id => !id.startsWith('null/')))) {
      const logged = registry.length ? registry : matching;
      result.push(compare('Crediário','Desconto rescisório registrado',amount,soma(logged.map(item => Math.abs(cents(item.valor) || 0))),base,'Rubrica 1260 ou descrição equivalente na base de rescisões.'));
    } else result.push(note('Crediário','Desconto rescisório ambíguo','pendente',base,'Existem linhas sobrepostas do mesmo desconto. Confirme o extrato.'));
  } else if (amount) result.push(note('Crediário','Desconto sem lançamento rescisório localizado','pendente',base,'O TRCT informa ' + brl(amount) + ' em compras. Confira o lançamento 1260 no extrato.'));
  const due = parcelas.filter(item => item.lancamento && item.lancamento <= doc.saida &&
    !(/^BRA\d/i.test(item.documento) && item.vencimento?.slice(0,7) > doc.saida.slice(0,7)));
  const paidKeys = new Set(baixas.filter(item => item.data_baixa && item.data_baixa < doc.saida.slice(0,7) + '-01').map(item => item.documento + '/' + item.parcela));
  const open = due.filter(item => !paidKeys.has(item.documento + '/' + item.parcela));
  const estimated = soma(open.map(item => cents(item.valor) || 0));
  result.push(note('Crediário','Parcelas sem baixa anterior ao mês da saída',estimated || amount ? 'pendente' : 'informativo',base,
    countLabel(open.length) + ' parcela(s) localizadas · ' + brl(estimated) + '. Confira a autorização do desconto, o fechamento na saída e baixas do mês.'));
  return result;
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
