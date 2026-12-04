import assert from 'node:assert/strict';
import {test} from 'node:test';
import {agruparCompetencias,competencia} from './cobertura.mjs';
import {cruzarCrediario,pontosAteSaida} from '../rh-rescisoes/bases.mjs';

test('cobertura agrupa competências e exclui registros de TRCT da folha de Crediário',() => {
  const folha = [{competencia:'10/26-1'},{competencia:'10/26-2'}];
  const ponto = [{competencia:'2026-09'}];
  const credito = [
    {tipo:'folha',competencias:['2026-10','2026-11'],origem:'rh'},
    {tipo:'folha',competencias:['2026-12'],origem:'trct'},
    {tipo:'compras',competencias:['2026-12']}
  ];
  const months = agruparCompetencias(folha,ponto,credito);
  assert.equal(competencia('13/26-1'),'');
  assert.deepEqual(months.map(x => x.month),['2026-11','2026-10','2026-09']);
  assert.equal(months[1].folha.length,2);
  assert.equal(months[1].ponto.length,0);
  assert.equal(months[1].crediario.length,1);
});

const doc = {saida:'2026-10-18',items:[{kind:'desconto',key:'crediario',value:12000}]};
const parcela = {documento:'CE-11',parcela:'01',lancamento:'2026-08-01',valor:120};
const baixa = {documento:'ce-11',parcela:1,data_baixa:'2026-09-20',valor:120};
const resc = [{documento:'CE-11',parcela:1,valor:120}];
const compareCredit = (movement,other = {}) => cruzarCrediario(doc,{
  parcelas:[parcela],baixas:[movement],resc,folha:[],arquivos:[],...other
});

test('baixa integral identificada antes do mês mostra possível desconto repetido',() => {
  const results = compareCredit(baixa);
  assert.equal(results.find(x => x.title === 'Desconto rescisório registrado').status,'confere');
  assert.match(results.find(x => x.title.startsWith('Possível desconto')).detail,/CE-11\/1/);
  assert.match(results.find(x => x.title.startsWith('Parcelas sem baixa')).detail,/0 parcela/);
});

test('baixa após a saída, baixa parcial e baixa repetida mantêm cobertura pendente',() => {
  for (const results of [
    compareCredit({...baixa,data_baixa:'2026-10-21'}),
    compareCredit({...baixa,valor:50}),
    compareCredit(baixa,{baixas:[baixa,baixa]})
  ]) {
    assert.equal(results.some(x => x.title.startsWith('Possível desconto')),false);
    assert.match(results.find(x => x.title.startsWith('Parcelas sem baixa')).detail,/1 parcela/);
  }
});

test('histórico de descontos usa arquivos da folha e ignora valores derivados do TRCT',() => {
  const row = {competencia:'2026-09',evento:'Compra Loja',valor:40};
  const results = compareCredit(baixa,{folha:[
    {...row,arquivo_id:1},{...row,arquivo_id:2,valor:900},{...row,arquivo_id:3,valor:800}
  ],arquivos:[{id:1,origem:'rh'},{id:2,origem:'trct'}]});
  assert.match(results.find(x => x.title.startsWith('Histórico')).detail,/40,00/);
  assert.doesNotMatch(results.find(x => x.title.startsWith('Histórico')).detail,/900,00|800,00/);
});

test('ocorrências usam o ano correto e terminam na data do desligamento',() => {
  const header = {periodo_ini:'2025-12-21',periodo_fim:'2026-01-20'};
  const result = pontosAteSaida({
    dF:'10/12 22/12 05/01 17/01',dT:'03/01 18/01',dFb:'06/01',dA:'07/01',dX:'20/01'
  },header,'2026-01-15');
  assert.deepEqual(result.faltas,['22/12','05/01']);
  assert.deepEqual(result.atestados,['03/01']);
  assert.deepEqual(result.banco,['06/01']);
  assert.deepEqual(result.atrasos,['07/01']);
  assert.deepEqual(result.afastamentos,[]);
});
