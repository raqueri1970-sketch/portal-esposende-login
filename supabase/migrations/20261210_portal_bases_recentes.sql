-- Bases únicas do Portal (bases-hub.js, 10/12/2026).
-- Última planilha de cada base de uso comum (funcionários ativos, loja → regional, cadastro de lojas), gravada por
-- QUALQUER módulo que a receber, para os módulos que guardam a base dentro da própria carga (ex.: Descontos de
-- Funcionários) oferecerem "usar a base mais nova do Portal" sem a pessoa ter de carregar o arquivo de novo.
-- dados_gz = JSON gzip+base64 das linhas da aba a partir do cabeçalho ({aba, linhas:[[...],...]}).
-- A folha não entra aqui: ela já tem a própria tabela (rh_folhas_competencias, CPF mascarado).
create table if not exists public.portal_bases_recentes (
  tipo text primary key check (tipo in ('ativos', 'regionais', 'lojas')),
  arquivo text not null,
  hash text not null,
  linhas integer not null default 0,
  dados_gz text not null,
  origem text,
  enviado_por uuid default auth.uid(),
  enviado_por_email text default (auth.jwt() ->> 'email'),
  enviado_em timestamptz not null default now()
);

alter table public.portal_bases_recentes enable row level security;

drop policy if exists portal_bases_recentes_ler on public.portal_bases_recentes;
create policy portal_bases_recentes_ler on public.portal_bases_recentes for select to authenticated
  using ((select public.portal_is_staff()) or (select public.portal_pode('rh')));

drop policy if exists portal_bases_recentes_gravar on public.portal_bases_recentes;
create policy portal_bases_recentes_gravar on public.portal_bases_recentes for insert to authenticated
  with check ((select public.portal_is_staff()) or (select public.portal_pode('rh')));

drop policy if exists portal_bases_recentes_trocar on public.portal_bases_recentes;
create policy portal_bases_recentes_trocar on public.portal_bases_recentes for update to authenticated
  using ((select public.portal_is_staff()) or (select public.portal_pode('rh')))
  with check ((select public.portal_is_staff()) or (select public.portal_pode('rh')));

-- quem regrava passa a ser o autor (o default só vale no insert)
create or replace function public.portal_bases_recentes_autor() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  new.enviado_por := auth.uid();
  new.enviado_por_email := auth.jwt() ->> 'email';
  new.enviado_em := now();
  return new;
end $$;
drop trigger if exists portal_bases_recentes_autor on public.portal_bases_recentes;
create trigger portal_bases_recentes_autor before insert or update on public.portal_bases_recentes
  for each row execute function public.portal_bases_recentes_autor();

revoke all on public.portal_bases_recentes from anon;
grant select, insert, update on public.portal_bases_recentes to authenticated;
