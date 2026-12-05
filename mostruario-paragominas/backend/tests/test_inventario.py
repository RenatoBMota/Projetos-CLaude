import uuid

import psycopg

from conftest import BANCO, _url

from conftest import criar_usuario
from test_fluxo import _acao, _aprovar_tudo, _nova, cenario  # noqa: F401


def _expor(k, q1, q2):
    """Requisição normal aprovada e expedida: P1 e P2 em exposição em Paragominas."""
    s = _aprovar_tudo(k, _nova(k, q1=q1, q2=q2))
    corpo = {"chave": str(uuid.uuid4()), "itens": [{"item_id": i["item_id"], "quantidade": q}
                                                   for i, q in zip(s["itens"], (q1, q2))]}
    assert _acao(k, "dep", f"/api/solicitacoes/{s['id']}/expedir", corpo).status_code == 200
    return s


def _em_loja(k, produto):
    r = k["c"].get("/api/amostras", headers=k["ges"], params={"limite": 500}).json()
    itens = r["itens"] if isinstance(r, dict) else r
    return sum(float(i["qtd_em_loja"]) for i in itens if i["sku"] == k[produto]["sku"])


def test_inventario_completo(cenario):
    k = cenario
    c, adm = k["c"], k["admin"]
    k["conf"] = criar_usuario(c, adm, "conf@t.com", ["conferente"], k["pgm"]["id"])
    p3 = c.post("/api/cadastros/produtos", headers=adm, json={
        "sku": "P3", "descricao": "CERBRAS 46X46C IPANEMA BG 2,30", "custo_referencia": 30}).json()
    p4 = c.post("/api/cadastros/produtos", headers=adm, json={
        "sku": "P4", "descricao": "TECNOG 10X10A IV PRETO 1,44", "custo_referencia": 10}).json()
    _expor(k, 10, 4)   # P1 = 10, P2 = 4
    _expor(k, 5, 1)    # P1 = 15 no total, em duas requisições

    # escopo por tamanho: só P3
    # opções do escopo: só o que está exposto na filial (P3 não está, então 46X46 não aparece)
    op = c.get("/api/inventarios/opcoes", headers=k["dep"], params={"filial_id": k["pgm"]["id"]}).json()
    assert {p["id"] for p in op["produtos"]} == {k["p1"]["id"], k["p2"]["id"]}
    assert "46X46" not in {t["valor"] for t in op["tamanhos"]}
    assert c.get("/api/inventarios/opcoes", headers=k["dep"]).json()["produtos"] == []
    pre = c.post("/api/inventarios/previa", headers=k["dep"], json={
        "filial_id": k["pgm"]["id"], "escopo": {"tamanhos": ["46 x 46"]}}).json()
    assert pre["produtos"] == 1 and pre["escopo_texto"] == "Tamanho: 46X46"
    assert c.post("/api/inventarios", headers=k["conf"], json={"filial_id": k["pgm"]["id"]}).status_code == 403

    # inventário geral da filial (sem filtro)
    inv = c.post("/api/inventarios", headers=k["dep"], json={"filial_id": k["pgm"]["id"], "descricao": "Geral"})
    assert inv.status_code == 201, inv.text
    iid = inv.json()["id"]
    assert inv.json()["numero"].startswith("INV-")
    # outro inventário com produtos em comum na mesma filial é bloqueado
    assert c.post("/api/inventarios", headers=k["dep"], json={
        "filial_id": k["pgm"]["id"], "escopo": {"produto_ids": [k["p1"]["id"]]}}).status_code == 409

    lanca = lambda dados, quem="conf": c.post(f"/api/inventarios/{iid}/contagens", headers=k[quem], json=dados)  # noqa
    # P1 em dois locais: 8 + 4 = 12 (sistema 15 → falta 3)
    a = lanca({"produto_id": k["p1"]["id"], "quantidade": 8, "local": "Painel A"})
    assert a.status_code == 201, a.text
    b = lanca({"produto_id": k["p1"]["id"], "quantidade": 4})
    # P3 não estava no Mostruário: 5 peças (caixa 2,30 m² com 11 peças = 0,209 m²/peça) → sobra
    assert float(lanca({"produto_id": p3["id"], "pecas": 5, "local": "Ilha 1"}).json()["quantidade"]) == 1.045
    # P2 não contado → zera (falta 5); P4 não está no mostruário nem foi contado → fica fora

    det = c.get(f"/api/inventarios/{iid}", headers=k["conf"]).json()
    por_sku = {i["sku"]: i for i in det["itens"]}
    assert set(por_sku) == {"P1", "P2", "P3"}
    assert float(por_sku["P1"]["qtd_sistema"]) == 15 and float(por_sku["P1"]["qtd_contada"]) == 12
    assert por_sku["P1"]["pendencia"] and det["resumo_atual"]["pendencias"] == 1

    # fechar exige local diferente em cada lançamento repetido
    r = c.post(f"/api/inventarios/{iid}/fechar", headers=k["dep"], json={})
    assert r.status_code == 400 and "P1" in r.json()["detail"]
    assert c.put(f"/api/inventarios/{iid}/contagens/{b.json()['id']}", headers=k["conf"], json={
        "produto_id": k["p1"]["id"], "quantidade": 4, "local": "painel a"}).status_code == 200
    assert "mesmo local" in c.post(f"/api/inventarios/{iid}/fechar", headers=k["dep"], json={}).json()["detail"]
    assert c.put(f"/api/inventarios/{iid}/contagens/{b.json()['id']}", headers=k["conf"], json={
        "produto_id": k["p1"]["id"], "quantidade": 4, "local": "Vitrine"}).status_code == 200
    assert c.post(f"/api/inventarios/{iid}/fechar", headers=k["conf"], json={}).status_code == 403

    r = c.post(f"/api/inventarios/{iid}/fechar", headers=k["dep"], json={"observacao": "Conferido com a loja"})
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["resumo"]["sobras"] == 1 and res["resumo"]["faltas"] == 2

    # o Mostruário passa a ser o contado
    assert _em_loja(k, "p1") == 12 and _em_loja(k, "p2") == 0
    req = c.get(f"/api/solicitacoes/{res['requisicao']['id']}", headers=k["ges"]).json()
    assert req["status"] == "em_exposicao" and req["finalidade"].startswith("Inventário INV-")
    assert float(req["itens"][0]["qtd_em_loja"]) == 1.045 and float(req["itens"][0]["quantidade_pecas"]) == 5
    det = c.get(f"/api/inventarios/{iid}", headers=k["ges"]).json()
    assert det["status"] == "fechado" and det["requisicao_protocolo"] == req["protocolo"]
    assert {i["sku"]: i["locais"] for i in det["itens"]}["P1"] == "Painel A, Vitrine"

    # baixa registrada como perda por "Ajuste de inventário"
    with psycopg.connect(_url(BANCO)) as conn:
        baixas = conn.execute("""SELECT mo.descricao, m.observacao, sum(m.quantidade) FROM movimentacoes m
                                 JOIN motivos mo ON mo.id = m.motivo_id WHERE m.tipo = 'perda'
                                 GROUP BY 1, 2""").fetchall()
    assert baixas == [("Ajuste de inventário", f"Inventário {inv.json()['numero']}", 8)]

    # fechado não aceita mais lançamentos; novo inventário já pode ser aberto
    assert lanca({"produto_id": k["p1"]["id"], "quantidade": 1}).status_code == 409
    novo = c.post("/api/inventarios", headers=k["dep"], json={
        "filial_id": k["pgm"]["id"], "escopo": {"produto_ids": [p4["id"]]}}).json()
    assert c.post(f"/api/inventarios/{novo['id']}/contagens", headers=k["conf"], json={
        "produto_id": k["p1"]["id"], "quantidade": 1}).status_code == 400   # fora do escopo
    assert c.post(f"/api/inventarios/{novo['id']}/cancelar", headers=k["dep"],
                  json={"justificativa": "Aberto por engano"}).status_code == 200
    assert {i["status"] for i in c.get("/api/inventarios", headers=k["dep"]).json()} == {"fechado", "cancelado"}
