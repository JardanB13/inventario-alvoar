"""Linhas da contagem. O conferente envia (e reenvia correções) sem login; a analista
lista, exclui e restaura. Nada é apagado de verdade: a exclusão é lógica."""
from __future__ import annotations

from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import and_, select, update

from .. import banco as b
from ..config import MAX_LINHAS_ENVIO
from ..esquemas import Contagem, ExclusaoConferente, LimparData
from ..seguranca import exige_analista
from .inventarios import garantir_sessoes

rota = APIRouter(prefix="/api")
ct = b.contagens
# Campos que o conferente pode corrigir reenviando a mesma linha
CORRIGIVEIS = ("inventario_data", "armazem", "pagina", "numero", "material", "descricao", "item_novo",
               "qtd_paletes", "qtd_caixas", "qtd_unidades", "validade", "obs")


def _igual(a, b_) -> bool:
    if a is None or b_ is None:
        return a is None and b_ is None
    try:
        return float(a) == float(b_)
    except (TypeError, ValueError):
        return a == b_


@rota.post("/contagens")
def receber_contagens(lista: list[Contagem]):
    if not lista:
        return {"recebidos": 0, "novos": 0, "corrigidos": 0, "recusados": []}
    if len(lista) > MAX_LINHAS_ENVIO:
        raise HTTPException(413, f"Envie no máximo {MAX_LINHAS_ENVIO} linhas por vez")
    for x in lista:
        if x.qtd_paletes is None and x.qtd_caixas is None and x.qtd_unidades is None:
            raise HTTPException(422, f"Material {x.material}: informe palete, caixas ou unidades")

    agora = b.agora()
    novos = corrigidos = 0
    recusados: list[dict] = []
    with b.engine.begin() as c:
        sessoes = garantir_sessoes(c, {(x.inventario_data, x.armazem) for x in lista})
        existentes = {}
        ids = [x.id for x in lista]
        for i in range(0, len(ids), 500):
            for r in c.execute(select(ct).where(ct.c.id.in_(ids[i:i + 500]))):
                existentes[r.id] = r
        inserir = []
        for x in lista:
            sessao = sessoes[(x.inventario_data, x.armazem)]
            if sessao["status"] == "fechado":
                recusados.append({"id": x.id, "motivo": f"Inventário de {x.inventario_data:%d/%m} ({x.armazem}) já foi fechado pela analista"})
                continue
            novo = {**x.model_dump(), "inventario_id": sessao["id"]}
            atual = existentes.get(x.id)
            if atual is None:
                inserir.append({**novo, "enviado_em": agora})
                continue
            if atual.conferente != x.conferente:
                recusados.append({"id": x.id, "motivo": "Esta linha pertence a outro conferente"})
                continue
            if atual.excluido_em is not None:
                recusados.append({"id": x.id, "motivo": "Esta linha foi excluída pela analista"})
                continue
            mud = {k: novo[k] for k in CORRIGIVEIS if not _igual(getattr(atual, k), novo[k])}
            if atual.inventario_id != sessao["id"]:
                mud["inventario_id"] = sessao["id"]
            if mud:
                c.execute(update(ct).where(ct.c.id == x.id).values(**mud, atualizado_em=agora))
                antes = {k: getattr(atual, k) for k in mud if k != "inventario_id"}
                if antes:
                    b.registrar(c, x.conferente, "corrigir", "contagem", x.id, antes=antes)
                    corrigidos += 1
        if inserir:
            # dois envios ao mesmo tempo com a mesma linha: o segundo é ignorado
            st = b.inserir(ct).values(inserir).on_conflict_do_nothing(index_elements=["id"]).returning(ct.c.id)
            novos = len(c.execute(st).all())
    return {"recebidos": len(lista), "novos": novos, "corrigidos": corrigidos, "recusados": recusados}


@rota.post("/contagens/excluir")
def conferente_exclui(dados: ExclusaoConferente):
    """O conferente apagou no celular uma linha que já tinha enviado."""
    with b.engine.begin() as c:
        alvo = c.execute(select(ct.c.id, ct.c.inventario_id).where(and_(
            ct.c.id.in_(dados.ids), ct.c.conferente == dados.conferente, ct.c.excluido_em.is_(None)))).all()
        fechadas = set()
        ids_sess = {r.inventario_id for r in alvo if r.inventario_id}
        if ids_sess:
            fechadas = {r.id for r in c.execute(select(b.inventarios.c.id).where(and_(
                b.inventarios.c.id.in_(ids_sess), b.inventarios.c.status == "fechado")))}
        ok = [r.id for r in alvo if r.inventario_id not in fechadas]
        if ok:
            c.execute(update(ct).where(ct.c.id.in_(ok)).values(excluido_em=b.agora(), excluido_por=dados.conferente))
            for i in ok:
                b.registrar(c, dados.conferente, "excluir", "contagem", i)
    # ids que não existem no servidor também contam como resolvidos (nunca chegaram)
    return {"excluidos": len(ok), "recusados": [r.id for r in alvo if r.id not in ok]}


@rota.get("/contagens", dependencies=[Depends(exige_analista)])
def listar_contagens(data: Optional[date] = None, armazem: Optional[str] = None, incluir_excluidas: bool = False):
    q = select(ct).order_by(ct.c.enviado_em.desc())
    if data:
        q = q.where(ct.c.inventario_data == data)
    if armazem:
        q = q.where(ct.c.armazem == armazem.upper())
    if not incluir_excluidas:
        q = q.where(ct.c.excluido_em.is_(None))
    with b.engine.connect() as c:
        return [b.para_json(l) for l in c.execute(q)]


@rota.delete("/contagens/{id_}", dependencies=[Depends(exige_analista)])
def excluir_contagem(id_: str):
    with b.engine.begin() as c:
        n = c.execute(update(ct).where(and_(ct.c.id == id_, ct.c.excluido_em.is_(None)))
                      .values(excluido_em=b.agora(), excluido_por="analista")).rowcount
        if not n:
            raise HTTPException(404, "Linha não encontrada")
        b.registrar(c, "analista", "excluir", "contagem", id_)
    return {"excluidos": n}


@rota.post("/contagens/{id_}/restaurar", dependencies=[Depends(exige_analista)])
def restaurar_contagem(id_: str):
    with b.engine.begin() as c:
        n = c.execute(update(ct).where(and_(ct.c.id == id_, ct.c.excluido_em.is_not(None)))
                      .values(excluido_em=None, excluido_por=None)).rowcount
        if not n:
            raise HTTPException(404, "Linha excluída não encontrada")
        b.registrar(c, "analista", "restaurar", "contagem", id_)
    return {"restaurados": n}


@rota.post("/contagens/limpar", dependencies=[Depends(exige_analista)])
def limpar_data(dados: LimparData):
    """Botão Limpar da Data: tira do painel todas as linhas da data (e a 2ª/3ª contagem dela).
    Exclusão lógica, como as outras: as linhas continuam no banco com excluido_por = "limpeza"."""
    agora = b.agora()
    d = dados.inventario_data  # vazio = todas as datas
    filtro = [ct.c.excluido_em.is_(None)] + ([ct.c.inventario_data == d] if d else [])
    rc = b.recontagens
    filtro_rc = [rc.c.excluido_em.is_(None)] + ([rc.c.inventario_data == d] if d else [])
    if dados.armazem:
        filtro.append(ct.c.armazem == dados.armazem)
        filtro_rc.append(rc.c.armazem == dados.armazem)
    with b.engine.begin() as c:
        n = c.execute(update(ct).where(and_(*filtro)).values(excluido_em=agora, excluido_por="limpeza")).rowcount
        c.execute(update(rc).where(and_(*filtro_rc)).values(excluido_em=agora))
        # sessões que ficaram sem nenhuma linha saem da lista de inventários
        inv = b.inventarios
        q = select(inv.c.id, inv.c.data, inv.c.armazem)
        if d:
            q = q.where(inv.c.data == d)
        if dados.armazem:
            q = q.where(inv.c.armazem == dados.armazem)
        for s in c.execute(q).all():
            resta = c.execute(select(ct.c.id).where(and_(ct.c.inventario_data == s.data, ct.c.armazem == s.armazem,
                                                       ct.c.excluido_em.is_(None))).limit(1)).first()
            if resta is None:
                c.execute(inv.delete().where(inv.c.id == s.id))
        b.registrar(c, "analista", "limpar", "data", f"{d:%d/%m/%Y} {dados.armazem or 'todos'}" if d else f"todas as datas {dados.armazem or 'todos'}", linhas=n)
    return {"excluidos": n}
