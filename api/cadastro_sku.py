"""Cadastro base da aba SKU da planilha de conciliação (dados/sku-produtos.csv).

Roda a cada início do servidor e só PREENCHE campos vazios: o que a analista
editar no app é mantido.
"""
from __future__ import annotations

import csv

from sqlalchemy import func

from . import banco as b
from .config import RAIZ, log

ARQUIVO = RAIZ / "dados" / "sku-produtos.csv"
ARMAZENS_VALIDOS = ("FRIO", "SECO")


def _inteiro_positivo(v) -> int | None:
    try:
        n = int(float(str(v).replace(",", ".")))
    except (TypeError, ValueError):
        return None
    return n if n > 0 else None


def ler_csv(arquivo=ARQUIVO) -> list[dict]:
    if not arquivo.exists():
        return []
    linhas, vistos = [], set()
    with open(arquivo, encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f, delimiter=";"):
            cod = (r.get("codigo") or "").strip()
            if not cod or cod in vistos:
                continue
            vistos.add(cod)
            arm = (r.get("armazem") or "").strip().upper()
            linhas.append({
                "codigo": cod,
                "descricao": (r.get("descricao") or "").strip() or cod,
                "un_por_caixa": _inteiro_positivo(r.get("un_por_caixa")),
                "un_por_palete": _inteiro_positivo(r.get("un_por_palete")),
                "vida_util_dias": _inteiro_positivo(r.get("vida_util_dias")),
                "armazem": arm if arm in ARMAZENS_VALIDOS else None,
            })
    return linhas


def carregar(engine=None) -> int:
    engine = engine or b.engine
    linhas = ler_csv()
    if not linhas:
        return 0
    agora = b.agora()
    for l in linhas:
        l["atualizado_em"] = agora
    p = b.produtos
    with engine.begin() as c:
        for i in range(0, len(linhas), 500):
            st = b.inserir(p).values(linhas[i:i + 500])
            st = st.on_conflict_do_update(index_elements=["codigo"], set_={
                k: func.coalesce(p.c[k], st.excluded[k])
                for k in ("descricao", "un_por_caixa", "un_por_palete", "vida_util_dias", "armazem")})
            c.execute(st)
    log.info("Cadastro SKU conferido: %s produtos", len(linhas))
    return len(linhas)
