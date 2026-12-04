# Visão integrada da Central de Auditoria RH

A visão integrada abre as telas de ponto, crediário, descontos, comissões e rescisões pelo menu de RH. Os atalhos reutilizam as telas e as permissões de origem. A integração é instalada pelo patch do Portal e afeta somente o iframe da Central de Auditoria RH. Os menus e arquivos dos módulos de origem permanecem disponíveis.

## Cobertura de dados

A cobertura por mês compara as competências publicadas da folha, o período de fechamento do espelho e a folha carregada no Crediário. O quadro de fontes informa a data da última atualização consultada. Cadastros sem registros visíveis ou sem acesso aparecem como tal. Para as rescisões, a cobertura efetiva é verificada novamente para cada vínculo.

O TRCT é cruzado com o espelho de ponto pelo nome e pela matrícula, usando a data do desligamento para incluir as ocorrências. A ficha apresenta as faltas, faltas no banco, atrasos, datas com atestado, afastamentos e a data de referência do saldo de horas. O sistema sinaliza quando for necessário o saldo no dia da saída.

O Crediário relaciona compras, baixas, histórico de descontos em folha e lançamentos rescisórios do vínculo. Indícios de desconto repetido mostram documento, parcela, valor e data da baixa. A tela distingue o desconto registrado e as parcelas sem baixa integral. A autorização e o saldo final ficam sujeitos à evidência do caso.

O líquido pago continua vinculado ao retorno bancário. A memória independente do Departamento Pessoal cobre os valores que exigem regras e dados adicionais.

## Verificação

```sh
node --test rh-integrada/central.test.mjs rh-rescisoes/core.test.mjs
```
