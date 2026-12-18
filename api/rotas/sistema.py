from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select

from .. import banco as b
from .. import migracoes
from ..esquemas import Login
from ..seguranca import checar_limite, exige_analista, novo_token, registrar_falha, senha_confere

rota = APIRouter()


@rota.get("/saude")
def saude():
    with b.engine.connect() as c:
        c.execute(select(1))
    return {"ok": True, "banco": b.engine.dialect.name, "estrutura": migracoes.verificar(), "estrutura_esperada": migracoes.VERSAO_ATUAL}


@rota.post("/api/login")
def login(dados: Login, request: Request):
    ip = checar_limite(request)
    if not senha_confere(dados.senha):
        registrar_falha(ip)
        raise HTTPException(401, "Senha incorreta")
    return {"token": novo_token()}


@rota.get("/api/sessao", dependencies=[Depends(exige_analista)])
def sessao():
    return {"ok": True}
