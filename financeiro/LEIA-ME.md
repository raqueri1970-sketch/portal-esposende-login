# Auditoria Financeira (Contas a Pagar do Sallamo)

Cópia publicada da pasta `financeiro/` do repositório `sistema-de-auditoria` (documentação completa lá, em `financeiro/LEIA-ME.md`).
Aberta no Portal pelo `financeiro-patch.js` (menu Financeiro → Auditoria Financeira), com a mesma sessão do Portal.

Para atualizar: copie de novo `financeiro/index.html` e `financeiro/auditoria.js` do `sistema-de-auditoria` para cá. Não edite os arquivos aqui direto.

## 11/12/2026 · R26–R29 e títulos que sumiram do Sallamo
Fonte: `sistema-de-auditoria/auditoria-financeira/` (index.html e auditoria.js copiados de lá; leia o LEIA-ME e o ROTAS-SALLAMOS.md de lá).
- R29 Título sumiu do Sallamo: lista calculada no Supabase (`fin_titulos_removidos`, de hora em hora) e lida pela RPC `fin_titulos_removidos`.
- R26/R27/R28 ligam sozinhas quando a API nova do Sallamos (Gestão de API) estiver em uso; até lá o painel mostra "Base parcial".
- F03 Pagamento sem comprovação = R27, R28, R29, R13. F04 ganhou R17. F01 ganhou R26.

