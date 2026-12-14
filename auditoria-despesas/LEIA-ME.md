# Auditoria de Despesas e OS

Tela aberta pelo card **Auditoria de Despesas e OS** do Portal e pelo item do mesmo nome no menu **Auditoria**
(`auditoria-despesas-patch.js`). Três abas:

- **⚑ Painel** — primeiro os **apontamentos de auditoria** (componente comum `rh-apontamentos.js`, recolhível, clique abre
  as despesas que compõem o achado), depois indicadores, onde estão os apontamentos (por relatório e por loja, clicáveis
  para filtrar), compras × manutenção, itens comprados por reembolso que o almoxarifado tinha e a fila de auditoria.
- **Relatórios de despesas** — cada relatório de reembolso auditado cupom a cupom: retenções, duplicidades, combustível ×
  agenda das OS, custo de ida do CD a cada loja, médias e plano de redução.
- **Ordens de serviço** — carteira do Globalthings (abertas × fechadas): custo previsto por OS, alertas de controle,
  prestadores, equipe, preços de material, retrabalho e cruzamento com os relatórios de despesas.

Dados no Supabase (`aud_despesas_relatorios`, `aud_os_carteira`), com acesso só para administrador, controladoria e
diretoria. Entram pelo botão **Importar arquivos** (ou arrastando para a tela), vários de uma vez: o **PDF do VExpenses**
("Despesas por Usuários"), lido no navegador por `leitor-vexpenses.js` com auditoria automática, ou o `.json` gerado na
auditoria detalhada (que o PDF não sobrescreve). As **Ordens de Serviço** do Globalthings (PDF "Listagem das Ordens de
Serviços" ou planilha OrdemServico, abertas e fechadas) e os **Colaboradores** (planilha ou PDF) também entram por ali:
`carteira-os.js` monta a carteira de OS no navegador (alertas, custo previsto, base das fechadas, prestadores, equipe,
agenda, feriados, retrabalho e duplicadas), e despesas e requisições passam a reconhecer OS já fechadas. Cada despesa pode ser ligada a uma OS (nº digitado ou "é esta" entre as OS
abertas da loja citada na observação; "loja 35" = 935), e a aba de OS mostra **Requisições × OS**.

**Fotos dos comprovantes:** na importação do PDF as fotos (imagens RGB sem transparência; molduras do layout têm
transparência) são extraídas no navegador, ligadas à despesa pela posição na página e guardadas no bucket privado
`aud-despesas-comprovantes` (`{relatório}/{despesa}_{n}.jpg`, só quem audita lê). Cada foto ganha uma impressão digital
(dHash): a mesma foto em duas despesas, no mesmo relatório ou em outro, vira achado alto.
**Leitura por IA:** a Edge Function `aud-despesas-ler-comprovante` lê a OS escrita à mão, os itens, o total, a data e
julga se os itens servem para a manutenção da OS (consulta a carteira de OS). Como no bot de Obras: primeiro os modelos
gratuitos do Google (segredo `GEMINI_API_KEY`) e o Claude (`ANTHROPIC_API_KEY`, pago) só de reserva. Sem nenhum dos dois
as fotos aparecem e o botão de leitura fica desligado.
**Almoxarifado:** `aud_almox_itens()` devolve o estoque e as entregas por loja (180 dias) do módulo Almoxarifado; cada
item lido no cupom é procurado ali (com saldo → "comprado por reembolso, mas o almoxarifado tinha"). Nenhum dado de auditoria fica neste
repositório (ver `.gitignore`). Ferramentas de geração ficam no repositório `sistema-de-auditoria` (`auditoria-despesas/ferramentas`).


## Requisições de material do almoxarifado × OS
- Aba **Requisições de material**: carregue a planilha "Requisição Material" (.xlsx) exportada do almoxarifado (botão próprio ou arrastando no quadro de importação). Fica guardada em `aud_req_material`; reimportar atualiza sem perder a revisão do auditor.
- O nº da OS vem do campo **Obs** da requisição (ou é vinculado à mão na tela). Sem ele, o sistema procura na carteira de OS a OS aberta da mesma loja, antes da requisição, com tipo de serviço compatível com o material (pontua quantidade e palavras da reclamação).
- Resultado por requisição: bate com a OS · não bate com a OS · sem nº de OS mas com OS compatível · sem OS compatível · manutenção sem loja/OS (CD) · consumo/limpeza (não é material de OS).
- Apontamentos extras: OS de outra loja, mesmo material pedido de novo para a loja em menos de 30 dias e material requisitado que também foi comprado por reembolso (±30 dias, mesma loja). Entram no Painel e têm Aprovar/Reprovar.

## Imprimir e salvar em PDF as divergências (`impressao.js`)
No quadro de cada apontamento (ex.: *Duplicadas no relatório*) e no de cada veículo: **🖨 Imprimir** e **⬇ PDF** no topo
(todas as divergências) e em cada linha (só aquela). Nas duplicadas cada par sai uma vez, com os dois comprovantes lado a lado,
os dados e a revisão de cada lado, o *por quê*, linhas de assinatura e a logo oficial (`logo-esposende.jpg`, mesma arte do
LOGO_B64 do almoxarifado). Imprimir usa o diálogo do navegador (A4); PDF é gerado com jsPDF e baixado direto.
Mesmo código do repositório sistema-de-auditoria: ao mudar lá, copiar `impressao.js` e `fotos-ia.js` para cá.
