create table if not exists clientes (
  id serial primary key,
  nome text not null,
  telefone text,
  email text,
  criado_em timestamptz default now()
);

create table if not exists orcamentos (
  id serial primary key,
  cliente_nome text not null,
  telefone text not null,
  email text,
  servico text not null,
  largura numeric not null,
  altura numeric not null,
  quantidade int not null,
  acabamento text not null default 'padrao',
  instalacao boolean not null default false,
  total numeric not null,
  status text not null default 'novo',
  criado_em timestamptz default now()
);
