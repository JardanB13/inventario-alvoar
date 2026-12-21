-- Inventário Alvoar · estrutura v4
-- "Limpar datas" esconde do painel os inventários já feitos. Nada é apagado.
-- SÓ ACRESCENTA uma coluna. Pode rodar mais de uma vez.

BEGIN;

ALTER TABLE inv_inventarios ADD COLUMN IF NOT EXISTS oculto BOOLEAN NOT NULL DEFAULT FALSE;

INSERT INTO inv_schema_versao (versao, descricao, aplicada_em)
VALUES (4, 'Ocultar inventários já feitos do painel', now())
ON CONFLICT (versao) DO NOTHING;

COMMIT;
