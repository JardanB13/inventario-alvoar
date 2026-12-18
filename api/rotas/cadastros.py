"""Conferentes, armazéns, regras de criticidade, dados de exportação e auditoria."""
import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from .. import banco as b
from ..esquemas import AlteraArmazem, AlteraConferente, Exportacao, NovoConferente, Regras
from ..migracoes import REGRAS_PADRAO
from ..seguranca import exige_analista

rota = APIRouter(prefix="/api")


def ler_config(conn, chave: str, padrao: dict) -> dict:
    v = conn.execute(select(b.config.c.valor).where(b.config.c.chave == chave)).scalar()
    try:
        return {**padrao, **(json.loads(v) if v else {})}
    except ValueError:
        return dict(padrao)


def gravar_config(conn, chave: str, valor: dict) -> None:
    st = b.inserir(b.config).values(chave=chave, valor=json.dumps(valor, ensure_ascii=False), atualizado_em=b.agora())
    conn.execute(st.on_conflict_do_update(index_elements=["chave"], set_={"valor": st.excluded.valor, "atualizado_em": st.excluded.atualizado_em}))


@rota.get("/cadastros")
def cadastros():
    """Público: o app dos conferentes usa para montar a tela inicial e as cores de validade."""
    with b.engine.connect() as c:
        conf = c.execute(select(b.conferentes.c.id, b.conferentes.c.nome).where(b.conferentes.c.ativo.is_(True))
                         .order_by(b.conferentes.c.ordem, b.conferentes.c.id)).all()
        arm = c.execute(select(b.armazens.c.codigo, b.armazens.c.nome).where(b.armazens.c.ativo.is_(True))
                        .order_by(b.armazens.c.ordem, b.armazens.c.codigo)).all()
        regras = ler_config(c, "regras", REGRAS_PADRAO)
    return {"conferentes": [dict(r._mapping) for r in conf], "armazens": [dict(r._mapping) for r in arm], "regras": regras}


# ---- conferentes ----
@rota.get("/conferentes", dependencies=[Depends(exige_analista)])
def listar_conferentes():
    with b.engine.connect() as c:
        return [b.para_json(r) for r in c.execute(select(b.conferentes).order_by(b.conferentes.c.ordem, b.conferentes.c.id))]


@rota.post("/conferentes", dependencies=[Depends(exige_analista)])
def novo_conferente(dados: NovoConferente):
    try:
        with b.engine.begin() as c:
            ordem = (c.execute(select(b.conferentes.c.ordem).order_by(b.conferentes.c.ordem.desc()).limit(1)).scalar() or 0) + 1
            novo_id = c.execute(b.conferentes.insert().values(nome=dados.nome, ordem=ordem, ativo=True, criado_em=b.agora())).inserted_primary_key[0]
            b.registrar(c, "analista", "criar", "conferente", novo_id, nome=dados.nome)
    except IntegrityError:
        raise HTTPException(409, "Já existe um conferente com esse nome")
    return {"id": novo_id, "nome": dados.nome}


@rota.patch("/conferentes/{id_}", dependencies=[Depends(exige_analista)])
def altera_conferente(id_: int, dados: AlteraConferente):
    mud = dados.model_dump(exclude_none=True)
    if not mud:
        return {"alterados": 0}
    with b.engine.begin() as c:
        n = c.execute(update(b.conferentes).where(b.conferentes.c.id == id_).values(**mud)).rowcount
        if not n:
            raise HTTPException(404, "Conferente não encontrado")
        b.registrar(c, "analista", "alterar", "conferente", id_, **mud)
    return {"alterados": n}


# ---- armazéns ----
@rota.get("/armazens", dependencies=[Depends(exige_analista)])
def listar_armazens():
    with b.engine.connect() as c:
        return [b.para_json(r) for r in c.execute(select(b.armazens).order_by(b.armazens.c.ordem))]


@rota.patch("/armazens/{codigo}", dependencies=[Depends(exige_analista)])
def altera_armazem(codigo: str, dados: AlteraArmazem):
    mud = {k: (v.strip().upper() if k == "deposito" else v.strip()) or None for k, v in dados.model_dump(exclude_none=True).items()}
    if not mud:
        return {"alterados": 0}
    with b.engine.begin() as c:
        n = c.execute(update(b.armazens).where(b.armazens.c.codigo == codigo.upper()).values(**mud)).rowcount
        if not n:
            raise HTTPException(404, "Armazém não encontrado")
        b.registrar(c, "analista", "alterar", "armazem", codigo.upper(), **mud)
    return {"alterados": n}


# ---- configuração ----
@rota.put("/config/regras", dependencies=[Depends(exige_analista)])
def salva_regras(dados: Regras):
    if dados.usoAtencao > dados.usoCritico:
        raise HTTPException(422, "A % de atenção precisa ser menor ou igual à % crítica")
    if dados.diasCritico > dados.diasAtencao:
        raise HTTPException(422, "Os dias de crítico precisam ser menores ou iguais aos de atenção")
    with b.engine.begin() as c:
        gravar_config(c, "regras", dados.model_dump())
        b.registrar(c, "analista", "alterar", "config", "regras", **dados.model_dump())
    return dados.model_dump()


@rota.get("/config/exportacao", dependencies=[Depends(exige_analista)])
def le_exportacao():
    with b.engine.connect() as c:
        return ler_config(c, "exportacao", Exportacao().model_dump())


@rota.put("/config/exportacao", dependencies=[Depends(exige_analista)])
def salva_exportacao(dados: Exportacao):
    with b.engine.begin() as c:
        gravar_config(c, "exportacao", dados.model_dump())
        b.registrar(c, "analista", "alterar", "config", "exportacao")
    return dados.model_dump()


# ---- auditoria ----
@rota.get("/auditoria", dependencies=[Depends(exige_analista)])
def le_auditoria(limite: int = 100):
    limite = max(1, min(limite, 500))
    with b.engine.connect() as c:
        linhas = c.execute(select(b.auditoria).order_by(b.auditoria.c.id.desc()).limit(limite)).all()
    saida = []
    for r in linhas:
        d = b.para_json(r)
        try:
            d["detalhe"] = json.loads(d["detalhe"]) if d.get("detalhe") else None
        except ValueError:
            pass
        saida.append(d)
    return saida
