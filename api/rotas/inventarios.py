"""Sessões de inventário: uma por data + armazém. A analista fecha quando terminou a
conferência; com a sessão fechada, o servidor recusa linhas novas ou corrigidas."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import and_, func, select, update

from .. import banco as b
from ..esquemas import MudaInventario
from ..seguranca import exige_analista

rota = APIRouter(prefix="/api")


def garantir_sessoes(conn, chaves: set[tuple[date, str]]) -> dict[tuple[date, str], dict]:
    """Abre (se ainda não existir) a sessão de cada data + armazém e devolve id e status."""
    if not chaves:
        return {}
    agora = b.agora()
    st = b.inserir(b.inventarios).values([{"data": d, "armazem": a, "status": "aberto", "aberto_em": agora} for d, a in chaves])
    conn.execute(st.on_conflict_do_nothing(index_elements=["data", "armazem"]))
    datas = {d for d, _ in chaves}
    linhas = conn.execute(select(b.inventarios.c.id, b.inventarios.c.data, b.inventarios.c.armazem, b.inventarios.c.status)
                          .where(b.inventarios.c.data.in_(datas))).all()
    return {(r.data, r.armazem): {"id": r.id, "status": r.status} for r in linhas if (r.data, r.armazem) in chaves}


@rota.get("/inventarios", dependencies=[Depends(exige_analista)])
def listar_inventarios():
    """Sessões com o resumo de cada conferente (linhas e último envio)."""
    ct = b.contagens
    with b.engine.connect() as c:
        sessoes = [b.para_json(r) for r in c.execute(select(b.inventarios).order_by(b.inventarios.c.data.desc(), b.inventarios.c.armazem))]
        resumo = c.execute(
            select(ct.c.inventario_data, ct.c.armazem, ct.c.conferente, func.count().label("linhas"), func.max(ct.c.enviado_em).label("ultimo_envio"))
            .where(ct.c.excluido_em.is_(None))
            .group_by(ct.c.inventario_data, ct.c.armazem, ct.c.conferente)).all()
    por_sessao: dict[tuple[str, str], list] = {}
    for r in resumo:
        d = b.para_json(r)
        por_sessao.setdefault((d["inventario_data"], d["armazem"]), []).append(
            {"conferente": d["conferente"], "linhas": d["linhas"], "ultimo_envio": d["ultimo_envio"]})
    # Contagens antigas (antes das sessões existirem) aparecem como sessões abertas sem id
    conhecidas = {(s["data"], s["armazem"]) for s in sessoes}
    for (d, a) in por_sessao:
        if (d, a) not in conhecidas:
            sessoes.append({"id": None, "data": d, "armazem": a, "status": "aberto", "aberto_em": None, "fechado_em": None, "observacao": None})
    for s in sessoes:
        s["conferentes"] = sorted(por_sessao.get((s["data"], s["armazem"]), []), key=lambda x: x["conferente"])
    return sorted(sessoes, key=lambda s: (s["data"], s["armazem"]), reverse=True)


def _muda_status(data: date, armazem: str, status: str, obs: str | None):
    armazem = armazem.upper()
    with b.engine.begin() as c:
        sessao = garantir_sessoes(c, {(data, armazem)})[(data, armazem)]
        valores = {"status": status, "fechado_em": b.agora() if status == "fechado" else None}
        if obs is not None:
            valores["observacao"] = obs
        c.execute(update(b.inventarios).where(b.inventarios.c.id == sessao["id"]).values(**valores))
        # liga as linhas antigas desta data + armazém à sessão
        c.execute(update(b.contagens).where(and_(b.contagens.c.inventario_data == data, b.contagens.c.armazem == armazem,
                                                 b.contagens.c.inventario_id.is_(None))).values(inventario_id=sessao["id"]))
        b.registrar(c, "analista", "fechar" if status == "fechado" else "reabrir", "inventario", sessao["id"], data=data, armazem=armazem)
    return {"id": sessao["id"], "status": status}


@rota.post("/inventarios/{data}/{armazem}/fechar", dependencies=[Depends(exige_analista)])
def fechar(data: date, armazem: str, dados: MudaInventario | None = None):
    return _muda_status(data, armazem, "fechado", dados.observacao if dados else None)


@rota.post("/inventarios/{data}/{armazem}/reabrir", dependencies=[Depends(exige_analista)])
def reabrir(data: date, armazem: str, dados: MudaInventario | None = None):
    return _muda_status(data, armazem, "aberto", dados.observacao if dados else None)
