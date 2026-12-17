-- Banco de dados do sistema de contagem de inventário (Supabase / Postgres)
-- Rode este arquivo inteiro em: Supabase > SQL Editor > New query > Run

-- Cadastro de produtos: dá a descrição ao conferente e a vida útil para a criticidade
create table if not exists public.produtos (
  codigo          text primary key,
  descricao       text not null,
  armazem         text check (armazem in ('FRIO', 'SECO')),
  vida_util_dias  integer check (vida_util_dias > 0),
  un_por_caixa    integer check (un_por_caixa > 0),
  atualizado_em   timestamptz not null default now()
);

-- Cada linha anotada por um conferente
create table if not exists public.contagens (
  id               uuid primary key,                -- gerado no celular: reenviar não duplica
  inventario_data  date not null,
  conferente       text not null,
  armazem          text not null,
  material         text not null,
  descricao        text,
  item_novo        boolean not null default false,
  qtd_caixas       numeric check (qtd_caixas >= 0),
  qtd_unidades     numeric check (qtd_unidades >= 0),
  validade         date,
  obs              text,
  anotado_em       timestamptz,                     -- hora em que o conferente anotou
  enviado_em       timestamptz not null default now(),
  constraint tem_quantidade check (qtd_caixas is not null or qtd_unidades is not null)
);
create index if not exists contagens_data_idx on public.contagens (inventario_data);
create index if not exists contagens_validade_idx on public.contagens (validade);

-- Segurança (RLS)
-- Conferentes usam o app sem login: podem LER produtos e INSERIR contagens. Não podem ler nem apagar contagens.
-- A analista entra com e-mail e senha (Authentication > Users) e pode tudo.
alter table public.produtos  enable row level security;
alter table public.contagens enable row level security;

drop policy if exists produtos_ler on public.produtos;
create policy produtos_ler on public.produtos for select to anon, authenticated using (true);
drop policy if exists produtos_analista on public.produtos;
create policy produtos_analista on public.produtos for all to authenticated using (true) with check (true);

drop policy if exists contagens_conferente_insere on public.contagens;
create policy contagens_conferente_insere on public.contagens for insert to anon, authenticated with check (true);
drop policy if exists contagens_analista on public.contagens;
create policy contagens_analista on public.contagens for all to authenticated using (true) with check (true);

-- Visão pronta para relatórios (Power BI, Excel): criticidade calculada no banco
create or replace view public.v_criticidade with (security_invoker = true) as
select c.*,
       coalesce(c.descricao, p.descricao)                         as descricao_final,
       (c.validade - current_date)                                as dias_para_vencer,
       case when p.vida_util_dias > 0
            then round(greatest(c.validade - current_date, 0)::numeric / p.vida_util_dias, 3) end as pct_vida_util,
       case when p.un_por_caixa > 0
            then coalesce(c.qtd_caixas, 0) * p.un_por_caixa + coalesce(c.qtd_unidades, 0) end    as qtd_total
from public.contagens c
left join public.produtos p on p.codigo = c.material;
