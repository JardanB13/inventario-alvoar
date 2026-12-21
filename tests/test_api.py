from conftest import linha


def test_saude_mostra_estrutura(cliente):
    r = cliente.get("/saude").json()
    assert r["ok"] and r["estrutura"] == r["estrutura_esperada"] == 3


def test_cadastros_iniciais(cliente):
    r = cliente.get("/api/cadastros").json()
    assert [c["nome"] for c in r["conferentes"]] == ["Conferente 1", "Conferente 2"]
    assert [a["codigo"] for a in r["armazens"]] == ["FRIO", "SECO"]
    assert r["regras"]["usoCritico"] == 35


def test_produtos_do_sku_carregados(cliente):
    prods = cliente.get("/api/produtos").json()
    assert len(prods) > 400
    assert any(p["codigo"] == "400011" and p["vida_util_dias"] == 60 for p in prods)


def test_login_errado_e_limite(cliente):
    for _ in range(8):
        assert cliente.post("/api/login", json={"senha": "errada"}).status_code == 401
    assert cliente.post("/api/login", json={"senha": "senha-de-teste"}).status_code == 429


def test_rotas_da_analista_exigem_login(cliente):
    assert cliente.get("/api/contagens").status_code == 401
    assert cliente.get("/api/inventarios").status_code == 401
    assert cliente.delete("/api/contagens/qualquer").status_code == 401


def test_envio_reenvio_e_correcao(analista):
    r = analista.post("/api/contagens", json=[linha()]).json()
    assert r["novos"] == 1 and r["recusados"] == []
    # reenviar igual não duplica
    r = analista.post("/api/contagens", json=[linha()]).json()
    assert r["novos"] == 0 and r["corrigidos"] == 0
    # reenviar corrigido atualiza (antes a correção era ignorada)
    r = analista.post("/api/contagens", json=[linha(qtd_caixas=12)]).json()
    assert r["corrigidos"] == 1
    rows = analista.get("/api/contagens").json()
    assert len(rows) == 1 and rows[0]["qtd_caixas"] == 12 and rows[0]["inventario_id"]
    audit = analista.get("/api/auditoria").json()
    assert audit[0]["acao"] == "corrigir" and audit[0]["detalhe"]["antes"]["qtd_caixas"] == 10


def test_outro_conferente_nao_altera_linha(analista):
    analista.post("/api/contagens", json=[linha()])
    r = analista.post("/api/contagens", json=[linha(conferente="Conferente 2", qtd_caixas=1)]).json()
    assert r["recusados"][0]["motivo"].startswith("Esta linha pertence")


def test_exige_quantidade(cliente):
    assert cliente.post("/api/contagens", json=[linha(qtd_caixas=None)]).status_code == 422


def test_exclusao_logica_e_restaurar(analista):
    analista.post("/api/contagens", json=[linha()])
    assert analista.delete("/api/contagens/aaaaaaaa-0001").json()["excluidos"] == 1
    assert analista.get("/api/contagens").json() == []
    todas = analista.get("/api/contagens", params={"incluir_excluidas": True}).json()
    assert todas[0]["excluido_por"] == "analista"
    assert analista.post("/api/contagens/aaaaaaaa-0001/restaurar").json()["restaurados"] == 1
    assert len(analista.get("/api/contagens").json()) == 1


def test_conferente_exclui_so_as_suas(analista):
    analista.post("/api/contagens", json=[linha(), linha("bbbbbbbb-0002", "Conferente 2")])
    r = analista.post("/api/contagens/excluir", json={"conferente": "Conferente 1", "ids": ["aaaaaaaa-0001", "bbbbbbbb-0002"]}).json()
    assert r["excluidos"] == 1
    assert [x["conferente"] for x in analista.get("/api/contagens").json()] == ["Conferente 2"]


def test_inventario_fechado_recusa_linhas(analista):
    analista.post("/api/contagens", json=[linha()])
    sess = analista.get("/api/inventarios").json()
    assert sess[0]["status"] == "aberto" and sess[0]["conferentes"][0]["linhas"] == 1
    analista.post("/api/inventarios/2026-12-18/FRIO/fechar")
    r = analista.post("/api/contagens", json=[linha("cccccccc-0003", numero=2)]).json()
    assert r["novos"] == 0 and "fechado" in r["recusados"][0]["motivo"]
    # outro armazém na mesma data continua aberto
    r = analista.post("/api/contagens", json=[linha("dddddddd-0004", armazem="SECO")]).json()
    assert r["novos"] == 1
    analista.post("/api/inventarios/2026-12-18/FRIO/reabrir")
    assert analista.post("/api/contagens", json=[linha("cccccccc-0003", numero=2)]).json()["novos"] == 1


def test_regras_e_exportacao(analista):
    assert analista.put("/api/config/regras", json={"usoAtencao": 50, "usoCritico": 30, "diasCritico": 15, "diasAtencao": 45}).status_code == 422
    analista.put("/api/config/regras", json={"usoAtencao": 25, "usoCritico": 40, "diasCritico": 10, "diasAtencao": 30})
    assert analista.get("/api/cadastros").json()["regras"]["usoCritico"] == 40
    analista.put("/api/config/exportacao", json={"centro": "C035", "email": "x@exemplo.com"})
    assert analista.get("/api/config/exportacao").json()["centro"] == "C035"
    analista.patch("/api/armazens/frio", json={"deposito": "pacb"})
    assert {a["codigo"]: a["deposito"] for a in analista.get("/api/armazens").json()}["FRIO"] == "PACB"
    # devolve o padrão para os outros testes
    analista.put("/api/config/regras", json={"usoAtencao": 20, "usoCritico": 35, "diasCritico": 15, "diasAtencao": 45})


def test_conferentes(analista):
    import uuid
    nome = f"Conferente {uuid.uuid4().hex[:6]}"
    r = analista.post("/api/conferentes", json={"nome": nome})
    assert r.status_code == 200
    assert analista.post("/api/conferentes", json={"nome": nome}).status_code == 409
    analista.patch(f"/api/conferentes/{r.json()['id']}", json={"ativo": False})
    assert nome not in [c["nome"] for c in analista.get("/api/cadastros").json()["conferentes"]]


def test_site_so_serve_a_lista(cliente):
    assert cliente.get("/").status_code == 200
    assert cliente.get("/js/app.js").status_code == 200
    assert cliente.get("/.env").status_code == 404
    assert cliente.get("/dados/inventario.db").status_code == 404
    assert cliente.get("/api/main.py").status_code == 404


def test_migracao_em_banco_antigo(tmp_path):
    """Banco criado pela versão antiga (só produtos e contagens) recebe as versões novas sem perder linhas."""
    from sqlalchemy import create_engine, text
    from api import migracoes
    eng = create_engine(f"sqlite:///{tmp_path / 'antigo.db'}")
    with eng.begin() as c:
        c.execute(text("CREATE TABLE inv_produtos (codigo VARCHAR(40) PRIMARY KEY, descricao TEXT NOT NULL, armazem VARCHAR(10), "
                       "vida_util_dias INTEGER, un_por_caixa INTEGER, atualizado_em DATETIME)"))
        c.execute(text("CREATE TABLE inv_contagens (id VARCHAR(64) PRIMARY KEY, inventario_data DATE NOT NULL, conferente VARCHAR(60) NOT NULL, "
                       "armazem VARCHAR(10) NOT NULL, material VARCHAR(40) NOT NULL, descricao TEXT, item_novo BOOLEAN NOT NULL, "
                       "qtd_caixas NUMERIC, qtd_unidades NUMERIC, validade DATE, obs TEXT, anotado_em DATETIME, enviado_em DATETIME NOT NULL)"))
        c.execute(text("INSERT INTO inv_contagens (id, inventario_data, conferente, armazem, material, item_novo, qtd_caixas, enviado_em) "
                       "VALUES ('antiga-0001', '2026-12-10', 'Conferente 1', 'FRIO', '400011', 0, 5, '2026-12-10 10:00:00')"))
    assert migracoes.aplicar(eng) == 3
    assert migracoes.aplicar(eng) == 3  # rodar de novo não faz nada
    with eng.connect() as c:
        assert c.execute(text("SELECT qtd_caixas, excluido_em FROM inv_contagens")).one() == (5, None)
        assert c.execute(text("SELECT count(*) FROM inv_conferentes")).scalar() == 2
        assert c.execute(text("SELECT count(*) FROM inv_recontagens")).scalar() == 0


def test_vivo_nao_depende_do_banco(cliente):
    assert cliente.get("/vivo").json() == {"ok": True}


def test_saude_responde_503_quando_o_banco_cai(cliente, monkeypatch):
    from api import banco

    class Quebrado:
        def connect(self):
            raise RuntimeError("banco dormindo")
    monkeypatch.setattr(banco, "engine", Quebrado())
    r = cliente.get("/saude")
    assert r.status_code == 503 and r.json()["ok"] is False


def test_limpar_data(analista):
    analista.post("/api/contagens", json=[
        linha("lim-0000001"), linha("lim-0000002", armazem="SECO"),
        linha("lim-0000003", inventario_data="2026-12-19")])
    analista.post("/api/recontagens", json=[{"id": "rec-lim-0001", "inventario_data": "2026-12-18", "armazem": "FRIO",
                                             "material": "400011", "rodada": 2, "qtd_caixas": 1}])
    # só o FRIO de 18/12
    assert analista.post("/api/contagens/limpar", json={"inventario_data": "2026-12-18", "armazem": "FRIO"}).json()["excluidos"] == 1
    assert sorted(r["id"] for r in analista.get("/api/contagens").json()) == ["lim-0000002", "lim-0000003"]
    assert analista.get("/api/recontagens").json() == []
    assert {(s["data"], s["armazem"]) for s in analista.get("/api/inventarios").json()} == {("2026-12-18", "SECO"), ("2026-12-19", "FRIO")}
    # a data inteira, todos os armazéns
    assert analista.post("/api/contagens/limpar", json={"inventario_data": "2026-12-18"}).json()["excluidos"] == 1
    assert [r["id"] for r in analista.get("/api/contagens").json()] == ["lim-0000003"]
    # continua no banco (exclusão lógica)
    assert len(analista.get("/api/contagens?incluir_excluidas=true").json()) == 3


def test_limpar_exige_login(cliente):
    assert cliente.post("/api/contagens/limpar", json={"inventario_data": "2026-12-18"}).status_code == 401


def test_limpar_todas_as_datas(analista):
    analista.post("/api/contagens", json=[linha("tod-0000001"), linha("tod-0000002", inventario_data="2026-12-17"),
                                          linha("tod-0000003", inventario_data="2026-12-17", armazem="SECO")])
    assert analista.post("/api/contagens/limpar", json={"armazem": "FRIO"}).json()["excluidos"] == 2
    assert [r["id"] for r in analista.get("/api/contagens").json()] == ["tod-0000003"]
    assert analista.post("/api/contagens/limpar", json={}).json()["excluidos"] == 1
    assert analista.get("/api/contagens").json() == []
    assert analista.get("/api/inventarios").json() == []
