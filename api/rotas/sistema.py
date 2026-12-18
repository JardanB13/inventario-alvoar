from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlalchemy import select

from .. import banco as b
from .. import migracoes
from ..esquemas import Login
from ..seguranca import checar_limite, exige_analista, novo_token, registrar_falha, senha_confere

rota = APIRouter()

# Situação do banco, atualizada por main.preparar_banco()
BANCO = {"pronto": False, "erro": None}


@rota.get("/vivo")
def vivo():
    """Checagem do Render: só diz que o servidor está de pé, sem tocar no banco.
    Assim o Neon pode dormir quando ninguém usa (economiza as horas grátis) e uma
    lentidão do banco não faz o Render achar que o serviço caiu."""
    return {"ok": True}


@rota.get("/saude")
def saude():
    """Conferência completa: servidor + banco + versão da estrutura."""
    try:
        with b.engine.connect() as c:
            c.execute(select(1))
        estrutura = migracoes.verificar()
    except Exception as e:  # noqa: BLE001
        return JSONResponse(status_code=503, content={
            "ok": False, "banco": "indisponível", "detalhe": str(e).splitlines()[0][:200],
            "estrutura_esperada": migracoes.VERSAO_ATUAL})
    return {"ok": True, "banco": b.engine.dialect.name, "estrutura": estrutura,
            "estrutura_esperada": migracoes.VERSAO_ATUAL, "preparado": BANCO["pronto"]}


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
