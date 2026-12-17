"""API do Inventário Alvoar.

Mesmo padrão dos outros sistemas (controle-paletes, disponibilidade-frota):
FastAPI + SQLAlchemy + PostgreSQL no Neon. As tabelas usam o prefixo inv_ para
conviver no mesmo banco. Sem DATABASE_URL, usa SQLite local (bom para teste).

Também serve o site (index.html, app.js...) na raiz, então o sistema inteiro
funciona só com o endereço do Render. O GitHub Pages continua funcionando e
chama esta API (CORS liberado para as origens em ORIGENS_PERMITIDAS).
"""
from __future__ import annotations

import os
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from pydantic import BaseModel, Field
from sqlalchemy import (Boolean, Column, Date, DateTime, Integer, MetaData, Numeric, String, Table, Text,
                        create_engine, delete, select)
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

RAIZ = Path(__file__).resolve().parent.parent

# ---------- configuração ----------
def _url_banco() -> str:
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
SEGREDO = os.getenv("SEGREDO_SESSAO", "troque-este-segredo-em-producao")
ORIGENS = [o.strip() for o in os.getenv("ORIGENS_PERMITIDAS", "https://jardanb13.github.io").split(",") if o.strip()]
VALIDADE_LOGIN_S = 60 * 60 * 12  # 12 horas

engine = create_engine(_url_banco(), pool_pre_ping=True, future=True)
EH_PG = engine.dialect.name == "postgresql"
meta = MetaData()

produtos = Table(
    "inv_produtos", meta,
    Column("codigo", String(40), primary_key=True),
    Column("descricao", Text, nullable=False),
    Column("armazem", String(10)),
    Column("vida_util_dias", Integer),
    Column("un_por_caixa", Integer),
    Column("un_por_palete", Integer),
    Column("atualizado_em", DateTime(timezone=True)),
)

contagens = Table(
    "inv_contagens", meta,
    Column("id", String(64), primary_key=True),  # gerado no celular: reenviar não duplica
    Column("inventario_data", Date, nullable=False, index=True),
    Column("conferente", String(60), nullable=False),
    Column("armazem", String(10), nullable=False),
    Column("pagina", Integer),            # página da folha
    Column("numero", Integer),            # Nº da linha na folha
    Column("material", String(40), nullable=False),
    Column("descricao", Text),
    Column("item_novo", Boolean, nullable=False, default=False),
    Column("qtd_paletes", Numeric),
    Column("qtd_caixas", Numeric),
    Column("qtd_unidades", Numeric),
    Column("validade", Date, index=True),
    Column("obs", Text),
    Column("anotado_em", DateTime(timezone=True)),
    Column("enviado_em", DateTime(timezone=True), nullable=False),
)

meta.create_all(engine)

# Migração: colunas que entraram depois da primeira versão (tabelas já criadas no Neon)
_NOVAS = [("inv_produtos", "un_por_palete", "INTEGER"), ("inv_contagens", "pagina", "INTEGER"),
          ("inv_contagens", "numero", "INTEGER"), ("inv_contagens", "qtd_paletes", "NUMERIC")]
with engine.begin() as _c:
    for _t, _col, _tipo in _NOVAS:
        if EH_PG:
            _c.exec_driver_sql(f"ALTER TABLE {_t} ADD COLUMN IF NOT EXISTS {_col} {_tipo}")
        else:
            _cols = {r[1] for r in _c.exec_driver_sql(f"PRAGMA table_info({_t})")}
            if _col not in _cols:
                _c.exec_driver_sql(f"ALTER TABLE {_t} ADD COLUMN {_col} {_tipo}")

def _insert(tabela):
    return pg_insert(tabela) if EH_PG else sqlite_insert(tabela)

# Cadastro base da aba SKU (planilha de conciliação): código, descrição, unidades por caixa e por palete.
# Roda a cada início do servidor e só PREENCHE o que estiver vazio: o que a analista editar no app é mantido.
def _carregar_sku():
    import csv
    arq = RAIZ / "dados" / "sku-produtos.csv"
    if not arq.exists():
        return
    def n(v):
        try:
            v = int(float(str(v).replace(",", ".")))
            return v if v > 0 else None
        except ValueError:
            return None
    linhas, vistos = [], set()
    with open(arq, encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f, delimiter=";"):
            cod = (r.get("codigo") or "").strip()
            if not cod or cod in vistos:
                continue
            vistos.add(cod)
            linhas.append({"codigo": cod, "descricao": (r.get("descricao") or cod).strip() or cod,
                           "un_por_caixa": n(r.get("un_por_caixa") or ""), "un_por_palete": n(r.get("un_por_palete") or ""),
                           "vida_util_dias": n(r.get("vida_util_dias") or ""),
                           "armazem": ((r.get("armazem") or "").strip().upper() if (r.get("armazem") or "").strip().upper() in ("FRIO", "SECO") else None),
                           "atualizado_em": datetime.now(timezone.utc)})
    if not linhas:
        return
    from sqlalchemy import func
    with engine.begin() as c:
        for i in range(0, len(linhas), 500):
            st = _insert(produtos).values(linhas[i:i + 500])
            st = st.on_conflict_do_update(index_elements=["codigo"], set_={
                "descricao": func.coalesce(produtos.c.descricao, st.excluded.descricao),
                "un_por_caixa": func.coalesce(produtos.c.un_por_caixa, st.excluded.un_por_caixa),
                "un_por_palete": func.coalesce(produtos.c.un_por_palete, st.excluded.un_por_palete),
                "vida_util_dias": func.coalesce(produtos.c.vida_util_dias, st.excluded.vida_util_dias),
                "armazem": func.coalesce(produtos.c.armazem, st.excluded.armazem)})
            c.execute(st)

try:
    _carregar_sku()
except Exception as _e:  # nunca derruba o servidor por causa do cadastro base
    print("Aviso: não foi possível carregar o cadastro SKU:", _e)

# ---------- modelos ----------
class Produto(BaseModel):
    codigo: str = Field(min_length=1, max_length=40)
    descricao: str = Field(min_length=1)
    armazem: Optional[str] = None
    vida_util_dias: Optional[int] = Field(default=None, gt=0)
    un_por_caixa: Optional[int] = Field(default=None, gt=0)
    un_por_palete: Optional[int] = Field(default=None, gt=0)

class Contagem(BaseModel):
    id: str = Field(min_length=8, max_length=64)
    inventario_data: date
    conferente: str = Field(min_length=1, max_length=60)
    armazem: str = Field(min_length=1, max_length=10)
    pagina: Optional[int] = Field(default=None, ge=0)
    numero: Optional[int] = Field(default=None, ge=0)
    material: str = Field(min_length=1, max_length=40)
    descricao: Optional[str] = None
    item_novo: bool = False
    qtd_paletes: Optional[float] = Field(default=None, ge=0)
    qtd_caixas: Optional[float] = Field(default=None, ge=0)
    qtd_unidades: Optional[float] = Field(default=None, ge=0)
    validade: Optional[date] = None
    obs: Optional[str] = None
    anotado_em: Optional[datetime] = None

class Login(BaseModel):
    senha: str

# ---------- app ----------
app = FastAPI(title="Inventário Alvoar", docs_url=None, redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=ORIGENS, allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
                   allow_headers=["Content-Type", "Authorization"])
assinador = URLSafeTimedSerializer(SEGREDO, salt="analista")

def exige_analista(authorization: str = Header(default="")) -> None:
    token = authorization.removeprefix("Bearer ").strip()
    try:
        assinador.loads(token, max_age=VALIDADE_LOGIN_S)
    except (BadSignature, SignatureExpired):
        raise HTTPException(401, "Entre novamente como analista")

def _json(linha) -> dict:
    d = dict(linha._mapping)
    for k, v in d.items():
        if isinstance(v, (date, datetime)):
            d[k] = v.isoformat()
        elif v is not None and k.startswith("qtd_"):
            d[k] = float(v)
    return d

@app.get("/saude")
def saude():
    with engine.connect() as c:
        c.execute(select(1))
    return {"ok": True, "banco": engine.dialect.name}

@app.post("/api/login")
def login(dados: Login):
    if not SENHA_ANALISTA:
        raise HTTPException(503, "Senha da analista não configurada no servidor (SENHA_ANALISTA)")
    if dados.senha != SENHA_ANALISTA:
        raise HTTPException(401, "Senha incorreta")
    return {"token": assinador.dumps({"papel": "analista", "u": uuid.uuid4().hex[:8]})}

@app.get("/api/sessao", dependencies=[Depends(exige_analista)])
def sessao():
    return {"ok": True}

@app.get("/api/produtos")
def listar_produtos():
    with engine.connect() as c:
        return [_json(l) for l in c.execute(select(produtos).order_by(produtos.c.codigo))]

@app.post("/api/produtos", dependencies=[Depends(exige_analista)])
def salvar_produtos(lista: list[Produto]):
    if not lista:
        return {"salvos": 0}
    agora = datetime.now(timezone.utc)
    linhas = [{**p.model_dump(), "codigo": p.codigo.strip(), "armazem": (p.armazem or None), "atualizado_em": agora} for p in lista]
    with engine.begin() as c:
        for i in range(0, len(linhas), 500):
            st = _insert(produtos).values(linhas[i:i + 500])
            st = st.on_conflict_do_update(index_elements=["codigo"], set_={
                k: st.excluded[k] for k in ("descricao", "armazem", "vida_util_dias", "un_por_caixa", "un_por_palete", "atualizado_em")})
            c.execute(st)
    return {"salvos": len(linhas)}

@app.post("/api/contagens")
def receber_contagens(lista: list[Contagem]):
    if not lista:
        return {"recebidos": 0}
    if len(lista) > 2000:
        raise HTTPException(413, "Envie no máximo 2000 linhas por vez")
    agora = datetime.now(timezone.utc)
    linhas = []
    for x in lista:
        if x.qtd_paletes is None and x.qtd_caixas is None and x.qtd_unidades is None:
            raise HTTPException(422, f"Material {x.material}: informe palete, caixas ou unidades")
        linhas.append({**x.model_dump(), "enviado_em": agora})
    with engine.begin() as c:
        novos = c.execute(_insert(contagens).values(linhas).on_conflict_do_nothing(index_elements=["id"])).rowcount
    return {"recebidos": len(linhas), "novos": max(novos or 0, 0)}

@app.get("/api/contagens", dependencies=[Depends(exige_analista)])
def listar_contagens(data: Optional[date] = None):
    q = select(contagens).order_by(contagens.c.enviado_em.desc())
    if data:
        q = q.where(contagens.c.inventario_data == data)
    with engine.connect() as c:
        return [_json(l) for l in c.execute(q)]

@app.delete("/api/contagens/{id_}", dependencies=[Depends(exige_analista)])
def excluir_contagem(id_: str):
    with engine.begin() as c:
        n = c.execute(delete(contagens).where(contagens.c.id == id_)).rowcount
    if not n:
        raise HTTPException(404, "Linha não encontrada")
    return {"excluidos": n}

# ---------- site (mesmos arquivos do GitHub Pages) ----------
ARQUIVOS = {"index.html", "app.js", "app.css", "config.js", "sw.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"}

@app.get("/")
def raiz():
    return FileResponse(RAIZ / "index.html", headers={"Cache-Control": "no-cache"})

TIPOS = {".webmanifest": "application/manifest+json", ".js": "text/javascript"}

@app.get("/{nome}")
def arquivo(nome: str):
    if nome not in ARQUIVOS:
        raise HTTPException(404)
    tipo = TIPOS.get(Path(nome).suffix)
    # sw.js e a página não ficam presos em cache do navegador: atualizações chegam na hora
    cabecalhos = {"Cache-Control": "no-cache"} if nome in ("sw.js", "index.html", "config.js", "app.js") else {}
    return FileResponse(RAIZ / nome, media_type=tipo, headers=cabecalhos)
