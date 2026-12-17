-- Auditoria Financeira · conferência por NF e por parcela (17/12/2026)
-- 1) fin_parcelas_nf: NF, nº da parcela e baixas de cada parcela (rota nova contas-a-pagar-parcelas) para a tela.
-- 2) fin_cruzar_nf: regras "NF paga a mais", "parcela com 2 pagamentos" e "baixa repetida".
-- fin_cruzar_sallamos chama fin_cruzar_nf no fim (cron de hora em hora).

create or replace function public.fin_parcelas_nf(p_de date, p_ate date)
returns jsonb language sql stable security definer set search_path to 'public' as $f$
  -- linha: [compra, vencimento, parcela, pago, NF, rótulo da parcela, id, nº de baixas, total da compra]
  with t as materialized (
    select dados->>'codCompra' cc, max(nullif(dados->>'valorOriginal','')::numeric) vo
    from sallamos_registros where rota = 'despesas-classificacao' and removido_em is null group by 1)
  select coalesce(jsonb_agg(jsonb_build_array(x.cc, x.venc, x.vp, x.pg, x.nf, x.parc, x.id, x.nb, t.vo)), '[]'::jsonb)
  from (
    select r.id_registro id, r.dados#>>'{contasPagar,codCompra}' cc, left(r.dados->>'dataVencimento',10) venc,
           (r.dados->>'valorParcela')::numeric vp, coalesce(nullif(r.dados->>'valorPago','')::numeric,0) pg,
           nullif(trim(r.dados#>>'{contasPagar,docFiscal}'),'') nf,
           case when r.dados->>'descricao' ~* '^\s*renegocia' then 'Renegociação ' else '' end
             || coalesce(substring(r.dados->>'descricao' from '[Pp]arcela (\d+/\d+)'),
                         replace(substring(r.dados->>'descricao' from '[Pp]arcela (\d+ de \d+)'),' de ','/'), r.dados->>'numParcela', '') parc,
           case when jsonb_typeof(r.dados->'ContaPaga') = 'array' then jsonb_array_length(r.dados->'ContaPaga') else 0 end nb
    from sallamos_registros r
    where r.rota = 'contas-a-pagar-parcelas' and r.removido_em is null and public.fin_pode_auditar()
  ) x left join t using (cc)
  where x.venc between p_de::text and p_ate::text
$f$;
revoke all on function public.fin_parcelas_nf(date, date) from public, anon;
grant execute on function public.fin_parcelas_nf(date, date) to authenticated, service_role;

create or replace function public.fin_cruzar_nf()
returns integer language plpgsql security definer set search_path to 'public', 'pg_temp' as $f$
declare v_total integer;
begin
  drop table if exists _np, _nt, _ne, _nd;

  create temp table _np on commit drop as
  select r.id_registro id, d#>>'{contasPagar,codCompra}' cc, fin_so_digitos(d#>>'{contasPagar,fornecedor,cpf}') doc,
         trim(d#>>'{contasPagar,fornecedor,nome}') forn,
         upper(regexp_replace(regexp_replace(trim(d#>>'{contasPagar,fornecedor,nome}'), '^[0-9. ]+', ''), '\s+', ' ', 'g')) forn_n,
         nullif(trim(d#>>'{contasPagar,docFiscal}'),'') nf_txt,
         ltrim(regexp_replace(coalesce(d#>>'{contasPagar,docFiscal}',''),'\D','','g'),'0') nf,
         coalesce(d->>'descricao','') ~* '^\s*renegocia' reneg,
         coalesce(substring(d->>'descricao' from '[Pp]arcela (\d+/\d+)'), d->>'numParcela', '') parc,
         coalesce(nullif(d->>'valorParcela','')::numeric,0) vp, coalesce(nullif(d->>'valorPago','')::numeric,0) pg,
         left(d->>'dataVencimento',10) venc, d->>'statusPagamento' st,
         b.nb, b.soma, b.mn, b.mx, b.d1, b.d2, b.lista
  from sallamos_registros r cross join lateral (select r.dados d) x
  cross join lateral (
    select count(*)::int nb, sum((c->>'valor')::numeric) soma, min((c->>'valor')::numeric) mn, max((c->>'valor')::numeric) mx,
           min(left(c->>'data',10))::date d1, max(left(c->>'data',10))::date d2,
           string_agg(to_char(left(c->>'data',10)::date,'DD/MM/YYYY')||' '||fin_brl((c->>'valor')::numeric), ' + ' order by c->>'data') lista
    from jsonb_array_elements(case when jsonb_typeof(d->'ContaPaga')='array' then d->'ContaPaga' else '[]'::jsonb end) c) b
  where r.rota = 'contas-a-pagar-parcelas' and r.removido_em is null and d->>'statusPagamento' is distinct from 'Cancelado';
  create index on _np (cc); create index on _np (pg);

  create temp table _nt on commit drop as
  select dados->>'codCompra' cc, max(nullif(dados->>'valorOriginal','')::numeric) vo
  from sallamos_registros where rota = 'despesas-classificacao' and removido_em is null and coalesce(dados->>'statusPedido','') !~* 'cancel' group by 1;

  create temp table _ne on commit drop as
  select left(dados->>'dtposted',10)::date d, (dados->>'trnamt')::numeric v, upper(regexp_replace(coalesce(dados->>'memo',''),'\s+',' ','g')) m
  from sallamos_registros where rota = 'extratos-importados' and removido_em is null and coalesce(dados->>'dtposted','') ~ '^\d{4}-\d{2}-\d{2}';
  create index on _ne (v, d);
  analyze _np; analyze _ne;

  -- A) NF paga a mais: pagamentos (sem juros/multa da própria parcela) x total da NF.
  --    Parcela renegociada é SUBSTITUÍDA: o total usa as parcelas originais e os pagamentos da renegociação contam no lugar delas.
  --    NF lançada em duas compras iguais fica na regra SAL_NF_PAGA_EM_DUPLICIDADE.
  create temp table _nd on commit drop as
  with compra as (
    select p.cc, max(p.doc) doc, max(p.forn) forn, max(p.nf_txt) nf_txt,
           case when length(max(p.nf)) >= 3 and max(p.nf) !~ '^20[0-9]{2}$' then max(p.nf) else 'compra '||p.cc end chave,
           greatest(coalesce(sum(p.vp) filter (where not p.reneg),0), coalesce(max(t.vo),0)) total,
           sum(least(p.pg, p.vp)) principal, sum(p.pg) pago, sum(greatest(p.pg - p.vp,0)) juros,
           count(*) filter (where not p.reneg) n_orig, count(*) filter (where p.pg > 0) n_pag,
           min(p.pg) filter (where p.pg > 0) menor, max(p.d2) ult, count(*) filter (where p.reneg) n_reneg
    from _np p left join _nt t using (cc) group by p.cc)
  select doc, chave, max(forn) forn, max(nf_txt) nf_txt, sum(total) total, sum(principal) principal, sum(pago) pago, sum(juros) juros,
         sum(n_orig) n_orig, sum(n_pag) n_pag, sum(n_reneg) n_reneg, min(menor) menor, max(ult) ult, array_agg(cc order by cc) ccs,
         sum(principal) - sum(total) excesso
  from compra group by doc, chave
  having sum(total) > 0 and sum(principal) - sum(total) > greatest(50, sum(total) * 0.02)
     and sum(principal) - sum(total) >= min(menor) * 0.5;   -- abaixo de meia parcela é acréscimo de renegociação, não parcela a mais

  -- caso que entra aqui sai de "título pago acima do valor" (senão o mesmo dinheiro conta duas vezes)
  delete from fin_cruzamentos c where c.tipo = 'SAL_TITULO_PAGO_A_MAIOR'
     and exists (select 1 from _nd n where c.evidencia->>'compra' = any (n.ccs));
  delete from fin_cruzamentos where tipo in ('SAL_NF_PAGA_A_MAIS','SAL_PARCELA_2_PAGAMENTOS','SAL_BAIXA_REPETIDA');

  insert into fin_cruzamentos (tipo, certeza, sev, pessoa, cpf, valor, qtde, detalhe, evidencia)
  select 'SAL_NF_PAGA_A_MAIS', 'indicio', 'alta', n.forn, n.doc, n.excesso, n.n_pag,
         format('%s (compra %s): total %s em %s parcela(s), mas foram pagos %s em %s pagamento(s). Pago a mais: %s.%s%s%s',
                case when n.chave like 'compra %' then 'Compra sem nº de NF válido' else 'NF '||n.nf_txt end, array_to_string(n.ccs, ', '),
                fin_brl(n.total), n.n_orig, fin_brl(n.principal), n.n_pag, fin_brl(n.excesso),
                case when n.n_reneg > 0 then format(' Há %s parcela(s) de renegociação: elas substituem a original, e mesmo assim sobra pagamento.', n.n_reneg) else '' end,
                case when n.juros > 0 then ' Juros/multa fora da conta: '||fin_brl(n.juros)||'.' else '' end,
                coalesce(' ATENÇÃO, possível devolução a conferir: '||cr.txt||'.', ' Nenhum crédito do mesmo valor no extrato nos 45 dias seguintes.')),
         (select jsonb_agg(jsonb_build_object('nf', p.nf_txt, 'compra', p.cc, 'parcela', case when p.reneg then 'Renegociação ' else '' end||p.parc, 'situacao', p.st,
                   'vencimento', p.venc, 'valor_parcela', p.vp, 'valor_pago', p.pg, 'baixas', p.lista) order by p.venc, p.d1)
          from _np p where p.cc = any (n.ccs))
  from _nd n
  left join lateral (
    select string_agg(format('crédito de %s em %s (%s%s)', fin_brl(e.v), to_char(e.d,'DD/MM/YYYY'), e.m,
             coalesce((select ' = '||trim(max(s.dados->>'nome')) from sallamos_registros s where s.rota='auditoria-parceiros' and s.removido_em is null
                        and fin_so_digitos(s.dados->>'cpf') = substring(e.m from '(\d{11,14})\s*$')), '')), '; ' order by e.d) txt
    from _ne e where e.v between n.excesso - 0.01 and n.excesso + 0.01 and e.d between n.ult and n.ult + 45 and e.m !~ 'NAO EFETUADA') cr on true
  where not exists (select 1 from fin_cruzamentos c where c.tipo = 'SAL_NF_PAGA_EM_DUPLICIDADE' and c.cpf = n.doc
                      and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(c.evidencia)='array' then c.evidencia else '[]'::jsonb end) z where z->>'compra' = any (n.ccs)));

  -- B) Parcela com 2 ou mais baixas somando mais que a parcela, conferida no extrato.
  --    O banco devolve PIX recusado do arquivo de remessa ("DEVOLUCAO DE PIX NAO EFETUADA") e o financeiro paga de novo:
  --    são 2 baixas e 1 saída real. Só é pagamento em dobro se sobrarem 2 saídas depois de tirar devoluções e outros títulos.
  insert into fin_cruzamentos (tipo, certeza, sev, pessoa, cpf, valor, qtde, detalhe, evidencia)
  with k as (select * from _np where nb > 1 and soma > greatest(vp, pg) * 1.02 + 1),
  m as (
    select k.*, x.nom, x.anon, x.dev, o.mesmo, o.outros
    from k
    cross join lateral (
      select count(*) filter (where e.v < 0 and q.nomeado) nom,
             count(*) filter (where e.v < 0 and not q.nomeado and e.m ~ '^(PAGFOR|PAGAMENTO DE TITULO 3418)') anon,
             count(*) filter (where e.v > 0 and e.m ~ 'DEVOL|CANCELAMENTO') dev
      from _ne e cross join lateral (select
             position(trim(split_part(k.forn_n,' ',1)||' '||split_part(k.forn_n,' ',2)) in e.m) > 0
             or (length(k.doc) >= 11 and position(k.doc in e.m) > 0) nomeado) q
      where e.v in (k.mn, -k.mn) and e.d between k.d1 - 4 and k.d2 + 3) x
    cross join lateral (
      select count(*) filter (where p.doc = k.doc) mesmo, count(*) filter (where p.doc is distinct from k.doc) outros
      from _np p where p.pg = k.mn and p.id <> k.id and p.d2 between k.d1 - 4 and k.d2 + 3) o),
  c as (
    select m.*, case when mn <> mx then 2 else nom + greatest(anon - dev, 0) - mesmo end smax,
           nom + greatest(anon - dev - outros, 0) - mesmo smin, nom + anon = 0 sem_saida, soma - greatest(vp, pg) exc
    from m),
  r as (select c.*, case when smin >= 2 then 'dobro' when smax >= 2 or sem_saida then 'conferir' else 'repetida' end res from c)
  select case res when 'repetida' then 'SAL_BAIXA_REPETIDA' else 'SAL_PARCELA_2_PAGAMENTOS' end,
         case res when 'repetida' then 'controle' else 'indicio' end,
         case res when 'dobro' then 'alta' else 'media' end,
         forn, doc, exc, nb,
         format('Compra %s%s, parcela %s de %s com %s baixas: %s. %s', cc, coalesce(' (NF '||nf_txt||')',''), parc, fin_brl(vp), nb, lista,
           case res
             when 'dobro' then format('O extrato mostra %s saídas para esta parcela, já tirando devoluções e outros títulos: provável pagamento em dobro.', smin)
             when 'repetida' then case when dev > 0
               then 'O banco devolveu o primeiro PIX (não efetuado) e o pagamento foi refeito: 1 saída real. Estornar a baixa repetida no Sallamos.'
               else 'O extrato só comporta 1 saída para esta parcela. Estornar a baixa repetida no Sallamos.' end
             else case when sem_saida then 'Não localizei a saída no extrato com este valor. Conferir no banco.'
               else 'Há mais de uma saída deste valor no período e o extrato não traz o nome do favorecido. Conferir o comprovante.' end end),
         jsonb_build_object('nf', nf_txt, 'compra', cc, 'parcela', parc, 'vencimento', venc, 'valor_parcela', vp, 'valor_pago', pg, 'baixas', lista, 'soma_valor', soma,
           'saidas_com_nome', nom, 'saidas_sem_nome', anon, 'devolucoes_do_banco', dev, 'outros_titulos_mesmo_fornecedor', mesmo, 'outros_titulos_mesmo_preco', outros)
  from r;

  select count(*) into v_total from fin_cruzamentos where tipo in ('SAL_NF_PAGA_A_MAIS','SAL_PARCELA_2_PAGAMENTOS','SAL_BAIXA_REPETIDA');
  return v_total;
end $f$;
revoke all on function public.fin_cruzar_nf() from public, anon, authenticated;

-- fin_cruzar_sallamos passa a chamar as regras novas no fim
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.fin_cruzar_sallamos'::regproc);
  if position('fin_cruzar_nf' in d) = 0 then
    n := replace(d, E'  return v_total;\nend', E'  v_total := v_total + public.fin_cruzar_nf();\n  return v_total;\nend');
    if n = d then raise exception 'ponto de chamada nao encontrado em fin_cruzar_sallamos'; end if;
    execute n;
  end if;
end $$;
revoke all on function public.fin_cruzar_sallamos() from public, anon, authenticated;
