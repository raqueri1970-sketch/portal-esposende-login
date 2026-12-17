# 💰 Auditoria Financeira · Contas a Pagar (Sallamo)

> **Fonte única deste módulo: `sistema-de-auditoria/auditoria-financeira/`** (11/12/2026). Antes o código vivia espalhado em
> ramos não integrados e só a cópia publicada no `portal-esposende-login/financeiro/` estava completa — ela foi trazida para cá.
> Publicar = copiar `index.html`, `auditoria.js`, `juros.html` e `revisao.html` para `portal-esposende-login/financeiro/`
> (subir o `?v=` do `auditoria.js`). A pasta `financeiro/` deste repositório é outro módulo (Inteligência), não confundir.
> Banco e funções: `supabase/migrations/20261211*.sql`, `supabase/functions/financeiro-sallamo` (API antiga, em uso) e
> `supabase/functions/sallamos-sync` (API nova, pronta, esperando chave). Passo a passo da API nova: `ROTAS-SALLAMOS.md`.

Módulo do Portal (menu **Financeiro → Auditoria Financeira**, ou `financeiro/` direto) que puxa o Contas a Pagar
do Sallamo ao vivo, cruza tudo e aponta possíveis irregularidades para o auditor analisar.

## Como funciona

```
Navegador (Portal)  ──login Portal──▶  Edge Function financeiro-sallamo  ──Bearer SALLAMO_TOKEN──▶  API Sallamo
      │                                  (confere perfil: administrador,
      │                                   controladoria ou diretoria)
      └─ auditoria.js cruza os títulos no navegador ─▶ ocorrências ─▶ análise do auditor grava em fin_analises
```

- A API do Sallamo **não libera CORS** e exige token: por isso o navegador fala com a Edge Function, que guarda o token
  como segredo. O token **nunca** fica no HTML (o Portal é publicado no GitHub Pages).
- A análise roda no navegador (17.943 títulos em ~1 s).
- O período filtrado é de **vencimento** (igual à API do Sallamo).

## Configuração

1. O token do Sallamo está no **Supabase Vault** (criptografado) com o nome `sallamo_token` — cadastrado em 16/10/2026.
   Para trocar o token, ver `supabase/migrations/20261016b_financeiro_token_vault.sql`. (Se existir o segredo
   `SALLAMO_TOKEN` nas Edge Functions, ele tem prioridade.) Opcional: `SALLAMO_EMPRESA` (padrão `6835c03f0ffe7df22945d191`).
2. Os usuários precisam ter perfil `administrador`, `controladoria` ou `diretoria` ativo em `orc_perfis`.
3. Campos que a API do Sallamo pode passar a enviar e o módulo já lê sozinho: `observacao`, `valorDesconto`, `valorAbatimento`, `valorJuros`, `valorMulta`, `numeroDocumento` (NF/duplicata — reforça a duplicidade), `formaPagamento`, `usuarioBaixa` e `comprovante` (link do comprovante, aparece no comparativo lado a lado).
4. Publicado no Portal: `portal-esposende-login` (pasta `financeiro/` + `financeiro-patch.js`), menu Financeiro → Auditoria Financeira.

## As 29 regras de cruzamento

**Como a API manda os dados (conferido em 21/10/2026):** o endpoint de BI devolve **uma linha por item/parcela**, sem nº do
item, da parcela, da NF, sem o id do pagamento e sem comprovante. Consequências para a duplicidade:
- **Parcela = título (código) + vencimento + valor.** Parcelas diferentes do mesmo título pagas no mesmo dia (ex.: adiantamento
  diário Beira Rio de R$ 202 mil, cód. 23550) **não** são duplicidade. Era isso que inflava a tela: dos 323 casos "mesmo dia"
  (R$ 2,69 mi), 261 (R$ 2,41 mi) eram parcelas diferentes; os 62 restantes eram itens iguais da mesma nota (maquininhas GETNET,
  tarifas, odonto por funcionário). Os 347 casos "dia diferente" (R$ 9,67 mi) eram 100% parcelas diferentes.
- **Parcela com vencimento repetido no cadastro** (17/12/2026): duas linhas do mesmo título com o mesmo vencimento **não** são
  "a mesma parcela paga 2×" quando falta uma parcela na série de vencimentos do título e um dos pagamentos cai na vaga
  (±5 dias). Caso real: Dilly NF 428204, cód. 1531 — 3 parcelas de R$ 23.027,20 (competência 13/04, série 90/120/150 dias:
  12/07, 11/08, 10/09), mas a 1ª foi lançada com venc. 11/08; o PIX de 13/07 (12/07 caiu num domingo) pagou a 1ª parcela.
  3 parcelas, 3 pagamentos = sem duplicidade. Vai para "Conferido e descartado" (`vencRepetido`); com vaga mas sem pagamento
  nela, continua suspeita com o aviso. Em toda a base (25.942 linhas, 12/2025–03/2027) era o único caso de "mesma parcela 2×".
- **Itens iguais no mesmo título, mesmo dia** = itens da mesma nota → R02 ("conferir a nota"), nunca "pago a mais".
- **Suspeita forte** = a mesma parcela baixada em datas diferentes somando mais que a parcela, ou **títulos diferentes** do mesmo
  fornecedor com mesmo valor, vencimento e loja, todos pagos (ex.: Moura Dubeux 17191/17193). Nota de mercadoria igual fica à parte.
- **Confirmado** só com os dois comprovantes/extrato: o auditor anexa a foto/PDF (📎, tabela `fin_comprovantes`, bucket
  privado `fin-comprovantes`) e marca Irregular.

**O que o Sallamo tem e a API de BI não manda** (testado com o mesmo token, só leitura): o detalhe do título
(`GET /despesas/get/{contasPagarId}/{empresa}` e `GET /despesas/titulos/{empresa}/{tituloId}`) traz `docFiscal` (nº da NF),
`numParcela`, `dataVencimentoOriginal`, `codigoBarras`/`linhaDigitavel` do boleto, itens do pedido e, em `ContaPaga`, cada baixa
com data, valor, conta bancária, `ofxTransactionId` (a linha do extrato, status "Conciliado") e quem baixou (ex.: `cnab-retorno`).
**Não há foto/anexo da duplicata nem do comprovante** (o único campo `imagem` é a foto do produto). Pedido ao Sallamo: incluir
no `/api/bi/contas-a-pagar` os campos `tituloId`, `contasPagarId`, `numParcela`, `docFiscal`, `codigoBarras` e, por baixa,
`idPagamento`, `contaBancaria`, `ofxTransactionId` — com isso dois pagamentos ligados a duas linhas diferentes do extrato provam
a duplicidade sem foto. (As listas completas `/despesas/titulos/{empresa}` e `/despesas/{empresa}` dão erro 500 por tamanho.)

**Regra de ouro da duplicidade:** só é duplicidade quando o mesmo dinheiro foi **pago** duas vezes. Título **Renegociado**
(substituído por outro), cancelado, estornado ou agrupado não é dívida nem pagamento — não entra em duplicidade, em
"em aberto", no vencido (R18) nem na linha repetida (R02). Os em aberto repetidos vão para a R24 (prevenção).

| Regra | O que pega | Por que importa |
|---|---|---|
| R01 Duplicidade | mesmo fornecedor + valor + vencimento + centro de custo em códigos diferentes | pagamento em dobro / NF lançada 2× |
| R02 Itens iguais no mesmo título | linhas idênticas dentro do mesmo código (a API manda 1 linha por item) | item lançado 2× — conferir a nota, não é prova de pagamento 2× |
| R03 Pago a maior | valor pago > parcela | juros/multa evitáveis ou pagamento indevido |
| R04 Status incoerente | "Pago" com saldo, cancelado com pagamento, "A vencer" já vencido | baixa errada no sistema |
| R05 Antecipado | pago antes da competência ou ≥15 dias antes do vencimento | perda financeira / favorecimento |
| R06 Fim de semana/feriado | baixa em sábado, domingo ou feriado nacional | fora do expediente bancário |
| R08 Fracionamento | ≥3 títulos do mesmo fornecedor no mesmo dia, cada **título** (somando seus itens) abaixo da alçada, somando acima | fuga de aprovação |
| R09 Valor atípico | valor muito acima da mediana do fornecedor/conta | desvio de padrão |
| R10 Benford | 1º dígito dos valores foge da Lei de Benford (MAD de Nigrini). Explicação em linguagem simples na tela, com a lista dos pagamentos do dígito fora do padrão | valores "inventados" — **não** é duplicidade; o valor é o total pago ao fornecedor |
| R11 Cadastro duplicado | nomes de fornecedor quase iguais | porta para pagamento em dobro |
| R12 Pessoa física | nome de pessoa recebendo fora da folha | vínculo com funcionário / sem NF |
| R13 Conta sensível | retirada bancária, partes relacionadas, adiantamentos, acordos, ajuda de custo… | saída sem documento fiscal |
| R14 Redondos altos | valores cheios (múltiplos de R$ 1.000) altos | estimativa sem documento |
| R15 Fornecedor novo | apareceu recentemente e já recebeu muito | fornecedor de fachada |
| R16 Mesmo valor/dia | mesmo valor exato no mesmo dia para fornecedores diferentes | documento reaproveitado |
| R17 Datas incoerentes | vencimento antes da competência / competência muito antiga | lançamento retroativo |
| R18 Vencido em aberto | vencido há 30+ dias | juros, protesto, corte de fornecimento |
| R19 Classificação | mesmo fornecedor em muitas contas contábeis | distorce DRE, esconde despesa |
| R20 Pago a menor | duplicata paga abaixo da parcela (baixa "Pago" com diferença = desconto/abatimento ou baixa errada; ou pagamento parcial) | desconto sem documento, baixa indevida |
| R21 Despesa na conta errada | nome do fornecedor indica hotel, posto, Uber, restaurante, aérea… e a conta é outra | despesa escondida em outra conta |
| R22 Observação/abatimento | observação, desconto, abatimento, juros ou multa informados na baixa | **depende da API enviar `observacao`, `valorDesconto`, `valorAbatimento`, `valorJuros`, `valorMulta`** — lidos automaticamente quando vierem |
| R23 Possível duplicidade (Agente) | mesmo fornecedor/pessoa + mesmo valor exato **pago** mais de uma vez, comparando **pagamentos** (itens da mesma baixa = 1): títulos diferentes no mesmo dia/até 7 dias/centros diferentes/mesma competência na folha, ou a **mesma parcela** (título + vencimento) baixada de novo. Títulos diferentes só na **mesma loja** e repetindo o documento (mesmo vencimento, ou mesma competência na mesma conta). Não contam: parcelas diferentes, itens da mesma nota, cobrança por loja (alarme, internet, maquininha, dedetização) e pagamento semanal igual. Só vira ocorrência com confiança ≥ 45 | pagamento em dobro |
| R24 Título a pagar repetido (prevenção) | título em aberto (a vencer/previsto/vencido) que repete outro do mesmo fornecedor e valor: mesmo título, mesmo vencimento ou mesma competência no mesmo centro. Alta = o outro já foi pago | ainda não é duplicidade — segurar antes de pagar |
| R25 Centro de custo concentrado | fornecedor que costuma ter 1–2 itens por loja em cada título traz ≥5 itens numa loja só (ex.: GETNET 38504, 20 maquininhas da rede em São Lourenço da Mata, R$ 2.823,40) | **não é duplicidade**: rateio errado distorce o resultado por loja |
| R26 Duplicidade comprovada pelo extrato | a **mesma parcela** (título + nº da parcela, ou NF + parcela do mesmo fornecedor) paga em **duas linhas diferentes do extrato** e o total pago passa a parcela | prova sem foto: dois débitos no banco para a mesma dívida — **API nova** |
| R27 Pagamento sem extrato | baixa há 5 dias ou mais sem linha do extrato ligada (alta se baixa manual) | dinheiro pode não ter saído, ou saído por outra conta — **API nova** |
| R28 Baixa manual de valor alto | baixa ≥ R$ 5.000 feita à mão (sem retorno CNAB/conciliação) | conferir quem baixou e o comprovante — **API nova** |
| R29 Título sumiu do Sallamo | título que estava numa consulta e não está numa consulta posterior que cobre o mesmo vencimento (alta se estava pago ou se o mesmo valor reaparece em OUTRO fornecedor; previsão trocada por título real não entra) | o Sallamo apaga sem histórico; achado comparando as cópias de `fin_sallamo_cache` (`fin_atualizar_removidos`, de hora em hora → `fin_titulos_removidos`) |

**Painel · 5 regras executivas** (uma definição só, `MACROS()` no `index.html`): F01 duplicidade (R01, R02, R23, R26) ·
F02 divergente (R03, R20, R22) · F03 **sem comprovação (R27, R28, R29, R13)** · F04 dados incoerentes (R04, R05, R17, R18) ·
F05 o resto. Enquanto a base for a API antiga, o painel mostra o aviso "Base parcial" — duplicidade é indício, não prova.

## 📋 Apontamentos, parecer e Relatório de Auditoria

`apontamentos.js` transforma as ocorrências em **achados no padrão de auditoria**: condição (o que encontramos) · critério
(o que deveria ser) · risco · recomendação · responsável · prazo (alta 5 dias úteis, média 30 dias, baixa próximo fechamento),
com o **grau de certeza** de cada um — *Comprovado no dado*, *Indício* (exige 2ª prova: extrato, NF, comprovante, TRCT) ou
*Ponto de controle*. Gera o **parecer** (Satisfatório / Com ressalvas / Insatisfatório), as **limitações de escopo** e a
qualidade da base. Aba **📋 Apontamentos**, quadro no topo do Painel, **Relatório de Auditoria (PDF)** com parecer, escopo,
quadro-resumo, apontamentos detalhados, cruzamentos, plano de ação e assinaturas, e **Plano de ação (Excel)**.

## 🔗 Cruzamentos com as bases do Portal (RH, folha, desligados, crediário)

Calculados no banco por `fin_atualizar_cruzamentos()` (de hora em hora, tabela `fin_cruzamentos`, RPC `fin_cruzamentos_lista`).
Pessoa × fornecedor é casada pelo nome completo **e só quando o nome pertence a um único CPF** (homônimos ficam de fora);
crediário é casado por CPF.

| Cruzamento | Certeza | O que prova |
|---|---|---|
| Crediário não descontado na rescisão | comprovado | Saldo do crediário na saída (parcelas do mês da saída em diante) × "Compra Loja" descontado na folha/rescisão. As baixas mensais depois da saída são **automáticas no vencimento e não provam cobrança**. Readmitido: só o que venceu até a última folha. |
| Pago a ex-funcionário depois da saída | comprovado | Pagamento do contas a pagar > saída + 15 dias, fora de contas de rescisão/férias/13º/encargos |
| Título de funcionário excluído do Sallamo | comprovado | R29 × cadastro |
| Desconto em folha depois da saída | comprovado | Desligado sem readmissão com desconto de crediário em folha |
| Funcionário pago como fornecedor (conta de risco) | indício | Obras, instalações, prestador, jurídico, retirada, partes relacionadas, adiantamentos, aluguel |
| Salário/benefício fora da folha | indício | Salário, adiantamento, 13º, vales pagos pelo contas a pagar |
| Parcela do crediário baixada 2× | indício | Mesma parcela e CPF baixada em datas diferentes |

## 🔎 Busca inteligente

Campo no cabeçalho (**Ctrl+K** ou **/**) de qualquer aba. Aceita os formatos técnicos (código, valor, faixa, data, mês, regra)
e português: `pagos acima de 100 mil em novembro de 2026`, `vencidos entre 1 mil e 5 mil`, `duplicidade moura`,
`sumiu do sallamo`, `juros`, `pessoa física`, `alta gravidade`. Mostra títulos, ocorrências (inclusive títulos que sumiram do
Sallamo) e cruzamentos RH/crediário que casam.

## Abas de análise

- **🧾 Duplicidade nos comprovantes**: casos achados lendo os comprovantes do banco da pasta `S:\2026` (jan–out/2026, 1.017 PDFs,
  18.978 páginas; prints lidos por OCR) e cruzando com o Sallamo (tabela `fin_duplicidade_comprovantes`, auditoria de 21/10/2026).
  **Pago mais de uma vez** = mesmo código de barras pago com autenticações diferentes, ou mais pagamentos no banco que títulos no
  Sallamo; **Suspeitas** = mesmo favorecido, valor e dia sem documento que diferencie; **Explicadas** = um título diferente no
  Sallamo para cada pagamento. Cada caso mostra os pagamentos (data, valor, autenticação, arquivo e página do PDF), os títulos do
  Sallamo, as fotos anexadas (📎, achadas pela autenticação) e a **situação** que o auditor registra após conferir o extrato.
  Os comprovantes conciliados (jun–out) foram anexados aos títulos em `fin_comprovantes`; o texto de cada página fica em
  `fin_comprovantes_ocr`.
- **❓ Já houve pagamento em duplicidade?** (topo da aba do Agente): conferência por fornecedor + nº do título + **vencimento** +
  valor: mesma parcela paga 2×, títulos diferentes iguais (suspeitas fortes), notas de mercadoria iguais e itens iguais (conferir),
  prevenção, rateio e — só contadas — as parcelas diferentes pagas no mesmo dia. Cada caso abre o comparativo e os 📎 comprovantes. Lista clicável com comparativo
  e PDF. Na remessa ao banco, o aviso **"este valor já foi pago antes"** (mesmo fornecedor e valor pago 2 a 25 dias antes)
  impede pagar de novo.
- **🕵️ Agente de Duplicidade**: um card por caso suspeito (R01 + R23) com nota de confiança 0–100, os motivos
  (✓ a favor · ↓ o que pode explicar: rateio entre lojas, preço por loja, lote de mercadoria, cobrança recorrente) e os
  eventos **lado a lado** (verde = igual, amarelo = diferente). Mostra quanto pode ter saído a mais e quanto ainda está em
  aberto (evitável). Filtros por confiança, tipo (mesmo dia, mesmo título, folha, centros diferentes, cadastro, em aberto),
  PDF e Excel. Testes: `node financeiro/teste_duplicidade.js`.
  Nota do agente: começa em 20 e soma mesmo dia (+25) ou datas coladas ≤3 dias (+15), mesmo título com vencimentos colados
  (+25), mesmo nº de NF (+30, quando a API enviar), mesmo vencimento (+15), mesma competência (+10), mesmo centro (+10),
  cadastro com grafia diferente (+10), conta de pessoas (+10, +10 se mesmo mês); desconta rateio (máx. 20), preço por loja
  (−30/−45), lote de mercadoria (−35), cobrança recorrente (−25). Alta ≥ 70 · média ≥ 45 · abaixo de 30 não entra.
- **📂 Conferir arquivo do banco** (dentro da aba do Agente) — vale para **qualquer remessa**: CNAB 240 de fornecedores
  (segmento A/B = TED/PIX/crédito; J + J-52 = boleto com código de barras e CNPJ do beneficiário; O = contas de consumo e
  tributos) e de salários (serviço 30). **Fornecedores**: cada pagamento do banco tem de casar com **um** título pago no
  Sallamo (mesmo valor, nome compatível, ±5 dias) — 2 títulos para o mesmo pagamento (alta), mesmo boleto 2× no arquivo
  ou em remessas diferentes (alta), pago no banco sem título (média). **Folha**: o que o RH manda ao banco — **CNAB 240**
  (.txt/.rem) ou a **Relação para Depósito Bancário** em PDF — e a **Lista de Comprovantes** do Internet Banking (PDF,
  lido com pdf.js). Lido só no navegador, nada é enviado nem gravado (tem CPF e conta dos funcionários). Confere:
  total do arquivo × total informado; mesma pessoa/CPF/código/conta 2× no arquivo; conta bancária de pessoas diferentes;
  arquivo × comprovante (sem comprovante, valor diferente, pago 2× pelo banco, comprovante de quem não está no arquivo);
  adiantamento × folha (recebeu adiantamento e sumiu da folha — descontar na rescisão); o **lote** no Sallamo (total pago
  1×, 2× ou não achado) e **pessoa a pessoa** (recebeu pelo arquivo e também tem título pago no Sallamo ±20 dias — alta se
  mesmo valor). O mesmo lote em CNAB + relação + comprovante conta uma vez. Testes: `node financeiro/teste_arquivo_banco.js`.
- **Ocorrências**: por padrão **uma linha por fornecedor** — todas as regras juntas (uma linha por regra, ex.: "R06 ×19"),
  valor envolvido contado uma vez só e a coluna **Duplicidade?** (só R01/R23 dizem que algo pode ter sido pago em dobro).
  Nas regras de padrão (Benford, conta sensível, classificação, pessoa física, fornecedor novo, redondos, conta errada) o
  valor é o **analisado**, não perda. Dá para voltar à visão detalhada (uma linha por ocorrência).

- **💸 Despesas**: quanto foi gasto por categoria (transporte, hospedagem, alimentação…), tipo (conta contábil), centro de custo, fornecedor e mês — em valor pago (caixa) ou lançado (competência). Atalhos: Uber/Táxi, Hotel, Alimentação, Combustível… PDF e Excel (com matriz centro de custo × categoria), sempre com total.
- **🏷 Descontos e observações**: duplicatas pagas a menor, separando baixa com diferença × pagamento parcial, por fornecedor, com total.
- **🔎 Busca de títulos**: busca em vários formatos (código, valor, faixa, data, mês, regra, texto).


A **nota de risco por fornecedor** (0–100) soma indícios *diferentes* cruzados no mesmo fornecedor
(cada regra conta uma vez, pelo peso da pior ocorrência: alta 10, média 4, baixa 1). Todos os limites
são ajustáveis na aba **Regras e parâmetros**.

## Trabalho do auditor

Cada ocorrência tem situação **Pendente → Em análise → Justificada / Irregular / Corrigida**, com comentário
obrigatório para justificar ou declarar irregular. Tudo fica em `fin_analises` com histórico em
`fin_analises_historico` (quem, quando, o quê). Exportação para Excel com 5 abas.

## Testes

```
cd auditoria-financeira
node teste_duplicidade.js     # duplicidade, parcelas, maquininhas, fracionamento
node teste_arquivo_banco.js   # arquivo de remessa/retorno do banco
node teste_api_nova.js        # R26–R29 (API nova e títulos que sumiram)
node teste_apontamentos.js    # apontamentos, parecer, cruzamentos e busca em linguagem natural
```
Todos precisam terminar em "Todos os testes passaram" / só linhas `ok:` antes de publicar.

## Acréscimos de 16/12/2026 (`extras.js`)

- **✅ Conferência dos números** (Painel): cada card recalculado por outro caminho. Lançado = pago + em aberto + renegociado + saldo de
  títulos "Pago" baixados a menor + cancelados (± diferença parcela × pago + saldo); em aberto separado em dívida lançada × "Previsto";
  vencido do card × status "Vencido"; gráficos × totais; cada apontamento = soma dos casos; títulos pagos excluídos × extrato
  (avisa quando o título reapareceu com outro código/fornecedor); cruzamentos do banco × mostrados. PDF próprio e aba no Excel.
- **Correção:** o detalhe do card "Dinheiro em risco" deixava R26 e R29 de fora e não fechava com o card (agora `riscoOcs()` é a
  única definição). "Total pago" e "Em aberto" usam no detalhe o mesmo filtro do card.
- **Cruzamentos `SAL_*`** (API nova, calculados no banco) eram descartados em silêncio pela tela: agora todos viram apontamento
  (`apontamentos.js`, `CRUZ`). Tipo desconhecido vira apontamento genérico. Repetidos entre a base antiga e a nova (mesmo CPF)
  contam uma vez; valor já apontado por regra do motor (`sobre`: R29, R03) aparece como "já somado em outro AP" e não soma de novo.
- **🏷 Descontos não aproveitados** (aba e card): `SAL_DESCONTO_NAO_APROVEITADO` — parcelas pagas em dia pelo valor cheio de
  fornecedor que dá desconto de pontualidade habitual. Comprovado no dado (boleto × pago).
- **👥 Funcionários · Folha × Por fora** (aba e card): para cada pessoa do RH que recebeu pelo contas a pagar, mês a mês, duas
  colunas lado a lado — líquido da folha (`rh_folhas_competencias`, mesmo hash de CPF do módulo RH) e o que saiu por fora
  (cruzamentos + títulos do Sallamo com o nome completo único da folha). ⚠ = folha e por fora salarial no mesmo mês, ou pagamento
  depois do desligamento. Sem acesso de RH, a coluna da folha avisa e o resto funciona.
- **Lado a lado**: casos de duplicidade/repetição (apontamentos DUP, R26, R02, R24, R03 e cruzamentos marcados `lado`) mostram os
  registros em colunas (verde = igual, amarelo = diferente).
- **Imprimir / PDF / Excel em qualquer situação**: botão em todo detalhe (modal), "🖨 Imprimir tela" e "⬇ Excel da tela" na barra
  de abas (imprime exatamente o que está na tela, com busca e filtros), e o PDF da busca inclui apontamentos, funcionários,
  ocorrências e cruzamentos encontrados. Todos os relatórios com a logo da Esposende (`logo-esposende.jpg`).
- **Busca inteligente**: também procura apontamentos, funcionários e tipos de cruzamento, com sinônimos ("duas vezes", "não usado",
  "funcionário", "por fora") e sugestões clicáveis.

### Descontos pagos com atraso (16/12/2026)
- "Descontos não aproveitados" mostra só as parcelas pagas **em dia** pelo valor cheio (`quando = "em dia"`). O valor bate com o do cruzamento.
- As parcelas pagas **com atraso** a fornecedor que dá desconto de pontualidade saem desse relatório e passam para:
  - **Juros e Atrasos** (`juros.html`), no quadro "Desconto de pontualidade perdido por pagar com atraso", filtrado pela data do pagamento;
  - o detalhe do card "Acréscimos em pagamentos atrasados" do painel;
  - a aba "Desconto perdido atraso" do Excel.
- O "Custo financeiro evitável" soma: desconto perdido em dia + desconto perdido por atraso + acréscimos por atraso.

### Conferência por NF e parcela (17/12/2026)
- **NF e nº da parcela em cada caso:** a tela busca `fin_parcelas_nf` (rota nova `contas-a-pagar-parcelas`) e liga a cada linha da base por título + vencimento + valor + pago
  (`vincularParcelas`, em `auditoria.js`). As linhas, os IDs e as análises já gravadas não mudam. Se a consulta falhar, a tela avisa e segue sem NF.
- **`SAL_NF_PAGA_A_MAIS`:** por CNPJ + NF, pagamentos (sem juros/multa) × total da nota. Parcela renegociada substitui a original. Diferença menor que meia parcela é
  acréscimo de renegociação e continua em "Título pago acima do valor". Mostra crédito do mesmo valor no extrato nos 45 dias seguintes (possível devolução).
- **`SAL_PARCELA_2_PAGAMENTOS` e `SAL_BAIXA_REPETIDA`:** parcela com 2+ baixas, conferida no extrato. O banco devolve PIX recusado da remessa
  ("DEVOLUCAO DE PIX NAO EFETUADA") e o pagamento é refeito: 2 baixas, 1 saída. Só vira "2 pagamentos" quando o extrato comporta mais de uma saída.
- Total da NF = `valorOriginal` da compra (`despesas-classificacao`). A rota `nf-entrada` volta vazia.
- Banco: `supabase/migrations/20261217_fin_regras_nf_parcela.sql` (`fin_cruzar_nf`, chamada por `fin_cruzar_sallamos`).
