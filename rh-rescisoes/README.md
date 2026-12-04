# Auditoria de rescisões

A Central de Auditoria RH carrega **Auditoria → Rescisões** pelo patch registrado no Portal. Na tela, importe TRCTs em PDF e clique no nome do colaborador para inspecionar as verbas e as fontes. O lote e os PDFs ficam em memória na aba. Use **Exportar Excel** ou **Imprimir / PDF** para guardar o relatório.

A leitura usa PDF.js e, em páginas sem texto suficiente, OCR em português no navegador. O OCR exige conferência do PDF original. O relatório inclui a página das rubricas e indica campos ausentes, versões do mesmo vínculo e divergências de valores.

## Bases

A tela lê as competências da Central de Auditoria RH, o histórico de Faltas e Atrasos, os registros do Crediário e as campanhas do Fechamento de Rescisão. A folha mensal fornece o vínculo e o salário de referência. A comparação por rubrica exige um registro identificado como rescisório. O espelho informa as ocorrências com as datas e distingue o saldo do fechamento do saldo no dia da saída. O extrato de crediário informa parcelas e baixas e distingue o saldo estimado da rubrica rescisória registrada.

A matrícula auxilia o vínculo. Retorno bancário, memória independente e FGTS são associados ao CNPJ, CPF e data de desligamento. A conciliação usa valores em centavos, identifica pagamentos parciais, estornos e a data do crédito. Ausência de evidência gera pendência.

### Registro de evidências complementares

Aplique a migration `rh_rescisao_evidencias` antes de ativar o recurso e use **Bases complementares → Baixar modelo CSV**. O arquivo usa ponto e vírgula, valores com vírgula decimal e datas ISO ou dia/mês/ano. Cada linha requer CNPJ, CPF, desligamento, tipo, referência, status e fonte.

| Tipo | Campos | Status |
|---|---|---|
| `pagamento` | Data do movimento, valor positivo e identificador bancário único da liquidação ou do estorno. | `liquidado`, `estornado` ou `pendente` |
| `rubrica` | Valor esperado segundo memória independente do DP. Informe o código do TRCT com a categoria, como `provento/50` ou `desconto/112.1`. Inclua verbas devidas que possam ter sido omitidas do termo. | `validada` |
| `cobertura` | Referência da memória que cobre todas as verbas aplicáveis do vínculo. | `validada` |
| `fgts` | Guia quitada, data, valor recolhido e esperado. Para dispensa, informe a justificativa na fonte ou na referência. | `liquidado` ou `dispensado` |

Uma reimportação atualiza a evidência pela chave do vínculo, tipo e referência. O banco reserva cada referência de movimento para um único vínculo. Utilize uma referência estável do retorno, como o identificador do crédito ou estorno. A apuração do prazo usa os dez dias do [art. 477, § 6º, da CLT](https://www.planalto.gov.br/ccivil_03/decreto-lei/del5452compilado.htm), a partir da data de afastamento registrada. Eventuais exceções ficam para conferência do responsável.

O CSV é o adaptador para a base bancária nesta versão. O retorno original por banco, as tabelas tributárias, as convenções coletivas e os cálculos de férias e médias dependem de fontes validadas para cada caso. Use a memória independente do DP para comparar esses valores. O resultado mostra a cobertura de cada fonte.

## Verificação local

```sh
node --test rh-rescisoes/core.test.mjs
```
