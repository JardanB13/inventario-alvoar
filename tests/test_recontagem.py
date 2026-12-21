"""2ª e 3ª contagem e a correção da 1ª contagem."""
from conftest import linha


def rec(id_="rec-aaaaaaaa-1", rodada=2, **kw):
    base = {"id": id_, "inventario_data": "2026-12-18", "armazem": "FRIO", "material": "400011",
            "validade": "2027-01-24", "rodada": rodada}
    base.update(kw)
    return base


def ativos(analista, material="400011"):
    return [r for r in analista.get("/api/contagens").json() if r["material"] == material]


def test_recontagem_exige_login(cliente):
    assert cliente.get("/api/recontagens").status_code == 401
    assert cliente.post("/api/recontagens/corrigir", json={"inventario_data": "2026-12-18", "armazem": "FRIO"}).status_code == 401


def test_salvar_nao_duplica_o_item_da_mesma_rodada(analista):
    assert len(analista.post("/api/recontagens", json=[rec(qtd_caixas=5)]).json()) == 1
    # outro id, mesmo item e rodada: atualiza a linha que já existe
    r = analista.post("/api/recontagens", json=[rec(id_="rec-outro-id-2", qtd_caixas=7)]).json()
    assert r[0]["id"] == "rec-aaaaaaaa-1" and r[0]["qtd_caixas"] == 7
    analista.post("/api/recontagens", json=[rec(id_="rec-terceira-1", rodada=3)])
    lst = analista.get("/api/recontagens?data=2026-12-18&armazem=FRIO").json()
    assert sorted(x["rodada"] for x in lst) == [2, 3]


def test_corrigir_substitui_a_primeira_contagem_dos_dois_conferentes(analista):
    analista.post("/api/contagens", json=[
        linha("c1-linha-0001", pagina=2, numero=4, qtd_caixas=10),
        linha("c1-linha-0002", pagina=3, numero=1, qtd_caixas=2),          # mesmo item em outra linha da folha
        linha("c2-linha-0001", conferente="Conferente 2", qtd_caixas=11),
        linha("c1-outro-0001", material="401860", qtd_caixas=3),            # item sem erro: não muda
    ])
    analista.post("/api/recontagens", json=[rec(qtd_caixas=12, qtd_unidades=4)])
    r = analista.post("/api/recontagens/corrigir", json={"inventario_data": "2026-12-18", "armazem": "FRIO"}).json()
    assert r["itens"] == 1 and r["linhas"] == 2 and r["sem_quantidade"] == []

    lst = ativos(analista)
    assert len(lst) == 2
    assert {x["conferente"] for x in lst} == {"Conferente 1", "Conferente 2"}
    assert all(x["qtd_caixas"] == 12 and x["qtd_unidades"] == 4 and x["obs"] == "2ª contagem" for x in lst)
    c1 = next(x for x in lst if x["conferente"] == "Conferente 1")
    assert (c1["pagina"], c1["numero"]) == (2, 4)                           # fica no endereço da folha
    assert len(ativos(analista, "401860")) == 1
    assert analista.get("/api/recontagens").json()[0]["status"] == "corrigida"
    # as linhas originais ficam no histórico e podem ser restauradas
    hist = analista.get("/api/auditoria?limite=60").json()
    assert sum(1 for h in hist if h["acao"] == "excluir" and h["alvo_id"].startswith("c")) == 3


def test_terceira_contagem_vence_e_corrigir_de_novo_nao_duplica(analista):
    analista.post("/api/contagens", json=[linha("c1-linha-0001", qtd_caixas=10)])
    analista.post("/api/recontagens", json=[rec(qtd_caixas=12)])
    analista.post("/api/recontagens/corrigir", json={"inventario_data": "2026-12-18", "armazem": "FRIO"})
    # a 3ª contagem ainda sem quantidade não muda nada
    analista.post("/api/recontagens", json=[rec(id_="rec-terceira-1", rodada=3)])
    analista.post("/api/recontagens/corrigir", json={"inventario_data": "2026-12-18", "armazem": "FRIO"})
    assert [x["qtd_caixas"] for x in ativos(analista)] == [12]
    # com quantidade, a 3ª substitui a 2ª
    r = analista.post("/api/recontagens", json=[rec(id_="rec-terceira-1", rodada=3, qtd_caixas=9)]).json()
    assert r[0]["status"] == "aberta"
    analista.post("/api/recontagens/corrigir", json={"inventario_data": "2026-12-18", "armazem": "FRIO"})
    lst = ativos(analista)
    assert len(lst) == 1 and lst[0]["qtd_caixas"] == 9 and lst[0]["obs"] == "3ª contagem"


def test_item_que_ninguem_contou_entra_para_cada_conferente(analista):
    analista.post("/api/contagens", json=[linha("c1-linha-0001", material="401860"),
                                          linha("c2-linha-0001", conferente="Conferente 2", material="401860")])
    analista.post("/api/recontagens", json=[rec(validade=None, qtd_unidades=30)])
    r = analista.post("/api/recontagens/corrigir", json={"inventario_data": "2026-12-18", "armazem": "FRIO"}).json()
    assert r["linhas"] == 2
    assert all(x["qtd_unidades"] == 30 and x["validade"] is None for x in ativos(analista))


def test_corrigir_sem_itens_ou_sem_primeira_contagem(analista):
    corpo = {"inventario_data": "2026-12-18", "armazem": "FRIO"}
    assert analista.post("/api/recontagens/corrigir", json=corpo).status_code == 422
    analista.post("/api/recontagens", json=[rec(qtd_caixas=1)])
    assert analista.post("/api/recontagens/corrigir", json=corpo).status_code == 422


def test_excluir_recontagem(analista):
    analista.post("/api/recontagens", json=[rec(qtd_caixas=1)])
    assert analista.delete("/api/recontagens/rec-aaaaaaaa-1").status_code == 200
    assert analista.get("/api/recontagens").json() == []
    assert analista.delete("/api/recontagens/rec-aaaaaaaa-1").status_code == 404
