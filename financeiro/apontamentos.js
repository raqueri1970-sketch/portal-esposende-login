// Apontamentos de auditoria — transforma as ocorrências do motor (auditoria.js) em achados no padrão de auditoria:
// CONDIÇÃO (o que encontramos) · CRITÉRIO (o que deveria ser) · RISCO/EFEITO · RECOMENDAÇÃO · RESPONSÁVEL · PRAZO,
// com o grau de CERTEZA de cada achado, para nunca acusar com uma prova só:
//   comprovado = o fato está no próprio dado (pago a maior, título pago que sumiu, vencido, cadastro incompleto)
//   indicio    = padrão suspeito que precisa de uma 2ª prova (extrato, NF, comprovante) antes de virar irregularidade
//   controle   = ponto de controle para amostragem; não é erro por si só
// Também gera o PARECER (Satisfatório / Com ressalvas / Insatisfatório), as LIMITAÇÕES de escopo e a QUALIDADE da base.
(function (raiz) {
  'use strict';

  const PESO_SEV = {alta: 3, media: 2, baixa: 1};
  const PESO_CERT = {comprovado: 3, indicio: 2, controle: 1};
  const CERTEZA = {
    comprovado: 'Comprovado no dado',
    indicio: 'Indício — exige 2ª prova',
    controle: 'Ponto de controle',
  };
  const PRAZO = {alta: '5 dias úteis', media: '30 dias', baixa: 'próximo fechamento'};
  const aberta = o => !o.sit || o.sit === 'pendente' || o.sit === 'em_analise';
  const r2 = v => Math.round((Number(v) || 0) * 100) / 100;


  // Cruzamentos com as outras bases do Portal (RH, cadastro, desligados, crediário) — calculados no banco
  // (fin_atualizar_cruzamentos, de hora em hora) e entregues aqui em opt.cruzamentos.
  const CRUZ = {
    PAGO_APOS_DESLIGAMENTO: {titulo: 'Pagamentos a ex-funcionários depois do desligamento', sev: 'alta', certeza: 'comprovado', base: 'RH (desligados) × Contas a pagar',
      criterio: 'Depois da rescisão, o ex-funcionário só recebe verbas rescisórias. Qualquer outro pagamento precisa de contrato, NF/RPA e aprovação.',
      risco: 'Pagamento sem causa (funcionário fantasma, desvio por favorecido conhecido).',
      recomendacao: 'Conferir no extrato quem recebeu e qual serviço foi prestado; sem documento, cobrar a devolução e apurar quem aprovou.',
      responsavel: 'Controladoria + DP'},
    REMOVIDO_FUNCIONARIO: {titulo: 'Títulos em nome de funcionário excluídos do Sallamo', sev: 'alta', certeza: 'comprovado', base: 'Cadastro × títulos removidos',
      criterio: 'Título lançado não se exclui sem motivo e aprovação — muito menos em nome de funcionário.',
      risco: 'Pagamento a pessoa ligada à empresa sem trilha de auditoria.',
      recomendacao: 'Pedir o log de exclusão ao Sallamos e conferir no extrato.', responsavel: 'Financeiro + Controladoria'},
    CRED_RESCISAO_NAO_DESCONTADA: {titulo: 'Saldo de crediário a conferir na rescisão', sev: 'alta', certeza: 'comprovado', base: 'Crediário × Desligados × Folha',
      criterio: 'No desligamento, todo o saldo do crediário (parcelas do mês da saída em diante) é descontado na rescisão. As baixas mensais seguintes são automáticas no vencimento e NÃO provam cobrança.',
      risco: 'Perda do valor das compras: o sistema baixa as parcelas sozinho nos meses seguintes e a dívida some sem ter sido paga.',
      recomendacao: 'Conferir o TRCT de cada caso. Se não descontou, cobrar o ex-funcionário (acordo/boleto) e incluir no checklist do DP "saldo do crediário" antes de fechar a rescisão. Respeitar o limite de compensação na rescisão (CLT art. 477 §5º: até uma remuneração); o excedente se cobra à parte.',
      responsavel: 'DP + Crediário'},
    FUNC_CONTA_RISCO: {titulo: 'Funcionários pagos como fornecedores em contas de risco', sev: 'media', certeza: 'indicio', base: 'Cadastro × Contas a pagar',
      criterio: 'Funcionário não presta serviço como fornecedor sem contrato, NF/RPA e aprovação de alçada superior (conflito de interesse).',
      risco: 'Conflito de interesse, pagamento por serviço não prestado, retirada sem comprovação.',
      recomendacao: 'Para cada caso, juntar NF/RPA, contrato e aprovação; verificar se é reembolso legítimo (então reclassificar para a conta de reembolso).',
      responsavel: 'Controladoria'},
    SALARIO_FORA_FOLHA: {titulo: 'Salário/benefício pago pelo contas a pagar, fora da folha', sev: 'media', certeza: 'indicio', base: 'Cadastro × Contas a pagar × Folha',
      criterio: 'Salário, adiantamento, 13º e vales saem pela folha, com encargos e recibo.',
      risco: 'Pagamento em dobro (folha + financeiro) ou remuneração sem encargos (passivo trabalhista e fiscal).',
      recomendacao: 'Cruzar cada pagamento com a folha do mês do funcionário; formalizar por que saiu pelo financeiro.',
      responsavel: 'DP + Financeiro'},
    CRED_DESC_POS_SAIDA: {titulo: 'Desconto de crediário em folha depois do desligamento', sev: 'media', certeza: 'comprovado', base: 'Crediário × Desligados × Folha',
      criterio: 'Desligado sem readmissão não tem mais folha.', risco: 'Cadastro errado (desligamento ou readmissão não registrados).',
      recomendacao: 'Conferir a situação real no DP e corrigir o cadastro.', responsavel: 'DP'},
    CRED_BAIXA_DUPLA: {titulo: 'Parcela do crediário baixada mais de uma vez', sev: 'media', certeza: 'indicio', base: 'Crediário',
      criterio: 'Cada parcela é baixada uma vez.', risco: 'Recebimento lançado em duplicidade escondendo parcela não paga.',
      recomendacao: 'Conferir se foi pagamento parcial; senão, estornar a baixa duplicada.', responsavel: 'Crediário', lado: true},
    // ---- Cruzamentos da API nova do Sallamos (SAL_*), calculados no banco. Até 16/12/2026 eram descartados em silêncio pela tela. ----
    SAL_DESCONTO_NAO_APROVEITADO: {titulo: 'Descontos de pontualidade não aproveitados', sev: 'alta', certeza: 'comprovado', base: 'Sallamos (API nova) · boletos × pagamentos',
      criterio: 'Quando o fornecedor concede desconto por pagamento até o vencimento (habitual nos boletos dele), o pagamento em dia deve sair com o desconto.',
      risco: 'Dinheiro perdido: pagou o valor cheio tendo direito ao desconto — custo direto no resultado.',
      recomendacao: 'Pedir ao fornecedor o crédito do desconto não aplicado nas próximas faturas; configurar a remessa ao banco para pagar pelo valor com desconto; conferir quem gera os boletos sem desconto.',
      responsavel: 'Financeiro / Tesouraria', desconto: true},
    SAL_NF_PAGA_EM_DUPLICIDADE: {titulo: 'Mesma NF em compras pagas · conferir documentos', sev: 'alta', certeza: 'comprovado', base: 'Sallamos (API nova) · nº da NF',
      criterio: 'Comparar emitente, série, chave de acesso, valor e parcelas das compras com a mesma NF.', risco: 'Pode haver títulos distintos ou lançamento em duplicidade.',
      recomendacao: 'Confrontar XML, parcelas, comprovantes e eventuais estornos antes de decidir.', responsavel: 'Financeiro', lado: true},
    SAL_NF_PAGA_A_MAIS: {titulo: 'NF paga a mais (pagamentos acima do total da nota)', sev: 'alta', certeza: 'indicio', base: 'Sallamos (API nova) · NF × parcelas × extrato',
      criterio: 'A soma dos pagamentos de uma NF não passa do total dela. Parcela renegociada substitui a original, não é parcela extra; juros e multa ficam fora da conta.',
      risco: 'Perda financeira direta: uma parcela a mais foi paga ao fornecedor.',
      recomendacao: 'Conferir os comprovantes de cada parcela e se já houve devolução; sem devolução, cobrar o fornecedor ou abater no próximo pagamento.', responsavel: 'Financeiro + Controladoria', lado: true},
    SAL_PARCELA_2_PAGAMENTOS: {titulo: 'Parcela com 2 pagamentos a conferir no banco', sev: 'media', certeza: 'indicio', base: 'Sallamos (API nova) × extrato',
      criterio: 'Cada parcela é paga uma única vez.', risco: 'Pagamento em dobro, se as duas saídas forem do mesmo fornecedor.',
      recomendacao: 'Conferir o comprovante de cada baixa. Gravidade alta = o extrato mostra 2 saídas.', responsavel: 'Tesouraria', lado: true},
    SAL_BAIXA_REPETIDA: {titulo: 'Baixa repetida no Sallamos (o banco só comporta 1 saída)', sev: 'media', certeza: 'controle', base: 'Sallamos (API nova) × extrato',
      criterio: 'Cada saída do banco gera uma única baixa. PIX devolvido pelo banco tem a baixa estornada antes de pagar de novo.',
      risco: 'Não é perda de dinheiro: o relatório de pagos fica inflado e pode esconder um pagamento em dobro de verdade.',
      recomendacao: 'Estornar a baixa do PIX não efetuado e conciliar a devolução com ela.', responsavel: 'Tesouraria', lado: true},
    SAL_TITULO_EXCLUIDO_PAGO: {titulo: 'Título pago excluído do Sallamos — saída confirmada no extrato', sev: 'alta', certeza: 'comprovado', base: 'Sallamos (API nova) × extrato bancário',
      criterio: 'Título pago não se exclui; o dinheiro saiu do banco e precisa continuar rastreável.', risco: 'Pagamento sem trilha: pode esconder desvio, troca de favorecido ou duplicidade.',
      recomendacao: 'Pedir o log de exclusão ao Sallamos e o comprovante do PIX/TED; conferir quem recebeu.', responsavel: 'Financeiro + suporte Sallamos', sobre: 'R29'},
    SAL_PIX_PARA_TERCEIRO: {titulo: 'PIX pago a terceiro (pessoa física) em nome de fornecedor', sev: 'alta', certeza: 'indicio', base: 'Sallamos (API nova) × extrato',
      criterio: 'Pagamento vai para a conta do próprio fornecedor (mesmo CNPJ); pagar a terceiro exige autorização formal do fornecedor.',
      risco: 'Desvio de pagamento: o fornecedor continua credor e a empresa paga duas vezes.', recomendacao: 'Pedir ao fornecedor a carta de autorização de pagamento a terceiro e a quitação; sem isso, bloquear novos PIX para esse favorecido.',
      responsavel: 'Controladoria + Tesouraria', lado: true},
    SAL_TITULO_PAGO_A_MAIOR: {titulo: 'Título pago acima do valor negociado', sev: 'alta', certeza: 'indicio', base: 'Sallamos (API nova)',
      criterio: 'O valor pago deve ser igual ao do título, salvo juros/multa documentados.', risco: 'Pagamento indevido ou juros evitáveis.',
      recomendacao: 'Separar juros/multa (com boleto que comprove) da diferença sem explicação (pedir devolução).', responsavel: 'Financeiro', sobre: 'R03', lado: true},
    SAL_PARCELAS_ALEM_NEGOCIADO: {titulo: 'Compra com mais parcelas lançadas do que o negociado', sev: 'media', certeza: 'indicio', base: 'Sallamos (API nova) · pedido × parcelas',
      criterio: 'A soma das parcelas lançadas não pode passar o valor da compra negociada.', risco: 'Pagar parcela a mais (duplicidade antes de acontecer).',
      recomendacao: 'Bloquear as parcelas excedentes antes do vencimento e corrigir o lançamento.', responsavel: 'Financeiro', lado: true},
    SAL_TROCA_CONTA_PAGAMENTO: {titulo: 'Dados bancários do título trocados antes do pagamento', sev: 'alta', certeza: 'indicio', base: 'Sallamos (API nova) · histórico do título',
      criterio: 'Troca de conta de pagamento exige confirmação com o fornecedor por canal independente.', risco: 'Golpe da troca de conta / desvio para conta de terceiro.',
      recomendacao: 'Confirmar por telefone com o fornecedor cada troca; exigir dupla aprovação para alterar dados bancários.', responsavel: 'Tesouraria', lado: true},
    SAL_FORNECEDOR_E_FUNCIONARIO: {titulo: 'CPF de funcionário cadastrado como fornecedor (recebe por fora da folha)', sev: 'alta', certeza: 'comprovado', base: 'Cadastro RH × Sallamos (CPF)',
      criterio: 'Funcionário recebe pela folha; pagamento pelo contas a pagar só como reembolso documentado.', risco: 'Remuneração por fora (sem encargos), conflito de interesse ou desvio.',
      recomendacao: 'Comparar mês a mês com a folha (aba Funcionários · Folha × Por fora) e exigir o documento de cada pagamento.', responsavel: 'DP + Controladoria', funcionario: true},
    SAL_CONTA_DE_FUNCIONARIO: {titulo: 'Fornecedor com conta/PIX no CPF de funcionário', sev: 'alta', certeza: 'indicio', base: 'Cadastro RH × dados bancários',
      criterio: 'Conta de fornecedor não pode ser de funcionário.', risco: 'Desvio de pagamento para funcionário.',
      recomendacao: 'Conferir a titularidade da conta e os pagamentos feitos; bloquear o cadastro até explicar.', responsavel: 'Controladoria', funcionario: true, lado: true},
    SAL_DADOS_IGUAIS_COLABORADOR: {titulo: 'Fornecedor com os mesmos dados de contato de funcionário', sev: 'alta', certeza: 'indicio', base: 'Cadastro RH × cadastro de fornecedores',
      criterio: 'Fornecedor independente não compartilha telefone/e-mail com funcionário.', risco: 'Empresa de fachada ligada a funcionário.',
      recomendacao: 'Verificar o quadro societário e a prestação do serviço.', responsavel: 'Controladoria', funcionario: true, lado: true},
    SAL_CONTA_COMPARTILHADA: {titulo: 'Mesma conta bancária em fornecedores diferentes', sev: 'media', certeza: 'indicio', base: 'Cadastro de fornecedores',
      criterio: 'Cada fornecedor recebe na própria conta.', risco: 'Pagamentos de fornecedores diferentes indo para o mesmo bolso.',
      recomendacao: 'Conferir a titularidade da conta e o vínculo entre os cadastros.', responsavel: 'Controladoria', lado: true},
    SAL_PAGO_APOS_DESLIGAMENTO: {titulo: 'Pagamentos a ex-funcionários depois do desligamento (Sallamos)', sev: 'alta', certeza: 'comprovado', base: 'RH × Sallamos (CPF)',
      criterio: 'Depois da rescisão, só verbas rescisórias.', risco: 'Pagamento sem causa.', recomendacao: 'Conferir no extrato e exigir o documento.', responsavel: 'Controladoria + DP',
      duplica: 'PAGO_APOS_DESLIGAMENTO', funcionario: true},
  };
  // Tipos que envolvem funcionário (entram na aba Funcionários · Folha × Por fora)
  const TIPOS_FUNC = ['SALARIO_FORA_FOLHA', 'FUNC_CONTA_RISCO', 'PAGO_APOS_DESLIGAMENTO', 'REMOVIDO_FUNCIONARIO', 'CRED_RESCISAO_NAO_DESCONTADA', 'CRED_DESC_POS_SAIDA',
    ...Object.keys(CRUZ).filter(k => CRUZ[k].funcionario)];
  // Códigos de título citados na evidência de um cruzamento (para não contar duas vezes o que o motor já aponta)
  function codigosDe(c) {
    const ev = c && c.evidencia, out = new Set();
    const pega = x => { if (x && typeof x === 'object') for (const k of ['codigo', 'compra']) if (x[k] != null && x[k] !== '') out.add(String(x[k])); };
    if (Array.isArray(ev)) ev.forEach(pega); else if (ev && typeof ev === 'object') { pega(ev); if (Array.isArray(ev.parcelas)) ev.parcelas.forEach(pega); }
    return out;
  }
  // Cruzamentos repetidos entre a base antiga e a nova (mesmo CPF no mesmo tipo-irmão) saem da lista.
  function semRepetidos(lista) {
    const L = lista || [], por = {};
    for (const c of L) (por[c.tipo] = por[c.tipo] || new Set()).add(String(c.cpf || c.pessoa));
    return L.filter(c => { const g = CRUZ[c.tipo]; return !(g && g.duplica && por[g.duplica] && por[g.duplica].has(String(c.cpf || c.pessoa))); });
  }

  // Grupos de achados a partir das regras do motor. A ordem aqui não importa: o resultado é ordenado por gravidade, certeza e valor.
  const GRUPOS = [
    {k: 'R29P', titulo: 'Títulos pagos ausentes na consulta atual', sev: 'alta', certeza: 'indicio',
      filtro: o => o.regra === 'R29' && Number((o.removido || {}).valor_pago) > 0,
      criterio: 'Título pago é registro definitivo: não se exclui. Erro se corrige por estorno documentado, mantendo a trilha de auditoria (quem, quando, por quê).',
      risco: 'O pagamento sai da trilha de auditoria. Pode esconder pagamento em duplicidade, desvio ou troca do favorecido — e some dos relatórios gerenciais.',
      recomendacao: 'Pedir ao Sallamos o log de exclusão de cada código (usuário, data, motivo); conferir no extrato para quem o dinheiro foi; bloquear exclusão de título pago por perfil de usuário.',
      responsavel: 'Financeiro + suporte Sallamos'},
    {k: 'R29T', titulo: 'Títulos excluídos ou trocados de fornecedor no Sallamo', sev: 'media', certeza: 'comprovado',
      filtro: o => o.regra === 'R29' && !(Number((o.removido || {}).valor_pago) > 0),
      criterio: 'Exclusão de título lançado precisa de motivo e aprovação; troca de fornecedor com o mesmo valor deve ser justificada por documento.',
      risco: 'Dívida apagada sem rastro ou valor redirecionado para outro favorecido (o mesmo valor reaparece em outro fornecedor).',
      recomendacao: 'Conferir o motivo de cada exclusão com quem lançou; quando o valor reapareceu em outro fornecedor, exigir a NF do novo favorecido.',
      responsavel: 'Financeiro'},
    {k: 'R26', titulo: 'Pagamentos em linhas distintas do extrato a conferir', sev: 'alta', certeza: 'comprovado', regras: ['R26'],
      criterio: 'Cada parcela é paga uma única vez.',
      risco: 'Perda financeira direta igual ao valor pago a mais.',
      recomendacao: 'Cobrar a devolução do fornecedor ou abater no próximo pagamento; apurar a falha (baixa manual, boleto pago duas vezes).',
      responsavel: 'Financeiro'},
    {k: 'DUP', titulo: 'Possíveis pagamentos em duplicidade', sev: 'alta', certeza: 'indicio',
      filtro: o => (o.regra === 'R01' || o.regra === 'R23') && o.sev !== 'baixa',
      criterio: 'Cada parcela é paga uma única vez.',
      risco: 'Perda financeira se confirmado. A base atual não traz a linha do extrato de cada baixa — por isso é indício, não prova.',
      recomendacao: 'Conferir os dois pagamentos no extrato bancário. Duas saídas diferentes = duplicidade confirmada (marcar Irregular e cobrar). Uma saída só = justificar.',
      responsavel: 'Controladoria'},
    {k: 'R03', titulo: 'Acréscimos a conciliar', sev: 'media', certeza: 'indicio', regras: ['R03'],
      criterio: 'O valor pago deve ser igual ao da parcela, salvo juros/multa documentados.',
      risco: 'Pagamento indevido ou juros/multa evitáveis.',
      recomendacao: 'Separar o que é juros/multa por atraso (cobrar a causa do atraso) do que é diferença sem explicação (pedir devolução).',
      responsavel: 'Financeiro'},
    {k: 'R08', titulo: 'Possível fracionamento de pagamentos', sev: 'alta', certeza: 'indicio', regras: ['R08'],
      criterio: 'Pagamentos não podem ser divididos para ficar abaixo do limite de aprovação.',
      risco: 'Burla da alçada de aprovação.',
      recomendacao: 'Verificar se os títulos são de compras distintas (NFs diferentes); se forem da mesma compra, rever a alçada e quem aprovou.',
      responsavel: 'Controladoria'},
    {k: 'R24', titulo: 'Títulos a pagar repetidos (ainda dá para evitar)', sev: 'media', certeza: 'indicio', regras: ['R24'],
      criterio: 'Uma mesma dívida não pode estar lançada duas vezes em aberto.',
      risco: 'Pagar duas vezes no vencimento.',
      recomendacao: 'Conferir o XML, o contrato e a parcela. Só bloquear se a mesma obrigação for confirmada.',
      responsavel: 'Financeiro'},
    {k: 'R2728', titulo: 'Pagamentos sem conciliação bancária / baixa manual', sev: 'media', certeza: 'comprovado', regras: ['R27', 'R28'],
      criterio: 'Toda baixa deve estar ligada à linha do extrato (conciliação) e vir preferencialmente do retorno do banco.',
      risco: 'Pagamento que existe só no papel, ou que saiu por outra conta.',
      recomendacao: 'Conciliar cada pagamento com o extrato; baixas manuais acima do limite com dupla conferência.',
      responsavel: 'Financeiro / Tesouraria'},
    {k: 'R1820', titulo: 'Diferenças na baixa (pago a menor / desconto / observação)', sev: 'media', certeza: 'indicio', regras: ['R20', 'R22'],
      criterio: 'Desconto ou abatimento precisa de documento (acordo, devolução, NF de devolução).',
      risco: 'Baixa total com valor menor sem documento pode esconder dívida que volta depois, ou desconto não repassado.',
      recomendacao: 'Anexar o documento do desconto/abatimento; se não houver, reabrir o saldo.',
      responsavel: 'Financeiro'},
    {k: 'R18', titulo: 'Títulos vencidos em aberto', sev: 'media', certeza: 'comprovado', regras: ['R18'],
      criterio: 'Títulos devem ser pagos ou renegociados até o vencimento.',
      risco: 'Juros, multa, protesto, corte de fornecimento e passivo escondido.',
      recomendacao: 'Confirmar se a dívida é real (pode ser lançamento errado ou já paga por fora); pagar, renegociar ou cancelar com documento.',
      responsavel: 'Financeiro'},
    {k: 'CAD', titulo: 'Riscos no cadastro de fornecedores', sev: 'media', certeza: 'indicio', regras: ['R11', 'R12', 'R15'],
      criterio: 'Fornecedor com CNPJ ativo, cadastro único e validado antes do 1º pagamento; pessoa física só em contas próprias.',
      risco: 'Fornecedor de fachada, pagamento a pessoa ligada a funcionário, cadastro duplicado para burlar controle.',
      recomendacao: 'Validar CNPJ/CPF, endereço e conta bancária; unificar cadastros duplicados; cruzar CPF com a folha.',
      responsavel: 'Compras + Controladoria'},
    {k: 'INC', titulo: 'Lançamentos com status ou datas incoerentes', sev: 'media', certeza: 'comprovado', regras: ['R04', 'R05', 'R17'],
      criterio: 'Status deve refletir os valores; competência e vencimento coerentes; pagamento antecipado só em conta de adiantamento.',
      risco: 'Relatórios e DRE errados; pagamento antecipado sem garantia.',
      recomendacao: 'Corrigir os lançamentos no Sallamo e orientar quem lança.',
      responsavel: 'Financeiro'},
    {k: 'R06', titulo: 'Pagamentos registrados em fim de semana / feriado', sev: 'baixa', certeza: 'indicio', regras: ['R06'],
      criterio: 'Baixas acontecem em dia útil bancário.',
      risco: 'Data de baixa errada ou lançamento fora do fluxo normal.',
      recomendacao: 'Conferir a data real no extrato e corrigir.',
      responsavel: 'Financeiro'},
    {k: 'R13', titulo: 'Saídas em contas sensíveis', sev: 'media', certeza: 'controle', regras: ['R13'],
      criterio: 'Retiradas, adiantamentos, partes relacionadas e acordos exigem comprovação individual e aprovação.',
      risco: 'Saídas de caixa com menor controle documental.',
      recomendacao: 'Amostrar os maiores valores e exigir o documento e a aprovação de cada um.',
      responsavel: 'Controladoria'},
    {k: 'CLS', titulo: 'Classificação contábil e rateio', sev: 'baixa', certeza: 'controle', regras: ['R19', 'R21', 'R25'],
      criterio: 'Cada despesa na conta e no centro de custo certos.',
      risco: 'DRE por loja distorcido; despesa escondida em outra conta.',
      recomendacao: 'Revisar o plano de contas dos fornecedores apontados e o rateio por loja.',
      responsavel: 'Contabilidade'},
    {k: 'PAD', titulo: 'Padrões atípicos de valor', sev: 'baixa', certeza: 'controle', regras: ['R09', 'R10', 'R14', 'R16'],
      criterio: 'Valores coerentes com o histórico do fornecedor.',
      risco: 'Sinal estatístico de manipulação ou erro de digitação.',
      recomendacao: 'Amostrar e conferir com NF.',
      responsavel: 'Controladoria'},
    {k: 'R02', titulo: 'Itens repetidos dentro do mesmo título', sev: 'baixa', certeza: 'indicio', regras: ['R02'],
      criterio: 'Cada item da nota lançado uma vez.',
      risco: 'Item lançado duas vezes infla o título.',
      recomendacao: 'Conferir os itens com a NF.',
      responsavel: 'Financeiro'},
  ];

  // Qualidade da base: erros de cadastro/lançamento que estão no próprio dado (certeza total).
  function qualidade(T) {
    const pago = t => t.valorPago > 0 || /^pago$/i.test(t.status || '');
    const checks = [
      {k: 'SEMCC', nome: 'Sem centro de custo', f: t => !t.cc || /sem centro/i.test(t.cc)},
      {k: 'SEMCONTA', nome: 'Sem conta contábil', f: t => !t.conta || /sem conta/i.test(t.conta)},
      {k: 'SEMFORN', nome: 'Sem fornecedor', f: t => !t.fornecedor || /SEM FORNECEDOR/.test(t.fornecedor)},
      {k: 'PAGOSEMDATA', nome: 'Pago sem data de pagamento', f: t => pago(t) && !t.pagamento},
      {k: 'PAGOZERO', nome: 'Status "Pago" com valor pago zero', f: t => /^pago$/i.test(t.status || '') && !(t.valorPago > 0)},
      {k: 'SEMVENC', nome: 'Sem vencimento', f: t => !t.vencimento},
      {k: 'SEMCOMP', nome: 'Sem competência', f: t => !t.competencia},
    ];
    return checks.map(c => {
      const idx = []; let v = 0;
      T.forEach((t, i) => { if (c.f(t)) { idx.push(i); v += Number(t.valorParcela) || 0; } });
      return {k: c.k, nome: c.nome, n: idx.length, valor: r2(v), pct: T.length ? Math.round(idx.length / T.length * 1000) / 10 : 0, idx};
    });
  }

  function gerar(R, opt = {}) {
    const oc = R.ocorrencias || [], T = R.titulos || [], I = R.indicadores || {};
    const out = [];
    for (const g of GRUPOS) {
      const lista = oc.filter(g.filtro || (o => g.regras.includes(o.regra)));
      if (!lista.length) continue;
      const ab = lista.filter(aberta), irr = lista.filter(o => o.sit === 'irregular');
      const ord = [...lista].sort((a, b) => b.impacto - a.impacto);
      out.push({...g, filtro: undefined, n: lista.length, valor: r2(lista.reduce((s, o) => s + (o.impacto || 0), 0)), abertos: ab.length,
        valorAberto: r2(ab.reduce((s, o) => s + (o.impacto || 0), 0)), irregulares: irr.length, valorIrregular: r2(irr.reduce((s, o) => s + o.impacto, 0)),
        ocorrencias: ord.map(o => o.n), exemplos: ord.slice(0, 5).map(o => ({n: o.n, regra: o.regra, fornecedor: o.fornecedor, detalhe: o.detalhe, impacto: o.impacto, sev: o.sev})),
        condicao: `${lista.length} caso(s) somando ${brl(lista.reduce((s, o) => s + (o.impacto || 0), 0))}` +
          (ab.length !== lista.length ? ` — ${ab.length} ainda sem análise` : '') + (irr.length ? ` — ${irr.length} confirmado(s) irregular(es)` : '') + '.'});
    }
    // Juros e multa pagos por atraso (fato, vem dos indicadores)
    // Acréscimos já são tratados em R03. Sem campo explícito não há prova de juros.
    // Cruzamentos com RH / crediário (do banco)
    // Códigos que o motor já aponta por regra (para descontar a sobreposição entre a base antiga e a nova)
    const codRegra = {};
    for (const o of oc) {
      const s = codRegra[o.regra] = codRegra[o.regra] || new Set();
      if (o.removido && o.removido.codigo != null) s.add(String(o.removido.codigo));
      (o.titulos || []).forEach(i => T[i] && s.add(String(T[i].codigo)));
    }
    const porTipo = {};
    for (const c of semRepetidos(opt.cruzamentos)) (porTipo[c.tipo] = porTipo[c.tipo] || []).push(c);
    for (const [tipo, lista] of Object.entries(porTipo)) {
      // Tipo novo que a tela ainda não conhece: vira apontamento genérico (nunca some em silêncio).
      const g = CRUZ[tipo] || {titulo: 'Cruzamento ' + tipo.replace(/_/g, ' ').toLowerCase(), sev: lista.some(c => c.sev === 'alta') ? 'alta' : 'media',
        certeza: lista.every(c => c.certeza === 'comprovado') ? 'comprovado' : 'indicio', base: 'Banco (fin_cruzamentos)', criterio: 'Ver o detalhe de cada caso.',
        risco: 'A classificar.', recomendacao: 'Analisar os casos e classificar este tipo de cruzamento.', responsavel: 'Controladoria'};
      if (!CRUZ[tipo]) CRUZ[tipo] = {...g, generico: true}; // a tela (aba Cruzamentos, filtros, relatórios) passa a conhecer o tipo
      const ord = [...lista].sort((a, b) => Number(b.valor) - Number(a.valor)), vBruto = r2(lista.reduce((s, c) => s + Number(c.valor || 0), 0));
      // Sobreposição: caso cujo título já está numa ocorrência da regra-irmã do motor (ex.: excluído pago = R29) não soma de novo.
      const ja = g.sobre ? codRegra[g.sobre] || new Set() : null;
      const sobrepostos = ja ? lista.filter(c => [...codigosDe(c)].some(k => ja.has(k))) : [];
      const vSobre = r2(sobrepostos.reduce((s, c) => s + Number(c.valor || 0), 0)), v = r2(vBruto - vSobre);
      out.push({k: 'X-' + tipo, cruzamento: tipo, titulo: g.titulo, sev: g.sev, certeza: lista.every(c=>c.certeza==="comprovado") ? g.certeza : "indicio", base: g.base, criterio: g.criterio, risco: g.risco, recomendacao: g.recomendacao, responsavel: g.responsavel,
        desconto: !!g.desconto, funcionario: !!g.funcionario || TIPOS_FUNC.includes(tipo),
        n: lista.length, valor: v, valorBruto: vBruto, valorSobreposto: vSobre, nSobrepostos: sobrepostos.length, sobre: g.sobre || '',
        abertos: lista.length, valorAberto: v, irregulares: 0, valorIrregular: 0, ocorrencias: [],
        exemplos: ord.slice(0, 5).map(c => ({regra: 'Cruzamento', fornecedor: c.pessoa, detalhe: c.detalhe, impacto: Number(c.valor), sev: c.sev})),
        condicao: `${lista.length} caso(s) somando ${brl(vBruto)} (${g.base}).` + (sobrepostos.length ? ` ${sobrepostos.length} caso(s) (${brl(vSobre)}) já estão em outro apontamento (regra ${g.sobre}) e não são somados de novo no total.` : '')});
    }
    // Qualidade da base
    const Q = qualidade(T), qRuins = Q.filter(q => q.n && q.k!=='PAGOSEMDATA');
    if (qRuins.length) out.push({k: 'QUAL', titulo: 'Lançamentos incompletos no Sallamo (qualidade da base)', sev: qRuins.some(q => ['PAGOSEMDATA', 'PAGOZERO', 'SEMFORN'].includes(q.k)) ? 'media' : 'baixa',
      certeza: 'comprovado', n: qRuins.reduce((s, q) => s + q.n, 0), valor: 0, abertos: qRuins.reduce((s, q) => s + q.n, 0), valorAberto: 0,
      irregulares: 0, valorIrregular: 0, ocorrencias: [], exemplos: [], qualidade: qRuins,
      condicao: qRuins.map(q => `${q.nome}: ${q.n} (${String(q.pct).replace('.', ',')}%)`).join(' · ') + '.',
      criterio: 'Todo título com fornecedor, conta contábil, centro de custo, competência e vencimento; todo pagamento com data e valor.',
      risco: 'Sem esses campos a auditoria não consegue cruzar e os relatórios por loja e por conta ficam errados.',
      recomendacao: 'Tornar os campos obrigatórios no Sallamo e corrigir os lançamentos listados.',
      responsavel: 'Financeiro + suporte Sallamos'});

    out.sort((a, b) => PESO_SEV[b.sev] - PESO_SEV[a.sev] || PESO_CERT[b.certeza] - PESO_CERT[a.certeza] || b.valor - a.valor);
    out.forEach((a, i) => { a.cod = 'AP-' + String(i + 1).padStart(2, '0'); a.prazo = PRAZO[a.sev]; a.certezaNome = CERTEZA[a.certeza]; });

    // Parecer
    const graveProvado = out.filter(a => a.sev === 'alta' && a.certeza === 'comprovado' && a.abertos > 0);
    const pendentes = out.filter(a => a.sev !== 'baixa' && a.certeza !== 'controle' && a.abertos > 0);
    const irregular = out.reduce((s, a) => s + a.valorIrregular, 0);
    const nivel = irregular > 0 ? 'Insatisfatório' : pendentes.length ? 'Satisfatório com ressalvas' : 'Satisfatório';
    const texto = nivel === 'Insatisfatório'
      ? `Foram encontradas falhas graves comprovadas no próprio dado (${graveProvado.map(a => a.cod).join(', ') || 'irregularidades confirmadas'}). ` +
        `Confira a documentação de cada caso antes de atribuir causa ou prejuízo. As recomendações de prazo "5 dias úteis" devem ser tratadas primeiro.`
      : nivel === 'Satisfatório com ressalvas'
        ? `Existem ${pendentes.length} grupo(s) de ocorrências que precisam de verificação documental.`
        : 'Os cruzamentos não encontraram falhas relevantes em aberto no período.';
    const limitacoes = [];
    if (!R.baseNova) limitacoes.push('NF e nº da parcela vêm da rota nova do Sallamos, mas a baixa ainda não traz o ID do pagamento nem a linha do extrato: duplicidade é tratada como indício até a conferência no extrato. Confira o extrato e eventuais devoluções.');
    limitacoes.push('O Sallamo não guarda histórico de exclusões/alterações: títulos removidos só são vistos a partir das consultas guardadas' + (opt.desde ? ` (desde ${opt.desde})` : '') + '. Quem excluiu depende do log do Sallamos.');
    if (!opt.cruzamentos) limitacoes.push('Os cruzamentos com RH/folha e crediário de funcionários não foram carregados nesta análise.');
    else limitacoes.push('Desconto do crediário na rescisão lido do evento "Compra Loja" na folha do mês da saída (o TRCT em si não está carregado no Portal). Funcionário × fornecedor é casado pelo nome completo e só quando o nome pertence a um único CPF (homônimos ficam de fora).');
    limitacoes.push('A rota de notas fiscais de entrada do Sallamos volta vazia: o total da NF usado é o valor da compra lançado no Sallamos, não o XML da nota. Devoluções e defeitos ainda não estão integrados.');
    limitacoes.push('Ocorrências com certeza "Indício" não são conclusão: só viram irregularidade com a 2ª prova (extrato, NF ou comprovante) anexada pelo auditor.');
    return {apontamentos: out, qualidade: Q, parecer: {nivel, texto, graves: graveProvado.map(a => a.cod)}, limitacoes,
      totais: {n: out.length, valor: r2(out.filter(a => a.certeza !== 'controle').reduce((s, a) => s + a.valor, 0)), valorIrregular: r2(irregular)}};
  }

  function brl(v) { return Number(v || 0).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'}); }


  function conferirCruzamentos(lista,R) {
    const porCodigo=new Map();
    for(const t of R.titulos) {
      const k=String(t.codigo);
      if(!porCodigo.has(k)) porCodigo.set(k,[]);
      porCodigo.get(k).push(t);
    }
    const jaPago=new Set(R.ocorrencias.filter(o=>o.regra==='R03').flatMap(o=>o.titulos.map(i=>String(R.titulos[i].codigo))));
    const ocRem=new Set(R.ocorrencias.filter(o=>o.regra==='R29').map(o=>String(o.removido.codigo)));
    const ativos=[], controles=[];
    const verificar=c=>{
      const e=c.evidencia||{}, itens=Array.isArray(e)?e:[], tit=porCodigo.get(String(e.compra))||[];
      switch(c.tipo){
        case 'SAL_NF_PAGA_EM_DUPLICIDADE': {
          const cods=[...codigosDe(c)];
          if(cods.length<2 || !cods.every(k=>porCodigo.has(k))) return false;
          const ts=cods.flatMap(k=>porCodigo.get(k)), x=ts[0];
          return !!x.cnpj && /^[1-9]\d*$/.test(x.documento) && !!x.competencia &&
            ts.every(t=>t.cnpj===x.cnpj && t.documento===x.documento && t.competencia===x.competencia &&
              t.cc===x.cc && t.status==='Pago' && t.valorPago>0 && t.pagamento && !t.vinculoAmbiguo) &&
            itens.every(i=>Number(i.pago)>0 && Math.abs(i.pago-i.valor_titulo)<=0.01) &&
            new Set(itens.map(i=>Number(i.valor_titulo))).size===1;
        }
        case 'SAL_TITULO_EXCLUIDO_PAGO': return !!e.extrato_data && !porCodigo.has(String(e.codigo)) && !ocRem.has(String(e.codigo));
        case 'SAL_PARCELA_2_PAGAMENTOS': case 'SAL_BAIXA_REPETIDA':
          return Number(e.devolucoes_do_banco)===0 && Number(e.saidas_com_nome)>=2 &&
            Number(e.outros_titulos_mesmo_fornecedor)===0 && Number(e.soma_valor)>Number(e.valor_parcela)+0.01 &&
            tit.some(t=>t.status==='Pago' && t.nBaixas>=2 && t.somaBaixas>t.valorParcela+0.01 && t.vencimento===e.vencimento);
        case 'SAL_PARCELAS_ALEM_NEGOCIADO': case 'SAL_TITULO_PAGO_A_MAIOR': {
          const maior=c.tipo==='SAL_TITULO_PAGO_A_MAIOR';
          if(!(Number(e.valor_titulo)>0) || !tit.length || tit.length!==Number(e.parcelas) || tit.some(t=>t.vinculoAmbiguo||/estorn|cancel|renegoc|previsto/i.test(t.status))) return false;
          if(maior && jaPago.has(String(e.compra))) return false;
          if(!maior && !(Number(e.parcelas)>Number(e.negociadas))) return false;
          if(maior && tit.some(t=>t.somaBaixas==null || t.status!=='Pago' || t.pagamento>t.vencimento || t.juros || t.multa)) return false;
          const total=r2(tit.reduce((s,t)=>s+(maior?t.somaBaixas:t.valorParcela),0));
          return total>Number(e.valor_titulo)+0.01 && Math.abs(total-Number(maior?e.pago:e.soma_parcelas))<=0.01;
        }
        case 'CRED_RESCISAO_NAO_DESCONTADA': return e.readmitido===false && e.descontado_total!=null && e.devido-e.descontado_total>0.01;
        case 'SAL_PIX_PARA_TERCEIRO': return itens.some(i=>i.fornecedor_titulo && i.cnpj && i.data && Number(i.valor)>0 && porCodigo.get(String(i.compra))?.some(t=>t.pagamento===i.data&&t.status==='Pago'));
        case 'SAL_CONTA_DE_FUNCIONARIO': return itens.some(i=>i.fornecedor_doc && i.titular && i.fornecedor && i.titular!==i.fornecedor && (i.pix || i.conta));
        case 'PAGO_APOS_DESLIGAMENTO': return !!c.saida && itens.some(i=>i.pago_em>c.saida && Number(i.valor)>0 && !/rescis|f[eé]rias|indeniza|acerto|reembolso/i.test(i.conta) && porCodigo.get(String(i.codigo))?.some(t=>t.status==='Pago' && t.pagamento===i.pago_em));
        default: return false;
      }
    };
    for(const c of lista||[]) {
      if(verificar(c)) ativos.push({...c,certeza:'indicio',detalhe:c.tipo==='SAL_NF_PAGA_EM_DUPLICIDADE'? 'NF '+porCodigo.get(String(c.evidencia[0].compra))[0].documento+' em compras pagas com mesmo CNPJ, centro, competência e valor. Confira a série, o XML e o extrato.':c.detalhe});
      else controles.push(c);
    }
    return {ativos,controles};
  }
  const api = {conferirCruzamentos, gerar, qualidade, GRUPOS, CERTEZA, CRUZ, TIPOS_FUNC, semRepetidos, codigosDe};
  if (typeof module === 'object' && module.exports) module.exports = api; else raiz.FinApont = api;
})(typeof self !== 'undefined' ? self : this);
