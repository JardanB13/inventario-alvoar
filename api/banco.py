"""Conexão e tabelas. Todas as tabelas têm o prefixo inv_ para conviver no mesmo banco
dos outros sistemas (controle-paletes, disponibilidade-frota).

Modelo de dados (detalhes em docs/modelo-de-dados.md):

    inv_armazens      FRIO, SECO (+ código do depósito na planilha de totalização)
    inv_conferentes   quem conta (Conferente 1, Conferente 2…)
    inv_produtos      cadastro SKU: vida útil, un/caixa, un/palete
    inv_inventarios   uma sessão por data + armazém, aberta ou fechada pela analista
    inv_contagens     cada linha da folha (Pág, Nº, código, palete, caixas, unid., validade)
    inv_recontagens   2ª e 3ª contagem dos itens com erro (corrigem a 1ª contagem)
    inv_config        regras de criticidade e dados de exportação da analista
    inv_auditoria     quem fez o quê: exclusões, correções, fechamentos
    inv_schema_versao versões de estrutura já aplicadas
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import (Boolean, Column, Date, DateTime, Index, Integer, MetaData, Numeric, String, Table, Text,
                        UniqueConstraint, create_engine, false)
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from .config import url_banco

engine = create_engine(url_banco(), pool_pre_ping=True, future=True)
EH_PG = engine.dialect.name == "postgresql"
meta = MetaData()


def agora() -> datetime:
    return datetime.now(timezone.utc)


# ---------- cadastros ----------
armazens = Table(
    "inv_armazens", meta,
    Column("codigo", String(10), primary_key=True),       # FRIO, SECO
    Column("nome", String(60), nullable=False),
    Column("deposito", String(20)),                         # código do depósito no SAP (ex.: PACB)
    Column("ordem", Integer, nullable=False, default=0),
    Column("ativo", Boolean, nullable=False, default=True),
)

conferentes = Table(
    "inv_conferentes", meta,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("nome", String(60), nullable=False, unique=True),  # é o mesmo texto gravado em inv_contagens.conferente
    Column("ordem", Integer, nullable=False, default=0),
    Column("ativo", Boolean, nullable=False, default=True),
    Column("criado_em", DateTime(timezone=True)),
)

produtos = Table(
    "inv_produtos", meta,
    Column("codigo", String(40), primary_key=True),
    Column("descricao", Text, nullable=False),
    Column("armazem", String(10)),
    Column("vida_util_dias", Integer),
    Column("un_por_caixa", Integer),
    Column("un_por_palete", Integer),
    Column("atualizado_em", DateTime(timezone=True)),
)

# ---------- inventário ----------
inventarios = Table(
    "inv_inventarios", meta,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("data", Date, nullable=False),
    Column("armazem", String(10), nullable=False),
    Column("status", String(10), nullable=False, default="aberto"),  # aberto | fechado
    Column("aberto_em", DateTime(timezone=True)),
    Column("fechado_em", DateTime(timezone=True)),
    Column("observacao", Text),
    # v4: "Limpar datas" só esconde do painel o inventário já feito; nada é apagado
    Column("oculto", Boolean, nullable=False, default=False, server_default=false()),
    UniqueConstraint("data", "armazem", name="uq_inv_inventarios_data_armazem"),
)

contagens = Table(
    "inv_contagens", meta,
    Column("id", String(64), primary_key=True),  # gerado no celular: reenviar não duplica
    Column("inventario_data", Date, nullable=False, index=True),
    Column("conferente", String(60), nullable=False),
    Column("armazem", String(10), nullable=False),
    Column("pagina", Integer),            # página da folha
    Column("numero", Integer),            # Nº da linha na folha
    Column("material", String(40), nullable=False),
    Column("descricao", Text),
    Column("item_novo", Boolean, nullable=False, default=False),
    Column("qtd_paletes", Numeric),
    Column("qtd_caixas", Numeric),
    Column("qtd_unidades", Numeric),
    Column("validade", Date, index=True),
    Column("obs", Text),
    Column("anotado_em", DateTime(timezone=True)),
    Column("enviado_em", DateTime(timezone=True), nullable=False),
    # v2
    Column("inventario_id", Integer),                   # inv_inventarios.id (linhas antigas ficam vazias)
    Column("atualizado_em", DateTime(timezone=True)),   # última correção enviada pelo conferente
    Column("excluido_em", DateTime(timezone=True)),     # exclusão lógica: a linha continua no banco
    Column("excluido_por", String(60)),                 # analista ou o nome do conferente
    Index("ix_inv_contagens_data_armazem", "inventario_data", "armazem"),
)

# v3: 2ª e 3ª contagem dos itens que deram erro no Físico × Sistema
recontagens = Table(
    "inv_recontagens", meta,
    Column("id", String(64), primary_key=True),          # gerado no painel: salvar de novo não duplica
    Column("inventario_data", Date, nullable=False),
    Column("armazem", String(10), nullable=False),
    Column("material", String(40), nullable=False),
    Column("descricao", Text),
    Column("validade", Date),                            # vazio = linhas sem validade
    Column("rodada", Integer, nullable=False),           # 2 = 2ª contagem, 3 = 3ª contagem
    Column("qtd_paletes", Numeric),
    Column("qtd_caixas", Numeric),
    Column("qtd_unidades", Numeric),
    Column("obs", Text),
    Column("status", String(12), nullable=False, default="aberta"),  # aberta | corrigida
    Column("criado_em", DateTime(timezone=True), nullable=False),
    Column("atualizado_em", DateTime(timezone=True)),
    Column("corrigido_em", DateTime(timezone=True)),
    Column("excluido_em", DateTime(timezone=True)),
    # um item (data + armazém + material + validade) tem no máximo uma linha por rodada: a API garante
    # (validade vazia não entra bem num índice único do PostgreSQL)
    Index("ix_inv_recontagens_data_armazem", "inventario_data", "armazem"),
)

# ---------- apoio ----------
config = Table(
    "inv_config", meta,
    Column("chave", String(40), primary_key=True),   # regras (pública) | exportacao (só analista)
    Column("valor", Text, nullable=False),           # JSON
    Column("atualizado_em", DateTime(timezone=True)),
)

auditoria = Table(
    "inv_auditoria", meta,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("quando", DateTime(timezone=True), nullable=False),
    Column("quem", String(60), nullable=False),       # analista | nome do conferente | sistema
    Column("acao", String(40), nullable=False),       # excluir, restaurar, corrigir, fechar, reabrir…
    Column("alvo", String(40), nullable=False),       # contagem, inventario, produto, conferente, config
    Column("alvo_id", String(64)),
    Column("detalhe", Text),                          # JSON curto
)

schema_versao = Table(
    "inv_schema_versao", meta,
    Column("versao", Integer, primary_key=True),
    Column("descricao", Text, nullable=False),
    Column("aplicada_em", DateTime(timezone=True), nullable=False),
)


# ---------- utilitários ----------
def inserir(tabela):
    """INSERT com ON CONFLICT para PostgreSQL e SQLite."""
    return pg_insert(tabela) if EH_PG else sqlite_insert(tabela)


def para_json(linha) -> dict[str, Any]:
    d = dict(linha._mapping)
    for k, v in d.items():
        if isinstance(v, datetime):
            d[k] = (v if v.tzinfo else v.replace(tzinfo=timezone.utc)).isoformat()
        elif isinstance(v, date):
            d[k] = v.isoformat()
        elif isinstance(v, Decimal):
            d[k] = float(v)
    return d


def _serial(v):
    if isinstance(v, Decimal):
        return float(v)
    if isinstance(v, (date, datetime)):
        return v.isoformat()
    return str(v)


def registrar(conn, quem: str, acao: str, alvo: str, alvo_id: Any = None, **detalhe) -> None:
    """Grava uma linha na auditoria dentro da mesma transação da mudança."""
    conn.execute(auditoria.insert().values(
        quando=agora(), quem=(quem or "sistema")[:60], acao=acao, alvo=alvo,
        alvo_id=None if alvo_id is None else str(alvo_id)[:64],
        detalhe=json.dumps(detalhe, ensure_ascii=False, default=_serial) if detalhe else None))
