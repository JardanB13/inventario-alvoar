"""Serve o site (os mesmos arquivos do GitHub Pages), para o sistema funcionar só com o endereço do Render."""
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from ..config import RAIZ

rota = APIRouter()

# Lista fechada: nada fora dela é servido (nem .env, nem o banco SQLite)
ARQUIVOS = {
    "index.html", "config.js", "sw.js", "manifest.webmanifest", "icon-192.png", "icon-512.png",
    "css/app.css",
    "js/nucleo.js", "js/regras.js", "js/dados.js", "js/excel.js", "js/conferente.js", "js/analista.js", "js/app.js",
}
TIPOS = {".webmanifest": "application/manifest+json", ".js": "text/javascript", ".css": "text/css"}
SEM_CACHE = {"index.html", "sw.js", "config.js"}


def _arquivo(nome: str):
    if nome not in ARQUIVOS:
        raise HTTPException(404)
    # página, sw.js e scripts não ficam presos no cache do navegador: atualizações chegam na hora
    cab = {"Cache-Control": "no-cache"} if nome in SEM_CACHE or nome.endswith((".js", ".css")) else {}
    return FileResponse(RAIZ / nome, media_type=TIPOS.get(Path(nome).suffix), headers=cab)


@rota.get("/")
def raiz():
    return _arquivo("index.html")


@rota.get("/{pasta}/{nome}")
def arquivo_em_pasta(pasta: str, nome: str):
    return _arquivo(f"{pasta}/{nome}")


@rota.get("/{nome}")
def arquivo(nome: str):
    return _arquivo(nome)
