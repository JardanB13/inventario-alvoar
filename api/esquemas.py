"""Formatos de entrada da API (validação com Pydantic)."""
from __future__ import annotations

from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, Field, field_validator


def _limpo(v: Optional[str]) -> Optional[str]:
    if v is None:
        return None
    v = " ".join(str(v).split())
    return v or None


class Produto(BaseModel):
    codigo: str = Field(min_length=1, max_length=40)
    descricao: str = Field(min_length=1)
    armazem: Optional[str] = None
    vida_util_dias: Optional[int] = Field(default=None, gt=0)
    un_por_caixa: Optional[int] = Field(default=None, gt=0)
    un_por_palete: Optional[int] = Field(default=None, gt=0)

    @field_validator("codigo")
    @classmethod
    def _codigo(cls, v: str) -> str:
        return "".join(v.split())

    @field_validator("armazem")
    @classmethod
    def _armazem(cls, v: Optional[str]) -> Optional[str]:
        v = _limpo(v)
        return v.upper() if v else None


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
    obs: Optional[str] = Field(default=None, max_length=500)
    anotado_em: Optional[datetime] = None

    @field_validator("conferente", "descricao", "obs")
    @classmethod
    def _texto(cls, v):
        return _limpo(v)

    @field_validator("material")
    @classmethod
    def _material(cls, v: str) -> str:
        return "".join(v.split())

    @field_validator("armazem")
    @classmethod
    def _arm(cls, v: str) -> str:
        return v.strip().upper()


class ExclusaoConferente(BaseModel):
    conferente: str = Field(min_length=1, max_length=60)
    ids: list[str] = Field(min_length=1, max_length=2000)


class Login(BaseModel):
    senha: str = Field(max_length=200)


class NovoConferente(BaseModel):
    nome: str = Field(min_length=2, max_length=60)

    @field_validator("nome")
    @classmethod
    def _nome(cls, v: str) -> str:
        return _limpo(v) or ""


class AlteraConferente(BaseModel):
    ativo: Optional[bool] = None
    ordem: Optional[int] = None


class AlteraArmazem(BaseModel):
    deposito: Optional[str] = Field(default=None, max_length=20)
    nome: Optional[str] = Field(default=None, max_length=60)


class Regras(BaseModel):
    usoAtencao: float = Field(default=20, ge=0, le=100)
    usoCritico: float = Field(default=35, ge=0, le=100)
    diasCritico: int = Field(default=15, ge=0, le=3650)
    diasAtencao: int = Field(default=45, ge=0, le=3650)


class Exportacao(BaseModel):
    centro: str = Field(default="", max_length=20)
    email: str = Field(default="", max_length=200)


class MudaInventario(BaseModel):
    observacao: Optional[str] = Field(default=None, max_length=500)


class Recontagem(BaseModel):
    """Uma linha da 2ª ou 3ª contagem: um item (material + validade) de uma data e armazém."""
    id: str = Field(min_length=8, max_length=64)
    inventario_data: date
    armazem: str = Field(min_length=1, max_length=10)
    material: str = Field(min_length=1, max_length=40)
    descricao: Optional[str] = None
    validade: Optional[date] = None
    rodada: int = Field(ge=2, le=3)
    qtd_paletes: Optional[float] = Field(default=None, ge=0)
    qtd_caixas: Optional[float] = Field(default=None, ge=0)
    qtd_unidades: Optional[float] = Field(default=None, ge=0)
    obs: Optional[str] = Field(default=None, max_length=500)

    @field_validator("descricao", "obs")
    @classmethod
    def _texto(cls, v):
        return _limpo(v)

    @field_validator("material")
    @classmethod
    def _material(cls, v: str) -> str:
        return "".join(v.split())

    @field_validator("armazem")
    @classmethod
    def _arm(cls, v: str) -> str:
        return v.strip().upper()


class CorrigirRecontagem(BaseModel):
    inventario_data: date
    armazem: str = Field(min_length=1, max_length=10)

    @field_validator("armazem")
    @classmethod
    def _arm(cls, v: str) -> str:
        return v.strip().upper()



class OcultarInventarios(BaseModel):
    """Esconde (ou mostra de novo) no painel o inventário de uma data, ou de todas (sem data)."""
    inventario_data: Optional[date] = None
    armazem: Optional[str] = Field(default=None, max_length=10)
    oculto: bool = True

    @field_validator("armazem")
    @classmethod
    def _arm(cls, v: Optional[str]) -> Optional[str]:
        v = (v or "").strip().upper()
        return v or None
