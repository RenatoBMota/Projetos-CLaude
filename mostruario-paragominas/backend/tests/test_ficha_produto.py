from test_exposicao import _importar, _planilha
from test_fluxo import cenario  # noqa: F401
from test_inventario import _expor


def test_ficha_do_produto(cenario):
    k = cenario
    c = k["c"]
    _expor(k, 10, 4)
    assert _importar(k, _planilha([("PGM", "P1", 100, "M2", "A", "50", None, None, None),
                                    ("BEL", "P1", 30, "M2", "B", "50", None, None, None)])).status_code == 200
    f = c.get(f"/api/produtos/{k['p1']['id']}/ficha", headers=k["req"]).json()
    assert f["produto"]["sku"] == "P1"
    assert [(e["filial_codigo"], float(e["quantidade"])) for e in f["exposicao"]] == [("PGM", 10)]
    assert [x["filial_codigo"] for x in f["estoque"]] == ["PGM", "BEL"]
    assert len(f["requisicoes"]) == 1 and float(f["requisicoes"][0]["em_loja"]) == 10
    # requisitante de outra filial não vê as requisições de Paragominas
    assert c.get(f"/api/produtos/{k['p1']['id']}/ficha", headers=k["bel_req"]).json()["requisicoes"] == []
    assert c.get("/api/produtos/999999/ficha", headers=k["req"]).status_code == 404
