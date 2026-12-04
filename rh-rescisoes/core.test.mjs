import assert from 'node:assert/strict';
import {test} from 'node:test';
import {auditar, lerTRCT} from './core.mjs';
import {lerEvidencias} from './evidencias.mjs';

const doc = {
  cnpj:'11222333000181', cpf:'52998224725', saida:'2026-10-31', file:'trct-ficticio.pdf', warnings:[],
  totals:{bruto:492000, descontos:22000, liquido:470000},
  items:[{kind:'provento', code:'50', value:492000}, {kind:'desconto',code:'112.1',value:22000}]
};
const payment = {
  tipo:'pagamento', centavos:470000, data_evento:'2026-11-06', fonte:'Banco teste', status:'liquidado', referencia:'T-001'
};
const check = (title, payments, candidate=doc) => auditar(candidate,{evidence:payments}).checks.find(item => item.title === title);

test('somente movimentos liquidados comprovam o pagamento', () => {
  assert.equal(check('Comprovação da liquidação', []).status,'pendente');
  assert.equal(check('Comprovação da liquidação', [{...payment,status:'pendente'}]).status,'pendente');
  assert.equal(check('Líquido efetivamente creditado',[payment]).status,'confere');
});

test('pagamento parcial, estorno e atraso aparecem na conciliação', () => {
  assert.equal(check('Líquido efetivamente creditado',[{...payment,centavos:450000}]).status,'divergencia');
  assert.equal(check('Líquido efetivamente creditado',[payment,{...payment,centavos:10000,status:'estornado'}]).base,460000);
  assert.equal(check('Prazo do pagamento',[{...payment,data_evento:'2026-11-12'}]).status,'divergencia');
});

test('versões conflitantes não reaproveitam o mesmo crédito', () => {
  assert.equal(check('Líquido efetivamente creditado',[payment],{...doc,versions:2}),undefined);
  assert.equal(check('Versões ou complementos',[payment],{...doc,versions:2}).status,'pendente');
});

test('leitura de OCR pendente não vira divergência financeira confirmada', () => {
  const scan = {...doc,ocr:true,totals:{...doc.totals,liquido:100}};
  assert.equal(auditar(scan,{evidence:[payment]}).status,'pendente');
  assert.equal(check('Líquido efetivamente creditado',[payment],scan),undefined);
});

test('o termo lê identificação e registra a fonte de cada verba', () => {
  const lines = [
    [[32,'TERMO DE RESCISÃO DO CONTRATO DE TRABALHO']],
    [[32,'IDENTIFICAÇÃO DO EMPREGADOR']],
    [[32,'01 CNPJ/CEI'],[220,'18 CPF']],
    [[32,'11.222.333/0001-81'],[220,'529.982.247-25']],
    [[32,'11 Nome'],[220,'26 Data de Afastamento']],
    [[32,'Colaborador Fictício'],[220,'31/10/2026']],
    [[32,'VERBAS RESCISÓRIAS']],
    [[32,'Rubrica'],[155,'Valor'],[220,'Rubrica'],[345,'Valor']],
    [[32,'50 Saldo de salário'],[155,'4.920,00'],[220,'51 Comissões'],[345,'0,00']],
    [[220,'TOTAL BRUTO'],[345,'4.920,00']],
    [[32,'DEDUÇÕES']],
    [[32,'112.1 Previdência Social'],[155,'220,00']],
    [[220,'TOTAL DEDUÇÕES'],[345,'220,00']],
    [[220,'VALOR LÍQUIDO'],[345,'4.700,00']]
  ];
  const items = lines.flatMap((row,i) => row.map(([x,text]) => ({x,y:500 - i * 15,w:text.length * 4,h:8,text})));
  const [parsed] = lerTRCT([{number:1,ocr:false,items}]);
  assert.equal(parsed.cpf,doc.cpf);
  assert.equal(parsed.nome,'Colaborador Fictício');
  assert.deepEqual(parsed.totals,doc.totals);
  assert.equal(parsed.items.find(item => item.code === '50').key,'saldo-salario');
  assert.equal(parsed.items.find(item => item.code === '112.1').page,1);
});

test('normaliza valores bancários e rejeita movimentos duplicados', async () => {
  const header = 'cnpj;cpf;desligamento;tipo;referencia;titulo;rubrica;data;valor;esperado;status;fonte';
  const line = '11222333000181;52998224725;31/10/2026;pagamento;BANCO-1;;;06/11/2026;4700,00;;liquidado;Retorno teste';
  const [row] = await lerEvidencias([header,line].join('\n'));
  assert.equal(row.centavos,470000);
  assert.equal(row.chave.length,64);
  await assert.rejects(lerEvidencias([header,line,line].join('\n')),/repetida/);
});
