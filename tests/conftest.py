"""Os testes usam um banco SQLite temporário e nunca tocam no Neon.
Para testar num PostgreSQL local de teste: TESTE_PG=postgresql://... pytest (nunca o banco de produção)."""
import os
import sys
import tempfile
from pathlib import Path

import pytest

_tmp = tempfile.mkdtemp(prefix="inv-teste-")
os.environ["DATABASE_URL"] = os.environ.get("TESTE_PG") or f"sqlite:///{Path(_tmp) / 'teste.db'}"
os.environ["SENHA_ANALISTA"] = "senha-de-teste"
os.environ["SEGREDO_SESSAO"] = "segredo-de-teste-com-tamanho-suficiente"
os.environ["MIGRACOES_AUTOMATICAS"] = "1"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402

from api.main import app  # noqa: E402
from api import banco, seguranca  # noqa: E402


@pytest.fixture()
def cliente():
    seguranca.limpar_tentativas()
    with banco.engine.begin() as c:
        for t in (banco.contagens, banco.recontagens, banco.inventarios, banco.auditoria):
            c.execute(t.delete())
    return TestClient(app)


@pytest.fixture()
def analista(cliente):
    token = cliente.post("/api/login", json={"senha": "senha-de-teste"}).json()["token"]
    cliente.headers["Authorization"] = f"Bearer {token}"
    return cliente


def linha(id_="aaaaaaaa-0001", conferente="Conferente 1", **kw):
    base = {"id": id_, "inventario_data": "2026-12-18", "conferente": conferente, "armazem": "FRIO",
            "pagina": 1, "numero": 1, "material": "400011", "qtd_caixas": 10, "validade": "2027-01-24"}
    base.update(kw)
    return base
