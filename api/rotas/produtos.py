from fastapi import APIRouter, Depends
from sqlalchemy import select

from .. import banco as b
from ..esquemas import Produto
from ..seguranca import exige_analista

rota = APIRouter(prefix="/api")
CAMPOS = ("descricao", "armazem", "vida_util_dias", "un_por_caixa", "un_por_palete", "atualizado_em")


@rota.get("/produtos")
def listar_produtos():
    with b.engine.connect() as c:
        return [b.para_json(l) for l in c.execute(select(b.produtos).order_by(b.produtos.c.codigo))]


@rota.post("/produtos", dependencies=[Depends(exige_analista)])
def salvar_produtos(lista: list[Produto]):
    if not lista:
        return {"salvos": 0}
    agora = b.agora()
    linhas = list({p.codigo: {**p.model_dump(), "atualizado_em": agora} for p in lista}.values())
    with b.engine.begin() as c:
        for i in range(0, len(linhas), 500):
            st = b.inserir(b.produtos).values(linhas[i:i + 500])
            c.execute(st.on_conflict_do_update(index_elements=["codigo"], set_={k: st.excluded[k] for k in CAMPOS}))
        b.registrar(c, "analista", "salvar", "produto", None, quantidade=len(linhas))
    return {"salvos": len(linhas)}
