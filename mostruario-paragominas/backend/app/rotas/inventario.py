"""Inventário do Mostruário.

Abre-se um inventário por filial com um escopo (fornecedores, departamentos,
tamanhos, tipos de peça ou produtos). A equipe lança o que encontrou na loja;
o mesmo produto pode aparecer várias vezes, uma por local de exposição. No
fechamento, o total contado substitui o saldo em loja do Mostruário: a sobra
entra como requisição já aprovada e expedida e a falta é baixada com o motivo
"Ajuste de inventário".
"""
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from psycopg import Connection
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from .. import medidas, mostruario_direto as direto
from ..db import auditar, get_conn
from ..seguranca import exigir_perfil, filiais_permitidas, pode_ver_filial
from .solicitacoes import _status as recalcular_status

router = APIRouter(prefix="/api/inventarios", tags=["inventario"])

PERFIS_CONTAR = ("admin", "gestor", "deposito", "gestor_filial", "conferente")
PERFIS_GERIR = ("admin", "gestor", "deposito", "gestor_filial")
contar = exigir_perfil(*PERFIS_CONTAR)
gerir = exigir_perfil(*PERFIS_GERIR)


class Escopo(BaseModel):
    fornecedor_ids: list[int] = []
    departamentos: list[str] = []
    tamanhos: list[str] = []
    tipos: list[str] = []
    produto_ids: list[int] = []


class InventarioIn(BaseModel):
    filial_id: int
    descricao: str | None = None
    escopo: Escopo = Escopo()


class ContagemIn(BaseModel):
    produto_id: int
    quantidade: Decimal | None = Field(default=None, ge=0)
    pecas: Decimal | None = Field(default=None, ge=0)
    local: str | None = None


class FecharIn(BaseModel):
    observacao: str | None = None


class CancelarIn(BaseModel):
    justificativa: str = Field(min_length=3)


# ---------------------------------------------------------------------------
# Escopo
# ---------------------------------------------------------------------------

def _norm(texto) -> str:
    return "".join(str(texto or "").upper().replace("×", "X").replace(".", ",").split())


SQL_PRODUTOS = """
    SELECT p.id, p.sku, p.descricao, p.unidade, p.fornecedor_id, p.departamento, p.peca_largura_cm,
           p.peca_comprimento_cm, p.area_peca_m2, p.custo_referencia, p.ativo, f.razao_social AS fornecedor
    FROM produtos p LEFT JOIN fornecedores f ON f.id = p.fornecedor_id
"""


def _classificar(p: dict) -> dict:
    return {**p, **medidas.classificar(p["descricao"], p["peca_largura_cm"], p["peca_comprimento_cm"])}


def _no_escopo(p: dict, e: Escopo) -> bool:
    """Dentro de um critério basta um valor (OU); entre critérios valem todos (E)."""
    if e.produto_ids and p["id"] not in e.produto_ids:
        return False
    if e.fornecedor_ids and p["fornecedor_id"] not in e.fornecedor_ids:
        return False
    if e.departamentos and _norm(p["departamento"]) not in {_norm(d) for d in e.departamentos}:
        return False
    if e.tamanhos and _norm(p["tamanho"]) not in {_norm(t) for t in e.tamanhos}:
        return False
    if e.tipos and _norm(p["tipo_peca"]) not in {_norm(t) for t in e.tipos}:
        return False
    return True


def produtos_do_escopo(conn: Connection, escopo: Escopo, filial_id: int) -> dict[int, dict]:
    """Produtos ativos que atendem ao escopo, mais os inativos que ainda têm saldo na loja."""
    em_loja = direto.em_loja_por_produto(conn, filial_id)
    linhas = conn.execute(SQL_PRODUTOS + " WHERE p.ativo OR p.id = ANY(%s)", (list(em_loja),)).fetchall()
    return {p["id"]: p for p in map(_classificar, linhas) if _no_escopo(p, escopo)}


def descrever_escopo(conn: Connection, e: Escopo) -> str:
    partes = []
    if e.fornecedor_ids:
        nomes = [r["razao_social"] for r in conn.execute(
            "SELECT razao_social FROM fornecedores WHERE id = ANY(%s) ORDER BY razao_social", (e.fornecedor_ids,))]
        partes.append("Fornecedor: " + ", ".join(nomes))
    if e.departamentos:
        partes.append("Departamento: " + ", ".join(e.departamentos))
    if e.tamanhos:
        partes.append("Tamanho: " + ", ".join(_norm(t) for t in e.tamanhos))
    if e.tipos:
        partes.append("Tipo: " + ", ".join(_norm(t) for t in e.tipos))
    if e.produto_ids:
        skus = [r["sku"] for r in conn.execute("SELECT sku FROM produtos WHERE id = ANY(%s) ORDER BY sku",
                                               (e.produto_ids,))]
        partes.append("Produtos: " + ", ".join(skus))
    return " · ".join(partes) or "Todo o mostruário da filial"


# ---------------------------------------------------------------------------
# Consulta
# ---------------------------------------------------------------------------

def _carregar(conn: Connection, usuario: dict, iid: int, travar: bool = False) -> dict:
    inv = conn.execute(
        f"""SELECT i.*, f.nome AS filial, f.codigo AS filial_codigo, ua.nome AS aberto_por_nome,
                   ue.nome AS encerrado_por_nome, s.protocolo AS requisicao_protocolo
            FROM inventarios i JOIN filiais f ON f.id = i.filial_id
            JOIN usuarios ua ON ua.id = i.aberto_por LEFT JOIN usuarios ue ON ue.id = i.encerrado_por
            LEFT JOIN solicitacoes s ON s.id = i.requisicao_id
            WHERE i.id = %s {'FOR UPDATE OF i' if travar else ''}""", (iid,)).fetchone()
    if inv is None or not pode_ver_filial(usuario, inv["filial_id"]):
        raise HTTPException(404, "Inventário não encontrado")
    return inv


def _aberto(inv: dict) -> None:
    if inv["status"] != "aberto":
        raise HTTPException(409, f"Inventário {inv['numero']} está {inv['status']}")


def _contagens(conn: Connection, iid: int) -> list[dict]:
    return conn.execute(
        """SELECT c.*, u.nome AS usuario FROM inventario_contagens c JOIN usuarios u ON u.id = c.usuario_id
           WHERE c.inventario_id = %s ORDER BY c.id""", (iid,)).fetchall()


def comparativo(conn: Connection, inv: dict) -> list[dict]:
    """Por produto: saldo no sistema x contado, com as linhas e as pendências de local."""
    escopo = Escopo(**inv["escopo"])
    linhas = _contagens(conn, inv["id"])
    contados = {c["produto_id"] for c in linhas}
    produtos = produtos_do_escopo(conn, escopo, inv["filial_id"])
    em_loja = direto.em_loja_por_produto(conn, inv["filial_id"], list(produtos) + list(contados))
    ids = {p for p in em_loja if p in produtos} | contados
    faltando = ids - set(produtos)
    if faltando:  # contado antes de o produto sair do escopo (ex.: inativado)
        for p in conn.execute(SQL_PRODUTOS + " WHERE p.id = ANY(%s)", (list(faltando),)).fetchall():
            produtos[p["id"]] = _classificar(p)
    resultado = []
    for pid in ids:
        p = produtos[pid]
        meus = [c for c in linhas if c["produto_id"] == pid]
        sistema = em_loja.get(pid, Decimal(0))
        contado = sum((c["quantidade"] for c in meus), Decimal(0))
        locais = [(c["local"] or "").strip() for c in meus]
        pendencia = None
        if len(meus) > 1:
            if any(not loc for loc in locais):
                pendencia = "Produto lançado mais de uma vez: informe o local de exposição de cada lançamento"
            elif len({loc.lower() for loc in locais}) < len(locais):
                pendencia = "Produto lançado mais de uma vez no mesmo local: os locais devem ser diferentes"
        resultado.append({
            "produto_id": pid, "sku": p["sku"], "descricao": p["descricao"], "unidade": p["unidade"],
            "fornecedor": p["fornecedor"], "tamanho": p["tamanho"], "tipo_peca": p["tipo_peca"],
            "area_peca_m2": p["area_peca_m2"], "custo": p["custo_referencia"],
            "qtd_sistema": sistema, "qtd_contada": contado, "diferenca": contado - sistema,
            "valor_diferenca": round((contado - sistema) * (p["custo_referencia"] or 0), 2),
            "contado": bool(meus), "linhas": meus, "pendencia": pendencia,
        })
    resultado.sort(key=lambda r: (r["pendencia"] is None, r["contado"], r["descricao"]))
    return resultado


def _resumo(itens: list[dict]) -> dict:
    sobra = [i for i in itens if i["diferenca"] > 0]
    falta = [i for i in itens if i["diferenca"] < 0]
    return {
        "produtos": len(itens), "contados": sum(1 for i in itens if i["contado"]),
        "nao_contados": sum(1 for i in itens if not i["contado"]),
        "iguais": sum(1 for i in itens if i["diferenca"] == 0),
        "sobras": len(sobra), "faltas": len(falta),
        "valor_sobra": sum((i["valor_diferenca"] for i in sobra), Decimal(0)),
        "valor_falta": -sum((i["valor_diferenca"] for i in falta), Decimal(0)),
        "pendencias": sum(1 for i in itens if i["pendencia"]),
    }


@router.get("")
def listar(status: str = "", filial_id: int | None = None, usuario: dict = Depends(contar),
           conn: Connection = Depends(get_conn)):
    partes, params = ["true"], {}
    permitidas = filiais_permitidas(usuario)
    if permitidas is not None:
        partes.append("i.filial_id = ANY(%(filiais)s)")
        params["filiais"] = list(permitidas)
    if status:
        partes.append("i.status = ANY(%(status)s)")
        params["status"] = status.split(",")
    if filial_id:
        partes.append("i.filial_id = %(filial)s")
        params["filial"] = filial_id
    linhas = conn.execute(
        f"""SELECT i.id, i.numero, i.filial_id, f.nome AS filial, i.descricao, i.escopo, i.status, i.aberto_em,
                   ua.nome AS aberto_por_nome, i.encerrado_em, i.resumo,
                   (SELECT count(*) FROM inventario_contagens c WHERE c.inventario_id = i.id) AS lancamentos
            FROM inventarios i JOIN filiais f ON f.id = i.filial_id JOIN usuarios ua ON ua.id = i.aberto_por
            WHERE {' AND '.join(partes)} ORDER BY i.status = 'aberto' DESC, i.id DESC LIMIT 200""", params).fetchall()
    for i in linhas:
        i["escopo_texto"] = descrever_escopo(conn, Escopo(**i["escopo"]))
    return linhas


@router.get("/opcoes")
def opcoes(filial_id: int | None = None, usuario: dict = Depends(contar), conn: Connection = Depends(get_conn)):
    """Valores para montar o escopo: só o que está exposto hoje na filial (o inventário é do mostruário)."""
    if filial_id is None:
        return {"fornecedores": [], "departamentos": [], "tamanhos": [], "tipos": [], "produtos": []}
    if not pode_ver_filial(usuario, filial_id):
        raise HTTPException(403, "Filial fora da sua abrangência")
    em_loja = direto.em_loja_por_produto(conn, filial_id)
    produtos = [_classificar(p) for p in conn.execute(SQL_PRODUTOS + " WHERE p.id = ANY(%s)",
                                                       (list(em_loja),)).fetchall()]
    def contagem(chave):
        c: dict = {}
        for p in produtos:
            if p[chave]:
                c[p[chave]] = c.get(p[chave], 0) + 1
        return c
    forn = {}
    for p in produtos:
        if p["fornecedor_id"]:
            forn.setdefault(p["fornecedor_id"], {"id": p["fornecedor_id"], "razao_social": p["fornecedor"], "produtos": 0})
            forn[p["fornecedor_id"]]["produtos"] += 1
    tamanhos = contagem("tamanho")
    return {
        "fornecedores": sorted(forn.values(), key=lambda f: f["razao_social"] or ""),
        "departamentos": [{"valor": k, "produtos": v} for k, v in sorted(contagem("departamento").items())],
        "tamanhos": [{"valor": k, "produtos": tamanhos[k]} for k in
                     sorted(tamanhos, key=lambda t: [float(x.replace(",", ".")) for x in t.split("X")])],
        "tipos": [{"valor": k, "produtos": v} for k, v in sorted(contagem("tipo_peca").items())],
        "produtos": sorted(({"id": p["id"], "sku": p["sku"], "descricao": p["descricao"],
                             "qtd_em_loja": em_loja[p["id"]]} for p in produtos), key=lambda p: p["descricao"]),
    }


@router.post("/previa")
def previa_escopo(dados: InventarioIn, usuario: dict = Depends(gerir), conn: Connection = Depends(get_conn)):
    if not pode_ver_filial(usuario, dados.filial_id):
        raise HTTPException(403, "Filial fora da sua abrangência")
    produtos = produtos_do_escopo(conn, dados.escopo, dados.filial_id)
    em_loja = direto.em_loja_por_produto(conn, dados.filial_id, list(produtos))
    return {"produtos": len(produtos), "no_mostruario": len(em_loja),
            "qtd_em_loja": sum(em_loja.values(), Decimal(0)), "escopo_texto": descrever_escopo(conn, dados.escopo)}


@router.post("", status_code=201)
def abrir(dados: InventarioIn, usuario: dict = Depends(gerir), conn: Connection = Depends(get_conn)):
    f = conn.execute("SELECT ativo FROM filiais WHERE id = %s", (dados.filial_id,)).fetchone()
    if f is None or not f["ativo"] or not pode_ver_filial(usuario, dados.filial_id):
        raise HTTPException(400, "Filial inválida ou fora da sua abrangência")
    conn.execute("SELECT pg_advisory_xact_lock(7402007, %s::int)", (dados.filial_id,))
    novos = produtos_do_escopo(conn, dados.escopo, dados.filial_id)
    if not novos:
        raise HTTPException(400, "Nenhum produto atende a este escopo")
    for outro in conn.execute("SELECT id, numero, escopo FROM inventarios WHERE filial_id = %s AND status = 'aberto'",
                              (dados.filial_id,)).fetchall():
        comuns = set(novos) & set(produtos_do_escopo(conn, Escopo(**outro["escopo"]), dados.filial_id))
        if comuns:
            raise HTTPException(409, f"O inventário {outro['numero']} já está aberto com {len(comuns)} produto(s) "
                                     "deste escopo. Feche-o ou cancele-o antes.")
    inv = conn.execute(
        """INSERT INTO inventarios (filial_id, descricao, escopo, aberto_por) VALUES (%s, %s, %s, %s)
           RETURNING id, numero""",
        (dados.filial_id, (dados.descricao or "").strip() or None, Jsonb(dados.escopo.model_dump()), usuario["id"]),
    ).fetchone()
    auditar(conn, usuario["id"], "inventarios", inv["id"], "abrir", depois=dados.model_dump())
    return inv


@router.get("/{iid}")
def detalhe(iid: int, usuario: dict = Depends(contar), conn: Connection = Depends(get_conn)):
    inv = _carregar(conn, usuario, iid)
    inv["escopo_texto"] = descrever_escopo(conn, Escopo(**inv["escopo"]))
    if inv["status"] == "fechado":
        inv["itens"] = conn.execute(
            """SELECT r.*, p.sku, p.descricao, p.unidade, r.diferenca * COALESCE(r.custo, 0) AS valor_diferenca
               FROM inventario_resultados r JOIN produtos p ON p.id = r.produto_id
               WHERE r.inventario_id = %s ORDER BY r.diferenca = 0, p.descricao""", (iid,)).fetchall()
        inv["linhas"] = _contagens(conn, iid)
        inv["resumo_atual"] = inv["resumo"]
    else:
        inv["itens"] = comparativo(conn, inv)
        inv["resumo_atual"] = _resumo(inv["itens"])
    inv["pode_gerir"] = bool(set(usuario["perfis"]) & set(PERFIS_GERIR))
    return inv


@router.get("/{iid}/produtos")
def buscar_produtos(iid: int, busca: str = "", usuario: dict = Depends(contar), conn: Connection = Depends(get_conn)):
    """Produtos do escopo para lançar a contagem."""
    inv = _carregar(conn, usuario, iid)
    termos = [_norm(t) for t in busca.split()][:6]
    produtos = produtos_do_escopo(conn, Escopo(**inv["escopo"]), inv["filial_id"])
    achados = [p for p in produtos.values()
               if all(t in _norm(p["sku"]) or t in _norm(p["descricao"]) for t in termos)]
    achados.sort(key=lambda p: (_norm(p["sku"]) != _norm(busca), p["descricao"]))
    achados = achados[:20]
    em_loja = direto.em_loja_por_produto(conn, inv["filial_id"], [p["id"] for p in achados])
    return [{k: p[k] for k in ("id", "sku", "descricao", "unidade", "area_peca_m2", "tamanho", "tipo_peca",
                               "fornecedor")} | {"qtd_sistema": em_loja.get(p["id"], 0)} for p in achados]


# ---------------------------------------------------------------------------
# Contagem
# ---------------------------------------------------------------------------

def _gravar_contagem(conn: Connection, inv: dict, dados: ContagemIn) -> tuple[Decimal, Decimal | None]:
    if dados.produto_id not in produtos_do_escopo(conn, Escopo(**inv["escopo"]), inv["filial_id"]):
        raise HTTPException(400, "Produto fora do escopo deste inventário")
    if dados.pecas is not None and dados.pecas > 0:
        return direto.quantidade_em_m2(conn, dados.produto_id, dados.pecas, None)
    if dados.quantidade is None:
        raise HTTPException(400, "Informe a quantidade encontrada")
    return dados.quantidade, None


@router.post("/{iid}/contagens", status_code=201)
def lancar(iid: int, dados: ContagemIn, usuario: dict = Depends(contar), conn: Connection = Depends(get_conn)):
    inv = _carregar(conn, usuario, iid, travar=True)
    _aberto(inv)
    quantidade, pecas = _gravar_contagem(conn, inv, dados)
    c = conn.execute(
        """INSERT INTO inventario_contagens (inventario_id, produto_id, quantidade, pecas, local, usuario_id)
           VALUES (%s, %s, %s, %s, %s, %s) RETURNING *""",
        (iid, dados.produto_id, quantidade, pecas, (dados.local or "").strip() or None, usuario["id"])).fetchone()
    return c


@router.put("/{iid}/contagens/{cid}")
def alterar(iid: int, cid: int, dados: ContagemIn, usuario: dict = Depends(contar),
            conn: Connection = Depends(get_conn)):
    inv = _carregar(conn, usuario, iid, travar=True)
    _aberto(inv)
    antes = conn.execute("SELECT * FROM inventario_contagens WHERE id = %s AND inventario_id = %s",
                         (cid, iid)).fetchone()
    if antes is None:
        raise HTTPException(404, "Lançamento não encontrado")
    quantidade, pecas = _gravar_contagem(conn, inv, dados)
    conn.execute("""UPDATE inventario_contagens SET produto_id = %s, quantidade = %s, pecas = %s, local = %s
                    WHERE id = %s""", (dados.produto_id, quantidade, pecas, (dados.local or "").strip() or None, cid))
    auditar(conn, usuario["id"], "inventario_contagens", cid, "alterar",
            antes={k: antes[k] for k in ("produto_id", "quantidade", "local")},
            depois={"produto_id": dados.produto_id, "quantidade": quantidade, "local": dados.local})
    return {"ok": True}


@router.delete("/{iid}/contagens/{cid}")
def excluir(iid: int, cid: int, usuario: dict = Depends(contar), conn: Connection = Depends(get_conn)):
    inv = _carregar(conn, usuario, iid, travar=True)
    _aberto(inv)
    antes = conn.execute("DELETE FROM inventario_contagens WHERE id = %s AND inventario_id = %s RETURNING *",
                         (cid, iid)).fetchone()
    if antes is None:
        raise HTTPException(404, "Lançamento não encontrado")
    auditar(conn, usuario["id"], "inventario_contagens", cid, "excluir",
            antes={k: antes[k] for k in ("produto_id", "quantidade", "local")})
    return {"ok": True}


# ---------------------------------------------------------------------------
# Fechamento
# ---------------------------------------------------------------------------

@router.post("/{iid}/fechar")
def fechar(iid: int, dados: FecharIn, usuario: dict = Depends(gerir), conn: Connection = Depends(get_conn)):
    inv = _carregar(conn, usuario, iid, travar=True)
    _aberto(inv)
    itens = comparativo(conn, inv)
    if not any(i["contado"] for i in itens):
        raise HTTPException(400, "Nenhuma contagem lançada")
    pendentes = [i for i in itens if i["pendencia"]]
    if pendentes:
        raise HTTPException(400, "Locais de exposição pendentes: " + "; ".join(
            f"{i['sku']} — {i['pendencia']}" for i in pendentes[:5]))
    texto = f"Inventário {inv['numero']}"
    afetadas: set[int] = set()
    sobras = []
    for i in itens:
        locais = ", ".join(sorted({(c["local"] or "").strip() for c in i["linhas"] if c["local"]})) or None
        if i["diferenca"] < 0:
            afetadas |= direto.baixar_por_inventario(conn, usuario, inv["filial_id"], i["produto_id"],
                                                     -i["diferenca"], texto, f"inv:{iid}:{i['produto_id']}")
        elif i["diferenca"] > 0:
            todas_em_pecas = i["qtd_sistema"] == 0 and all(c["pecas"] is not None for c in i["linhas"])
            pecas = sum((c["pecas"] for c in i["linhas"]), Decimal(0)) if todas_em_pecas else None
            sobras.append({"produto_id": i["produto_id"], "quantidade": i["diferenca"], "pecas": pecas or None,
                           "observacao": f"{texto}" + (f" — locais: {locais}" if locais else "")})
        conn.execute(
            """INSERT INTO inventario_resultados (inventario_id, produto_id, qtd_sistema, qtd_contada, diferenca, custo,
                                                  locais)
               VALUES (%s, %s, %s, %s, %s, %s, %s)""",
            (iid, i["produto_id"], i["qtd_sistema"], i["qtd_contada"], i["diferenca"], i["custo"], locais))
    for sid in afetadas:
        recalcular_status(conn, sid, usuario)
    requisicao = None
    if sobras:
        requisicao = direto.registrar_ja_exposto(conn, usuario, inv["filial_id"], sobras, None, texto, f"inv:{iid}")
    resumo = _resumo(itens)
    conn.execute(
        """UPDATE inventarios SET status = 'fechado', encerrado_por = %s, encerrado_em = now(), observacao = %s,
                  requisicao_id = %s, resumo = %s WHERE id = %s""",
        (usuario["id"], (dados.observacao or "").strip() or None, requisicao and requisicao["id"],
         Jsonb({k: float(v) if isinstance(v, Decimal) else v for k, v in resumo.items()}), iid))
    auditar(conn, usuario["id"], "inventarios", iid, "fechar",
            depois={**{k: str(v) for k, v in resumo.items()}, "requisicao_id": requisicao and requisicao["id"]})
    return {"ok": True, "resumo": resumo, "requisicao": requisicao}


@router.post("/{iid}/cancelar")
def cancelar(iid: int, dados: CancelarIn, usuario: dict = Depends(gerir), conn: Connection = Depends(get_conn)):
    inv = _carregar(conn, usuario, iid, travar=True)
    _aberto(inv)
    conn.execute("""UPDATE inventarios SET status = 'cancelado', encerrado_por = %s, encerrado_em = now(),
                           observacao = %s WHERE id = %s""", (usuario["id"], dados.justificativa.strip(), iid))
    auditar(conn, usuario["id"], "inventarios", iid, "cancelar", depois={"justificativa": dados.justificativa})
    return {"ok": True}
