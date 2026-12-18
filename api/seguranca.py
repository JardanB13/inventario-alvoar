"""Login da analista: senha única (SENHA_ANALISTA) e token assinado válido por 12 horas."""
from __future__ import annotations

import hmac
import time
import uuid
from collections import defaultdict, deque

from fastapi import Header, HTTPException, Request
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

from . import config

assinador = URLSafeTimedSerializer(config.SEGREDO_SESSAO, salt="analista")
_tentativas: dict[str, deque] = defaultdict(deque)


def _ip(request: Request) -> str:
    # No Render a requisição chega por um proxy: o IP real vem no X-Forwarded-For
    fwd = request.headers.get("x-forwarded-for", "")
    return (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "?")) or "?"


def checar_limite(request: Request) -> str:
    ip, agora = _ip(request), time.monotonic()
    fila = _tentativas[ip]
    while fila and agora - fila[0] > config.LOGIN_JANELA_S:
        fila.popleft()
    if len(fila) >= config.LOGIN_TENTATIVAS:
        raise HTTPException(429, "Muitas tentativas. Espere alguns minutos e tente de novo.")
    return ip


def registrar_falha(ip: str) -> None:
    _tentativas[ip].append(time.monotonic())


def senha_confere(senha: str) -> bool:
    if not config.SENHA_ANALISTA:
        raise HTTPException(503, "Senha da analista não configurada no servidor (SENHA_ANALISTA)")
    # comparação em tempo constante: não dá pistas da senha pelo tempo de resposta
    return hmac.compare_digest(senha.encode("utf-8"), config.SENHA_ANALISTA.encode("utf-8"))


def novo_token() -> str:
    return assinador.dumps({"papel": "analista", "u": uuid.uuid4().hex[:8]})


def exige_analista(authorization: str = Header(default="")) -> str:
    token = authorization.removeprefix("Bearer ").strip()
    try:
        dados = assinador.loads(token, max_age=config.VALIDADE_LOGIN_S)
    except (BadSignature, SignatureExpired):
        raise HTTPException(401, "Entre novamente como analista")
    if not isinstance(dados, dict) or dados.get("papel") != "analista":
        raise HTTPException(401, "Entre novamente como analista")
    return "analista"


def limpar_tentativas() -> None:
    _tentativas.clear()
