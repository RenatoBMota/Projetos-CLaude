import io
import uuid
from datetime import date, timedelta

import psycopg
import pytest
from openpyxl import Workbook, load_workbook

from conftest import BANCO, _url, criar_usuario
from test_fluxo import _acao, _aprovar_tudo, _nova, cenario  # noqa: F401
from app import motor_exposicao as motor


# ---------------------------------------------------------------------------
# Motor (sem banco)
# ---------------------------------------------------------------------------

POLITICA = {"nome": "Padrão", "incluir_skus": ["ESP-1"], "excluir_skus": ["X-9"], "regras": {"grupos": [
    {"condicoes": [{"campo": "curva_abc", "operador": "incluir", "valor": ["A", "B"]},
                   {"campo": "estoque", "operador": "maior", "valor": 10}]},
    {"condicoes": [{"campo": "ultima_entrada_dias", "operador": "menor_igual", "valor": 30}]},
]}}


def _linha(**kw):
    base = {"sku": "S1", "curva_abc": "a", "estoque": 50, "ultima_entrada_dias": 200, "valor_estoque": 100,
            "fornecedor_id": None, "area_exposicao_m2": None}
    return {**base, **kw}


def test_regras_e_ou():
    assert motor.elegivel(_linha(), POLITICA).startswith("Padrão: Curva ABC é um de A, B")
    assert motor.elegivel(_linha(estoque=5), POLITICA) is None             # 1º grupo falha, 2º também
    assert motor.elegivel(_linha(estoque=5, ultima_entrada_dias=12), POLITICA)  # OU: 2º grupo
    assert motor.elegivel(_linha(curva_abc="C"), POLITICA) is None
    assert motor.elegivel(_linha(curva_abc=None, ultima_entrada_dias=None), POLITICA) is None
    assert "lista" in motor.elegivel(_linha(sku="esp-1", curva_abc="C"), POLITICA)
    assert motor.elegivel(_linha(sku="X-9"), POLITICA) is None


def test_tamanho_e_tipo_pela_descricao():
    from app import medidas
    assert medidas.classificar("TECNOG 10X10A IV BR10020 PRETO 1,44") == {
        "tamanho": "10X10", "tipo_peca": "A", "maior_lado_cm": 10}
    c = medidas.classificar("CERBRAS 46X46C IPANEMA BG 2,30")
    assert (c["tamanho"], c["tipo_peca"]) == ("46X46", "C")
    assert medidas.classificar("PORCELANATO 60X60 POLIDO 1,44")["tipo_peca"] is None
    assert medidas.classificar("BACIA DECA")["tamanho"] is None
    assert medidas.classificar("X 33X46B", 60, 120)["tamanho"] == "60X120"  # medida cadastrada prevalece
    pol = {"nome": "Grandes tipo A", "incluir_skus": [], "excluir_skus": [], "regras": {"grupos": [
        {"condicoes": [{"campo": "tamanho", "operador": "incluir", "valor": ["46 x 46", "60x60"]},
                       {"campo": "tipo_peca", "operador": "igual", "valor": "c"}]},
        {"condicoes": [{"campo": "maior_lado_cm", "operador": "maior_igual", "valor": 90}]}]}}
    assert motor.elegivel(_linha(**medidas.classificar("CERBRAS 46X46C IPANEMA")), pol)
    assert motor.elegivel(_linha(**medidas.classificar("CERBRAS 46X46A IPANEMA")), pol) is None
    assert motor.elegivel(_linha(**medidas.classificar("ELIANE 90X90A")), pol)


def test_validacao_das_condicoes():
    with pytest.raises(ValueError):
        motor.Condicao(campo="estoque", operador="entre", valor=[1])
    with pytest.raises(ValueError):
        motor.Condicao(campo="curva_abc", operador="maior", valor="A")
    with pytest.raises(ValueError):
        motor.Condicao(campo="estoque", operador="maior", valor="dez")
    c = motor.Condicao(campo="estoque", operador="entre", valor=[50, "10"])
    assert c.valor == [10.0, 50.0]


def test_pontuacao_e_prioridade():
    params = {"pesos": {"curva": {"A": 40, "B": 25, "C": 10}, "estoque_acima": {"limite": 10, "pontos": 20},
                        "entrada_recente": {"dias": 60, "pontos": 15},
                        "fornecedores_estrategicos": {"ids": [7], "pontos": 10},
                        "valor_alto": {"limite": 5000, "pontos": 15}},
              "faixas": {"critica": 80, "alta": 60, "media": 40}}
    assert motor.pontuar(_linha(ultima_entrada_dias=10, fornecedor_id=7, valor_estoque=6000), params) == (100, "critica")
    assert motor.pontuar(_linha(), params) == (60, "alta")
    assert motor.pontuar(_linha(curva_abc="B", estoque=1), params) == (25, "baixa")


# ---------------------------------------------------------------------------
# Fluxo completo pela API
# ---------------------------------------------------------------------------

def _planilha(linhas, cabecalho=("filial", "sku", "quantidade", "unidade", "curva", "custo", "ultima_entrada",
                                 "descricao", "departamento")) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.append(list(cabecalho))
    for linha in linhas:
        ws.append(list(linha))
    saida = io.BytesIO()
    wb.save(saida)
    return saida.getvalue()


def _importar(k, conteudo, confirmar=True, quem="admin"):
    return k["c"].post("/api/exposicao/estoque/importar", headers=k[quem],
                       files={"arquivo": ("estoque.xlsx", conteudo)},
                       data={"confirmar": "true" if confirmar else "false"})


@pytest.fixture
def modulo(cenario):  # noqa: F811
    k = cenario
    c, adm = k["c"], k["admin"]
    pgm, bel = k["pgm"]["id"], k["bel"]["id"]
    k["conf"] = criar_usuario(c, adm, "conf@t.com", ["conferente"], pgm)
    k["resp"] = criar_usuario(c, adm, "resp@t.com", ["responsavel_exposicao"], pgm)
    k["gf"] = criar_usuario(c, adm, "gf@t.com", ["gestor_filial"], pgm)
    k["cons"] = criar_usuario(c, adm, "cons@t.com", ["consulta"])
    k["conf_bel"] = criar_usuario(c, adm, "confbel@t.com", ["conferente"], bel)
    r = c.post("/api/exposicao/politicas", headers=adm, json={"nome": "Padrão", "regras": {"grupos": [
        {"condicoes": [{"campo": "curva_abc", "operador": "incluir", "valor": ["A", "B"]},
                       {"campo": "estoque", "operador": "maior", "valor": 10}]}]}})
    assert r.status_code == 201, r.text
    k["politica"] = r.json()
    hoje = date.today().strftime("%d/%m/%Y")
    planilha = _planilha([
        ("PGM", "P1", 100, "M2", "A", "50,00", hoje, None, "Porcelanatos"),
        ("PGM", "P2", 40, "M2", "B", 20, hoje, None, None),
        ("PGM", "N1", "35,5", "M2", "A", 10, None, "Piso Novo 60x60", "Pisos"),  # produto novo
        ("PGM", "N2", 500, "M2", "C", 10, None, "Curva C", None),               # curva C: não elegível
        ("PGM", "N3", 5, "M2", "A", 10, None, "Pouco estoque", None),           # estoque baixo
        ("BEL", "P1", 80, "M2", "A", 50, None, None, None),
        ("XXX", "P1", 1, "M2", "A", 1, None, None, None),                       # filial inválida
        ("PGM", "SEM", 1, "M2", "A", 1, None, None, None),                      # produto inexistente
        ("PGM", "P2", 1, "M2", "A", 1, None, None, None),                       # repetido
    ])
    k["planilha"] = planilha
    return k


def _itens(k, quem="admin", **filtros):
    r = k["c"].get("/api/exposicao/itens", headers=k[quem], params=filtros)
    assert r.status_code == 200, r.text
    return {(i["filial_codigo"], i["sku"]): i for i in r.json()["itens"]}


def test_importacao_previa_e_motor(modulo):
    k = modulo
    previa = _importar(k, k["planilha"], confirmar=False).json()
    assert previa["importado"] is False and previa["validas"] == 6 and previa["total_erros"] == 3
    assert {e["linha"] for e in previa["erros"]} == {8, 9, 10}
    assert previa["produtos_novos"] == 3
    assert _importar(k, k["planilha"], quem="conf").status_code == 403

    r = _importar(k, k["planilha"]).json()
    assert r["importado"] and {a["elegiveis"] for a in r["avaliacoes"]} == {3, 1}
    assert _importar(k, k["planilha"]).status_code == 409  # mesmo arquivo de novo
    assert _importar(k, k["planilha"], confirmar=False).json()["ja_importado"]

    itens = _itens(k)
    assert set(itens) == {("PGM", "P1"), ("PGM", "P2"), ("PGM", "N1"), ("BEL", "P1")}
    assert itens[("PGM", "P1")]["situacao"] == "pendente_conferencia"
    assert itens[("PGM", "P1")]["prioridade"] == "critica"  # A(40) + estoque(20) + entrada recente(15) + ...
    assert float(itens[("PGM", "P1")]["valor_estoque"]) == 5000
    assert itens[("PGM", "N1")]["departamento"] == "Pisos"
    # escopo: conferente de Paragominas não vê Belém
    assert set(_itens(k, "conf")) == {("PGM", "P1"), ("PGM", "P2"), ("PGM", "N1")}
    assert set(_itens(k, "cons", curva="b")) == {("PGM", "P2")}
    assert set(_itens(k, "cons", departamento="Pisos")) == {("PGM", "N1")}
    assert ("PGM", "N1") in set(_itens(k, "cons", departamento="Outro,Pisos"))

    # política da filial prevalece sobre a global
    r = k["c"].post("/api/exposicao/politicas", headers=k["admin"], json={
        "nome": "Belém", "filial_id": k["bel"]["id"],
        "regras": {"grupos": [{"condicoes": [{"campo": "estoque", "operador": "maior", "valor": 1000}]}]}})
    assert r.status_code == 201
    k["c"].post("/api/exposicao/processar", headers=k["admin"], json={"filial_id": k["bel"]["id"]})
    assert ("BEL", "P1") not in _itens(k)
    # versão da política
    pol = k["politica"]
    r = k["c"].put(f"/api/exposicao/politicas/{pol['id']}", headers=k["admin"],
                   json={**{x: pol[x] for x in ("nome", "regras", "incluir_skus", "excluir_skus")}, "excluir_skus": ["P2"]})
    assert r.json()["versao"] == 2
    assert len(k["c"].get(f"/api/exposicao/politicas/{pol['id']}/versoes", headers=k["admin"]).json()) == 2
    k["c"].post("/api/exposicao/processar", headers=k["admin"], json={"filial_id": k["pgm"]["id"]})
    assert ("PGM", "P2") not in _itens(k)


def test_mostruario_reconhece_exposicao(modulo):
    k = modulo
    _importar(k, k["planilha"])
    s = _nova(k, q1=3, q2=1)
    s = _aprovar_tudo(k, s)
    itens_req = {i["produto_id"]: i["item_id"] if "item_id" in i else i["id"] for i in s["itens"]}
    corpo = {"chave": str(uuid.uuid4()), "itens": [{"item_id": v, "quantidade": q}
                                                   for v, q in zip(itens_req.values(), (3, 1))]}
    assert _acao(k, "dep", f"/api/solicitacoes/{s['id']}/expedir", corpo).status_code == 200
    itens = _itens(k)
    assert itens[("PGM", "P1")]["situacao"] == "exposto_mostruario"
    assert itens[("PGM", "P2")]["situacao"] == "exposto_mostruario"
    assert itens[("PGM", "N1")]["situacao"] == "pendente_conferencia"


def _conferir(k, sku, resultado, quem="conf", filial="pgm", fotos=None, **extra):
    produto_id = _itens(k)[(k[filial]["codigo"], sku)]["produto_id"]
    return k["c"].post("/api/exposicao/conferencias", headers=k[quem], files=fotos or {},
                       data={"filial_id": k[filial]["id"], "produto_id": produto_id, "resultado": resultado, **extra})


FOTO = {"fotos": ("foto.jpg", b"\xff\xd8\xff\xe0fake", "image/jpeg")}


def test_conferencia_e_solicitacao(modulo, tmp_path, monkeypatch):
    from app import config
    monkeypatch.setattr(config, "ANEXOS_DIR", str(tmp_path))
    k = modulo
    _importar(k, k["planilha"])

    # exposto → pede requisitante e quantidade e lança no Mostruário já aprovado e expedido
    assert _conferir(k, "P2", "exposto", quantidade="3").status_code == 400          # sem nome
    assert _conferir(k, "P2", "exposto", requisitante_nome="Ana").status_code == 400  # sem quantidade
    r = _conferir(k, "P2", "exposto", fotos=FOTO, local="Corredor 3", requisitante_nome="Ana Promotora",
                  quantidade="2,5")
    assert r.status_code == 201, r.text
    assert r.json()["fotos"] == 1
    req = r.json()["requisicao"]
    assert _itens(k)[("PGM", "P2")]["situacao"] == "exposto_mostruario"
    det = k["c"].get(f"/api/solicitacoes/{req['id']}", headers=k["admin"]).json()
    assert det["protocolo"] == req["protocolo"] and det["status"] == "em_exposicao"
    assert det["solicitante_nome"] == "Ana Promotora"
    assert {a["etapa"]: a["decisao"] for a in det["aprovacoes"]} == {"comercial": "aprovada", "logistica": "aprovada"}
    assert float(det["itens"][0]["qtd_em_loja"]) == 2.5

    # não aplicável exige justificativa e aprovação
    assert _conferir(k, "N1", "nao_aplicavel").status_code == 400
    assert _conferir(k, "N1", "nao_aplicavel", observacao="Fora de linha").status_code == 201
    assert _itens(k)[("PGM", "N1")]["situacao"] == "aguardando_aprovacao"
    pend = k["c"].get("/api/exposicao/aprovacoes", headers=k["gf"]).json()
    assert len(pend) == 1
    assert k["c"].post(f"/api/exposicao/conferencias/{pend[0]['id']}/aprovacao", headers=k["conf"],
                       json={"aprovado": True}).status_code == 403
    assert k["c"].post(f"/api/exposicao/conferencias/{pend[0]['id']}/aprovacao", headers=k["gf"],
                       json={"aprovado": True}).status_code == 200
    assert _itens(k)[("PGM", "N1")]["situacao"] == "nao_aplicavel"

    # conferente de outra filial não confere Paragominas; consulta não confere
    assert _conferir(k, "P1", "nao_exposto", quem="conf_bel").status_code == 404
    assert _conferir(k, "P1", "nao_exposto", quem="cons").status_code == 403

    # não exposto → solicitação com prazo em dias úteis
    r = _conferir(k, "P1", "nao_exposto", local="Depósito")
    assert r.status_code == 201, r.text
    sol = r.json()["solicitacao"]
    assert sol["numero"].startswith("EXP-") and sol["prioridade"] == "critica"
    assert date.fromisoformat(sol["prazo"]) > date.today() and date.fromisoformat(sol["prazo"]).weekday() < 5
    assert _itens(k)[("PGM", "P1")]["situacao"] == "aguardando_exposicao"
    assert _conferir(k, "P1", "nao_exposto").status_code == 409  # uma solicitação ativa por produto

    sid = sol["id"]
    det = k["c"].get(f"/api/exposicao/solicitacoes/{sid}", headers=k["resp"]).json()
    assert set(det["acoes"]) == {"iniciar", "concluir"}
    assert k["c"].post(f"/api/exposicao/solicitacoes/{sid}/iniciar", headers=k["resp"]).status_code == 200
    assert _itens(k)[("PGM", "P1")]["situacao"] == "em_execucao"
    novo_prazo = (date.today() + timedelta(days=30)).isoformat()
    assert k["c"].post(f"/api/exposicao/solicitacoes/{sid}/prorrogar", headers=k["resp"],
                       json={"prazo": novo_prazo, "justificativa": "Aguardando painel"}).status_code == 403
    assert k["c"].post(f"/api/exposicao/solicitacoes/{sid}/prorrogar", headers=k["gf"],
                       json={"prazo": novo_prazo, "justificativa": "Aguardando painel"}).status_code == 200
    # conclusão exige foto (parâmetro padrão)
    assert k["c"].post(f"/api/exposicao/solicitacoes/{sid}/concluir", headers=k["resp"],
                       data={"local": "Ilha 2"}).status_code == 400
    r = k["c"].post(f"/api/exposicao/solicitacoes/{sid}/concluir", headers=k["resp"], data={"local": "Ilha 2"},
                    files=FOTO)
    assert r.status_code == 400  # sem requisitante e quantidade
    r = k["c"].post(f"/api/exposicao/solicitacoes/{sid}/concluir", headers=k["resp"],
                    data={"local": "Ilha 2", "requisitante_nome": "Edu", "quantidade": "4"}, files=FOTO)
    assert r.status_code == 200, r.text
    assert r.json()["requisicao"]["protocolo"]
    det = k["c"].get(f"/api/exposicao/solicitacoes/{sid}", headers=k["gf"]).json()
    assert det["status"] == "exposto" and det["acoes"] == []
    assert [e["tipo"] for e in det["eventos"]] == ["abertura", "inicio", "prorrogacao", "conclusao"]
    assert len(det["evidencias"]) == 1
    foto = k["c"].get(f"/api/exposicao/evidencias/{det['evidencias'][0]['id']}", headers=k["cons"])
    assert foto.status_code == 200 and foto.content.startswith(b"\xff\xd8")
    assert k["c"].get(f"/api/exposicao/evidencias/{det['evidencias'][0]['id']}",
                      headers=k["conf_bel"]).status_code == 404
    assert _itens(k)[("PGM", "P1")]["situacao"] == "exposto_mostruario"

    # divergência: estava exposto e não está mais
    r = _conferir(k, "P2", "nao_exposto")
    assert r.json()["divergencia"] is True

    # painel e resumo
    p = k["c"].get("/api/exposicao/painel", headers=k["gf"]).json()
    ind = p["indicadores"]
    assert ind["elegiveis"] == 3 and ind["expostos_mostruario"] == 1 and ind["nao_expostos"] == 1
    assert ind["pct_exposto"] == round(1 / 3, 4)
    assert p["solicitacoes"]["concluidas"] == 1 and p["divergencias"] == 1
    assert k["c"].get("/api/exposicao/resumo", headers=k["conf"]).json()["filas"] == {"conferir": 0}

    # relatórios
    for nome in ("itens", "filial", "departamento", "fornecedor", "curva", "solicitacoes", "conferencias"):
        r = k["c"].get(f"/api/exposicao/relatorios/{nome}", headers=k["cons"])
        assert r.status_code == 200, (nome, r.text)
        assert r.json()["linhas"], nome
        x = k["c"].get(f"/api/exposicao/relatorios/{nome}", headers=k["cons"], params={"formato": "xlsx"})
        assert x.status_code == 200
        load_workbook(io.BytesIO(x.content))


def test_revalidacao_e_cancelamento(modulo):
    k = modulo
    _importar(k, k["planilha"])
    # confirmação antiga (sem amostra no Mostruário) vence e volta para revalidar
    p2 = _itens(k)[("PGM", "P2")]
    with psycopg.connect(_url(BANCO)) as conn:
        conn.execute("""INSERT INTO exposicao_conferencias (filial_id, produto_id, resultado, usuario_id, criado_em)
                        VALUES (%s, %s, 'exposto', 1, now() - interval '120 days')""",
                     (p2["filial_id"], p2["produto_id"]))
    item = _itens(k)[("PGM", "P2")]
    assert item["situacao"] == "pendente_conferencia" and item["revalidacao"] is True

    # peças convertidas em m² pela medida da descrição ("Piso Novo 60x60" = 0,36 m²/peça)
    r = _conferir(k, "N1", "exposto", requisitante_nome="Bia", pecas="5")
    assert r.status_code == 201, r.text
    det = k["c"].get(f"/api/solicitacoes/{r.json()['requisicao']['id']}", headers=k["admin"]).json()
    assert float(det["itens"][0]["qtd_em_loja"]) == 1.8
    with psycopg.connect(_url(BANCO)) as conn:  # devolve a amostra para testar o cancelamento abaixo
        conn.execute("DELETE FROM exposicao_conferencias WHERE produto_id = %s AND resultado = 'exposto'",
                     (_itens(k)[("PGM", "N1")]["produto_id"],))
    sol = _conferir(k, "P1", "nao_exposto").json()["solicitacao"]
    assert k["c"].post(f"/api/exposicao/solicitacoes/{sol['id']}/cancelar", headers=k["gf"],
                       json={"justificativa": ""}).status_code == 422
    assert k["c"].post(f"/api/exposicao/solicitacoes/{sol['id']}/cancelar", headers=k["gf"],
                       json={"justificativa": "Produto sem espaço"}).status_code == 200
    assert _itens(k)[("PGM", "P1")]["situacao"] == "pendente_conferencia"


def test_parametros_e_feriados(modulo):
    k = modulo
    cfg = k["c"].get("/api/exposicao/config", headers=k["cons"]).json()
    params = cfg["parametros"]
    assert k["c"].put("/api/exposicao/config", headers=k["gf"], json=params).status_code == 403
    ruim = {**params, "faixas": {"critica": 10, "alta": 60, "media": 40}}
    assert k["c"].put("/api/exposicao/config", headers=k["admin"], json=ruim).status_code == 400
    novo = {**params, "prazos": {**params["prazos"], "critica": 1}}
    assert k["c"].put("/api/exposicao/config", headers=k["admin"], json=novo).status_code == 200

    # feriado no próximo dia útil empurra o prazo
    proximo = date.today() + timedelta(days=1)
    while proximo.weekday() >= 5:
        proximo += timedelta(days=1)
    assert k["c"].post("/api/exposicao/feriados", headers=k["admin"],
                       json={"data": proximo.isoformat(), "descricao": "Feriado"}).status_code == 201
    _importar(k, k["planilha"])
    sol = _conferir(k, "P1", "nao_exposto").json()["solicitacao"]
    prazo = date.fromisoformat(sol["prazo"])
    assert prazo > proximo and prazo.weekday() < 5



def test_nova_planilha_substitui_todo_estoque(modulo):
    k = modulo
    assert _importar(k, k["planilha"]).json()["importado"]
    assert ("BEL", "P1") in _itens(k)
    nova = _planilha([("PGM", "P1", 60, "M2", "A", 50, None, None, None)])
    previa = _importar(k, nova, confirmar=False).json()
    assert [f["codigo"] for f in previa["filiais_zeradas"]] == ["BEL"]
    assert _importar(k, nova).json()["importado"]
    itens = _itens(k)
    assert set(itens) == {("PGM", "P1")}  # P2, N1 e Belém saíram com a planilha anterior
    assert float(itens[("PGM", "P1")]["quantidade"]) == 60
    r = k["c"].get(f"/api/produtos/{itens[('PGM', 'P1')]['produto_id']}/ficha", headers=k["admin"]).json()
    assert [e["filial_codigo"] for e in r["estoque"]] == ["PGM"]
