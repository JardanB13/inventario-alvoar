-- Inventário Alvoar · estrutura v1 (a que já está em produção no Neon)
-- Só para referência: estas tabelas já existem. Tudo usa IF NOT EXISTS, então rodar de novo não muda nada.

CREATE TABLE IF NOT EXISTS inv_schema_versao (
  versao      INTEGER PRIMARY KEY,
  descricao   TEXT NOT NULL,
  aplicada_em TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS inv_produtos (
  codigo          VARCHAR(40) PRIMARY KEY,
  descricao       TEXT NOT NULL,
  armazem         VARCHAR(10),
  vida_util_dias  INTEGER,
  un_por_caixa    INTEGER,
  un_por_palete   INTEGER,
  atualizado_em   TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS inv_contagens (
  id               VARCHAR(64) PRIMARY KEY,      -- gerado no celular: reenviar não duplica
  inventario_data  DATE NOT NULL,
  conferente       VARCHAR(60) NOT NULL,
  armazem          VARCHAR(10) NOT NULL,
  pagina           INTEGER,
  numero           INTEGER,
  material         VARCHAR(40) NOT NULL,
  descricao        TEXT,
  item_novo        BOOLEAN NOT NULL DEFAULT FALSE,
  qtd_paletes      NUMERIC,
  qtd_caixas       NUMERIC,
  qtd_unidades     NUMERIC,
  validade         DATE,
  obs              TEXT,
  anotado_em       TIMESTAMPTZ,
  enviado_em       TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_inv_contagens_inventario_data ON inv_contagens (inventario_data);
CREATE INDEX IF NOT EXISTS ix_inv_contagens_validade ON inv_contagens (validade);

INSERT INTO inv_schema_versao (versao, descricao, aplicada_em)
VALUES (1, 'Base: produtos e contagens', now())
ON CONFLICT (versao) DO NOTHING;
