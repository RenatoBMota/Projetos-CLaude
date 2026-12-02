"""Motor do módulo Armazenado não exposto.

Para cada filial, lê a última fotografia de estoque, aplica as políticas
vigentes (as da filial prevalecem sobre as globais), calcula a pontuação de
prioridade e grava a lista de elegíveis numa nova avaliação. A situação de cada
elegível (exposto, pendente, em solicitação...) é calculada na view
vw_exposicao_situacao.
"""
from datetime import date, timedelta
from decimal import Decimal
from typing import Any, Literal

from psycopg import Connection
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, model_validator

from . import medidas

CAMPOS: dict[str, tuple[str, str]] = {
    "curva_abc": ("texto", "Curva ABC"),
    "estoque": ("numero", "Estoque disponível"),
    "ultima_entrada_dias": ("numero", "Dias desde a última entrada"),
    "valor_estoque": ("numero", "Valor do estoque (R$)"),
    "area_exposicao_m2": ("numero", "Área de exposição (m²)"),
    "fornecedor_id": ("id", "Fornecedor"),
    "departamento": ("texto", "Departamento"),
    "tamanho": ("texto", "Tamanho da peça (cm)"),
    "tipo_peca": ("texto", "Tipo da peça (A, B, C)"),
    "maior_lado_cm": ("numero", "Maior lado da peça (cm)"),
    "sku": ("texto", "SKU"),
}

OPERADORES: dict[str, str] = {
    "maior": "maior que", "maior_igual": "maior ou igual a", "menor": "menor que",
    "menor_igual": "menor ou igual a", "igual": "igual a", "diferente": "diferente de",
    "entre": "entre", "incluir": "é um de", "excluir": "não é um de",
}

PRIORIDADES = ("critica", "alta", "media", "baixa")

Operador = Literal["maior", "maior_igual", "menor", "menor_igual", "igual", "diferente", "entre", "incluir", "excluir"]


class Condicao(BaseModel):
    campo: Literal[tuple(CAMPOS)]  # type: ignore[valid-type]
    operador: Operador
    valor: Any

    @model_validator(mode="after")
    def validar(self):
        tipo = CAMPOS[self.campo][0]
        v = self.valor
        if self.operador == "entre":
            if not isinstance(v, list) or len(v) != 2:
                raise ValueError(f"{CAMPOS[self.campo][1]}: 'entre' precisa de dois valores")
        elif self.operador in ("incluir", "excluir"):
            if not isinstance(v, list) or not v:
                raise ValueError(f"{CAMPOS[self.campo][1]}: informe ao menos um valor")
        elif isinstance(v, list):
            raise ValueError(f"{CAMPOS[self.campo][1]}: informe um único valor")
        valores = v if isinstance(v, list) else [v]
        if tipo in ("numero", "id"):
            try:
                valores = [float(x) if tipo == "numero" else int(x) for x in valores]
            except (TypeError, ValueError):
                raise ValueError(f"{CAMPOS[self.campo][1]}: valor numérico inválido")
            if self.operador == "entre" and valores[0] > valores[1]:
                valores = sorted(valores)
        else:
            valores = [str(x).strip() for x in valores if str(x).strip()]
            if not valores:
                raise ValueError(f"{CAMPOS[self.campo][1]}: informe o valor")
        if tipo != "numero" and self.operador in ("maior", "maior_igual", "menor", "menor_igual", "entre"):
            raise ValueError(f"{CAMPOS[self.campo][1]}: use igual, diferente, é um de ou não é um de")
        self.valor = valores if isinstance(v, list) else valores[0]
        return self


class Grupo(BaseModel):
    condicoes: list[Condicao] = Field(min_length=1)


class Regras(BaseModel):
    grupos: list[Grupo] = Field(default_factory=list)


def _comparar(atual, operador: str, valor, tipo: str) -> bool:
    if tipo == "texto":
        # sem espaços e com vírgula decimal: "46 x 46" = "46X46", "59.5X59.5" = "59,5X59,5"
        norm = lambda x: "".join(str(x).upper().replace("×", "X").replace(".", ",").split())  # noqa: E731
        atual = None if atual is None else norm(atual)
        valor = [norm(x) for x in valor] if isinstance(valor, list) else norm(valor)
    elif atual is not None:
        atual = float(atual)
    if operador == "excluir":
        return atual is None or atual not in valor
    if operador == "diferente":
        return atual is None or atual != valor
    if atual is None:
        return False
    if operador == "incluir":
        return atual in valor
    if operador == "igual":
        return atual == valor
    if operador == "entre":
        return valor[0] <= atual <= valor[1]
    if operador == "maior":
        return atual > valor
    if operador == "maior_igual":
        return atual >= valor
    if operador == "menor":
        return atual < valor
    return operador == "menor_igual" and atual <= valor


def _fmt(v) -> str:
    if isinstance(v, list):
        return ", ".join(_fmt(x) for x in v)
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    if isinstance(v, (int, float, Decimal)):
        return f"{v:,}".replace(",", "X").replace(".", ",").replace("X", ".")
    return str(v)


def descrever(c: dict, atual=None, nomes_fornecedor: dict | None = None) -> str:
    rotulo = CAMPOS[c["campo"]][1]
    valor = c["valor"]
    if c["campo"] == "fornecedor_id" and nomes_fornecedor:
        valor = [nomes_fornecedor.get(int(x), x) for x in valor] if isinstance(valor, list) \
            else nomes_fornecedor.get(int(valor), valor)
        atual = nomes_fornecedor.get(atual, atual) if atual is not None else None
    if c["operador"] == "entre":
        texto = f"{rotulo} entre {_fmt(valor[0])} e {_fmt(valor[1])}"
    else:
        texto = f"{rotulo} {OPERADORES[c['operador']]} {_fmt(valor)}"
    return texto if atual is None else f"{texto} ({_fmt(atual)})"


def elegivel(linha: dict, politica: dict) -> str | None:
    """Motivo da seleção, ou None se a linha não atende a política."""
    sku = linha["sku"].upper()
    if sku in {s.upper() for s in politica["excluir_skus"]}:
        return None
    if sku in {s.upper() for s in politica["incluir_skus"]}:
        return f"{politica['nome']}: incluído na lista da política"
    for grupo in politica["regras"].get("grupos", []):
        partes = []
        for c in grupo["condicoes"]:
            tipo = CAMPOS[c["campo"]][0]
            atual = linha.get(c["campo"])
            if not _comparar(atual, c["operador"], c["valor"], tipo):
                break
            partes.append(descrever(c, atual))
        else:
            return f"{politica['nome']}: " + " · ".join(partes)
    return None


def pontuar(linha: dict, parametros: dict) -> tuple[int, str]:
    pesos, faixas = parametros["pesos"], parametros["faixas"]
    pontos = int(pesos.get("curva", {}).get(str(linha.get("curva_abc") or "").strip().upper()[:1], 0) or 0)
    regra = pesos.get("estoque_acima", {})
    if linha["estoque"] is not None and float(linha["estoque"]) > float(regra.get("limite", 0)):
        pontos += int(regra.get("pontos", 0))
    regra = pesos.get("entrada_recente", {})
    if linha.get("ultima_entrada_dias") is not None and linha["ultima_entrada_dias"] <= float(regra.get("dias", 0)):
        pontos += int(regra.get("pontos", 0))
    regra = pesos.get("fornecedores_estrategicos", {})
    if linha.get("fornecedor_id") in {int(x) for x in regra.get("ids", [])}:
        pontos += int(regra.get("pontos", 0))
    regra = pesos.get("valor_alto", {})
    if linha.get("valor_estoque") is not None and float(linha["valor_estoque"]) >= float(regra.get("limite", 0)) > 0:
        pontos += int(regra.get("pontos", 0))
    if pontos >= faixas["critica"]:
        prioridade = "critica"
    elif pontos >= faixas["alta"]:
        prioridade = "alta"
    elif pontos >= faixas["media"]:
        prioridade = "media"
    else:
        prioridade = "baixa"
    return pontos, prioridade


def parametros(conn: Connection) -> dict:
    return conn.execute("SELECT parametros FROM exposicao_config WHERE id = 1").fetchone()["parametros"]


def politicas_da_filial(conn: Connection, filial_id: int) -> list[dict]:
    lista = conn.execute(
        "SELECT * FROM exposicao_politicas WHERE ativo AND filial_id = %s ORDER BY id", (filial_id,)).fetchall()
    return lista or conn.execute(
        "SELECT * FROM exposicao_politicas WHERE ativo AND filial_id IS NULL ORDER BY id").fetchall()


SQL_ESTOQUE = """
    SELECT e.produto_id, e.quantidade, e.unidade, e.curva_abc, e.custo_unitario, e.ultima_entrada,
           p.sku, p.ativo, p.fornecedor_id, p.departamento, p.area_exposicao_m2,
           p.descricao, p.peca_largura_cm, p.peca_comprimento_cm
    FROM estoque_posicoes e JOIN produtos p ON p.id = e.produto_id
    WHERE e.filial_id = %(filial)s
      AND e.importacao_id = (SELECT max(importacao_id) FROM estoque_posicoes WHERE filial_id = %(filial)s)
"""


def processar(conn: Connection, filial_id: int, usuario_id: int | None, importacao_id: int | None = None) -> dict:
    """Roda o motor para uma filial e grava a avaliação. Devolve o resumo."""
    params, politicas = parametros(conn), politicas_da_filial(conn, filial_id)
    hoje = date.today()
    linhas = conn.execute(SQL_ESTOQUE, {"filial": filial_id}).fetchall()
    if importacao_id is None and linhas:
        importacao_id = conn.execute("SELECT max(importacao_id) AS i FROM estoque_posicoes WHERE filial_id = %s",
                                     (filial_id,)).fetchone()["i"]
    elegiveis = []
    for e in linhas:
        if not e["ativo"] or e["quantidade"] is None or e["quantidade"] <= 0:
            continue  # inativo não gera oportunidade; sem estoque não está armazenado
        valor = round(e["quantidade"] * e["custo_unitario"], 2) if e["custo_unitario"] is not None else None
        linha = {**e, **medidas.classificar(e["descricao"], e["peca_largura_cm"], e["peca_comprimento_cm"]),
                 "estoque": e["quantidade"], "valor_estoque": valor,
                 "ultima_entrada_dias": (hoje - e["ultima_entrada"]).days if e["ultima_entrada"] else None}
        for pol in politicas:
            motivo = elegivel(linha, pol)
            if motivo:
                pontos, prioridade = pontuar(linha, params)
                elegiveis.append((filial_id, e["produto_id"], pol["id"], pol["versao"], pontos, prioridade, motivo,
                                  e["quantidade"], e["unidade"], e["curva_abc"], e["custo_unitario"], valor,
                                  e["ultima_entrada"]))
                break
    aval = conn.execute(
        """INSERT INTO exposicao_avaliacoes (filial_id, importacao_id, analisados, elegiveis, politicas, usuario_id)
           VALUES (%s, %s, %s, %s, %s, %s) RETURNING id, criado_em""",
        (filial_id, importacao_id, len(linhas), len(elegiveis),
         Jsonb([{"id": p["id"], "nome": p["nome"], "versao": p["versao"]} for p in politicas]), usuario_id),
    ).fetchone()
    with conn.cursor() as cur:
        cur.executemany(
            """INSERT INTO exposicao_elegiveis (avaliacao_id, filial_id, produto_id, politica_id, politica_versao,
                   pontuacao, prioridade, motivo, quantidade, unidade, curva_abc, custo_unitario, valor_estoque,
                   ultima_entrada)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            [(aval["id"], *x) for x in elegiveis],
        )
    return {"filial_id": filial_id, "avaliacao_id": aval["id"], "analisados": len(linhas),
            "elegiveis": len(elegiveis), "politicas": len(politicas)}


def somar_dias_uteis(conn: Connection, inicio: date, dias: int, filial_id: int) -> date:
    """Data após `dias` dias úteis contados a partir do dia seguinte a `inicio`."""
    feriados = {r["data"] for r in conn.execute(
        "SELECT data FROM feriados WHERE data > %s AND data <= %s AND (filial_id IS NULL OR filial_id = %s)",
        (inicio, inicio + timedelta(days=dias * 3 + 30), filial_id))}
    atual, restantes = inicio, max(0, int(dias))
    while restantes > 0:
        atual += timedelta(days=1)
        if atual.weekday() < 5 and atual not in feriados:
            restantes -= 1
    return atual
