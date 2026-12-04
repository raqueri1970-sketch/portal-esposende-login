-- Evidências normalizadas de rescisão. A chave SHA-256 é calculada sobre
-- CNPJ, CPF e data de desligamento. Os TRCTs permanecem no navegador.
create table public.rh_rescisao_evidencias (
  chave text not null check (chave ~ '^[0-9a-f]{64}$'),
  tipo text not null check (tipo in ('pagamento', 'rubrica', 'cobertura', 'fgts')),
  referencia text not null check (length(trim(referencia)) between 1 and 150),
  titulo text not null default '' check (length(titulo) <= 160),
  rubrica text,
  data_evento date,
  centavos bigint check (centavos >= 0 and centavos < 1000000000000),
  esperado bigint check (esperado >= 0 and esperado < 1000000000000),
  status text not null,
  fonte text not null check (length(trim(fonte)) between 1 and 300),
  registrado_por uuid not null default auth.uid(),
  registrado_em timestamptz not null default now(),
  primary key (chave, tipo, referencia),
  check (
    (tipo = 'pagamento' and status in ('liquidado','estornado','pendente')
      and rubrica is null and data_evento is not null and centavos is not null and centavos > 0)
    or (tipo = 'rubrica' and status = 'validada' and rubrica is not null
      and rubrica ~ '^(provento|desconto)/[0-9]{2,4}([.][0-9]+)?$'
      and centavos is not null and referencia = 'Rubrica ' || rubrica)
    or (tipo = 'cobertura' and referencia = tipo and status = 'validada')
    or (tipo = 'fgts' and referencia = tipo and (
      status = 'dispensado' or (status = 'liquidado'
      and data_evento is not null and centavos is not null and esperado is not null)))
  )
);

-- A mesma referência de uma liquidação ou de um estorno só pode ser
-- atribuída a um vínculo. O índice também protege contra importações concorrentes.
create unique index rh_rescisao_evidencia_movimento_unico
  on public.rh_rescisao_evidencias (referencia)
  where tipo = 'pagamento';

alter table public.rh_rescisao_evidencias enable row level security;
revoke all on public.rh_rescisao_evidencias from public, anon, authenticated;
grant select on public.rh_rescisao_evidencias to authenticated;
grant insert (chave,tipo,referencia,titulo,rubrica,data_evento,centavos,esperado,status,fonte) on public.rh_rescisao_evidencias to authenticated;
grant update (chave,tipo,referencia,titulo,rubrica,data_evento,centavos,esperado,status,fonte) on public.rh_rescisao_evidencias to authenticated;
create policy rh_rescisao_evidencia_leitura on public.rh_rescisao_evidencias
  for select to authenticated using ((select public.portal_pode('rh')));
create policy rh_rescisao_evidencia_inclusao on public.rh_rescisao_evidencias
  for insert to authenticated with check ((select public.portal_pode('rh')));
create policy rh_rescisao_evidencia_atualizacao on public.rh_rescisao_evidencias
  for update to authenticated using ((select public.portal_pode('rh')))
  with check ((select public.portal_pode('rh')));

create function public.rh_rescisao_evidencia_carimbo()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.registrado_por := auth.uid();
  new.registrado_em := now();
  return new;
end;
$$;
revoke all on function public.rh_rescisao_evidencia_carimbo() from public, anon, authenticated;
create trigger rh_rescisao_evidencia_carimbo
  before insert or update on public.rh_rescisao_evidencias
  for each row execute function public.rh_rescisao_evidencia_carimbo();
