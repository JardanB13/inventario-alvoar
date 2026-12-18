"""Configuração lida das variáveis de ambiente (Render) ou do arquivo .env local."""
from __future__ import annotations

import logging
import os
import secrets
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
log = logging.getLogger("inventario")


def url_banco() -> str:
    """Connection string do Neon; sem ela, SQLite local em dados/inventario.db."""
    url = os.getenv("DATABASE_URL", "").strip()
    if not url:
        (RAIZ / "dados").mkdir(exist_ok=True)
        return f"sqlite:///{RAIZ / 'dados' / 'inventario.db'}"
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


SENHA_ANALISTA = os.getenv("SENHA_ANALISTA", "")

# Chave que assina o login da analista. Antes havia um valor padrão conhecido; agora, se a
# variável faltar, o servidor gera uma chave aleatória (o login só dura até o próximo reinício).
SEGREDO_SESSAO = os.getenv("SEGREDO_SESSAO", "").strip()
if not SEGREDO_SESSAO or SEGREDO_SESSAO == "troque-este-segredo-em-producao":
    SEGREDO_SESSAO = secrets.token_urlsafe(48)
    log.warning("SEGREDO_SESSAO não configurado: usando uma chave temporária (logins expiram ao reiniciar).")

ORIGENS = [o.strip() for o in os.getenv("ORIGENS_PERMITIDAS", "https://jardanb13.github.io").split(",") if o.strip()]
VALIDADE_LOGIN_S = 60 * 60 * 12  # 12 horas

# Cria as tabelas novas e colunas novas ao iniciar (só acrescenta; nunca apaga nem altera dados).
# Use MIGRACOES_AUTOMATICAS=0 para aplicar o SQL de db/migracoes/ manualmente no Neon.
MIGRACOES_AUTOMATICAS = os.getenv("MIGRACOES_AUTOMATICAS", "1").strip() not in ("0", "false", "nao", "não")

# Tentativas de login por IP antes de bloquear por alguns minutos
LOGIN_TENTATIVAS = int(os.getenv("LOGIN_TENTATIVAS", "8"))
LOGIN_JANELA_S = 300

MAX_LINHAS_ENVIO = 2000
