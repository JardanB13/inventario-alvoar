-- Inventário Alvoar · estrutura v3
-- 2ª e 3ª contagem: a analista reconta só os itens que deram erro no Físico × Sistema
-- e, ao clicar em Corrigir, a recontagem substitui as linhas da 1ª contagem.
--
-- SÓ ACRESCENTA: cria a tabela nova. Nenhuma linha existente é alterada ou apagada. Pode rodar mais de uma vez.
-- Aplicação automática pelo servidor (padrão) ou manual no SQL Editor do Neon (com MIGRACOES_AUTOMATICAS=0).

BEGIN;

CREATE TABLE IF NOT EXISTS inv_recontagens (
  id               VARCHAR(64) PRIMARY KEY,     -- gerado no painel: salvar de novo não duplica
  inventario_data  DATE NOT NULL,
  armazem          VARCHAR(10) NOT NULL,
  material         VARCHAR(40) NOT NULL,
  descricao        TEXT,
  validade         DATE,                        -- vazio = linhas sem validade
  rodada           INTEGER NOT NULL,            -- 2 = 2ª contagem, 3 = 3ª contagem
  qtd_paletes      NUMERIC,
  qtd_caixas       NUMERIC,
  qtd_unidades     NUMERIC,
  obs              TEXT,
  status           VARCHAR(12) NOT NULL DEFAULT 'aberta',  -- aberta | corrigida
  criado_em        TIMESTAMPTZ NOT NULL,
  atualizado_em    TIMESTAMPTZ,
  corrigido_em     TIMESTAMPTZ,
  excluido_em      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ix_inv_recontagens_data_armazem ON inv_recontagens (inventario_data, armazem);

INSERT INTO inv_schema_versao (versao, descricao, aplicada_em)
VALUES (3, '2ª e 3ª contagem (recontagem dos itens com erro)', now())
ON CONFLICT (versao) DO NOTHING;

COMMIT;
