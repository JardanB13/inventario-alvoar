-- Inventário Alvoar · estrutura v2
-- Cadastros de armazéns e conferentes, sessões de inventário, configuração no servidor,
-- auditoria e exclusão lógica das contagens.
--
-- SÓ ACRESCENTA: cria tabelas e colunas novas e cadastra os valores iniciais.
-- Nenhuma linha existente é alterada ou apagada. Pode rodar mais de uma vez.
--
-- Duas formas de aplicar (escolha uma):
--   1) Automática: o servidor do Render aplica sozinho ao iniciar a versão nova (padrão).
--   2) Manual: no Render, defina MIGRACOES_AUTOMATICAS=0 e rode este arquivo no SQL Editor do Neon
--      (001_base.sql antes, se a tabela inv_schema_versao ainda não existir).

BEGIN;

CREATE TABLE IF NOT EXISTS inv_armazens (
  codigo    VARCHAR(10) PRIMARY KEY,           -- FRIO, SECO
  nome      VARCHAR(60) NOT NULL,
  deposito  VARCHAR(20),                       -- código do depósito no SAP (ex.: PACB)
  ordem     INTEGER NOT NULL DEFAULT 0,
  ativo     BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS inv_conferentes (
  id         SERIAL PRIMARY KEY,
  nome       VARCHAR(60) NOT NULL UNIQUE,      -- mesmo texto gravado em inv_contagens.conferente
  ordem      INTEGER NOT NULL DEFAULT 0,       -- define o link #conferente-N
  ativo      BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em  TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS inv_inventarios (
  id          SERIAL PRIMARY KEY,
  data        DATE NOT NULL,
  armazem     VARCHAR(10) NOT NULL,
  status      VARCHAR(10) NOT NULL DEFAULT 'aberto',   -- aberto | fechado
  aberto_em   TIMESTAMPTZ,
  fechado_em  TIMESTAMPTZ,
  observacao  TEXT,
  CONSTRAINT uq_inv_inventarios_data_armazem UNIQUE (data, armazem)
);

CREATE TABLE IF NOT EXISTS inv_config (
  chave          VARCHAR(40) PRIMARY KEY,      -- regras (pública) | exportacao (só analista)
  valor          TEXT NOT NULL,                -- JSON
  atualizado_em  TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS inv_auditoria (
  id        SERIAL PRIMARY KEY,
  quando    TIMESTAMPTZ NOT NULL,
  quem      VARCHAR(60) NOT NULL,              -- analista | nome do conferente | sistema
  acao      VARCHAR(40) NOT NULL,              -- excluir, restaurar, corrigir, fechar, reabrir…
  alvo      VARCHAR(40) NOT NULL,              -- contagem, inventario, produto, conferente, config
  alvo_id   VARCHAR(64),
  detalhe   TEXT                               -- JSON curto
);

ALTER TABLE inv_contagens ADD COLUMN IF NOT EXISTS inventario_id  INTEGER;       -- inv_inventarios.id
ALTER TABLE inv_contagens ADD COLUMN IF NOT EXISTS atualizado_em  TIMESTAMPTZ;   -- última correção
ALTER TABLE inv_contagens ADD COLUMN IF NOT EXISTS excluido_em    TIMESTAMPTZ;   -- exclusão lógica
ALTER TABLE inv_contagens ADD COLUMN IF NOT EXISTS excluido_por   VARCHAR(60);

CREATE INDEX IF NOT EXISTS ix_inv_contagens_data_armazem ON inv_contagens (inventario_data, armazem);
CREATE INDEX IF NOT EXISTS ix_inv_contagens_inventario_id ON inv_contagens (inventario_id);
CREATE INDEX IF NOT EXISTS ix_inv_auditoria_quando ON inv_auditoria (quando);

-- Valores iniciais (os mesmos que estavam fixos no config.js e no navegador da analista)
INSERT INTO inv_armazens (codigo, nome, ordem, ativo) VALUES
  ('FRIO', 'Armazém frio', 1, TRUE),
  ('SECO', 'Armazém seco', 2, TRUE)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO inv_conferentes (nome, ordem, ativo, criado_em) VALUES
  ('Conferente 1', 1, TRUE, now()),
  ('Conferente 2', 2, TRUE, now())
ON CONFLICT (nome) DO NOTHING;

INSERT INTO inv_config (chave, valor, atualizado_em)
VALUES ('regras', '{"usoAtencao": 20, "usoCritico": 35, "diasCritico": 15, "diasAtencao": 45}', now())
ON CONFLICT (chave) DO NOTHING;

INSERT INTO inv_schema_versao (versao, descricao, aplicada_em)
VALUES (2, 'Cadastros, sessões de inventário, configuração, auditoria e exclusão lógica', now())
ON CONFLICT (versao) DO NOTHING;

COMMIT;

-- Opcional, depois de conferir: liga as contagens antigas às sessões de inventário.
-- (O sistema funciona sem isto; a sessão também é ligada quando a analista fecha ou reabre.)
-- INSERT INTO inv_inventarios (data, armazem, status, aberto_em)
--   SELECT DISTINCT inventario_data, armazem, 'aberto', min(enviado_em) OVER (PARTITION BY inventario_data, armazem)
--   FROM inv_contagens
-- ON CONFLICT (data, armazem) DO NOTHING;
-- UPDATE inv_contagens c SET inventario_id = i.id
--   FROM inv_inventarios i
--   WHERE c.inventario_id IS NULL AND i.data = c.inventario_data AND i.armazem = c.armazem;
