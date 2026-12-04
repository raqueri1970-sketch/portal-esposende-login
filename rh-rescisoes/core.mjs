export const normalizar = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const digitos = value => String(value ?? '').replace(/\D/g, '');
export const matricula = value => String(value ?? '').trim().replace(/^0+(?=\d)/, '');
export const brl = cents => cents == null ? '—' : (cents / 100).toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
export const cpfValido = value => {
  if (!/^\d{11}$/.test(value) || /^(\d)\1+$/.test(value)) return false;
  return [9, 10].every(length => {
    const sum = [...value.slice(0, length)].reduce((total, digit, i) => total + Number(digit) * (length + 1 - i), 0);
    return (sum * 10 % 11) % 10 === Number(value[length]);
  });
};
export function cnpjValido(value) {
  if (!/^\d{14}$/.test(value) || /^(\d)\1+$/.test(value)) return false;
  return [12,13].every(length => {
    const weights = length === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2];
    const rest = [...value.slice(0,length)].reduce((total,digit,i) => total + Number(digit) * weights[i],0) % 11;
    return (rest < 2 ? 0 : 11 - rest) === Number(value[length]);
  });
}
const dinheiro = /(?:R\$\s*)?-?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}(?!\d)/g;
const datePattern = /\b(?:\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})\b/g;
export function dataISO(value) {
  const raw = String(value ?? '').trim();
  const date = /^\d{2}\/\d{2}\/\d{4}$/.test(raw) ? raw.split('/').reverse().join('-') : raw;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const time = Date.parse(date);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date ? date : '';
}
export function centavos(value) {
  const raw = String(value ?? '').trim().replace(/^R\$\s*/, '');
  if (!/^-?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}$/.test(raw)) return null;
  const cents = Number(raw.replace(/[.,]/g, ''));
  return Number.isSafeInteger(cents) && Math.abs(cents) < 1e12 ? cents : null;
}
const first = (text, pattern) => text.match(pattern)?.[0] || '';
export function campoRubrica(text) {
  const value = normalizar(text);
  if (/falta (no|de) caixa|quebra de caixa/.test(value)) return 'caixa';
  if (/crediario|compra[s]? (?:na |em |de )?loja/.test(value)) return 'crediario';
  if (/banco de horas|saldo negativo de horas/.test(value)) return 'banco-horas';
  if (/saldo (?:de )?(?:\d+\s*\/?\s*dias? (?:de )?)?salario|saldo salarial/.test(value)) return 'saldo-salario';
  if (/comissoe?s/.test(value)) return 'comissoes';
  if (/hora[s]? extra/.test(value)) return 'hora-extra';
  if (/13[ºo°]?\s*(?:salario)?\s*proporcional|decimo terceiro proporcional/.test(value)) return '13-proporcional';
  if (/ferias proporc/.test(value)) return 'ferias-proporcionais';
  if (/ferias venc/.test(value)) return 'ferias-vencidas';
  if (/terco constitu|1\/3\s*(?:de )?ferias/.test(value)) return 'terco-ferias';
  if (/aviso previo/.test(value) && !/13[ºo°]?|ferias/.test(value)) return 'aviso-previo';
  if (/falta|atraso/.test(value)) return 'faltas';
  if (/descanso semanal|repouso semanal|\bdsr\b/.test(value)) return 'dsr';
  if (/inss|previdencia|prev social/.test(value)) return /13[ºo°]?/.test(value) ? 'inss-13' : 'inss';
  if (/irrf/.test(value)) return /13[ºo°]?/.test(value) ? 'irrf-13' : 'irrf';
  return value.replace(/^\d+(?:[.\-]\d+)?\s+/, '');
}
const totalKey = text => {
  const label = normalizar(text);
  if (/total\s+(?:de\s+)?(?:bruto|proventos|vencimentos)/.test(label)) return 'bruto';
  if (/total\s+(?:de\s+)?(?:deducoes|descontos)/.test(label)) return 'descontos';
  if (/(?:valor|total)\s+liquido|liquido a (?:receber|pagar)/.test(label)) return 'liquido';
  return '';
};
const idLabels = {
  cnpj:/^(?:0?1\s+)?cnpj(?:\s*\/\s*(?:cei|caepf)|[a-z]{2,5})?(?=\s|:|$)/,
  cpf:/^(?:18\s*)?cpf(?: do trabalhador)?(?=\s|:|$)/,
  nome:/^(?:11\s+nome|nome (?:do trabalhador|do empregado|do colaborador))(?=\s|:|$)/,
  matricula:/^matricula(?=\s|:|$)/,
  admissao:/^(?:24\s+)?data (?:de )?admissao(?=\s|:|$)/,
  saida:/^(?:26\s+)?data (?:de )?(?:afastamento|desligamento|rescisao)(?=\s|:|$)/,
  motivo:/^(?:22\s+)?(?:causa do afastamento|motivo (?:do desligamento|da rescisao))(?=\s|:|$)/
};
function fieldValue(type, text) {
  if (type === 'cnpj') return [...text.matchAll(/\b\d[\d./-]{12,20}\d\b/g)].map(match => digitos(match[0])).find(cnpjValido) || '';
  if (type === 'cpf') return digitos(first(text, /\b(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11})\b/));
  if (type === 'admissao' || type === 'saida') return dataISO(first(text, datePattern));
  if (type === 'matricula') return first(text, /\b[A-Za-z]*\d[\w.-]*\b/);
  const value = text.trim().replace(/^[:–-]\s*/, '');
  return /[\p{L}]/u.test(value) && !/^\d{1,2}\s+[\p{L}]/u.test(value) ? value : '';
}

export function agruparLinhas(items) {
  const rows = [];
  for (const item of [...items].sort((a,b) => b.y - a.y || a.x - b.x)) {
    if (!item.text.trim()) continue;
    const row = rows.at(-1);
    if (!row || Math.abs(row.y - item.y) > Math.max(2, (item.h || 8) * .34)) rows.push({y:item.y, items:[item]});
    else row.items.push(item);
  }
  return rows.map(row => {
    const cells = [];
    for (const item of row.items.sort((a,b) => a.x - b.x)) {
      const prev = cells.at(-1);
      if (prev && item.x - prev.right <= Math.max(3, (item.h || 8) * .65)) {
        prev.text += ' ' + item.text.trim();
        prev.right = Math.max(prev.right, item.x + item.w);
      } else cells.push({x:item.x, right:item.x + item.w, text:item.text.trim()});
    }
    return {...row, cells, text:cells.map(cell => cell.text).join('   ')};
  });
}

function fields(group, result, source) {
  group.forEach((row, index) => row.cells.forEach((cell, column) => {
    for (const [key, pattern] of Object.entries(idLabels)) {
      const norm = normalizar(cell.text);
      const match = norm.match(pattern);
      if (!match) continue;
      const slotX = row.cells[column + 1]?.x ?? Infinity;
      const inline = cell.text.replace(/\s+/g, ' ').trim().slice(match[0].length);
      const candidates = [inline, row.cells[column + 1]?.text || ''];
      for (const next of group.slice(index + 1, index + 4)) {
        if (row.y - next.y > 33) break;
        const aligned = next.cells.filter(item => item.x >= cell.x - 8 && item.x < slotX - 5);
        if (aligned.length) candidates.push(aligned.map(item => item.text).join(' '));
      }
      const value = [inline, ...candidates.slice(2), candidates[1]].map(text => fieldValue(key,text || '')).find(Boolean);
      if (!value) continue;
      if (result[key] && result[key] !== value) {
        result.warnings.add('Campos de identificação divergentes no PDF.');
        continue;
      }
      result[key] = value;
      result.fieldSources[key] = source;
    }
  }));
}

function parseFinancial(rows, result, page) {
  let kind = result.section;
  let starts = [];
  let pending = [];
  const addAmount = (label, match, section) => {
    const value = centavos(match[0]);
    if (value == null) return;
    const total = totalKey(label);
    if (total) {
      if (result.totals[total] != null && result.totals[total] !== value) result.warnings.add('Totais repetidos com valores diferentes.');
      result.totals[total] = value;
      result.totalSources[total] = page;
      return;
    }
    if (!section || !label.trim()) {
      if (value) result.warnings.add('Há valor sem rubrica identificada no PDF.');
      return;
    }
    const title = label.trim();
    const code = title.match(/^(\d{2,4}(?:\.\d+)?)\s+/)?.[1] || '';
    result.items.push({title, code, key:campoRubrica(title), kind:section, value, page});
  };
  for (const row of rows) {
    const text = normalizar(row.text);
    if (/^(?:discriminacao das )?verbas rescisorias\b|^proventos\s*$/.test(text)) { kind = 'provento'; pending = []; }
    if (/^(?:deducoes|descontos)\s*$/.test(text)) { kind = 'desconto'; pending = []; }
    const headers = row.cells.filter(cell => /^(rubrica|desconto)(?:\s+valor)?$/.test(normalizar(cell.text)));
    if (headers.length) { starts = headers.map(cell => cell.x); continue; }
    const segments = new Map();
    for (const cell of row.cells) {
      const group = starts.length > 1 ? Math.max(0, starts.findLastIndex(x => x - 5 <= cell.x)) : 0;
      segments.set(group, [segments.get(group), cell.text].filter(Boolean).join(' '));
    }
    for (const [column, segment] of segments) {
      const matches = [...segment.matchAll(dinheiro)];
      if (!kind && !totalKey(segment)) continue;
      if (!matches.length) {
        if (totalKey(segment) || /^\s*\d{2,4}(?:\.\d+)?\s+\p{L}/u.test(segment) || (segments.size === 1 && /^[\p{L}]/u.test(segment))) pending[column] = segment;
        continue;
      }
      let end = 0;
      for (const match of matches) {
        const fragment = segment.slice(end, match.index).replace(/^[\s:|]+|[\s:|]+$/g, '');
        const partial = /^[(/]|^\d+\s*[/]/.test(fragment);
        const label = (!fragment || partial) ? [pending[column], fragment].filter(Boolean).join(' ') : fragment;
        addAmount(label, match, kind);
        end = match.index + match[0].length;
        pending[column] = '';
      }
    }
  }
  result.section = kind;
}

export function lerTRCT(pages) {
  const records = [];
  let current = null;
  for (const page of pages) {
    const rows = agruparLinhas(page.items);
    const text = normalizar(rows.map(row => row.text).join(' '));
    const title = /termo (?:de )?rescisao (?:do )?contrato(?: de trabalho)?|\btrct\b/.test(text);
    const employer = /identificacao do empregador|cnpj\s*\/\s*cei/.test(text) || (page.ocr && /empregador|cnpj/.test(text));
    const ancillary = /termo de (?:quitacao|homologacao)/.test(text);
    const heading = /termo (?:de )?rescisao (?:do )?contrato(?: de trabalho)?/.test(text);
    const starts = title && employer && (!ancillary || heading);
    if (starts) {
      current = {items:[], totals:{}, totalSources:{}, fieldSources:{}, warnings:new Set(), pages:[], ocr:false};
      records.push(current);
    }
    if (!current || (ancillary && !heading) || (!starts && !/verbas rescisorias|deducoes|total bruto|valor liquido|rubrica/.test(text))) continue;
    current.ocr ||= page.ocr;
    current.pages.push(page.number);
    const financial = rows.findIndex(row => /verbas rescisorias|^proventos$/i.test(normalizar(row.text)));
    if (starts) fields(financial < 0 ? rows : rows.slice(0, financial), current, page.number);
    parseFinancial(financial < 0 ? rows : rows.slice(financial), current, page.number);
  }
  return records.map(record => {
    const {warnings, section, ...data} = record;
    if (data.ocr) warnings.add('Página digitalizada. Confira a leitura no PDF original.');
    if (!cnpjValido(data.cnpj) || !cpfValido(data.cpf) || !data.saida) warnings.add('Confira CNPJ, CPF e data de desligamento no PDF.');
    if (Object.keys(data.totals).length < 3) warnings.add('A leitura precisa dos três totais do TRCT.');
    if (!data.items.length) warnings.add('Nenhuma rubrica foi extraída.');
    return {...data, warnings:[...warnings]};
  });
}

export const soma = values => values.reduce((total, value) => total + value, 0);
export const chaveVinculo = doc => cnpjValido(doc.cnpj) && cpfValido(doc.cpf) && dataISO(doc.saida) ? [doc.cnpj, doc.cpf, doc.saida].join('|') : '';
const compare = (group, title, pdf, base, source, detail = '') => ({
  group, title, pdf, base, source, detail, status:pdf == null || base == null ? 'pendente' : pdf === base ? 'confere' : 'divergencia'
});
const note = (group, title, status, source, detail) => ({group, title, status, source, detail, pdf:null, base:null});
const safeDifference = item => item.pdf == null || item.base == null ? null : item.pdf - item.base;
export {safeDifference};

export function auditar(doc, bases) {
  const {liquido, bruto, descontos} = doc.totals;
  const checks = doc.warnings.map(message => note('PDF', 'Revisão da leitura', 'pendente', doc.file, message));
  if (doc.versions > 1) checks.push(note('PDF', 'Versões ou complementos', 'pendente', doc.file, 'Há mais de um TRCT deste vínculo no lote. Identifique o termo vigente e os complementares antes de concluir.'));
  const proventos = doc.items.filter(row => row.kind === 'provento');
  const deducoes = doc.items.filter(row => row.kind === 'desconto');
  checks.push(compare('PDF', 'Soma dos proventos', bruto, proventos.length ? soma(proventos.map(row => row.value)) : null, doc.file));
  checks.push(compare('PDF', 'Soma das deduções', descontos, deducoes.length ? soma(deducoes.map(row => row.value)) : descontos === 0 ? 0 : null, doc.file));
  checks.push(compare('PDF', 'Bruto menos deduções', liquido, bruto == null || descontos == null ? null : bruto - descontos, doc.file));
  const vacation = proventos.filter(item => /^(65|66(?:\.\d+)?|71)$/.test(item.code) && item.value > 0);
  const third = proventos.filter(item => item.code === '68');
  if (vacation.length && third.length === 1) {
    checks.push(compare('PDF','Terço sobre as férias discriminadas',third[0].value,Math.round(soma(vacation.map(item => item.value)) / 3),doc.file,
      'Referência aritmética sobre as rubricas 65, 66 e 71 discriminadas no termo. Confira incidências ou diferenças de arredondamento.'));
  }

  if (doc.ocr && !doc.ocrConfirmed) {
    return finalizar(checks.map(check => check.status === 'divergencia' ? {
      ...check, status:'pendente', detail:'Revise os valores extraídos antes de classificar a diferença.'
    } : check));
  }
  if (!chaveVinculo(doc) || doc.versions > 1) return finalizar(checks);
  for (const check of bases.checks || []) checks.push(check);

  const rubricas = (bases.evidence || []).filter(row => row.tipo === 'rubrica');
  if (!rubricas.length) {
    checks.push(note('Cálculo independente', 'Memória de cálculo', 'pendente', 'DP', 'Provisões, médias, convenção coletiva, férias, 13º, aviso, tributos e elegibilidade precisam de memória independente do TRCT.'));
  }
  const tracked = new Set();
  for (const row of rubricas) {
    const [kind, code] = row.rubrica.split('/');
    const key = kind + '/' + code;
    tracked.add(key);
    const found = doc.items.filter(item => item.kind === kind && item.code === code);
    checks.push(compare('Cálculo independente', row.titulo || 'Rubrica ' + code, soma(found.map(item => item.value)), row.centavos, row.fonte, row.referencia));
  }
  if (rubricas.length) {
    const uncovered = doc.items.filter(item => item.value !== 0 && !tracked.has(item.kind + '/' + item.code));
    if (uncovered.length) checks.push(note('Cálculo independente', 'Rubricas sem valor independente', 'pendente', 'DP', uncovered.map(item => item.title).join(', ')));
    if (!(bases.evidence || []).some(row => row.tipo === 'cobertura' && row.status === 'validada')) {
      checks.push(note('Cálculo independente', 'Cobertura das verbas devidas', 'pendente', 'DP', 'A memória deve incluir as rubricas aplicáveis mesmo quando omitidas do TRCT.'));
    }
  }

  const movements = (bases.evidence || []).filter(row => row.tipo === 'pagamento');
  const settled = movements.filter(row => ['liquidado', 'estornado'].includes(row.status));
  const deadline = new Date(Date.parse(doc.saida) + 10 * 864e5).toISOString().slice(0, 10);
  if (liquido === 0 && !settled.length) {
    checks.push(note('Banco', 'Líquido de R$ 0,00', 'informativo', doc.file, 'O termo informa saldo zero. Confirme a validade do cálculo e as demais obrigações.'));
  } else if (!settled.some(row => row.status === 'liquidado')) {
    checks.push(note('Banco', 'Comprovação da liquidação', 'pendente', 'Financeiro', 'Importe os créditos e estornos do retorno bancário vinculados ao CNPJ, CPF e desligamento.'));
  } else {
    const signed = row => row.status === 'estornado' ? -row.centavos : row.centavos;
    const eligible = settled.filter(row => row.data_evento >= doc.saida);
    const paid = soma(eligible.map(signed));
    const timely = soma(eligible.filter(row => row.data_evento <= deadline).map(signed));
    const sources = [...new Set(settled.map(row => row.fonte))].join(', ');
    checks.push(compare('Banco', 'Líquido efetivamente creditado', liquido, paid, sources, eligible.map(row => row.data_evento + ' · ' + row.referencia + ' · ' + brl(signed(row))).join(' | ')));
    if (eligible.length !== settled.length) checks.push(note('Banco', 'Movimento anterior à saída', 'pendente', sources, 'Confira a natureza dos movimentos anteriores ao desligamento.'));
    if (liquido > 0) checks.push(note('Banco', 'Prazo do pagamento', timely >= liquido ? 'confere' : paid >= liquido ? 'divergencia' : 'pendente', sources, 'Prazo de referência até ' + deadline + ' (CLT, art. 477, § 6º). Crédito líquido até essa data ' + brl(timely) + '.'));
  }
  const fgts = (bases.evidence || []).filter(row => row.tipo === 'fgts');
  if (fgts.length === 1 && fgts[0].status === 'dispensado') {
    checks.push(note('FGTS', 'Dispensa registrada', 'confere', fgts[0].fonte, fgts[0].titulo || fgts[0].referencia));
  } else if (fgts.length === 1 && fgts[0].status === 'liquidado') {
    checks.push(compare('FGTS', 'Recolhimento rescisório', fgts[0].centavos, fgts[0].esperado, fgts[0].fonte, 'Comparação entre valor recolhido e devido. ' + (fgts[0].titulo || fgts[0].referencia)));
  } else checks.push(note('FGTS', 'Recolhimento e multa quando aplicáveis', 'pendente', 'FGTS Digital / DP', 'Vincule a guia quitada e o devido, ou a justificativa de dispensa.'));
  return finalizar(checks);
}

function finalizar(checks) {
  return {checks, status:checks.some(check => check.status === 'divergencia') ? 'divergencia' : checks.some(check => check.status === 'pendente') ? 'pendente' : 'confere'};
}
export {compare, note};
