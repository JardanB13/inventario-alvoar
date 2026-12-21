"""2ª e 3ª contagem. Depois do Físico × Sistema, a analista reconta só os itens com erro.
Ao clicar em Corrigir, a última recontagem de cada item substitui as linhas da 1ª contagem:
as linhas originais saem do painel por exclusão lógica (ficam no histórico e podem ser
restauradas) e cada conferente ganha uma linha com a quantidade recontada."""
from __future__ import annotations

import hashlib
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import and_, select, update

from .. import banco as b
from ..config import MAX_LINHAS_ENVIO
from ..esquemas import CorrigirRecontagem, Recontagem
from ..seguranca import exige_analista
from .inventarios import garantir_sessoes

rota = APIRouter(prefix="/api", dependencies=[Depends(exige_analista)])
rc = b.recontagens
ct = b.contagens
QTDS = ("qtd_paletes", "qtd_caixas", "qtd_unidades")


def _mesma_validade(col, validade: Optional[date]):
    return col.is_(None) if validade is None else col == validade


def _tem_qtd(r) -> bool:
    return any(getattr(r, k) is not None for k in QTDS)


def id_linha_corrigida(data: date, armazem: str, material: str, validade: Optional[date], conferente: str) -> str:
    """Sempre o mesmo id para o mesmo item e conferente: corrigir de novo atualiza a linha, não duplica."""
    chave = f"{data}|{armazem}|{material}|{validade or ''}|{conferente}"
    return "rec-" + hashlib.sha1(chave.encode()).hexdigest()[:40]


@rota.get("/recontagens")
def listar_recontagens(data: Optional[date] = None, armazem: Optional[str] = None):
    q = select(rc).where(rc.c.excluido_em.is_(None)).order_by(rc.c.material, rc.c.validade, rc.c.rodada)
    if data:
        q = q.where(rc.c.inventario_data == data)
    if armazem:
        q = q.where(rc.c.armazem == armazem.upper())
    with b.engine.connect() as c:
        return [b.para_json(r) for r in c.execute(q)]


@rota.post("/recontagens")
def salvar_recontagens(lista: list[Recontagem]):
    """Cria ou atualiza. Um item tem no máximo uma linha por rodada: se já existir outra com o
    mesmo item e rodada, ela é atualizada. Mudar a quantidade reabre um item já corrigido."""
    if len(lista) > MAX_LINHAS_ENVIO:
        raise HTTPException(413, f"Envie no máximo {MAX_LINHAS_ENVIO} linhas por vez")
    agora = b.agora()
    salvos = []
    with b.engine.begin() as c:
        for x in lista:
            novo = x.model_dump()
            atual = c.execute(select(rc).where(rc.c.id == x.id)).first()
            if atual is None or atual.excluido_em is not None:
                atual = c.execute(select(rc).where(and_(
                    rc.c.inventario_data == x.inventario_data, rc.c.armazem == x.armazem, rc.c.material == x.material,
                    _mesma_validade(rc.c.validade, x.validade), rc.c.rodada == x.rodada, rc.c.excluido_em.is_(None)))).first()
            if atual is None:
                c.execute(rc.insert().values(**novo, status="aberta", criado_em=agora))
                salvos.append(x.id)
                continue
            mud = {k: v for k, v in novo.items() if k != "id" and getattr(atual, k) != v
                   and not (k in QTDS and getattr(atual, k) is not None and v is not None and float(getattr(atual, k)) == float(v))}
            if mud:
                if any(k in mud for k in (*QTDS, "validade", "material")) and atual.status == "corrigida":
                    mud["status"] = "aberta"
                c.execute(update(rc).where(rc.c.id == atual.id).values(**mud, atualizado_em=agora))
            salvos.append(atual.id)
        linhas = c.execute(select(rc).where(rc.c.id.in_(salvos))).all() if salvos else []
    return [b.para_json(r) for r in linhas]


@rota.delete("/recontagens/{id_}")
def excluir_recontagem(id_: str):
    with b.engine.begin() as c:
        n = c.execute(update(rc).where(and_(rc.c.id == id_, rc.c.excluido_em.is_(None))).values(excluido_em=b.agora())).rowcount
        if not n:
            raise HTTPException(404, "Recontagem não encontrada")
    return {"excluidos": n}


@rota.post("/recontagens/corrigir")
def corrigir_primeira_contagem(dados: CorrigirRecontagem):
    """Aplica a última recontagem de cada item (3ª se tiver quantidade, senão 2ª) na 1ª contagem."""
    d, arm = dados.inventario_data, dados.armazem
    agora = b.agora()
    with b.engine.begin() as c:
        recs = c.execute(select(rc).where(and_(rc.c.inventario_data == d, rc.c.armazem == arm, rc.c.excluido_em.is_(None)))).all()
        if not recs:
            raise HTTPException(422, "Nenhum item na 2ª ou 3ª contagem desta data e armazém")
        conferentes = sorted({r.conferente for r in c.execute(select(ct.c.conferente).where(and_(
            ct.c.inventario_data == d, ct.c.armazem == arm, ct.c.excluido_em.is_(None))).distinct())})
        if not conferentes:
            raise HTTPException(422, "Não há 1ª contagem desta data e armazém para corrigir")
        sessao = garantir_sessoes(c, {(d, arm)})[(d, arm)]
        cadastrados = {r.codigo for r in c.execute(select(b.produtos.c.codigo).where(
            b.produtos.c.codigo.in_({r.material for r in recs})))}

        grupos: dict[tuple, dict[int, object]] = {}
        for r in recs:
            grupos.setdefault((r.material, r.validade), {})[r.rodada] = r
        itens, linhas, sem_qtd = 0, 0, []
        for (material, validade), por_rodada in sorted(grupos.items(), key=lambda g: (g[0][0], g[0][1] or date.min)):
            final = next((por_rodada[n] for n in (3, 2) if n in por_rodada and _tem_qtd(por_rodada[n])), None)
            if final is None:
                sem_qtd.append(material)
                continue
            rotulo = f"{final.rodada}ª contagem"
            for conf in conferentes:
                id_novo = id_linha_corrigida(d, arm, material, validade, conf)
                originais = c.execute(select(ct).where(and_(
                    ct.c.inventario_data == d, ct.c.armazem == arm, ct.c.conferente == conf, ct.c.material == material,
                    _mesma_validade(ct.c.validade, validade), ct.c.excluido_em.is_(None), ct.c.id != id_novo))
                    .order_by(ct.c.pagina, ct.c.numero)).all()
                if originais:
                    ids = [o.id for o in originais]
                    c.execute(update(ct).where(ct.c.id.in_(ids)).values(excluido_em=agora, excluido_por=rotulo))
                    for o in originais:
                        b.registrar(c, "analista", "excluir", "contagem", o.id, motivo=f"substituída pela {rotulo}",
                                    qtd_paletes=o.qtd_paletes, qtd_caixas=o.qtd_caixas, qtd_unidades=o.qtd_unidades)
                existente = c.execute(select(ct).where(ct.c.id == id_novo)).first()
                ref = originais[0] if originais else existente
                valores = {
                    "inventario_data": d, "conferente": conf, "armazem": arm, "inventario_id": sessao["id"],
                    "pagina": ref.pagina if ref else None, "numero": ref.numero if ref else None,
                    "material": material, "descricao": final.descricao, "item_novo": material not in cadastrados,
                    "qtd_paletes": final.qtd_paletes, "qtd_caixas": final.qtd_caixas, "qtd_unidades": final.qtd_unidades,
                    "validade": validade, "obs": " · ".join(filter(None, [rotulo, final.obs])),
                }
                if existente is None:
                    c.execute(ct.insert().values(id=id_novo, **valores, anotado_em=agora, enviado_em=agora))
                else:
                    c.execute(update(ct).where(ct.c.id == id_novo).values(**valores, atualizado_em=agora, excluido_em=None, excluido_por=None))
                b.registrar(c, "analista", "corrigir", "contagem", id_novo, rodada=final.rodada, substituiu=[o.id for o in originais])
                linhas += 1
            c.execute(update(rc).where(rc.c.id.in_([r.id for r in por_rodada.values()])).values(status="corrigida", corrigido_em=agora))
            itens += 1
    return {"itens": itens, "linhas": linhas, "conferentes": conferentes, "sem_quantidade": sem_qtd}
