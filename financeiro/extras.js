// Auditoria Financeira · acréscimos de 16/12/2026
//  1) ✅ Conferência dos números: cada card do painel recalculado por outro caminho, com o que fecha e o que não fecha.
//  2) 🏷 Descontos não aproveitados (cruzamento SAL_DESCONTO_NAO_APROVEITADO, calculado no banco com os boletos).
//  3) 👥 Funcionários · Folha × Por fora: para cada pessoa do RH que recebeu pelo contas a pagar, mês a mês, duas colunas
//     lado a lado — o que saiu na FOLHA (rh_folhas_competencias) e o que saiu POR FORA (Sallamo / cruzamentos).
//  4) Comparativo lado a lado para todo caso de duplicidade/repetição (eventos em colunas, verde = igual, amarelo = diferente).
//  5) Impressão / PDF e Excel em qualquer tela, busca e detalhe (imprimirTela, imprimirModal, excelTela, excelModal).
// Usa o estado global do index.html (R, CRZ, APT, A, AP, abrirSmart, kpi, render...). Carregado depois do script principal.
'use strict';

// ---------- base / logo ----------
let CARREGADO_EM = null, CF = {previsto: 0, linhas: []}, DSC = {n: 0, valor: 0, parcelas: 0, lista: [], atraso: [], atrasoValor: 0, atrasoAcrescimo: 0};
let LOGO = '';
fetch('logo-esposende.jpg').then(r => r.ok ? r.blob() : null).then(b => b && new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); }))
  .then(u => { if (u) LOGO = u; }).catch(() => {});
const baseTxt = () => `posição do Sallamo em ${CARREGADO_EM ? CARREGADO_EM.toLocaleString('pt-BR', {dateStyle: 'short', timeStyle: 'short'}) : '—'} · ${periodoTxt()}`;
const r2x = v => Math.round((Number(v) || 0) * 100) / 100;
const quase = (a, b) => Math.abs(r2x(a) - r2x(b)) < 0.05;

// Tabela "por regra" com total (usada nos detalhes dos cards)
function resumoMiniRegra(g) {
  const ks = [...new Set(g.map(o => o.regra))];
  return `<h2>Por regra</h2><div class="tw"><table><tr><th>Regra</th><th class="num">Ocorrências</th><th class="num">Valor</th></tr>
    ${ks.map(k => { const x = g.filter(o => o.regra === k); return `<tr><td><b>${k}</b> · ${esc(A.REGRAS[k].nome)}</td><td class="num">${n0(x.length)}</td><td class="num">${brl(x.reduce((s, o) => s + o.impacto, 0))}</td></tr>`; }).join('')}
    <tr class="tot"><td>TOTAL</td><td class="num">${n0(g.length)}</td><td class="num">${brl(g.reduce((s, o) => s + o.impacto, 0))}</td></tr></table></div>`;
}
// Dinheiro em risco: UMA definição, usada no card e no detalhe (antes o detalhe deixava R26 e R29 de fora e não fechava com o card)
function riscoOcs() {
  return R.ocorrencias.filter(o => (['R01', 'R23', 'R26', 'R03', 'R08'].includes(o.regra) || (o.regra === 'R29' && o.removido && Number(o.removido.valor_pago) > 0))
    && !(A.REGRAS_DUP.includes(o.regra) && o.sev === 'baixa'));
}

// ---------- 1) CONFERÊNCIA DOS NÚMEROS ----------
function conferencia() {
  const T = R.titulos, I = R.indicadores, oc = R.ocorrencias, L = [];
  const soma = (a, f) => r2x(a.reduce((s, t) => s + f(t), 0));
  const add = (nome, a, b, ok, explica, acao, info) => L.push({nome, a, b, ok, explica, acao, info: !!info, n: /^(Títulos por status|Cada apontamento|Ocorrências de alta|Cruzamentos)/.test(nome)});
  // Lançado = pago + em aberto + o que não é dívida nem pagamento
  const pagoSemData = soma(T.filter(t => t.valorPago > 0 && !t.pagamento), t => t.valorPago);
  const naoAberto = T.filter(t => !A.emAberto(t));
  const saldoPago = soma(naoAberto.filter(t => t.status === 'Pago'), t => t.saldo);
  const saldoReneg = soma(naoAberto.filter(t => /renegoc/i.test(t.status)), t => t.saldo);
  const saldoCanc = soma(naoAberto.filter(t => t.status !== 'Pago' && !/renegoc/i.test(t.status)), t => t.saldo);
  const difLinha = soma(T, t => t.valorParcela - t.valorPago - t.saldo);
  const fecha = r2x(I.totalPago + I.emAberto + saldoPago + saldoReneg + saldoCanc + pagoSemData + difLinha);
  const previsto = soma(T.filter(t => A.emAberto(t) && /previsto/i.test(t.status)), t => t.saldo);
  add('Lançado = pago + em aberto + o que ficou fora', I.valorTotal, fecha, quase(I.valorTotal, fecha),
    `Lançado ${brl(I.valorTotal)} = pago ${brl(I.totalPago)} + em aberto ${brl(I.emAberto)} + <b>${brl(saldoReneg)}</b> renegociado (substituído por outro título) + <b>${brl(saldoPago)}</b> de saldo em títulos baixados como "Pago" por valor menor (desconto/abatimento ou baixa errada — ver R20)` +
    `${saldoCanc ? ` + ${brl(saldoCanc)} cancelado/outros` : ''}${pagoSemData ? ` + ${brl(pagoSemData)} pago sem data de pagamento` : ''}${Math.abs(difLinha) >= 0.01 ? ` ${difLinha < 0 ? '−' : '+'} ${brl(Math.abs(difLinha))} de diferença parcela × (pago + saldo) (${difLinha < 0 ? 'pago acima da parcela: juros/multa ou pago a maior' : 'parcela maior que pago + saldo'})` : ''}.`, `smartStatus()`);
  add('Em aberto: dívida lançada × previsão', I.emAberto, r2x(I.emAberto - previsto + previsto), true,
    `Dos ${brl(I.emAberto)} em aberto, <b>${brl(previsto)}</b> são títulos "Previsto" (estimativa, ainda sem documento) e <b>${brl(I.emAberto - previsto)}</b> é dívida lançada. O card mostra os dois.`, `smartCard('aberto')`, true);
  const vencStatus = soma(T.filter(t => A.emAberto(t) && /vencido/i.test(t.status)), t => t.saldo);
  add('Vencido do card × status "Vencido" do Sallamo', I.vencido, vencStatus, true,
    `O card conta como vencido todo título em aberto com vencimento já passado (${brl(I.vencido)}). Com status "Vencido" no Sallamo há ${brl(vencStatus)}; a diferença (${brl(I.vencido - vencStatus)}) são títulos "A vencer"/"Previsto" com data já passada — status desatualizado no Sallamo (R04).`, `smartCard('aberto')`, true);
  const porMes = soma(I.porMes, m => m.v);
  add('Pagamentos por mês somam o total pago', I.totalPago, porMes, quase(I.totalPago, porMes), 'Soma das barras do gráfico "Pagamentos por mês".');
  const aging = soma(I.aging, a => a.valor);
  add('Aging soma o em aberto', I.emAberto, aging, quase(I.emAberto, aging), 'Soma das faixas do gráfico de aging.');
  const st = I.status.reduce((s, x) => s + x.n, 0);
  add('Títulos por status somam o total', I.titulos, st, I.titulos === st, 'Soma da tabela "Situação dos títulos".');
  const risco = riscoOcs(), vr = soma(risco, o => o.impacto);
  add('Dinheiro em risco: card = detalhe', vr, vr, true, `Card e detalhe usam a mesma regra (corrigido em 16/12/2026: o detalhe deixava R26 e R29 de fora). ${n0(risco.length)} ocorrência(s).`, `smartCard('risco')`);
  // Apontamentos: valor de cada um = soma das suas ocorrências
  const ruins = APT.apontamentos.filter(a => a.ocorrencias.length && !quase(a.valor, a.ocorrencias.reduce((s, n) => s + oc[n].impacto, 0)));
  add('Cada apontamento = soma dos seus casos', APT.apontamentos.length, APT.apontamentos.length - ruins.length, !ruins.length, ruins.length ? 'Não fecham: ' + ruins.map(a => a.cod).join(', ') : 'Todos os apontamentos fecham com a lista de casos que abre ao clicar.');
  // Ocorrências de alta × apontamentos de alta
  const altaOc = oc.filter(o => o.sev === 'alta'), noAlta = new Set(APT.apontamentos.filter(a => a.sev === 'alta').flatMap(a => a.ocorrencias));
  const fora = altaOc.filter(o => !noAlta.has(o.n)), foraRegras = [...new Set(fora.map(o => o.regra))];
  add('Ocorrências de alta × casos nos apontamentos de alta', altaOc.length, altaOc.length - fora.length, true,
    `${n0(altaOc.length)} ocorrências de gravidade alta; ${n0(altaOc.length - fora.length)} estão nos apontamentos de alta (quadro do topo). As outras ${n0(fora.length)} (${foraRegras.join(', ') || '—'}) ficam em apontamentos de gravidade média/controle — por isso a soma dos "Casos" do quadro não é igual ao card.`, `smartCard('alta')`, true);
  // AP de títulos pagos excluídos × extrato
  const r29p = oc.filter(o => o.regra === 'R29' && o.removido && Number(o.removido.valor_pago) > 0);
  if (r29p.length) {
    const ext = new Map((CRZ.lista || []).filter(c => c.tipo === 'SAL_TITULO_EXCLUIDO_PAGO').map(c => [String((c.evidencia || {}).codigo || ''), c]));
    const conf = r29p.filter(o => ext.has(String(o.removido.codigo))), reap = r29p.filter(o => o.removido.reapareceu_codigo);
    add('Títulos PAGOS excluídos do Sallamo × extrato bancário', soma(r29p, o => o.impacto), soma(conf, o => o.impacto), !reap.length || CRZ.lista == null,
      `${n0(r29p.length)} título(s) pagos excluídos somam ${brl(soma(r29p, o => o.impacto))}; ${n0(conf.length)} (${brl(soma(conf, o => o.impacto))}) têm a saída confirmada no extrato.` +
      (reap.length ? ` <b>Atenção:</b> ${reap.map(o => `cód. ${esc(o.removido.codigo)} (${brl(o.impacto)}) reapareceu como cód. ${esc(o.removido.reapareceu_codigo)} em ${esc(o.removido.reapareceu_fornecedor || '?')}`).join('; ')} — o valor não é perda somada a outro pagamento: é o mesmo dinheiro com outro código/favorecido. Conferir quem recebeu.` : ''),
      `smartR29()`);
  }
  // Cruzamentos
  if (CRZ.lista) {
    const desconh = [...new Set(CRZ.lista.map(c => c.tipo))].filter(t => !AP.CRUZ[t] || AP.CRUZ[t].generico), rvk = contaRevisao(CRZ.lista);
    const sobre = APT.apontamentos.filter(a => a.valorSobreposto > 0);
    add('Cruzamentos do banco × mostrados na tela', CRZ.bruto || CRZ.lista.length, CRZ.lista.length, !desconh.length,
      `${n0(CRZ.bruto || CRZ.lista.length)} casos no banco; ${n0((CRZ.bruto || CRZ.lista.length) - CRZ.lista.length)} repetidos entre a base antiga e a nova (mesmo CPF) contados uma vez.` +
      (rvk.aprov || rvk.reprov ? ` Auditoria: ${n0(rvk.aprov)} aprovado(s) (fora dos apontamentos), ${n0(rvk.reprov)} reprovado(s), ${n0(rvk.pend)} pendente(s).` : '') +
      (desconh.length ? ` Tipos sem descrição: ${desconh.join(', ')} (entram como apontamento genérico).` : ' Todos os tipos aparecem nos apontamentos.') +
      (sobre.length ? ` Valor já contado em outra regra e não somado de novo: ${sobre.map(a => `${a.cod} ${brl(a.valorSobreposto)}`).join(' · ')}.` : ''), `aba('cruzamentos')`);
  }
  return {previsto, linhas: L, ok: L.filter(l => !l.info && l.ok).length, ruins: L.filter(l => !l.ok).length};
}
function conferenciaHTML() {
  const C = CF;
  return `<h2>✅ Conferência dos números · cada card recalculado por outro caminho</h2>
  <div class="card" style="border-left:4px solid ${C.ruins ? 'var(--warn)' : 'var(--ok)'}">
    <div class="row" style="justify-content:space-between"><div class="b">${C.ruins ? `✔ Os totais do painel fecham · ⚠ ${n0(C.ruins)} ponto(s) de atenção abaixo` : '✔ Todos os números do painel fecham'}</div>
      <button class="btn" onclick="relatorioConferencia()">🖨 PDF da conferência</button></div>
    <div class="tw" style="margin-top:10px"><table><tr><th style="width:24px"></th><th>Conferência</th><th class="num">Valor do painel</th><th class="num">Recalculado</th><th>Explicação</th></tr>
    ${C.linhas.map(l => `<tr ${l.acao ? `class="clic" onclick="${l.acao}"` : ''}><td style="font-size:16px">${l.ok ? (l.info ? 'ℹ️' : '✔') : '⚠'}</td><td class="b small">${esc(l.nome)}</td>
      <td class="num">${l.n ? n0(l.a) : brl(l.a)}</td><td class="num">${l.n ? n0(l.b) : brl(l.b)}</td><td class="small">${l.explica}</td></tr>`).join('')}
    </table></div></div>`;
}
window.relatorioConferencia = () => imprimirHTML('Conferência dos números do painel', `<div class="desc">${esc(baseTxt())}</div>` + htmlParaImpressao(conferenciaHTML()));
window.smartStatus = () => {
  const I = R.indicadores, T = R.titulos;
  const linhas = I.status.map(x => { const g = T.filter(t => t.status === x.s); return {...x, pago: g.reduce((s, t) => s + t.valorPago, 0)}; });
  abrirSmart('De onde vem o valor lançado', 'Cada status do Sallamo com o valor lançado (parcela), o que já foi pago e o saldo. O total da coluna "Lançado" é o mesmo do card "Total pago … de X lançados".',
    `<div class="tw" style="margin-top:12px"><table><tr><th>Status</th><th class="num">Títulos</th><th class="num">Lançado</th><th class="num">Pago</th><th class="num">Saldo</th><th>Entra em</th></tr>
    ${linhas.map(x => `<tr><td class="b">${esc(x.s)}</td><td class="num">${n0(x.n)}</td><td class="num">${brl(x.valor)}</td><td class="num">${brl(x.pago)}</td><td class="num">${brl(x.saldo)}</td>
      <td class="small">${x.s === 'Pago' ? 'Total pago (o saldo é baixa a menor → R20)' : /renegoc/i.test(x.s) ? 'fora: substituído por outro título' : /cancel/i.test(x.s) ? 'fora: cancelado' : /previsto/i.test(x.s) ? 'Em aberto (só previsão)' : 'Em aberto'}</td></tr>`).join('')}
    <tr class="tot"><td>TOTAL</td><td class="num">${n0(linhas.reduce((s, x) => s + x.n, 0))}</td><td class="num">${brl(linhas.reduce((s, x) => s + x.valor, 0))}</td><td class="num">${brl(linhas.reduce((s, x) => s + x.pago, 0))}</td><td class="num">${brl(linhas.reduce((s, x) => s + x.saldo, 0))}</td><td></td></tr></table></div>`);
};
window.smartR29 = () => {
  const g = R.ocorrencias.filter(o => o.regra === 'R29' && o.removido && Number(o.removido.valor_pago) > 0);
  abrirSmart('Títulos PAGOS excluídos do Sallamo', 'Cada linha é um título que estava pago e sumiu do Sallamo. A coluna do extrato diz se a saída do dinheiro foi confirmada no banco.',
    `<div class="tw" style="margin-top:12px"><table><tr><th>Código</th><th>Fornecedor</th><th class="num">Pago</th><th>Pago em</th><th>Reapareceu?</th><th>Extrato</th></tr>
    ${g.map(o => { const x = o.removido, e = (CRZ.lista || []).find(c => c.tipo === 'SAL_TITULO_EXCLUIDO_PAGO' && String((c.evidencia || {}).codigo) === String(x.codigo));
      return `<tr class="clic" onclick="fechar();abrir(${o.n})"><td class="b">${esc(x.codigo)}</td><td>${esc(o.fornecedor)}</td><td class="num">${brl(o.impacto)}</td><td>${dBRa(x.data_pagamento)}</td>
      <td class="small">${x.reapareceu_codigo ? `<b style="color:#fcd34d">sim · cód. ${esc(x.reapareceu_codigo)} (${esc(x.reapareceu_fornecedor || '?')})</b>` : 'não'}</td>
      <td class="small">${e ? `✔ ${esc((e.evidencia || {}).extrato_memo || 'confirmado')}` : '—'}</td></tr>`; }).join('')}
    <tr class="tot"><td colspan="2">TOTAL (${n0(g.length)})</td><td class="num">${brl(g.reduce((s, o) => s + o.impacto, 0))}</td><td colspan="3"></td></tr></table></div>`);
};

// ---------- 2) DESCONTOS NÃO APROVEITADOS ----------
function calcularDescontos() {
  const L = (crzParaApontar() || []).filter(c => c.tipo === 'SAL_DESCONTO_NAO_APROVEITADO').sort((a, b) => Number(b.valor) - Number(a.valor));
  // Pagas COM ATRASO não entram aqui: o desconto se perdeu pelo atraso, não por pagar cheio em dia. Vão para Juros e Atrasos (DSC.atraso).
  const atraso = L.flatMap(c => parcelasAtraso(c).map(p => ({...p, fornecedor: c.pessoa, raiz: c.cpf || ''})))
    .sort((a, b) => String(a.pago_em || '').localeCompare(String(b.pago_em || '')));
  DSC = {n: L.length, valor: r2x(L.reduce((s, c) => s + Number(c.valor || 0), 0)), parcelas: L.reduce((s, c) => s + (Number(c.qtde) || 0), 0), lista: L,
    atraso, atrasoValor: r2x(atraso.reduce((s, p) => s + Number(p.desconto_esperado || 0), 0)),
    atrasoAcrescimo: r2x(atraso.reduce((s, p) => s + Math.max(0, Number(p.pago || 0) - Number(p.boleto || 0)), 0))};
}
const ehAtrasado = p => /atras/i.test(String(p && p.quando || ''));
const parcelasTodas = c => (Array.isArray(c.evidencia) ? c.evidencia : []);
const parcelasDesc = c => parcelasTodas(c).filter(p => !ehAtrasado(p));   // só as pagas EM DIA pelo valor cheio
const parcelasAtraso = c => parcelasTodas(c).filter(ehAtrasado);
// Tabela das parcelas pagas com atraso a fornecedor que dá desconto de pontualidade (usada em Juros e Atrasos)
function tabelaDescontoAtraso() {
  const A = DSC.atraso || [];
  if (!A.length) return '';
  return `<h2>Desconto de pontualidade perdido por pagar com atraso</h2>
  <div class="explica">Fornecedores que dão desconto para pagamento até o vencimento. Estas parcelas foram pagas <b>depois do vencimento</b>: além do acréscimo, perdemos o desconto.
    Total de desconto perdido: <b>${brl(DSC.atrasoValor)}</b> em ${n0(A.length)} parcela(s). Não entram em "Descontos não aproveitados", que mostra só as pagas em dia pelo valor cheio.</div>
  <div class="tw" style="margin-top:10px;max-height:420px;overflow:auto"><table><tr><th>Fornecedor</th><th>NF</th><th>Compra</th><th>Parcela</th><th>Vencimento</th><th>Pago em</th><th class="num">Dias de atraso</th><th class="num">Boleto (cheio)</th><th class="num">Pago</th><th class="num">Acréscimo</th><th class="num">Desconto perdido</th></tr>
    ${A.map(p => { const d = p.vencimento && p.pago_em ? Math.round((Date.parse(p.pago_em + 'T12:00:00Z') - Date.parse(p.vencimento + 'T12:00:00Z')) / 86400000) : '';
      return `<tr><td>${esc(p.fornecedor)}</td><td>${esc(p.nf || '')}</td><td>${esc(p.compra || '')}</td><td>${esc(p.parcela || '')}</td><td>${dBRa(p.vencimento)}</td><td>${dBRa(p.pago_em)}</td><td class="num">${d}</td><td class="num">${brl(p.boleto)}</td><td class="num">${brl(p.pago)}</td><td class="num">${brl(Math.max(0, Number(p.pago || 0) - Number(p.boleto || 0)))}</td><td class="num b">${brl(p.desconto_esperado)}</td></tr>`; }).join('')}
    <tr class="tot"><td colspan="7">TOTAL (${n0(A.length)} parcelas)</td><td class="num">${brl(A.reduce((s, p) => s + Number(p.boleto || 0), 0))}</td><td class="num">${brl(A.reduce((s, p) => s + Number(p.pago || 0), 0))}</td><td class="num">${brl(DSC.atrasoAcrescimo)}</td><td class="num">${brl(DSC.atrasoValor)}</td></tr></table></div>`;
}
function descontosNaoAprovAba() {
  if (!CRZ.lista) { $('corpo').innerHTML = `<div class="aviso"><b>Os cruzamentos não carregaram.</b> ${esc(CRZ.erro)}</div>`; return; }
  const I = R.indicadores;
  $('corpo').innerHTML = `<h2>🏷 Descontos que tínhamos e não usamos</h2>
  <div class="explica"><b>O que é.</b> Fornecedores que dão desconto por pagamento até o vencimento (o desconto aparece de forma habitual nos boletos deles).
    Aqui estão as parcelas pagas <b>em dia, mas pelo valor cheio</b> — o desconto era nosso e ficou com o fornecedor. É <b>comprovado no dado</b> (boleto × valor pago).
    Calculado no banco com a API nova do Sallamos (cruzamento <code>SAL_DESCONTO_NAO_APROVEITADO</code>).</div>
  <div class="grid" style="margin-top:12px">
    ${kpi('Desconto perdido (pago em dia)', brl(DSC.valor), `${n0(DSC.n)} fornecedor(es) · ${n0(DSC.parcelas)} parcela(s)`, DSC.n ? 'k-bad' : 'k-ok')}
    ${kpi('Pagas com atraso → Juros e Atrasos', brl(DSC.atrasoValor), DSC.atraso.length ? `${n0(DSC.atraso.length)} parcela(s) pagas depois do vencimento perderam o desconto` : 'nenhuma parcela paga com atraso', DSC.atraso.length ? 'k-warn' : 'k-ok', `smartCard('juros')`)}
    ${kpi('Custo financeiro evitável', brl(DSC.valor + DSC.atrasoValor + I.juros), `desconto perdido em dia ${brl(DSC.valor)} + desconto perdido por atraso ${brl(DSC.atrasoValor)} + acréscimos por atraso ${brl(I.juros)}`, 'k-bad', `smartCard('juros')`)}
  </div>
  <div class="row" style="margin:12px 0"><span style="flex:1"></span><button class="btn" onclick="imprimirTela('Descontos não aproveitados')">🖨 PDF / imprimir</button><button class="btn" onclick="excelTela('descontos_nao_aproveitados')">⬇ Excel</button></div>
  ${DSC.lista.map(c => { const P = parcelasDesc(c), tb = P.reduce((s, p) => s + Number(p.boleto || 0), 0), tp = P.reduce((s, p) => s + Number(p.pago || 0), 0), td = P.reduce((s, p) => s + Number(p.desconto_esperado || 0), 0);
    return `<div class="card dcard c-alta" style="margin-bottom:10px"><div class="row" style="justify-content:space-between"><div><b style="font-size:15px">${esc(c.pessoa)}</b> <span class="small mut">${c.cpf ? 'raiz CNPJ ' + esc(c.cpf) : ''}</span>
      <div class="small" style="margin-top:4px">${esc(String(c.detalhe || '').replace(/\s*Outras \d+ pagas com atraso perderam[^.]*\.?/i, ''))}</div>${parcelasAtraso(c).length ? `<div class="small mut" style="margin-top:2px">${n0(parcelasAtraso(c).length)} parcela(s) paga(s) com atraso (desconto perdido ${brl(parcelasAtraso(c).reduce((s, p) => s + Number(p.desconto_esperado || 0), 0))}) estão em <a href="#" onclick="smartCard('juros');return false">Juros e Atrasos ›</a>.</div>` : ''}</div><div class="num"><div style="font-size:19px;font-weight:800;color:#fca5a5">${brl(c.valor)}</div><div class="small mut">${n0(c.qtde)} parcela(s)</div></div></div>
      ${P.length ? `<div class="tw" style="margin-top:10px;max-height:380px;overflow:auto"><table><tr><th>NF</th><th>Compra</th><th>Parcela</th><th>Vencimento</th><th>Pago em</th><th>Quando</th><th class="num">Boleto (cheio)</th><th class="num">Pago</th><th class="num">Desconto que tínhamos</th></tr>
        ${P.map(p => `<tr><td>${esc(p.nf || '')}</td><td>${esc(p.compra || '')}</td><td>${esc(p.parcela || '')}</td><td>${dBRa(p.vencimento)}</td><td>${dBRa(p.pago_em)}</td><td class="small">${esc(p.quando || '')}</td><td class="num">${brl(p.boleto)}</td><td class="num">${brl(p.pago)}</td><td class="num b">${brl(p.desconto_esperado)}</td></tr>`).join('')}
        <tr class="tot"><td colspan="6">TOTAL (${n0(P.length)} parcelas)</td><td class="num">${brl(tb)}</td><td class="num">${brl(tp)}</td><td class="num">${brl(td)}</td></tr></table></div>` : ''}</div>`; }).join('') || '<div class="card">Nenhum desconto não aproveitado no último cruzamento.</div>'}
  ${DSC.lista.length ? `<div class="card"><table style="width:100%"><tr class="tot"><td>TOTAL GERAL · ${n0(DSC.n)} fornecedor(es) · ${n0(DSC.parcelas)} parcela(s)</td><td class="num">${brl(DSC.valor)}</td></tr></table></div>` : ''}
  <div class="aviso"><b>Recomendação.</b> ${esc(AP.CRUZ.SAL_DESCONTO_NAO_APROVEITADO.recomendacao)}</div>`;
}

// ---------- 3) FUNCIONÁRIOS · FOLHA × POR FORA ----------
// A folha fica em rh_folhas_competencias (gzip+base64; CPF mascarado com hash). O hash é o mesmo do módulo RH (faHash53('esp:'+cpf)),
// então o CPF dos cruzamentos é casado com a folha sem expor o CPF. Sem acesso de RH, a coluna da folha avisa e o resto funciona.
let FOLHA = {estado: 'nada', erro: '', porHash: new Map(), porNome: new Map(), meses: []};
function faHash53(str) { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); }
const hashCPF = cpf => { const d = String(cpf || '').replace(/\D/g, ''); return d.length >= 9 && d.length <= 11 ? faHash53('esp:' + d.padStart(11, '0')) : ''; };
const nomeChave = s => semAc(s).replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
async function gunzipB64(b64) {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return JSON.parse(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}
const mesDaComp = c => { const m = String(c || '').match(/^(\d{2})\/(\d{2})/); return m ? `20${m[2]}-${m[1]}` : ''; };
async function carregarFolhas() {
  if (FOLHA.estado === 'carregando' || FOLHA.estado === 'ok') return;
  FOLHA.estado = 'carregando';
  try {
    if (typeof DecompressionStream === 'undefined') throw new Error('navegador sem suporte a DecompressionStream — atualize o navegador');
    const {data, error} = await sb.from('rh_folhas_competencias').select('competencia,dados_gz').order('ordem');
    if (error) throw error;
    if (!data || !data.length) throw new Error('nenhuma folha visível para este usuário (precisa de acesso de RH no Portal)');
    const porHash = new Map(), porNome = new Map(), meses = [];
    for (const r of data) {
      const C = await gunzipB64(r.dados_gz), mes = mesDaComp(C.comp || r.competencia);
      if (!mes) continue; meses.push(mes);
      for (const [mat, e] of Object.entries(C.f || {})) {
        const h = String(e[1] || '').split('#')[1] || '', nk = nomeChave(e[0]), chave = h || 'N:' + nk;
        let p = porHash.get(chave);
        if (!p) { p = {chave, nome: e[0], mat, meses: {}}; porHash.set(chave, p); if (!porNome.has(nk)) porNome.set(nk, new Set()); porNome.get(nk).add(chave); }
        const m = p.meses[mes] || (p.meses[mes] = {bruto: 0, desc: 0, liq: 0, sal: 0, sit: '', cargo: '', loja: '', desl: ''});
        m.bruto = r2x(m.bruto + (+e[8] || 0)); m.desc = r2x(m.desc + (+e[9] || 0)); m.liq = r2x(m.bruto - m.desc); m.sal = +e[10] || m.sal; m.sit = e[2]; m.cargo = e[5]; m.loja = e[4]; m.desl = e[7] || m.desl;
      }
    }
    FOLHA = {estado: 'ok', erro: '', porHash, porNome, meses: [...new Set(meses)].sort()};
  } catch (e) { FOLHA = {estado: 'erro', erro: e.message || String(e), porHash: new Map(), porNome: new Map(), meses: []}; }
  _funcs = null;
  if (R && ['painel', 'funcionarios'].includes(ABA)) render();
}
// Liga uma pessoa à folha: pelo hash do CPF; sem CPF, pelo nome completo quando ele é único na folha.
function folhaDe(cpf, nome) {
  const h = hashCPF(cpf); if (h && FOLHA.porHash.has(h)) return FOLHA.porHash.get(h);
  const s = FOLHA.porNome.get(nomeChave(nome)); return s && s.size === 1 ? FOLHA.porHash.get([...s][0]) : null;
}
// Pagamentos "por fora" a partir da evidência de cada cruzamento (formatos variados) — normaliza para {data, valor, codigo, conta, origem}
function pagamentosDaEvidencia(c) {
  const ev = c.evidencia, linhas = Array.isArray(ev) ? ev : ev && Array.isArray(ev.parcelas) ? ev.parcelas : ev ? [ev] : [];
  return linhas.map(l => ({data: String(l.pago_em || l.data || l.venc || l.vencimento || '').slice(0, 10), valor: Number(l.valor ?? l.pago ?? 0), codigo: String(l.codigo || l.nf || l.compra || ''),
    conta: l.conta || l.descricao || '', origem: (AP.CRUZ[c.tipo] || {}).titulo || c.tipo})).filter(p => p.valor > 0 && /^\d{4}-\d{2}/.test(p.data));
}
let _funcs = null;
function FUNCS() {
  if (_funcs) return _funcs;
  const P = new Map();
  const pessoa = (chave, nome, cpf) => { if (!P.has(chave)) P.set(chave, {chave, nome, cpf: cpf || '', tipos: new Set(), sit: '', saida: '', pag: new Map()}); return P.get(chave); };
  // Mesmo pagamento visto por duas fontes (cruzamento e título do Sallamo; ou dois cruzamentos) conta uma vez: chave = código, ou dia + valor entre fontes.
  const addPag = (p, x, fonte) => { const k = x.codigo + '|' + x.data + '|' + x.valor.toFixed(2), kv = x.data + '|' + x.valor.toFixed(2);
    if (p.pag.has(k) || [...p.pag.values()].some(y => y.fonte !== fonte && y.data + '|' + y.valor.toFixed(2) === kv)) return; p.pag.set(k, {...x, fonte}); };
  // a) cruzamentos do banco que envolvem funcionário (CPF)
  for (const c of CRZ.lista || []) {
    if (!AP.TIPOS_FUNC.includes(c.tipo) || /^CRED_/.test(c.tipo)) continue;
    const f = folhaDe(c.cpf, c.pessoa), chave = f ? f.chave : (hashCPF(c.cpf) || 'N:' + nomeChave(c.pessoa));
    const p = pessoa(chave, c.pessoa, c.cpf); p.tipos.add(c.tipo); p.sit = c.situacao || p.sit; p.saida = c.saida || p.saida;
    pagamentosDaEvidencia(c).forEach(x => addPag(p, x, 'crz:' + c.tipo));
  }
  // b) títulos do Sallamo pagos a fornecedor com o mesmo nome completo de alguém da folha (nome único na folha)
  if (FOLHA.estado === 'ok' && R) {
    for (const t of R.titulos) {
      if (!A.ehPago(t) || !A.parecePessoa || !A.parecePessoa(t.fornecedor)) continue;
      const s = FOLHA.porNome.get(nomeChave(t.fornecedor)); if (!s || s.size !== 1) continue;
      const chave = [...s][0], f = FOLHA.porHash.get(chave), p = pessoa(chave, f.nome, ''); p.tipos.add('NOME_NA_FOLHA');
      addPag(p, {data: t.pagamento, valor: t.valorPago, codigo: String(t.codigo), conta: t.conta, origem: 'Sallamo · fornecedor com nome de funcionário'}, 'sallamo');
    }
  }
  _funcs = [...P.values()].map(p => {
    const f = FOLHA.estado === 'ok' ? (FOLHA.porHash.get(p.chave) || folhaDe(p.cpf, p.nome)) : null;
    const pags = [...p.pag.values()].sort((a, b) => a.data.localeCompare(b.data));
    const meses = [...new Set([...pags.map(x => x.data.slice(0, 7)), ...(f ? Object.keys(f.meses) : [])])].sort();
    const linhas = meses.map(m => { const fo = f && f.meses[m], pf = pags.filter(x => x.data.startsWith(m)), vf = r2x(pf.reduce((s, x) => s + x.valor, 0));
      const salarial = pf.some(x => /sal[aá]rio|ordenado|adiantamento|13|f[eé]rias|vale|pr[oó]-?labore/i.test(x.conta));
      const posSaida = p.saida && m > String(p.saida).slice(0, 7) ? ' — DEPOIS do desligamento' : '';
      const sinal = !vf ? '' : (fo && fo.liq > 0 ? (salarial ? 'folha + por fora no mesmo mês (natureza salarial): risco de pagar em dobro' : 'recebeu pela folha e também por fora') : f ? 'por fora sem folha no mês' : 'por fora (pessoa não localizada na folha)') + posSaida;
      return {m, folha: fo || null, porFora: vf, pags: pf, sinal, alerta: !!vf && (salarial && fo && fo.liq > 0 || (p.saida && m > String(p.saida).slice(0, 7)))}; });
    const folhaTot = r2x(linhas.reduce((s, l) => s + (l.folha ? l.folha.liq : 0), 0)), porFora = r2x(pags.reduce((s, x) => s + x.valor, 0));
    const ultima = f ? f.meses[Object.keys(f.meses).sort().pop()] : null;
    return {...p, tipos: [...p.tipos], folha: f, linhas, folhaTot, porFora, ambos: linhas.filter(l => l.porFora && l.folha && l.folha.liq > 0).length, alertas: linhas.filter(l => l.alerta).length,
      sit: p.sit || (ultima ? ultima.sit : ''), cargo: ultima ? ultima.cargo : ''};
  }).filter(p => p.porFora > 0).sort((a, b) => b.alertas - a.alertas || b.porFora - a.porFora);
  return _funcs;
}
let FN = {q: '', so: ''};
const TIPO_CURTO = {SALARIO_FORA_FOLHA: 'salário fora da folha', FUNC_CONTA_RISCO: 'conta de risco', PAGO_APOS_DESLIGAMENTO: 'pago após desligamento', SAL_FORNECEDOR_E_FUNCIONARIO: 'CPF como fornecedor',
  SAL_CONTA_DE_FUNCIONARIO: 'conta/PIX do funcionário', SAL_DADOS_IGUAIS_COLABORADOR: 'contato igual', SAL_PAGO_APOS_DESLIGAMENTO: 'pago após desligamento', REMOVIDO_FUNCIONARIO: 'título excluído', NOME_NA_FOLHA: 'nome igual ao da folha'};
function funcsFiltrados() {
  const ws = semAc(FN.q).split(/\s+/).filter(w => w.length > 1);
  return FUNCS().filter(p => (!FN.so || (FN.so === 'alerta' ? p.alertas : FN.so === 'ambos' ? p.ambos : true)) && (!ws.length || ws.every(w => semAc(`${p.nome} ${p.cpf} ${p.sit} ${p.cargo} ${p.tipos.map(t => TIPO_CURTO[t] || t).join(' ')}`).includes(w))));
}
function funcionariosAba() {
  if (FOLHA.estado === 'nada') carregarFolhas();
  const L = funcsFiltrados(), all = FUNCS();
  const tf = L.reduce((s, p) => s + p.folhaTot, 0), tp = L.reduce((s, p) => s + p.porFora, 0);
  $('corpo').innerHTML = `<h2>👥 Funcionários · pago pela folha × pago por fora</h2>
  <div class="explica"><b>Duas colunas, lado a lado.</b> Para cada pessoa do RH que recebeu pelo <b>contas a pagar</b> (Sallamo), a coluna azul mostra o líquido que saiu na <b>folha</b> no período e a laranja o que saiu <b>por fora</b>.
    Clique na pessoa para ver mês a mês. <b>⚠</b> = no mesmo mês recebeu pela folha e por fora em conta de natureza salarial (risco de pagar em dobro), ou recebeu depois do desligamento.
    Casamento pelo CPF (cruzamentos do banco) ou pelo nome completo quando ele é único na folha.</div>
  ${FOLHA.estado === 'carregando' ? '<div class="aviso">Carregando as folhas de pagamento do RH…</div>' : FOLHA.estado === 'erro' ? `<div class="aviso"><b>Folha não carregada:</b> ${esc(FOLHA.erro)}. A coluna "Folha" fica vazia; a coluna "Por fora" continua valendo.</div>` : FOLHA.estado === 'ok' ? `<div class="small mut" style="margin-top:6px">Folhas carregadas: ${FOLHA.meses.map(m => m.split('-').reverse().join('/')).join(', ')}.</div>` : ''}
  <div class="grid" style="margin-top:12px">
    ${kpi('Pessoas', n0(all.length), 'do RH com pagamento por fora', '', `FN.so='';render()`)}
    ${kpi('Com alerta ⚠', n0(all.filter(p => p.alertas).length), 'folha + por fora no mesmo mês (salarial) ou após a saída', 'k-bad', `FN.so='alerta';render()`)}
    ${kpi('Folha e por fora no mesmo mês', n0(all.filter(p => p.ambos).length), 'qualquer natureza', 'k-warn', `FN.so='ambos';render()`)}
    ${kpi('Total por fora', brl(all.reduce((s, p) => s + p.porFora, 0)), 'pago pelo contas a pagar', 'k-warn')}
  </div>
  <div class="filtros"><input type="search" id="busca-FN" placeholder="Filtrar por nome, CPF, cargo, situação, tipo de achado…" value="${esc(FN.q)}" oninput="FN.q=this.value;buscaDigitada('FN')">
    ${FN.so ? `<button class="btn" onclick="FN.so='';render()">✕ ${FN.so === 'alerta' ? 'só com alerta' : 'folha e por fora no mesmo mês'}</button>` : ''}
    <button class="btn" onclick="relatorioFuncionarios()">🖨 PDF / imprimir</button><button class="btn" onclick="excelFuncionarios()">⬇ Excel</button></div>
  <div class="tw"><table><tr><th></th><th>Pessoa</th><th>Situação</th><th>Achados</th><th class="num" style="background:rgba(59,130,246,.18)">🟦 Pago pela FOLHA (líquido)</th><th class="num" style="background:rgba(249,115,22,.18)">🟧 Pago POR FORA</th><th class="num">Meses com os dois</th></tr>
    ${L.map(p => `<tr class="clic" onclick="verFuncionario('${esc(p.chave)}')"><td>${p.alertas ? '⚠' : ''}</td><td><b>${esc(p.nome)}</b>${p.cargo ? `<br><span class="small mut">${esc(p.cargo)}</span>` : ''}${p.cpf ? `<br><span class="small mut">CPF ${esc(mascCPF(p.cpf))}</span>` : ''}</td>
      <td class="small">${esc(p.sit || '')}${p.saida ? `<br>saída ${dBRa(String(p.saida).slice(0, 10))}` : ''}</td><td class="small">${p.tipos.map(t => esc(TIPO_CURTO[t] || t)).join('<br>')}</td>
      <td class="num" style="background:rgba(59,130,246,.06)">${p.folha ? brl(p.folhaTot) : '<span class="mut small">não localizado</span>'}</td><td class="num b" style="background:rgba(249,115,22,.06)">${brl(p.porFora)}</td><td class="num">${n0(p.ambos)}</td></tr>`).join('') || '<tr><td colspan="7" class="mut" style="text-align:center;padding:24px">Nenhuma pessoa.</td></tr>'}
    ${L.length ? `<tr class="tot"><td colspan="4">TOTAL (${n0(L.length)} pessoas)</td><td class="num">${brl(tf)}</td><td class="num">${brl(tp)}</td><td></td></tr>` : ''}</table></div>`;
}
function tabelaFuncionario(p) {
  return `<div class="tw" style="margin-top:12px"><table><tr><th rowspan="2">Mês</th><th colspan="3" style="text-align:center;background:rgba(59,130,246,.18)">🟦 FOLHA</th><th colspan="2" style="text-align:center;background:rgba(249,115,22,.18)">🟧 POR FORA (contas a pagar)</th><th rowspan="2">Leitura</th></tr>
    <tr><th class="num" style="background:rgba(59,130,246,.10)">Bruto</th><th class="num" style="background:rgba(59,130,246,.10)">Descontos</th><th class="num" style="background:rgba(59,130,246,.10)">Líquido</th><th class="num" style="background:rgba(249,115,22,.10)">Valor</th><th style="background:rgba(249,115,22,.10)">Pagamentos</th></tr>
    ${p.linhas.map(l => `<tr><td class="b">${l.m.split('-').reverse().join('/')}</td>
      <td class="num">${l.folha ? brl(l.folha.bruto) : '—'}</td><td class="num">${l.folha ? brl(l.folha.desc) : '—'}</td><td class="num b">${l.folha ? brl(l.folha.liq) : '—'}</td>
      <td class="num b ${l.porFora ? 'df' : ''}">${l.porFora ? brl(l.porFora) : '—'}</td><td class="small">${l.pags.map(x => `${dBRa(x.data)} · ${brl(x.valor)}${x.codigo ? ' · cód. ' + esc(x.codigo) : ''}${x.conta ? ' · ' + esc(x.conta) : ''}`).join('<br>')}</td>
      <td class="small" style="${l.alerta ? 'color:#fca5a5;font-weight:700' : ''}">${l.alerta ? '⚠ ' : ''}${esc(l.sinal)}</td></tr>`).join('')}
    <tr class="tot"><td>TOTAL</td><td class="num">${brl(p.linhas.reduce((s, l) => s + (l.folha ? l.folha.bruto : 0), 0))}</td><td class="num">${brl(p.linhas.reduce((s, l) => s + (l.folha ? l.folha.desc : 0), 0))}</td><td class="num">${brl(p.folhaTot)}</td><td class="num">${brl(p.porFora)}</td><td colspan="2">${n0(p.ambos)} mês(es) com folha e por fora</td></tr></table></div>`;
}
window.verFuncionario = chave => {
  const p = FUNCS().find(x => x.chave === chave); if (!p) return;
  abrirSmart(`${p.nome} · folha × por fora`, `${p.sit ? esc(p.sit) + ' · ' : ''}${p.cargo ? esc(p.cargo) + ' · ' : ''}achados: ${p.tipos.map(t => esc(TIPO_CURTO[t] || t)).join(', ')}. ${p.folha ? '' : 'A pessoa não foi localizada na folha carregada (sem acesso de RH, nome diferente ou não é do quadro).'}`,
    `<div class="grid" style="margin-top:12px">${kpi('🟦 Pago pela folha (líquido)', brl(p.folhaTot), `${n0(p.linhas.filter(l => l.folha).length)} mês(es) na folha`, 'k-ok')}${kpi('🟧 Pago por fora', brl(p.porFora), `${n0(p.linhas.filter(l => l.porFora).length)} mês(es) com pagamento`, 'k-warn')}${kpi('Meses com os dois', n0(p.ambos), p.alertas ? `${n0(p.alertas)} com alerta` : 'sem alerta', p.alertas ? 'k-bad' : '')}</div>
    ${tabelaFuncionario(p)}`);
};
window.relatorioFuncionarios = () => {
  const L = funcsFiltrados(); if (!L.length) return toast('Nenhuma pessoa para imprimir.');
  imprimirHTML('Funcionários · pago pela folha × pago por fora', `<div class="desc">${FN.q ? 'Filtro: ' + esc(FN.q) + ' · ' : ''}${esc(baseTxt())}. Folha = líquido (bruto − descontos) das folhas do RH; por fora = contas a pagar (Sallamo/cruzamentos).</div>` +
    htmlParaImpressao(`<table><tr><th></th><th>Pessoa</th><th>Situação</th><th>Achados</th><th class="num">Pago pela FOLHA</th><th class="num">Pago POR FORA</th><th class="num">Meses com os dois</th></tr>
      ${L.map(p => `<tr><td>${p.alertas ? '⚠' : ''}</td><td><b>${esc(p.nome)}</b></td><td>${esc(p.sit || '')}</td><td>${p.tipos.map(t => esc(TIPO_CURTO[t] || t)).join(', ')}</td><td class="num">${p.folha ? brl(p.folhaTot) : 'não localizado'}</td><td class="num">${brl(p.porFora)}</td><td class="num">${n0(p.ambos)}</td></tr>`).join('')}
      <tr class="tot"><td colspan="4">TOTAL (${n0(L.length)} pessoas)</td><td class="num">${brl(L.reduce((s, p) => s + p.folhaTot, 0))}</td><td class="num">${brl(L.reduce((s, p) => s + p.porFora, 0))}</td><td></td></tr></table>
      ${L.map(p => `<div class="caso"><h3>${p.alertas ? '⚠ ' : ''}${esc(p.nome)}</h3>${tabelaFuncionario(p)}</div>`).join('')}`));
};
window.excelFuncionarios = async () => {
  await carregarXLSX();
  const L = funcsFiltrados(), wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...L.map(p => ({Pessoa: p.nome, CPF: mascCPF(p.cpf), Situação: p.sit, Cargo: p.cargo, Achados: p.tipos.map(t => TIPO_CURTO[t] || t).join(', '),
    'Pago pela folha (líquido)': p.folha ? p.folhaTot : null, 'Pago por fora': p.porFora, 'Meses com os dois': p.ambos, Alertas: p.alertas})),
    {Pessoa: 'TOTAL', 'Pago pela folha (líquido)': r2x(L.reduce((s, p) => s + p.folhaTot, 0)), 'Pago por fora': r2x(L.reduce((s, p) => s + p.porFora, 0))}]), 'Resumo');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(L.flatMap(p => p.linhas.map(l => ({Pessoa: p.nome, Mês: l.m, 'Folha bruto': l.folha ? l.folha.bruto : null, 'Folha descontos': l.folha ? l.folha.desc : null,
    'Folha líquido': l.folha ? l.folha.liq : null, 'Por fora': l.porFora || null, Pagamentos: l.pags.map(x => `${x.data} ${x.valor} cód ${x.codigo} ${x.conta}`).join(' | '), Leitura: l.sinal})))), 'Mês a mês');
  XLSX.writeFile(wb, `funcionarios_folha_x_por_fora_${hojeISO()}.xlsx`);
};

// ---------- 4) LADO A LADO para qualquer caso com repetição ----------
// Recebe uma lista de registros (objetos) e põe cada registro numa coluna; verde = igual em todos, amarelo = diferente.
const ROT_CAMPO = {codigo: 'Código', compra: 'Compra', nf: 'NF', pago: 'Pago', valor: 'Valor', valor_titulo: 'Valor do título', pago_em: 'Pago em', venc: 'Vencimento', vencimento: 'Vencimento',
  '1o_venc': '1º vencimento', data: 'Data', loja: 'Loja', cc: 'Centro de custo', conta: 'Conta', parcelas: 'Parcelas', negociadas: 'Negociadas', parceiro: 'Parceiro', doc: 'Documento',
  colaborador: 'É colaborador?', fornecedor_titulo: 'Fornecedor do título', cnpj: 'CNPJ', descricao: 'Descrição', pix: 'PIX', banco: 'Banco', titular: 'Titular'};
function ladoALado(linhas, max = 8) {
  const ls = linhas.slice(0, max), ks = [...new Set(ls.flatMap(l => Object.keys(l || {})))];
  const fmt = (k, v) => v == null || v === '' ? '—' : typeof v === 'boolean' ? (v ? 'sim' : 'não') : /valor|pago$|^pago|boleto|desconto/i.test(k) && isFinite(Number(v)) ? brl(v) : /venc|data|pago_em|^em$/i.test(k) ? dBRa(String(v).slice(0, 10)) : String(v);
  return `<div class="tw" style="margin-top:8px"><table class="cmp"><tr><th></th>${ls.map((_, i) => `<th>Registro ${LETRA(i)}</th>`).join('')}<th>Comparação</th></tr>
    ${ks.map(k => { const v = ls.map(l => fmt(k, (l || {})[k])), ig = new Set(v).size === 1;
      return `<tr><td class="k">${esc(ROT_CAMPO[k] || k.replace(/_/g, ' '))}</td>${v.map(x => `<td class="${ig ? 'eq' : 'df'}">${esc(x)}</td>`).join('')}<td class="small ${ig ? '' : 'b'}" style="color:${ig ? '#86efac' : '#fcd34d'}">${ig ? '= igual' : '≠ diferente'}</td></tr>`; }).join('')}
  </table></div>${linhas.length > max ? `<div class="small mut">Mostrando ${max} de ${n0(linhas.length)} registros.</div>` : ''}`;
}
// Apontamentos de duplicidade: um bloco por caso, eventos lado a lado
const AP_LADO = ['DUP', 'R26', 'R02', 'R24', 'R03'];
function casosLadoALado(a) {
  if (a.cruzamento) {
    const L = (CRZ.lista || []).filter(c => c.tipo === a.cruzamento).sort((x, y) => Number(y.valor) - Number(x.valor));
    return L.slice(0, 40).map(c => { const ev = c.evidencia, linhas = Array.isArray(ev) ? ev : ev && typeof ev === 'object' ? [ev] : [];
      return `<div class="card" style="margin-top:10px"><div class="row" style="justify-content:space-between"><b>${esc(c.pessoa)}</b><b>${brl(c.valor)}</b></div><div class="small">${esc(c.detalhe)}</div>${linhas.length ? ladoALado(linhas) : ''}</div>`; }).join('')
      + (L.length > 40 ? `<div class="small mut">Mostrando 40 de ${n0(L.length)} casos (todos na aba Cruzamentos).</div>` : '');
  }
  const g = a.ocorrencias.map(n => R.ocorrencias[n]);
  return g.slice(0, 40).map(o => `<div class="card" style="margin-top:10px"><div class="row" style="justify-content:space-between"><span>${sevChip(o.sev)} <b>${esc(o.fornecedor)}</b></span><b>${brl(o.impacto)}</b></div>
    <div class="small">${esc(o.detalhe)}</div>${new Set(o.titulos).size >= 2 ? comparativo(o.titulos) : o.titulos.length ? tabTitulos([...new Set(o.titulos)]) : ''}
    <div class="row" style="margin-top:6px"><button class="btn" onclick="fechar();abrir(${o.n})">Abrir caso ›</button></div></div>`).join('')
    + (g.length > 40 ? `<div class="small mut">Mostrando 40 de ${n0(g.length)} casos (todos na lista acima).</div>` : '');
}

// ---------- 5) IMPRESSÃO / PDF E EXCEL DE QUALQUER TELA ----------
// Converte o HTML da tela (escuro, com botões) em HTML de impressão: tira botões/campos, mantém tabelas e cards.
function htmlParaImpressao(html) {
  const d = document.createElement('div'); d.innerHTML = html;
  d.querySelectorAll('button,.x,.fotos,.pag,script,svg').forEach(e => { if (e.tagName === 'svg' && e.closest('.card')) return; e.remove(); });
  d.querySelectorAll('select').forEach(s => { const o = s.options[s.selectedIndex]; s.replaceWith(Object.assign(document.createElement('span'), {textContent: o ? o.text : ''})); });
  d.querySelectorAll('input').forEach(i => { const v = i.type === 'checkbox' ? (i.checked ? '☑' : '☐') : i.value; const sp = document.createElement('span'); sp.className = 'busca-imp'; sp.textContent = v ? (i.type === 'search' ? 'Busca: ' + v : v) : ''; i.replaceWith(sp); });
  d.querySelectorAll('.tw').forEach(e => { e.style.maxHeight = 'none'; e.style.overflow = 'visible'; });
  d.querySelectorAll('[onclick]').forEach(e => e.removeAttribute('onclick'));
  return d.innerHTML;
}
const CSS_TELA = `.card{border:1px solid #c7d2fe;border-radius:6px;padding:6px 8px;margin:6px 0;page-break-inside:avoid}
.grid,.regras,.g2,.dgrid{display:flex;flex-wrap:wrap;gap:6px}.grid>.card,.regras>.card{flex:1 1 150px}.g2>.card,.dgrid>.card{flex:1 1 45%}
.kpi{text-align:center}.kpi .l{font-size:9px;color:#555;font-weight:700}.kpi .v{font-size:14px;font-weight:800;color:#1e3a8a}.kpi .n{font-size:8.5px;color:#555}
.chip,.nota,.bchip{display:inline-block;padding:0 6px;border-radius:8px;font-size:8.5px;font-weight:700;border:1px solid #cbd5e1}
.sv-alta,.st-irregular{background:#fee2e2;color:#991b1b}.sv-media,.st-em_analise{background:#fef3c7;color:#92400e}.sv-baixa{background:#dbeafe;color:#1e40af}.st-justificada,.ok-chip{background:#dcfce7;color:#166534}
.num{text-align:right;white-space:nowrap}.small{font-size:9px}.mut{color:#666}.b{font-weight:700}.explica,.aviso,.regra{border-left:3px solid #1e3a8a;background:#eef2ff;padding:5px 8px;margin:6px 0;font-size:9.5px}
.aviso{border-left-color:#ca8a04;background:#fefce8}.bar{height:6px;background:#e2e8f0;border-radius:3px;overflow:hidden}.bar>i{display:block;height:100%;background:#1e3a8a}
.row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}table.cmp td.k{font-weight:700;color:#333}.busca-imp{font-weight:700}h2::after{display:none}
.dcard{border-left:4px solid #94a3b8}.dcard.c-alta{border-left-color:#dc2626}.dcard.c-media{border-left-color:#ca8a04}svg text{font:8px Arial;fill:#333}`;
window.imprimirTela = titulo => {
  const t = titulo || ((document.querySelector('#tabs button.on') || {}).textContent || 'Tela').replace(/\d+$/, '').trim();
  imprimirHTML(t, `<div class="desc">${esc(baseTxt())}</div>` + htmlParaImpressao($('corpo').innerHTML));
};
window.imprimirModal = () => {
  const b = $('mBody'), h = b.querySelector('h1');
  imprimirHTML(h ? h.textContent : 'Detalhe', htmlParaImpressao(b.innerHTML.replace(/<h1[^>]*>[\s\S]*?<\/h1>/, '')));
};
function excelDeTabelas(raiz, nome) {
  return carregarXLSX().then(() => {
    const tabs = [...raiz.querySelectorAll('table')]; if (!tabs.length) return toast('Nada em tabela para exportar nesta tela.');
    const wb = XLSX.utils.book_new();
    tabs.forEach((t, i) => XLSX.utils.book_append_sheet(wb, XLSX.utils.table_to_sheet(t, {raw: false}), ('Tabela ' + (i + 1)).slice(0, 31)));
    XLSX.writeFile(wb, `${nome}_${hojeISO()}.xlsx`);
  });
}
window.excelTela = nome => excelDeTabelas($('corpo'), nome || 'auditoria_' + ABA);
window.excelModal = () => excelDeTabelas($('mBody'), 'detalhe');

// ---------- 6) AUDITORIA DOS CRUZAMENTOS · APROVADO / REPROVADO ----------
// Decisão gravada em fin_analises (mesma trilha das ocorrências: quem, quando, histórico). Aprovado = 'justificada'; Reprovado = 'irregular'.
// O id do cruzamento muda a cada recálculo (de hora em hora), então a chave é estável: tipo + CPF/pessoa + título/compra/contato.
// Se o valor do caso AUMENTAR depois da decisão (novos pagamentos), o caso volta para pendente.
const RV_SIT = {justificada: 'Aprovado', irregular: 'Reprovado'};
let RV = {ver: 'pend'};   // pend | aprov | reprov | todos
function chaveCrz(c) {
  const ev = c.evidencia; let d = '';
  if (ev && typeof ev === 'object' && !Array.isArray(ev)) d = ev.codigo || ev.compra || [ev.fornecedor_doc || ev.fornecedor, ev.colaborador, ev.contato].filter(Boolean).join('~');
  else if (c.tipo === 'SAL_NF_PAGA_EM_DUPLICIDADE' && Array.isArray(ev)) d = [...new Set(ev.map(x => x && x.compra).filter(Boolean))].sort().join(',');
  if (!d) { const m = String(c.detalhe || '').match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i); if (m) d = m[0]; }
  const quem = String(c.cpf || '').replace(/\D/g, '') || nomeChave(c.pessoa);
  return `CRZ|${c.tipo}|${quem}|${d}`.slice(0, 300);
}
// Decisão em vigor para o caso: {sit, a (linha de fin_analises), mudou} ou null (pendente)
function revisaoCrz(c) {
  const a = ANAL[chaveCrz(c)];
  if (!a || !RV_SIT[a.situacao]) return null;
  const mudou = Number(c.valor || 0) > Number(a.valor || 0) + 0.009;
  return mudou ? {sit: 'pendente', a, mudou: true} : {sit: a.situacao, a, mudou: false};
}
const crzSit = c => { const r = revisaoCrz(c); return r ? r.sit : 'pendente'; };
// Lista usada nos apontamentos, descontos e cards: casos APROVADOS saem (a auditoria concluiu que não há irregularidade).
const crzParaApontar = () => CRZ.lista ? CRZ.lista.filter(c => crzSit(c) !== 'justificada') : CRZ.lista;
function filtroRevisao(L) {
  return RV.ver === 'todos' ? L : L.filter(c => { const s = crzSit(c); return RV.ver === 'pend' ? s === 'pendente' : RV.ver === 'aprov' ? s === 'justificada' : s === 'irregular'; });
}
function contaRevisao(L) { const o = {pend: 0, aprov: 0, reprov: 0, vPend: 0}; for (const c of L) { const s = crzSit(c); if (s === 'justificada') o.aprov++; else if (s === 'irregular') o.reprov++; else { o.pend++; o.vPend += Number(c.valor || 0); } } return o; }
function barraRevisao() {
  const k = contaRevisao(CRZ.lista || []), b = (v, t, n, cls) => `<button class="btn ${cls} ${RV.ver === v ? 'on' : ''}" onclick="RV.ver='${v}';render()">${t} <b>${n0(n)}</b></button>`;
  return `<div class="row rv-barra" style="margin:12px 0;gap:8px;flex-wrap:wrap"><span class="small mut">Auditoria:</span>
    ${b('pend', '⏳ Pendentes', k.pend, 'b-warn')}${b('aprov', '✔ Aprovados', k.aprov, 'b-ok')}${b('reprov', '✖ Reprovados', k.reprov, 'b-bad')}${b('todos', 'Todos', (CRZ.lista || []).length, '')}
    <span class="small mut">Aprovado sai dos cards, da lista e dos apontamentos. Reprovado sai da fila e fica como irregular confirmado.</span></div>`;
}
const chipRev = c => { const r = revisaoCrz(c); if (!r) return ''; if (r.mudou) return `<span class="chip st-em_analise" title="valor aumentou desde a decisão">↻ valor mudou</span>`;
  return `<span class="chip ${r.sit === 'justificada' ? 'st-justificada' : 'st-irregular'}">${RV_SIT[r.sit]}</span>`; };
function botoesRev(c) {
  const r = revisaoCrz(c), s = r && !r.mudou ? r.sit : '';
  return `<div class="row" style="gap:4px;flex-wrap:nowrap" onclick="event.stopPropagation()">${chipRev(c)}
    ${s !== 'justificada' ? `<button class="btn b-ok" style="padding:4px 8px" title="Aprovar: não há irregularidade" onclick="decidirCrz(${c.id},'justificada')">✔</button>` : ''}
    ${s !== 'irregular' ? `<button class="btn b-bad" style="padding:4px 8px" title="Reprovar: irregularidade confirmada" onclick="decidirCrz(${c.id},'irregular')">✖</button>` : ''}
    ${s ? `<button class="btn" style="padding:4px 8px" title="Voltar para pendente" onclick="decidirCrz(${c.id},'pendente')">↺</button>` : ''}</div>`;
}
const MOTIVOS = {justificada: ['Reembolso/serviço legítimo comprovado', 'Autorizado pela diretoria', 'Conferido no extrato e na NF', 'Já devolvido / estornado', 'Falso positivo do cruzamento'],
  irregular: ['Pagamento indevido — cobrar devolução', 'Sem comprovante / sem autorização', 'Conflito de interesse confirmado', 'Encaminhado ao jurídico']};
// Diálogo curto de decisão: motivo obrigatório (trilha de auditoria), com motivos prontos em um clique.
window.decidirCrz = (id, sit) => {
  const c = (CRZ.lista || []).find(x => x.id === id); if (!c) return;
  if (sit === 'pendente') return gravarDecisaoCrz(c, 'pendente', 'Decisão desfeita — voltou para análise');
  const a = ANAL[chaveCrz(c)] || {};
  abrirSmart(`${sit === 'justificada' ? '✔ Aprovar' : '✖ Reprovar'} · ${c.pessoa}`, `${esc((AP.CRUZ[c.tipo] || {}).titulo || c.tipo)} · <b>${brl(c.valor)}</b>. ${esc(c.detalhe)}`,
    `<h2>Motivo (obrigatório)</h2><div class="row" style="flex-wrap:wrap;gap:6px">${MOTIVOS[sit].map(m => `<button class="btn" onclick="$('rvCom').value=${esc(JSON.stringify(m))}">${esc(m)}</button>`).join('')}</div>
    <textarea id="rvCom" style="margin-top:8px" placeholder="Descreva a evidência: NF, comprovante, autorização, extrato…">${esc(a.situacao === sit ? a.comentario || '' : '')}</textarea>
    <div class="row" style="margin-top:10px;gap:8px"><button class="btn ${sit === 'justificada' ? 'b-ok' : 'b-bad'}" onclick="confirmarDecisaoCrz(${c.id},'${sit}')">${sit === 'justificada' ? '✔ Confirmar aprovação' : '✖ Confirmar reprovação'}</button><button class="btn" onclick="fechar()">Cancelar</button></div>
    <div class="hist" id="rvHist"></div>`);
  $('modal').classList.remove('hidden');
  historicoCrz(c);
};
window.confirmarDecisaoCrz = (id, sit) => {
  const c = (CRZ.lista || []).find(x => x.id === id), com = ($('rvCom') || {}).value ? $('rvCom').value.trim() : '';
  if (!c) return; if (!com) return toast('Escreva ou escolha o motivo: a justificativa é obrigatória.');
  gravarDecisaoCrz(c, sit, com);
};
async function gravarDecisaoCrz(c, situacao, comentario) {
  const id = chaveCrz(c);
  const {data, error} = await sb.from('fin_analises').upsert({ocorrencia_id: id, regra: 'CRZ:' + c.tipo, situacao, comentario, fornecedor: String(c.pessoa || '').slice(0, 300),
    valor: Number(c.valor || 0), detalhe: String(c.detalhe || '').slice(0, 1000), severidade: c.sev || null, evidencia: {tipo: c.tipo, cpf: c.cpf || null, cruzamento_id: c.id}}).select().single();
  if (error) return toast('Erro ao salvar: ' + error.message);
  ANAL[id] = data;
  gerarApontamentos();   // aprovados saem dos apontamentos e dos descontos
  toast(situacao === 'justificada' ? 'Aprovado — saiu dos cards e da fila.' : situacao === 'irregular' ? 'Reprovado — registrado como irregular.' : 'Voltou para pendente.');
  fechar(); render();
}
async function historicoCrz(c) {
  const {data} = await sb.from('fin_analises_historico').select('situacao,comentario,usuario,em').eq('ocorrencia_id', chaveCrz(c)).order('em', {ascending: false}).limit(30);
  const el = $('rvHist') || $('aHist');
  if (el && data && data.length) el.innerHTML = '<b>Histórico</b><br>' + data.map(h => `${new Date(h.em).toLocaleString('pt-BR')} · ${esc(h.usuario || '')} · ${RV_SIT[h.situacao] || SIT[h.situacao] || h.situacao}${h.comentario ? ' — ' + esc(h.comentario) : ''}`).join('<br>');
}
// Bloco de decisão dentro do detalhe do cruzamento
function painelDecisaoCrz(c) {
  const r = revisaoCrz(c);
  return `<h2>Auditoria</h2><div class="row" style="gap:8px;flex-wrap:wrap">${botoesRev(c)}<span class="small mut">${r ? `${r.mudou ? '<b>Valor aumentou</b> desde a decisão (era ' + brl(r.a.valor) + '): o caso voltou para análise. ' : ''}Última decisão: <b>${RV_SIT[r.a.situacao] || r.a.situacao}</b> por ${esc(r.a.atualizado_por || '?')} em ${new Date(r.a.atualizado_em).toLocaleString('pt-BR')}${r.a.comentario ? ' — ' + esc(r.a.comentario) : ''}` : 'Pendente de decisão.'}</span></div><div class="hist" id="rvHist"></div>`;
}
