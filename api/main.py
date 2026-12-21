"""API do Inventário Alvoar.

Mesmo padrão dos outros sistemas (controle-paletes, disponibilidade-frota):
FastAPI + SQLAlchemy + PostgreSQL no Neon. As tabelas usam o prefixo inv_ para
conviver no mesmo banco. Sem DATABASE_URL, usa SQLite local (bom para teste).

Também serve o site (index.html, js/…) na raiz, então o sistema inteiro funciona
só com o endereço do Render. O GitHub Pages continua funcionando e chama esta API
(CORS liberado para as origens em ORIGENS_PERMITIDAS).

Organização:
    config.py        variáveis de ambiente
    banco.py         conexão e tabelas
    migracoes.py     estrutura do banco em versões (só acrescenta)
    cadastro_sku.py  cadastro base de produtos (dados/sku-produtos.csv)
    seguranca.py     login da analista
    esquemas.py      validação do que chega
    rotas/           endpoints por assunto
"""
from __future__ import annotations

import logging
import threading
import time

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import cadastro_sku, config, migracoes
from .rotas import cadastros, contagens, inventarios, produtos, recontagens, site, sistema

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")


def _preparar_banco() -> None:
    if config.MIGRACOES_AUTOMATICAS:
        versao = migracoes.aplicar()
    else:
        versao = migracoes.verificar()
        if versao < migracoes.VERSAO_ATUAL:
            config.log.warning("Banco na estrutura v%s; esta versão do sistema espera v%s. Rode o SQL de db/migracoes/.",
                               versao, migracoes.VERSAO_ATUAL)
    try:
        cadastro_sku.carregar()
    except Exception as e:  # nunca derruba o servidor por causa do cadastro base
        config.log.warning("Não foi possível carregar o cadastro SKU: %s", e)


def preparar_banco(tentativas: int = 3) -> bool:
    """Prepara o banco sem derrubar o servidor. O Neon grátis também "dorme" e pode demorar
    para responder; antes, uma falha aqui travava a inicialização e o Render mostrava 502.
    Agora tenta algumas vezes e, se não der, o servidor sobe assim mesmo e continua tentando
    em segundo plano (o site abre e o /saude mostra que o banco está indisponível)."""
    for n in range(1, tentativas + 1):
        try:
            _preparar_banco()
            sistema.BANCO["pronto"] = True
            sistema.BANCO["erro"] = None
            return True
        except Exception as e:  # noqa: BLE001
            sistema.BANCO["erro"] = str(e).splitlines()[0][:200]
            config.log.warning("Banco indisponível (tentativa %s/%s): %s", n, tentativas, sistema.BANCO["erro"])
            if n < tentativas:
                time.sleep(3 * n)
    return False


def _insistir_no_banco() -> None:
    while not preparar_banco(tentativas=1):
        time.sleep(20)
    config.log.info("Banco conectado e estrutura conferida.")


def criar_app() -> FastAPI:
    app = FastAPI(title="Inventário Alvoar", docs_url=None, redoc_url=None)
    app.add_middleware(CORSMiddleware, allow_origins=config.ORIGENS,
                       allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
                       allow_headers=["Content-Type", "Authorization"])
    for r in (sistema, produtos, contagens, recontagens, inventarios, cadastros):
        app.include_router(r.rota)
    app.include_router(site.rota)  # por último: atende /{arquivo}
    return app


if not preparar_banco():
    threading.Thread(target=_insistir_no_banco, name="preparar-banco", daemon=True).start()
app = criar_app()
