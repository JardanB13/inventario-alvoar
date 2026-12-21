"""Estrutura do banco, em versões. Cada versão só ACRESCENTA (tabelas, colunas, índices,
cadastros iniciais): nada é apagado nem alterado nas linhas que já existem.

O mesmo conteúdo, em SQL puro para rodar no Neon à mão, está em db/migracoes/.
"""
from __future__ import annotations

import json
from typing import Callable

from sqlalchemy import select

from . import banco as b
from .config import log

# Valores iniciais: são os mesmos que o app usava fixos no config.js
CONFERENTES_INICIAIS = ["Conferente 1", "Conferente 2"]
ARMAZENS_INICIAIS = [("FRIO", "Armazém frio", 1), ("SECO", "Armazém seco", 2)]
REGRAS_PADRAO = {"usoAtencao": 20, "usoCritico": 35, "diasCritico": 15, "diasAtencao": 45}


def _pg(conn) -> bool:
    return conn.dialect.name == "postgresql"


def _ins(conn, tabela):
    from sqlalchemy.dialects.postgresql import insert as pg_insert
    from sqlalchemy.dialects.sqlite import insert as sqlite_insert
    return pg_insert(tabela) if _pg(conn) else sqlite_insert(tabela)


def _colunas(conn, tabela: str) -> set[str]:
    if _pg(conn):
        q = "SELECT column_name FROM information_schema.columns WHERE table_name = %s"
        return {r[0] for r in conn.exec_driver_sql(q, (tabela,))}
    return {r[1] for r in conn.exec_driver_sql(f"PRAGMA table_info({tabela})")}


def _add_coluna(conn, tabela: str, coluna: str, tipo_pg: str, tipo_sqlite: str | None = None) -> None:
    if _pg(conn):
        conn.exec_driver_sql(f"ALTER TABLE {tabela} ADD COLUMN IF NOT EXISTS {coluna} {tipo_pg}")
    elif coluna not in _colunas(conn, tabela):
        conn.exec_driver_sql(f"ALTER TABLE {tabela} ADD COLUMN {coluna} {tipo_sqlite or tipo_pg}")


def _v1_base(conn) -> None:
    """Primeira versão em produção: produtos e contagens (com as colunas que entraram depois)."""
    b.produtos.create(conn, checkfirst=True)
    # contagens é criada já com as colunas v2 quando o banco é novo; num banco antigo,
    # as colunas v2 entram na versão 2.
    b.contagens.create(conn, checkfirst=True)
    for t, col, tipo in [("inv_produtos", "un_por_palete", "INTEGER"), ("inv_contagens", "pagina", "INTEGER"),
                         ("inv_contagens", "numero", "INTEGER"), ("inv_contagens", "qtd_paletes", "NUMERIC")]:
        _add_coluna(conn, t, col, tipo)


def _v2_estrutura(conn) -> None:
    """Cadastros de armazéns e conferentes, sessões de inventário, configuração no servidor,
    auditoria e exclusão lógica das contagens."""
    for t in (b.armazens, b.conferentes, b.inventarios, b.config, b.auditoria):
        t.create(conn, checkfirst=True)
    _add_coluna(conn, "inv_contagens", "inventario_id", "INTEGER")
    _add_coluna(conn, "inv_contagens", "atualizado_em", "TIMESTAMPTZ", "DATETIME")
    _add_coluna(conn, "inv_contagens", "excluido_em", "TIMESTAMPTZ", "DATETIME")
    _add_coluna(conn, "inv_contagens", "excluido_por", "VARCHAR(60)")
    conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS ix_inv_contagens_data_armazem ON inv_contagens (inventario_data, armazem)")
    conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS ix_inv_contagens_inventario_id ON inv_contagens (inventario_id)")
    conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS ix_inv_auditoria_quando ON inv_auditoria (quando)")

    agora = b.agora()
    for codigo, nome, ordem in ARMAZENS_INICIAIS:
        conn.execute(_ins(conn, b.armazens).values(codigo=codigo, nome=nome, ordem=ordem, ativo=True)
                     .on_conflict_do_nothing(index_elements=["codigo"]))
    for i, nome in enumerate(CONFERENTES_INICIAIS, start=1):
        conn.execute(_ins(conn, b.conferentes).values(nome=nome, ordem=i, ativo=True, criado_em=agora)
                     .on_conflict_do_nothing(index_elements=["nome"]))
    conn.execute(_ins(conn, b.config).values(chave="regras", valor=json.dumps(REGRAS_PADRAO), atualizado_em=agora)
                 .on_conflict_do_nothing(index_elements=["chave"]))


def _v3_recontagens(conn) -> None:
    """2ª e 3ª contagem dos itens que deram erro no Físico × Sistema."""
    b.recontagens.create(conn, checkfirst=True)


def _v4_ocultar(conn) -> None:
    """Inventários já feitos podem ser escondidos do painel (botão Limpar datas) sem apagar nada."""
    _add_coluna(conn, "inv_inventarios", "oculto", "BOOLEAN NOT NULL DEFAULT FALSE", "BOOLEAN NOT NULL DEFAULT 0")


VERSOES: list[tuple[int, str, Callable]] = [
    (1, "Base: produtos e contagens", _v1_base),
    (2, "Cadastros, sessões de inventário, configuração, auditoria e exclusão lógica", _v2_estrutura),
    (3, "2ª e 3ª contagem (recontagem dos itens com erro)", _v3_recontagens),
    (4, "Ocultar inventários já feitos do painel", _v4_ocultar),
]
VERSAO_ATUAL = VERSOES[-1][0]


def versao_aplicada(conn) -> int:
    b.schema_versao.create(conn, checkfirst=True)
    return conn.execute(select(b.schema_versao.c.versao).order_by(b.schema_versao.c.versao.desc()).limit(1)).scalar() or 0


def aplicar(engine=None) -> int:
    """Aplica as versões que faltam. Devolve a versão final."""
    engine = engine or b.engine
    with engine.begin() as conn:
        atual = versao_aplicada(conn)
        for versao, descricao, fn in VERSOES:
            if versao <= atual:
                continue
            log.info("Aplicando estrutura v%s: %s", versao, descricao)
            fn(conn)
            conn.execute(b.schema_versao.insert().values(versao=versao, descricao=descricao, aplicada_em=b.agora()))
            atual = versao
    return atual


def verificar(engine=None) -> int:
    """Só lê a versão, sem criar nada (quando MIGRACOES_AUTOMATICAS=0)."""
    from sqlalchemy import inspect
    engine = engine or b.engine
    if not inspect(engine).has_table("inv_schema_versao"):
        return 0
    with engine.connect() as conn:
        return conn.execute(select(b.schema_versao.c.versao).order_by(b.schema_versao.c.versao.desc()).limit(1)).scalar() or 0
