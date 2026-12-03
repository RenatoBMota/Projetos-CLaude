import io

from openpyxl import load_workbook

from test_exposicao import _importar, _planilha
from test_fluxo import cenario  # noqa: F401
from test_inventario import _expor


def test_estoque_do_grupo_sem_exposicao(cenario):
    k = cenario
    c, adm = k["c"], k["admin"]
    atc = c.post("/api/cadastros/filiais", headers=adm, json={"codigo": "ATC", "nome": "Atacado"}).json()
    _expor(k, 10, 4)  # P1 e P2 expostos em Paragominas
    # P3 só no atacado; P4 no atacado e em Belém; P1 no atacado (mas exposto em PGM); P5 sem estoque
    r = _importar(k, _planilha([
        ("ATC", "P1", 100, "M2", "A", "50", None, None, None),
        ("ATC", "P3", 300, "M2", "A", "40,00", "10/11/2026", "CERBRAS 46X46C IPANEMA BG 2,30", "Pisos"),
        ("ATC", "P4", 50, "M2", "C", "10", None, "TECNOG 10X10A IV PRETO 1,44", "Revest"),
        ("BEL", "P4", 20, "M2", "B", "10", None, None, None),
        ("BEL", "P5", 0, "M2", "A", "10", None, "SEM ESTOQUE 60X60", None),
    ]))
    assert r.status_code == 200, r.text

    g = c.get("/api/exposicao/grupo", headers=k["ges"]).json()
    por_sku = {i["sku"]: i for i in g["itens"]}
    assert set(por_sku) == {"P3", "P4"}  # P1 está exposto; P5 não tem estoque
    p4 = por_sku["P4"]
    assert float(p4["estoque"]) == 70 and p4["onde_tem"] == "ATC: 50 · BEL: 20" and p4["curva_abc"] == "B"
    assert g["itens"][0]["sku"] == "P3" and float(g["valor_total"]) == 12000 + 700
    assert {f["codigo"] for f in g["filiais_estoque"]} == {"ATC", "BEL"}

    # não exposto em Belém: P1 entra (exposto só em PGM), com a indicação de onde está exposto
    b = c.get("/api/exposicao/grupo", headers=k["ges"], params={"loja_id": k["bel"]["id"]}).json()
    por_sku = {i["sku"]: i for i in b["itens"]}
    assert set(por_sku) == {"P1", "P3", "P4"}
    assert por_sku["P1"]["exposto_em"] == "PGM: 10" and por_sku["P1"]["so_fora_da_loja"]
    assert not por_sku["P4"]["so_fora_da_loja"]

    # filtros
    q = lambda **p: {i["sku"] for i in c.get("/api/exposicao/grupo", headers=k["ges"], params=p).json()["itens"]}  # noqa
    assert q(tamanho="46 x 46") == {"P3"} and q(tipo="a") == {"P4"}
    assert q(estoque_filial_id=k["bel"]["id"]) == {"P4"} and q(busca="ipanema") == {"P3"}
    assert q(curva="A") == {"P3"}
    # vários departamentos de uma vez (a planilha traz a loja toda)
    assert q(departamento="Pisos") == {"P3"} and q(departamento="Pisos,Revest") == {"P3", "P4"}
    assert q(departamento="Louças") == set()
    o = c.get("/api/exposicao/opcoes", headers=k["ges"]).json()
    assert {"Pisos", "Revest"} <= set(o["todos_departamentos"])

    x = c.get("/api/exposicao/grupo", headers=k["ges"], params={"formato": "xlsx"})
    ws = load_workbook(io.BytesIO(x.content)).active
    assert ws["A1"].value == "Estoque do grupo sem exposição" and ws.max_row == 6
    assert c.get("/api/exposicao/grupo", headers=k["req"]).status_code == 403
