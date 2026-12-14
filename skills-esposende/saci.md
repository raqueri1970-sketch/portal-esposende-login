# SACI
Usar a base/buscador SACI para pares casados. Responder total por loja, marca e item quando suportado. Validar duplicidades e normalização da loja. Cruzar com inventário e ajuste quando a pergunta envolver recorrência ou estoque.

## Conta oficial — Saci na Rede (Controladoria, 17/11/2026)
- **Saci na Rede = Pé Direito + Pé Esquerdo + Enviados 2026** (abas do D1.xlsx) = pés reais que precisamos casar.
- **Casados é histórico e NÃO sai da conta**: a aba Casados traz PARES já resolvidos (10.217 pares = 20.434 pés).
- Total de saci recebido = Saci na Rede + pés casados; taxa de casamento = pés casados ÷ total recebido.
- Linha "Total" do rodapé de cada aba não entra. Enviados 2026: custo/venda unitários × Qtde; Direito/Esquerdo: venda = Pdv_Unitario × Qtd.
- Base 17/11/2026: 5.753 + 5.276 + 8.487 = 19.516 pés a casar. Patch: `saci-rede-patch.js` (nuvem: portal_sync `saci_rede`).
- Ranking por Regional e Ranking de Lojas: vêm da aba **Enviados 2026** (coluna Origem = loja), porque a "Loja Origem" de Direito/Esquerdo vem vazia. Regional = mapa de regionais carregado no módulo (REGIONAL.xlsx); loja sem regional aparece em "(Sem regional)" com aviso. Casados não tem loja → "—" nos cards de casados por loja.

## Remessas das Lojas — Direito × Esquerdo × base D1 (Auditoria, 14/12/2026)
- Planilhas simples vindas do D1: **Pés Direitos** e **Pés Esquerdos** (CÓDIGO | LOJA, título na 1ª linha) e **Casados na Mesma Loja** (Códigos | Lojas | Observações; cada linha = 1 par). Antes caíam no "Saci por Loja" e gravavam 0 linhas (o leitor só aceitava a coluna "Produto").
- Patch `saci-remessas-patch.js` (nuvem: portal_sync `saci_remessas`, lotes + conferências; acumula remessas, a do mês seguinte cruza com as anteriores). Reconhece as planilhas no botão do bloco ou no upload normal do módulo.
- Casamento pelo código de barras, cada pé uma vez, nesta ordem: **1. mesma loja** (direito e esquerdo do mesmo código da mesma loja em envios separados = a loja tinha o par; apontamento de gravidade alta) → **2. entre lojas** → **3. base D1** (D1.xlsx carregado no módulo; essa base não tem loja). Sobra = aguardando par.
- Todo casamento entra **A confirmar**; a equipe marca ✅ Confirmado / ✖ Não confere (com data e usuário).
- Relatórios: apontamentos (1ª seção), ranking de lojas (pares mandados separados + casados na loja na separação manual = falhas), impressão com logo, PDF e Excel (aba Apontamentos primeiro). Listas por marca.
- Base 14/12/2026: 2.399 direitos + 2.472 esquerdos + 90 casados na loja → 70 pares da mesma loja mandados separados (21 lojas), 360 entre lojas, 1.094 com a base D1 (ago/2026), 2.917 sem par; 2.833 pés com código fora do D1.xlsx de ago/2026 (sem descrição/custo até carregar um D1 novo).
