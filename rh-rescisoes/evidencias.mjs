import {centavos, chaveVinculo, dataISO, digitos, normalizar} from './core.mjs';

export const colunas = ['cnpj','cpf','desligamento','tipo','referencia','titulo','rubrica','data','valor','esperado','status','fonte'];
const fields = ['chave','tipo','referencia','titulo','rubrica','data_evento','centavos','esperado','status','fonte'];
export const camposEvidencias = fields.join(',');
export const tabelaEvidencias = 'rh_rescisao_evidencias';

export async function chaveEvidencia(doc) {
  const key = chaveVinculo(doc);
  if (!key) return '';
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function splitCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false, closed = false;
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let index = 0; index < input.length; index++) {
    const ch = input[index];
    if (quoted) {
      if (ch === '"' && input[index + 1] === '"') { cell += '"'; index++; }
      else if (ch === '"') { quoted = false; closed = true; }
      else cell += ch;
    } else if (ch === ';' || ch === '\n') {
      row.push(cell.trim());
      cell = '';
      closed = false;
      if (ch === '\n') { if (row.some(Boolean)) rows.push(row); row = []; }
    } else if (ch === '"' && !cell && !closed) quoted = true;
    else if (ch === '"' || closed) throw new Error('Há aspas fora do formato CSV.');
    else cell += ch;
  }
  if (quoted) throw new Error('Há uma célula com aspas abertas.');
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}
export async function lerEvidencias(text) {
  const [header, ...rows] = splitCSV(text);
  if (!header || colunas.some((col,index) => normalizar(header[index]) !== col) || header.length !== colunas.length) {
    throw new Error('Use o modelo CSV e mantenha as colunas na ordem original.');
  }
  if (!rows.length || rows.length > 1000) throw new Error('Importe entre 1 e 1.000 registros por arquivo.');
  const unique = new Set();
  const vouchers = new Set();
  return Promise.all(rows.map(async (row, index) => {
    const blankError = message => { throw new Error('Registro ' + (index + 2) + ' · ' + message); };
    if (row.length !== colunas.length) blankError('quantidade de colunas diferente do modelo.');
    const [cnpj, cpf, desligamento, rawType, referencia, titulo, rubrica, data, valor, expected, rawStatus, fonte] = row;
    const chave = await chaveEvidencia({cnpj:digitos(cnpj), cpf:digitos(cpf), saida:dataISO(desligamento)});
    const tipo = normalizar(rawType), status = normalizar(rawStatus);
    const data_evento = dataISO(data) || null, amount = centavos(valor), esperado = centavos(expected);
    if (!chave || !fonte || !referencia || fonte.length > 300 || referencia.length > 130 || titulo.length > 160) blankError('preencha CNPJ, CPF, desligamento, referência e fonte válidos.');
    const allowed = {pagamento:['liquidado','estornado','pendente'], rubrica:['validada'], cobertura:['validada'], fgts:['liquidado','dispensado']};
    if (!allowed[tipo]?.includes(status)) blankError('tipo ou status inválido.');
    if (tipo === 'pagamento' && (!data_evento || amount == null || amount <= 0)) blankError('informe data e valor positivo do movimento.');
    if (tipo === 'rubrica' && (!/^(provento|desconto)\/\d{2,4}(?:\.\d+)?$/.test(rubrica) || amount == null || amount < 0)) blankError('informe rubrica no formato provento/50 ou desconto/112.1 e valor em reais.');
    if (tipo === 'fgts' && status === 'liquidado' && (!data_evento || amount == null || amount < 0 || esperado == null || esperado < 0)) blankError('informe data, valor recolhido e valor devido.');
    const id = [chave,tipo,rubrica || referencia].join('|');
    const voucher = tipo === 'pagamento' ? [status,referencia].join('|') : '';
    if (unique.has(id) || (voucher && vouchers.has(voucher))) blankError('evidência repetida no arquivo.');
    unique.add(id);
    if (voucher) vouchers.add(voucher);
    const ref = tipo === 'rubrica' ? 'Rubrica ' + rubrica : ['fgts','cobertura'].includes(tipo) ? tipo : status + ':' + referencia;
    return {chave,tipo,referencia:ref,titulo:titulo || (tipo === 'rubrica' || tipo === 'fgts' ? referencia : ''),rubrica:rubrica || null,data_evento,centavos:amount,esperado,status,fonte};
  }));
}
