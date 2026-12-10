"""Módulo Armazenado não exposto: estoque, políticas, conferência, solicitações e painel."""
import csv
import hashlib
import io
import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from openpyxl import Workbook
from psycopg import Connection, errors
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, ValidationError

from .. import config, medidas, mostruario_direto as direto, motor_exposicao as motor
from ..db import auditar, get_conn
from ..seguranca import exigir_perfil, filiais_permitidas, pode_ver_filial, tem_perfil
from .anexos import TIPOS
from .cadastros import _custo, _ler_planilha_bruta, _normalizar_coluna, _texto
from .relatorios import Relatorio, _formatar_csv, _formatar_xlsx

router = APIRouter(prefix="/api/exposicao", tags=["exposicao"])

PERFIS_VER = ("admin", "gestor", "gestor_filial", "conferente", "responsavel_exposicao", "consulta", "deposito")
PERFIS_CONFIGURAR = ("admin", "gestor")
PERFIS_CONFERIR = ("conferente", "gestor_filial", "gestor", "admin")
PERFIS_APROVAR = ("gestor_filial", "gestor", "admin")
PERFIS_EXECUTAR = ("responsavel_exposicao", "gestor_filial", "gestor", "admin")

ver = exigir_perfil(*PERFIS_VER)
configurar = exigir_perfil(*PERFIS_CONFIGURAR)
conferir = exigir_perfil(*PERFIS_CONFERIR)
aprovar = exigir_perfil(*PERFIS_APROVAR)
executar = exigir_perfil(*PERFIS_EXECUTAR)

SITUACOES = ("pendente_conferencia", "exposto_mostruario", "exposto_confirmado", "aguardando_exposicao",
             "em_execucao", "nao_localizado", "aguardando_aprovacao", "nao_aplicavel")
EXPOSTOS = ("exposto_mostruario", "exposto_confirmado")
NAO_EXPOSTOS = ("aguardando_exposicao", "em_execucao")
ATIVAS = ("aguardando_exposicao", "em_execucao")


def _filial_visivel(usuario: dict, filial_id: int) -> None:
    if not pode_ver_filial(usuario, filial_id):
        raise HTTPException(404, "Filial fora da sua abrangência")


def _abrangencia(usuario: dict, coluna: str, params: dict) -> str:
    permitidas = filiais_permitidas(usuario)
    if permitidas is None:
        return "true"
    params["filiais"] = list(permitidas)
    return f"{coluna} = ANY(%(filiais)s)"


# ---------------------------------------------------------------------------
# Parâmetros, feriados e políticas
# ---------------------------------------------------------------------------

class Parametros(BaseModel):
    pesos: dict
    faixas: dict[Literal["critica", "alta", "media"], int]
    prazos: dict[Literal["critica", "alta", "media", "baixa"], int]
    validade_confirmacao_dias: int = Field(ge=1, le=3650)
    foto_conferencia: Literal["obrigatoria", "opcional", "dispensada"]
    foto_conclusao: Literal["obrigatoria", "opcional", "dispensada"]


@router.get("/config")
def ler_config(_: dict = Depends(ver), conn: Connection = Depends(get_conn)):
    return {"parametros": motor.parametros(conn),
            "campos": [{"campo": k, "tipo": t, "rotulo": r} for k, (t, r) in motor.CAMPOS.items()],
            "operadores": [{"operador": k, "rotulo": r} for k, r in motor.OPERADORES.items()]}


@router.put("/config")
def gravar_config(dados: Parametros, usuario: dict = Depends(configurar), conn: Connection = Depends(get_conn)):
    if not (dados.faixas["critica"] > dados.faixas["alta"] > dados.faixas["media"] >= 0):
        raise HTTPException(400, "As faixas devem ser decrescentes: crítica > alta > média")
    if any(v < 0 for v in dados.prazos.values()):
        raise HTTPException(400, "Prazos não podem ser negativos")
    antes = motor.parametros(conn)
    novo = dados.model_dump()
    conn.execute("UPDATE exposicao_config SET parametros = %s, usuario_id = %s, alterado_em = now() WHERE id = 1",
                 (Jsonb(novo), usuario["id"]))
    auditar(conn, usuario["id"], "exposicao_config", 1, "alterar", antes, novo)
    return novo


class FeriadoIn(BaseModel):
    data: date
    descricao: str = Field(min_length=2)
    filial_id: int | None = None


@router.get("/feriados")
def listar_feriados(_: dict = Depends(ver), conn: Connection = Depends(get_conn)):
    return conn.execute("""SELECT fe.*, f.nome AS filial FROM feriados fe LEFT JOIN filiais f ON f.id = fe.filial_id
                           WHERE fe.data >= current_date - 365 ORDER BY fe.data""").fetchall()


@router.post("/feriados", status_code=201)
def criar_feriado(dados: FeriadoIn, usuario: dict = Depends(configurar), conn: Connection = Depends(get_conn)):
    novo = conn.execute("INSERT INTO feriados (data, descricao, filial_id) VALUES (%s, %s, %s) RETURNING *",
                        (dados.data, dados.descricao.strip(), dados.filial_id)).fetchone()
    auditar(conn, usuario["id"], "feriados", novo["id"], "criar", depois=novo)
    return novo


@router.delete("/feriados/{fid}", status_code=204)
def excluir_feriado(fid: int, usuario: dict = Depends(configurar), conn: Connection = Depends(get_conn)):
    antes = conn.execute("DELETE FROM feriados WHERE id = %s RETURNING *", (fid,)).fetchone()
    if antes is None:
        raise HTTPException(404, "Feriado não encontrado")
    auditar(conn, usuario["id"], "feriados", fid, "excluir", antes)


class PoliticaIn(BaseModel):
    nome: str = Field(min_length=2)
    filial_id: int | None = None
    regras: motor.Regras
    incluir_skus: list[str] = []
    excluir_skus: list[str] = []
    ativo: bool = True


def _skus(lista: list[str]) -> list[str]:
    return sorted({s.strip() for s in lista if s.strip()})


@router.get("/politicas")
def listar_politicas(_: dict = Depends(ver), conn: Connection = Depends(get_conn)):
    return conn.execute(
        """SELECT p.*, f.nome AS filial,
                  (SELECT max(v.criado_em) FROM exposicao_politica_versoes v WHERE v.politica_id = p.id) AS alterado_em,
                  (SELECT u.nome FROM exposicao_politica_versoes v JOIN usuarios u ON u.id = v.usuario_id
                    WHERE v.politica_id = p.id ORDER BY v.versao DESC LIMIT 1) AS alterado_por
           FROM exposicao_politicas p LEFT JOIN filiais f ON f.id = p.filial_id
           ORDER BY p.ativo DESC, p.filial_id NULLS FIRST, p.nome""").fetchall()


def _gravar_versao(conn: Connection, pol: dict, usuario_id: int) -> None:
    dados = {k: pol[k] for k in ("nome", "filial_id", "regras", "incluir_skus", "excluir_skus", "ativo")}
    conn.execute("INSERT INTO exposicao_politica_versoes (politica_id, versao, dados, usuario_id) VALUES (%s, %s, %s, %s)",
                 (pol["id"], pol["versao"], Jsonb(dados), usuario_id))


@router.post("/politicas", status_code=201)
def criar_politica(dados: PoliticaIn, usuario: dict = Depends(configurar), conn: Connection = Depends(get_conn)):
    pol = conn.execute(
        """INSERT INTO exposicao_politicas (nome, filial_id, regras, incluir_skus, excluir_skus, ativo)
           VALUES (%s, %s, %s, %s, %s, %s) RETURNING *""",
        (dados.nome.strip(), dados.filial_id, Jsonb(dados.regras.model_dump()), _skus(dados.incluir_skus),
         _skus(dados.excluir_skus), dados.ativo)).fetchone()
    _gravar_versao(conn, pol, usuario["id"])
    auditar(conn, usuario["id"], "exposicao_politicas", pol["id"], "criar", depois=pol)
    return pol


@router.put("/politicas/{pid}")
def alterar_politica(pid: int, dados: PoliticaIn, usuario: dict = Depends(configurar),
                     conn: Connection = Depends(get_conn)):
    antes = conn.execute("SELECT * FROM exposicao_politicas WHERE id = %s FOR UPDATE", (pid,)).fetchone()
    if antes is None:
        raise HTTPException(404, "Política não encontrada")
    pol = conn.execute(
        """UPDATE exposicao_politicas SET nome = %s, filial_id = %s, regras = %s, incluir_skus = %s,
                  excluir_skus = %s, ativo = %s, versao = versao + 1 WHERE id = %s RETURNING *""",
        (dados.nome.strip(), dados.filial_id, Jsonb(dados.regras.model_dump()), _skus(dados.incluir_skus),
         _skus(dados.excluir_skus), dados.ativo, pid)).fetchone()
    _gravar_versao(conn, pol, usuario["id"])
    auditar(conn, usuario["id"], "exposicao_politicas", pid, "alterar", antes, pol)
    return pol


@router.get("/politicas/{pid}/versoes")
def versoes_politica(pid: int, _: dict = Depends(ver), conn: Connection = Depends(get_conn)):
    return conn.execute("""SELECT v.versao, v.dados, v.criado_em, u.nome AS usuario
                           FROM exposicao_politica_versoes v JOIN usuarios u ON u.id = v.usuario_id
                           WHERE v.politica_id = %s ORDER BY v.versao DESC""", (pid,)).fetchall()


class ProcessarIn(BaseModel):
    filial_id: int | None = None


@router.post("/processar")
def processar(dados: ProcessarIn, usuario: dict = Depends(configurar), conn: Connection = Depends(get_conn)):
    """Reaplica as políticas vigentes sobre o último estoque de cada filial."""
    if dados.filial_id:
        filiais = [dados.filial_id]
    else:
        filiais = [r["filial_id"] for r in conn.execute("SELECT DISTINCT filial_id FROM estoque_posicoes")]
    if not filiais:
        raise HTTPException(400, "Importe o estoque antes de processar")
    resultado = [motor.processar(conn, f, usuario["id"]) for f in filiais]
    auditar(conn, usuario["id"], "exposicao_avaliacoes", 0, "processar", depois={"filiais": resultado})
    return resultado


@router.get("/avaliacoes")
def listar_avaliacoes(_: dict = Depends(ver), conn: Connection = Depends(get_conn)):
    return conn.execute(
        """SELECT a.id, a.criado_em, a.analisados, a.elegiveis, a.politicas, f.nome AS filial, u.nome AS usuario,
                  i.data_referencia
           FROM exposicao_avaliacoes a JOIN filiais f ON f.id = a.filial_id
           LEFT JOIN usuarios u ON u.id = a.usuario_id LEFT JOIN estoque_importacoes i ON i.id = a.importacao_id
           ORDER BY a.id DESC LIMIT 50""").fetchall()


# ---------------------------------------------------------------------------
# Importação do estoque (planilha do Winthor)
# ---------------------------------------------------------------------------

APELIDOS_ESTOQUE = {
    "filial_codigo": "filial", "cod_filial": "filial", "codfilial": "filial", "loja": "filial",
    "codprod": "sku", "cod_prod": "sku",
    "estoque": "quantidade", "qt_estoque": "quantidade", "qtestger": "quantidade", "saldo": "quantidade",
    "disponivel": "quantidade", "estoque_disponivel": "quantidade", "qtd": "quantidade", "qt": "quantidade",
    "curva_abc": "curva", "abc": "curva", "classe_abc": "curva", "classificacao_abc": "curva",
    "custo_ultima_entrada": "custo", "custoult": "custo", "custo_real": "custo", "custo_fin": "custo",
    "dt_ultima_entrada": "ultima_entrada", "data_ultima_entrada": "ultima_entrada", "dtultent": "ultima_entrada",
    "dt_ult_entrada": "ultima_entrada", "ultima_compra": "ultima_entrada",
    "depto": "departamento",
}
COLUNAS_ESTOQUE = ["filial", "sku", "quantidade", "unidade", "curva", "custo", "ultima_entrada",
                   "descricao", "fornecedor_codigo", "fornecedor_nome", "departamento"]


def _data(valor) -> date | None:
    if valor in (None, ""):
        return None
    if isinstance(valor, datetime):
        return valor.date()
    if isinstance(valor, date):
        return valor
    texto = str(valor).strip()
    for formato in ("%d/%m/%Y", "%Y-%m-%d", "%d/%m/%y", "%d-%m-%Y", "%Y-%m-%d %H:%M:%S", "%d/%m/%Y %H:%M:%S"):
        try:
            return datetime.strptime(texto, formato).date()
        except ValueError:
            pass
    raise ValueError(texto)


def _quantidade(valor) -> Decimal:
    if valor is None or valor == "":
        raise InvalidOperation
    if isinstance(valor, (int, float)):
        return Decimal(str(round(valor, 3)))
    texto = str(valor).strip().replace(" ", "")
    if "," in texto:
        texto = texto.replace(".", "").replace(",", ".")
    return Decimal(texto)


def _analisar_estoque(conn: Connection, conteudo: bytes, nome: str) -> dict:
    brutas = _ler_planilha_bruta(conteudo, nome)
    cabecalho = [APELIDOS_ESTOQUE.get(c, c) for c in (_normalizar_coluna(x) for x in brutas[0])]
    faltando = {"filial", "sku", "quantidade"} - set(cabecalho)
    if faltando:
        raise HTTPException(400, f"Colunas obrigatórias ausentes: {', '.join(sorted(faltando))}")
    filiais = {r["codigo"].upper(): r for r in conn.execute("SELECT id, codigo, nome FROM filiais WHERE ativo")}
    produtos = {r["sku"].upper(): r["id"] for r in conn.execute("SELECT id, sku FROM produtos")}
    erros, validas, vistos, novos = [], [], set(), {}
    for n, valores in enumerate(brutas[1:], start=2):
        if not any(c not in (None, "") for c in valores):
            continue
        linha = dict(zip(cabecalho, valores))
        cod_filial, sku = (_texto(linha.get("filial")) or "").upper(), _texto(linha.get("sku"))
        if cod_filial not in filiais:
            erros.append({"linha": n, "mensagem": f"Filial '{linha.get('filial')}' não cadastrada"})
            continue
        if not sku:
            erros.append({"linha": n, "mensagem": "SKU em branco"})
            continue
        chave = (cod_filial, sku.upper())
        if chave in vistos:
            erros.append({"linha": n, "mensagem": f"SKU {sku} repetido para a filial {cod_filial}"})
            continue
        vistos.add(chave)
        try:
            quantidade = _quantidade(linha.get("quantidade"))
        except (InvalidOperation, ValueError):
            erros.append({"linha": n, "mensagem": f"Quantidade inválida: {linha.get('quantidade')}"})
            continue
        try:
            custo = _custo(linha.get("custo")) if linha.get("custo") not in (None, "") else None
        except (InvalidOperation, ValueError):
            erros.append({"linha": n, "mensagem": f"Custo inválido: {linha.get('custo')}"})
            continue
        try:
            ultima = _data(linha.get("ultima_entrada"))
        except ValueError:
            erros.append({"linha": n, "mensagem": f"Data da última entrada inválida: {linha.get('ultima_entrada')}"})
            continue
        descricao = _texto(linha.get("descricao"))
        if sku.upper() not in produtos and sku.upper() not in novos:
            if not descricao:
                erros.append({"linha": n, "mensagem": f"Produto {sku} não cadastrado (informe a coluna descricao "
                                                      "para cadastrar automaticamente)"})
                continue
            novos[sku.upper()] = sku
        curva = (_texto(linha.get("curva")) or "").upper()[:3] or None
        validas.append({
            "linha": n, "filial_id": filiais[cod_filial]["id"], "filial": cod_filial, "sku": sku,
            "quantidade": quantidade, "unidade": _texto(linha.get("unidade")), "curva_abc": curva,
            "custo_unitario": custo, "ultima_entrada": ultima, "descricao": descricao,
            **{c: _texto(linha.get(c)) for c in ("fornecedor_codigo", "fornecedor_nome", "departamento")},
        })
    por_filial: dict[str, int] = {}
    for v in validas:
        por_filial[v["filial"]] = por_filial.get(v["filial"], 0) + 1
    return {"validas": validas, "erros": erros, "produtos_novos": len(novos), "produtos": produtos,
            "filiais": [{"codigo": c, "nome": filiais[c]["nome"], "linhas": q} for c, q in sorted(por_filial.items())]}


@router.get("/estoque/modelo")
def modelo_estoque(_: dict = Depends(ver)):
    wb = Workbook()
    ws = wb.active
    ws.title = "Estoque"
    ws.append(COLUNAS_ESTOQUE)
    ws.append(["PGM", "PORC-6060-01", 120.5, "M2", "A", "45,90", "15/11/2026", "Porcelanato Acetinado 60x60 Cinza",
               "F001", "Cerâmica Exemplo Ltda", "Revestimentos", "Porcelanatos", "Acetinados", "REF-123"])
    saida = io.BytesIO()
    wb.save(saida)
    saida.seek(0)
    return StreamingResponse(saida, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": 'attachment; filename="modelo_estoque.xlsx"'})


@router.post("/estoque/importar")
def importar_estoque(arquivo: UploadFile, data_referencia: date | None = Form(None), confirmar: bool = Form(False),
                     usuario: dict = Depends(configurar), conn: Connection = Depends(get_conn)):
    """Sem confirmar: só valida e mostra a prévia. Confirmando: grava as linhas válidas e roda o motor."""
    conteudo = arquivo.file.read()
    hash_arquivo = hashlib.sha256(conteudo).hexdigest()
    anterior = conn.execute(
        """SELECT i.criado_em, i.arquivo, u.nome AS usuario FROM estoque_importacoes i
           JOIN usuarios u ON u.id = i.usuario_id WHERE i.hash = %s""", (hash_arquivo,)).fetchone()
    a = _analisar_estoque(conn, conteudo, arquivo.filename or "")
    # A planilha nova substitui todo o estoque anterior: filial que não vier nela fica sem estoque.
    novas = {f["codigo"] for f in a["filiais"]}
    sem_estoque = [r for r in conn.execute(
        """SELECT DISTINCT f.id, f.codigo, f.nome FROM estoque_posicoes e JOIN filiais f ON f.id = e.filial_id
           ORDER BY f.codigo""") if r["codigo"].upper() not in novas]
    resumo = {"linhas": len(a["validas"]) + len(a["erros"]), "validas": len(a["validas"]), "erros": a["erros"][:500],
              "total_erros": len(a["erros"]), "filiais": a["filiais"], "produtos_novos": a["produtos_novos"],
              "ja_importado": anterior,
              "filiais_zeradas": [{"codigo": r["codigo"], "nome": r["nome"]} for r in sem_estoque],
              "amostra": [{k: v for k, v in x.items() if k in ("linha", "filial", "sku", "descricao", "quantidade",
                                                              "unidade", "curva_abc", "custo_unitario",
                                                              "ultima_entrada")} for x in a["validas"][:8]]}
    if not confirmar:
        return {**resumo, "importado": False}
    if anterior:
        raise HTTPException(409, f"Este arquivo já foi importado em {anterior['criado_em']:%d/%m/%Y %H:%M} "
                                 f"por {anterior['usuario']}")
    if not a["validas"]:
        raise HTTPException(400, "Nenhuma linha válida para importar")

    produtos = a["produtos"]
    fornecedores = {r["codigo"].upper(): r["id"] for r in conn.execute("SELECT id, codigo FROM fornecedores")}
    for v in a["validas"]:
        cod = (v["fornecedor_codigo"] or "").upper()
        if cod and cod not in fornecedores and v["fornecedor_nome"]:
            fornecedores[cod] = conn.execute(
                "INSERT INTO fornecedores (codigo, razao_social) VALUES (%s, %s) RETURNING id",
                (v["fornecedor_codigo"], v["fornecedor_nome"])).fetchone()["id"]
        classificacao = {"departamento": v["departamento"], "fornecedor_id": fornecedores.get(cod)}
        if v["sku"].upper() not in produtos:
            produtos[v["sku"].upper()] = conn.execute(
                """INSERT INTO produtos (sku, descricao, unidade, custo_referencia, departamento, fornecedor_id,
                                         peca_largura_cm, peca_comprimento_cm, m2_caixa)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
                (v["sku"], v["descricao"], v["unidade"] or "PC", v["custo_unitario"] or 0, *classificacao.values(),
                 *medidas.extrair(v["descricao"])),
            ).fetchone()["id"]
        elif any(classificacao.values()):
            conn.execute(
                """UPDATE produtos SET departamento = COALESCE(%s, departamento),
                          fornecedor_id = COALESCE(%s, fornecedor_id) WHERE id = %s""",
                (*classificacao.values(), produtos[v["sku"].upper()]))

    filiais = sorted({v["filial_id"] for v in a["validas"]})
    imp = conn.execute(
        """INSERT INTO estoque_importacoes (arquivo, hash, data_referencia, linhas, ignoradas, filiais, usuario_id)
           VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING id""",
        (arquivo.filename or "estoque", hash_arquivo, data_referencia or date.today(), len(a["validas"]),
         len(a["erros"]), filiais, usuario["id"])).fetchone()["id"]
    conn.execute("DELETE FROM estoque_posicoes")
    with conn.cursor() as cur:
        cur.executemany(
            """INSERT INTO estoque_posicoes (importacao_id, filial_id, produto_id, quantidade, unidade, curva_abc,
                                             custo_unitario, ultima_entrada) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
            [(imp, v["filial_id"], produtos[v["sku"].upper()], v["quantidade"], v["unidade"], v["curva_abc"],
              v["custo_unitario"], v["ultima_entrada"]) for v in a["validas"]])
    avaliacoes = [motor.processar(conn, f, usuario["id"], imp) for f in filiais]
    # Filiais que saíram da planilha: o motor roda sem estoque e limpa os elegíveis delas.
    avaliacoes += [motor.processar(conn, r["id"], usuario["id"], imp) for r in sem_estoque]
    auditar(conn, usuario["id"], "estoque_importacoes", imp, "importar",
            depois={"arquivo": arquivo.filename, "linhas": len(a["validas"]), "ignoradas": len(a["erros"]),
                    "filiais_zeradas": [r["codigo"] for r in sem_estoque]})
    return {**resumo, "importado": True, "importacao_id": imp, "avaliacoes": avaliacoes}


@router.get("/estoque/importacoes")
def listar_importacoes(_: dict = Depends(ver), conn: Connection = Depends(get_conn)):
    return conn.execute(
        """SELECT i.id, i.arquivo, i.data_referencia, i.linhas, i.ignoradas, i.criado_em, u.nome AS usuario,
                  (SELECT string_agg(f.codigo, ', ' ORDER BY f.codigo) FROM filiais f WHERE f.id = ANY(i.filiais)) AS filiais
           FROM estoque_importacoes i JOIN usuarios u ON u.id = i.usuario_id ORDER BY i.id DESC LIMIT 50""").fetchall()


# ---------------------------------------------------------------------------
# Situação dos produtos (fila de conferência, listas e relatório)
# ---------------------------------------------------------------------------

BASE_ITENS = """
    SELECT v.*, p.sku, p.descricao, p.departamento, p.fornecedor_id, p.area_peca_m2, p.unidade AS unidade_produto,
           fo.razao_social AS fornecedor, f.codigo AS filial_codigo, f.nome AS filial,
           CASE v.prioridade WHEN 'critica' THEN 1 WHEN 'alta' THEN 2 WHEN 'media' THEN 3 ELSE 4 END AS ordem_prioridade
    FROM vw_exposicao_situacao v
    JOIN produtos p ON p.id = v.produto_id
    JOIN filiais f ON f.id = v.filial_id
    LEFT JOIN fornecedores fo ON fo.id = p.fornecedor_id
"""


def filtros_itens(usuario: dict, filial_id: int | None = None, situacao: str = "", prioridade: str = "",
                  curva: str = "", fornecedor_id: int | None = None, departamento: str = "",
                  busca: str = "", revalidacao: bool | None = None, sem_metragem: bool | None = None
                  ) -> tuple[str, dict]:
    params: dict = {}
    partes = [_abrangencia(usuario, "x.filial_id", params)]
    if filial_id:
        partes.append("x.filial_id = %(filial_id)s")
        params["filial_id"] = filial_id
    for nome, valor, coluna in (("situacao", situacao, "x.situacao"), ("prioridade", prioridade, "x.prioridade"),
                                ("curva", curva, "upper(x.curva_abc)")):
        lista = [x.strip() for x in valor.split(",") if x.strip()]
        if lista:
            partes.append(f"{coluna} = ANY(%({nome})s)")
            params[nome] = [x.upper() for x in lista] if nome == "curva" else lista
    if fornecedor_id:
        partes.append("x.fornecedor_id = %(fornecedor_id)s")
        params["fornecedor_id"] = fornecedor_id
    deptos = [d.strip() for d in departamento.split(",") if d.strip()]
    if deptos:  # vários departamentos, separados por vírgula
        partes.append("x.departamento = ANY(%(departamento)s)")
        params["departamento"] = deptos
    for i, palavra in enumerate(busca.split()[:6]):
        partes.append(f"(unaccent(x.sku) ILIKE unaccent(%(b{i})s) OR unaccent(x.descricao) ILIKE unaccent(%(b{i})s))")
        params[f"b{i}"] = f"%{palavra}%"
    if revalidacao is not None:
        partes.append("x.revalidacao IS TRUE" if revalidacao else "x.revalidacao IS NOT TRUE")
    if sem_metragem is not None:
        partes.append("x.area_exposicao_m2 IS NULL" if sem_metragem else "x.area_exposicao_m2 IS NOT NULL")
    return " AND ".join(partes), params


def _filtros_dep(filial_id: int | None = None, situacao: str = "", prioridade: str = "", curva: str = "",
                 fornecedor_id: int | None = None, departamento: str = "", busca: str = "",
                 revalidacao: bool | None = None, sem_metragem: bool | None = None, usuario: dict = Depends(ver)):
    return filtros_itens(usuario, filial_id, situacao, prioridade, curva, fornecedor_id, departamento,
                         busca, revalidacao, sem_metragem)


@router.get("/itens")
def listar_itens(pagina: int = 1, limite: int = 50, filtro: tuple = Depends(_filtros_dep),
                 conn: Connection = Depends(get_conn)):
    onde, params = filtro
    limite = max(1, min(limite, 200))
    linhas = conn.execute(
        f"""SELECT *, count(*) OVER () AS _total FROM ({BASE_ITENS}) x WHERE {onde}
            ORDER BY ordem_prioridade, pontuacao DESC, valor_estoque DESC NULLS LAST, descricao
            LIMIT %(lim)s OFFSET %(off)s""",
        {**params, "lim": limite, "off": (max(pagina, 1) - 1) * limite}).fetchall()
    total = linhas[0]["_total"] if linhas else 0
    for linha in linhas:
        del linha["_total"]
    return {"itens": linhas, "total": total, "pagina": pagina, "limite": limite}


@router.get("/opcoes")
def opcoes(usuario: dict = Depends(ver), conn: Connection = Depends(get_conn)):
    """Valores para os filtros: departamentos e curvas existentes."""
    params: dict = {}
    onde = _abrangencia(usuario, "v.filial_id", params)
    linhas = conn.execute(
        f"""SELECT array_agg(DISTINCT p.departamento) FILTER (WHERE p.departamento IS NOT NULL) AS departamentos,
                   array_agg(DISTINCT upper(v.curva_abc)) FILTER (WHERE v.curva_abc IS NOT NULL) AS curvas
            FROM vw_exposicao_situacao v JOIN produtos p ON p.id = v.produto_id WHERE {onde}""", params).fetchone()
    todos = conn.execute(
        "SELECT array_agg(DISTINCT departamento ORDER BY departamento) AS d FROM produtos "
        "WHERE departamento IS NOT NULL AND ativo").fetchone()["d"]
    return {**{k: sorted(v or []) for k, v in linhas.items()}, "todos_departamentos": todos or []}


@router.get("/itens/{filial_id}/{produto_id}")
def detalhe_item(filial_id: int, produto_id: int, usuario: dict = Depends(ver), conn: Connection = Depends(get_conn)):
    _filial_visivel(usuario, filial_id)
    item = conn.execute(f"SELECT * FROM ({BASE_ITENS}) x WHERE x.filial_id = %s AND x.produto_id = %s",
                        (filial_id, produto_id)).fetchone()
    if item is None:
        raise HTTPException(404, "Produto não está entre os elegíveis desta filial")
    item["conferencias"] = conn.execute(
        """SELECT c.id, c.resultado, c.local, c.observacao, c.divergencia, c.aprovado, c.criado_em,
                  u.nome AS usuario, ap.nome AS aprovado_por,
                  (SELECT json_agg(json_build_object('id', e.id, 'nome', e.nome_arquivo, 'tipo', e.tipo_conteudo))
                     FROM exposicao_evidencias e WHERE e.conferencia_id = c.id) AS evidencias
           FROM exposicao_conferencias c JOIN usuarios u ON u.id = c.usuario_id
           LEFT JOIN usuarios ap ON ap.id = c.aprovado_por
           WHERE c.filial_id = %s AND c.produto_id = %s ORDER BY c.id DESC""", (filial_id, produto_id)).fetchall()
    item["solicitacoes"] = conn.execute(
        """SELECT id, numero, status, prazo, aberta_em, concluida_em FROM exposicao_solicitacoes
           WHERE filial_id = %s AND produto_id = %s ORDER BY id DESC""", (filial_id, produto_id)).fetchall()
    item["mostruario"] = conn.execute(
        """SELECT v.protocolo, v.solicitacao_id, v.qtd_em_loja, v.dias_em_exposicao FROM vw_posicao_item v
           WHERE v.filial_id = %s AND v.produto_id = %s AND v.qtd_em_loja > 0 ORDER BY v.solicitacao_id""",
        (filial_id, produto_id)).fetchall()
    return item


# ---------------------------------------------------------------------------
# Evidências (fotos)
# ---------------------------------------------------------------------------

def _salvar_fotos(conn: Connection, usuario: dict, fotos: list[UploadFile], gravados: list[Path],
                  conferencia_id: int | None = None, solicitacao_id: int | None = None) -> int:
    pasta = Path(config.ANEXOS_DIR) / "exposicao"
    n = 0
    for foto in fotos:
        if not foto or not foto.filename:
            continue
        extensao = TIPOS.get(foto.content_type or "")
        if extensao is None:
            raise HTTPException(400, "Envie fotos (JPG, PNG, WEBP, HEIC) ou PDF")
        conteudo = foto.file.read(config.ANEXO_MAX_MB * 1024 * 1024 + 1)
        if len(conteudo) > config.ANEXO_MAX_MB * 1024 * 1024:
            raise HTTPException(400, f"Arquivo maior que {config.ANEXO_MAX_MB} MB")
        if not conteudo:
            raise HTTPException(400, "Arquivo vazio")
        pasta.mkdir(parents=True, exist_ok=True)
        caminho = f"exposicao/{uuid.uuid4().hex}{extensao}"
        destino = Path(config.ANEXOS_DIR) / caminho
        destino.write_bytes(conteudo)
        gravados.append(destino)
        conn.execute(
            """INSERT INTO exposicao_evidencias (conferencia_id, solicitacao_id, nome_arquivo, tipo_conteudo, tamanho,
                                                 caminho, usuario_id) VALUES (%s, %s, %s, %s, %s, %s, %s)""",
            (conferencia_id, solicitacao_id, Path(foto.filename).name[:200], foto.content_type, len(conteudo),
             caminho, usuario["id"]))
        n += 1
    return n


def _exigir_foto(modo: str, fotos: list[UploadFile]) -> None:
    if modo == "obrigatoria" and not any(f and f.filename for f in fotos):
        raise HTTPException(400, "A foto é obrigatória")


@router.get("/evidencias/{eid}")
def baixar_evidencia(eid: int, usuario: dict = Depends(ver), conn: Connection = Depends(get_conn)):
    e = conn.execute(
        """SELECT e.*, COALESCE(c.filial_id, s.filial_id) AS filial_id FROM exposicao_evidencias e
           LEFT JOIN exposicao_conferencias c ON c.id = e.conferencia_id
           LEFT JOIN exposicao_solicitacoes s ON s.id = e.solicitacao_id WHERE e.id = %s""", (eid,)).fetchone()
    if e is None or not pode_ver_filial(usuario, e["filial_id"]):
        raise HTTPException(404, "Foto não encontrada")
    arquivo = Path(config.ANEXOS_DIR) / e["caminho"]
    if not arquivo.is_file():
        raise HTTPException(404, "Arquivo não encontrado no servidor")
    return FileResponse(arquivo, media_type=e["tipo_conteudo"], filename=e["nome_arquivo"],
                        content_disposition_type="inline",
                        headers={"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox"})


def _limpar_arquivos(gravados: list[Path]) -> None:
    for g in gravados:
        g.unlink(missing_ok=True)


# ---------------------------------------------------------------------------
# Conferência física
# ---------------------------------------------------------------------------

def _abrir_solicitacao(conn: Connection, usuario: dict, item: dict, conferencia_id: int) -> dict:
    params = motor.parametros(conn)
    prazo = motor.somar_dias_uteis(conn, date.today(), params["prazos"][item["prioridade"]], item["filial_id"])
    try:
        with conn.transaction():
            sol = conn.execute(
                """INSERT INTO exposicao_solicitacoes (filial_id, produto_id, conferencia_id, avaliacao_id, prioridade,
                       motivo, quantidade, unidade, area_exposicao_m2, prazo)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING *""",
                (item["filial_id"], item["produto_id"], conferencia_id, item["avaliacao_id"], item["prioridade"],
                 item["motivo"], item["quantidade"], item["unidade"], item["area_exposicao_m2"], prazo)).fetchone()
    except errors.UniqueViolation:
        raise HTTPException(409, "Já existe uma solicitação de exposição ativa para este produto nesta filial")
    conn.execute("""INSERT INTO exposicao_eventos (solicitacao_id, tipo, descricao, usuario_id)
                    VALUES (%s, 'abertura', %s, %s)""",
                 (sol["id"], f"Conferência: não está exposto. Prazo {prazo:%d/%m/%Y}", usuario["id"]))
    return sol


def _lancar_no_mostruario(conn: Connection, usuario: dict, filial_id: int, produto_id: int, nome: str,
                          pecas: Decimal | None, quantidade: Decimal | None, conferencia_id: int, origem: str) -> dict:
    """Produto confirmado exposto na loja: registra no Mostruário como requisição já aprovada e
    expedida (a peça já está lá). Assim a conferência atualiza a base de exposição."""
    nome = " ".join((nome or "").split())
    if len(nome) < 2:
        raise HTTPException(400, "Informe o nome de quem está confirmando (requisitante)")
    try:
        quantidade, pecas = direto.quantidade_em_m2(conn, produto_id, pecas, quantidade)
    except HTTPException as e:
        if e.detail == "Informe a quantidade":
            raise HTTPException(400, "Informe a quantidade exposta na loja")
        raise
    req = direto.registrar_ja_exposto(
        conn, usuario, filial_id, [{"produto_id": produto_id, "quantidade": quantidade, "pecas": pecas,
                                    "observacao": f"Registrado pela {origem}"}],
        nome, f"Já exposto na loja — {origem}", f"exposicao:{conferencia_id}")
    conn.execute("UPDATE exposicao_conferencias SET requisicao_id = %s WHERE id = %s", (req["id"], conferencia_id))
    return req


def _decimal(texto: str, rotulo: str) -> Decimal | None:
    texto = (texto or "").strip().replace(",", ".")
    if not texto:
        return None
    try:
        return Decimal(texto)
    except InvalidOperation:
        raise HTTPException(400, f"{rotulo} inválida")


@router.post("/conferencias", status_code=201)
def registrar_conferencia(filial_id: int = Form(...), produto_id: int = Form(...),
                          resultado: Literal["exposto", "nao_exposto", "nao_localizado", "nao_aplicavel"] = Form(...),
                          local: str = Form(""), observacao: str = Form(""),
                          requisitante_nome: str = Form(""), pecas: str = Form(""), quantidade: str = Form(""),
                          fotos: list[UploadFile] = File(default=[]), usuario: dict = Depends(conferir),
                          conn: Connection = Depends(get_conn)):
    _filial_visivel(usuario, filial_id)
    item = conn.execute("SELECT * FROM vw_exposicao_situacao WHERE filial_id = %s AND produto_id = %s",
                        (filial_id, produto_id)).fetchone()
    if item is None:
        raise HTTPException(404, "Produto não está entre os elegíveis desta filial")
    if item["situacao"] in ATIVAS:
        raise HTTPException(409, f"A solicitação {item['solicitacao_numero']} está em andamento; "
                                 "registre a exposição por ela")
    if resultado == "nao_aplicavel" and len(observacao.strip()) < 3:
        raise HTTPException(400, "Informe a justificativa para 'não aplicável'")
    if resultado == "exposto":
        _exigir_foto(motor.parametros(conn)["foto_conferencia"], fotos)
    anterior = conn.execute("""SELECT resultado FROM exposicao_conferencias WHERE filial_id = %s AND produto_id = %s
                               ORDER BY id DESC LIMIT 1""", (filial_id, produto_id)).fetchone()
    divergencia = resultado in ("nao_exposto", "nao_localizado") and (
        item["situacao"] == "exposto_mostruario" or (anterior is not None and anterior["resultado"] == "exposto"))
    conf = conn.execute(
        """INSERT INTO exposicao_conferencias (filial_id, produto_id, avaliacao_id, resultado, local, observacao,
                                               divergencia, usuario_id)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING *""",
        (filial_id, produto_id, item["avaliacao_id"], resultado, local.strip() or None, observacao.strip() or None,
         divergencia, usuario["id"])).fetchone()
    gravados: list[Path] = []
    try:
        conf["fotos"] = _salvar_fotos(conn, usuario, fotos, gravados, conferencia_id=conf["id"])
        conf["solicitacao"] = _abrir_solicitacao(conn, usuario, item, conf["id"]) if resultado == "nao_exposto" else None
        conf["requisicao"] = _lancar_no_mostruario(
            conn, usuario, filial_id, produto_id, requisitante_nome, _decimal(pecas, "Quantidade de peças"),
            _decimal(quantidade, "Quantidade"), conf["id"], "conferência do Armazenado não exposto",
        ) if resultado == "exposto" else None
        auditar(conn, usuario["id"], "exposicao_conferencias", conf["id"], "conferir",
                depois={"filial_id": filial_id, "produto_id": produto_id, "resultado": resultado,
                        "divergencia": divergencia})
    except Exception:
        _limpar_arquivos(gravados)
        raise
    return conf


@router.get("/aprovacoes")
def aprovacoes_pendentes(usuario: dict = Depends(ver), conn: Connection = Depends(get_conn)):
    params: dict = {}
    onde = _abrangencia(usuario, "c.filial_id", params)
    return conn.execute(
        f"""SELECT c.id, c.filial_id, c.produto_id, c.observacao, c.local, c.criado_em, u.nome AS usuario,
                   p.sku, p.descricao, f.nome AS filial
            FROM exposicao_conferencias c JOIN usuarios u ON u.id = c.usuario_id
            JOIN produtos p ON p.id = c.produto_id JOIN filiais f ON f.id = c.filial_id
            WHERE c.resultado = 'nao_aplicavel' AND c.aprovado IS NULL AND {onde}
              AND c.id = (SELECT max(id) FROM exposicao_conferencias c2
                          WHERE c2.filial_id = c.filial_id AND c2.produto_id = c.produto_id)
            ORDER BY c.id""", params).fetchall()


class DecisaoIn(BaseModel):
    aprovado: bool
    observacao: str = ""


@router.post("/conferencias/{cid}/aprovacao")
def decidir_nao_aplicavel(cid: int, dados: DecisaoIn, usuario: dict = Depends(aprovar),
                          conn: Connection = Depends(get_conn)):
    c = conn.execute("SELECT * FROM exposicao_conferencias WHERE id = %s FOR UPDATE", (cid,)).fetchone()
    if c is None or not pode_ver_filial(usuario, c["filial_id"]):
        raise HTTPException(404, "Conferência não encontrada")
    if c["resultado"] != "nao_aplicavel" or c["aprovado"] is not None:
        raise HTTPException(400, "Esta conferência não está aguardando aprovação")
    if not dados.aprovado and len(dados.observacao.strip()) < 3:
        raise HTTPException(400, "Informe o motivo da recusa")
    conn.execute("UPDATE exposicao_conferencias SET aprovado = %s, aprovado_por = %s, aprovado_em = now() WHERE id = %s",
                 (dados.aprovado, usuario["id"], cid))
    auditar(conn, usuario["id"], "exposicao_conferencias", cid, "aprovar" if dados.aprovado else "recusar",
            depois={"observacao": dados.observacao.strip() or None})
    return {"ok": True}


# ---------------------------------------------------------------------------
# Solicitações de exposição
# ---------------------------------------------------------------------------

BASE_SOLICITACOES = """
    SELECT s.*, p.sku, p.descricao, p.departamento, p.area_peca_m2, p.unidade AS unidade_produto, f.nome AS filial, f.codigo AS filial_codigo,
           fo.razao_social AS fornecedor, r.nome AS responsavel,
           (s.status IN ('aguardando_exposicao', 'em_execucao') AND s.prazo < current_date) AS atrasada,
           CASE WHEN s.status IN ('aguardando_exposicao', 'em_execucao') THEN s.prazo - current_date END AS dias_para_prazo,
           CASE s.prioridade WHEN 'critica' THEN 1 WHEN 'alta' THEN 2 WHEN 'media' THEN 3 ELSE 4 END AS ordem_prioridade
    FROM exposicao_solicitacoes s
    JOIN produtos p ON p.id = s.produto_id
    JOIN filiais f ON f.id = s.filial_id
    LEFT JOIN fornecedores fo ON fo.id = p.fornecedor_id
    LEFT JOIN usuarios r ON r.id = s.responsavel_id
"""


def _filtros_solicitacoes(usuario: dict, status: str = "", filial_id: int | None = None, prioridade: str = "",
                          responsavel_id: int | None = None, atrasadas: bool | None = None, minhas: bool = False,
                          busca: str = "", inicio: date | None = None, fim: date | None = None) -> tuple[str, dict]:
    params: dict = {}
    partes = [_abrangencia(usuario, "s.filial_id", params)]
    for nome, valor, coluna in (("status", status, "s.status"), ("prioridade", prioridade, "s.prioridade")):
        lista = [x.strip() for x in valor.split(",") if x.strip()]
        if lista:
            partes.append(f"{coluna} = ANY(%({nome})s)")
            params[nome] = lista
    if filial_id:
        partes.append("s.filial_id = %(filial_id)s")
        params["filial_id"] = filial_id
    if responsavel_id:
        partes.append("s.responsavel_id = %(responsavel_id)s")
        params["responsavel_id"] = responsavel_id
    if minhas:
        partes.append("(s.responsavel_id = %(eu)s OR s.responsavel_id IS NULL)")
        params["eu"] = usuario["id"]
    if atrasadas:
        partes.append("s.status IN ('aguardando_exposicao', 'em_execucao') AND s.prazo < current_date")
    if inicio:
        partes.append("s.aberta_em >= %(inicio)s")
        params["inicio"] = inicio
    if fim:
        partes.append("s.aberta_em < %(fim)s")
        params["fim"] = fim + timedelta(days=1)
    for i, palavra in enumerate(busca.split()[:6]):
        partes.append(f"(unaccent(p.sku) ILIKE unaccent(%(b{i})s) OR unaccent(p.descricao) ILIKE unaccent(%(b{i})s) "
                      f"OR s.numero ILIKE %(b{i})s)")
        params[f"b{i}"] = f"%{palavra}%"
    return " AND ".join(partes), params


@router.get("/solicitacoes")
def listar_solicitacoes(status: str = "", filial_id: int | None = None, prioridade: str = "",
                        responsavel_id: int | None = None, atrasadas: bool | None = None, minhas: bool = False,
                        busca: str = "", pagina: int = 1, limite: int = 50, usuario: dict = Depends(ver),
                        conn: Connection = Depends(get_conn)):
    onde, params = _filtros_solicitacoes(usuario, status, filial_id, prioridade, responsavel_id, atrasadas, minhas, busca)
    limite = max(1, min(limite, 200))
    linhas = conn.execute(
        f"""{BASE_SOLICITACOES.replace('SELECT s.*', 'SELECT count(*) OVER () AS _total, s.*', 1)} WHERE {onde}
            ORDER BY (s.status IN ('aguardando_exposicao', 'em_execucao')) DESC, atrasada DESC, s.prazo,
                     ordem_prioridade, s.id DESC
            LIMIT %(lim)s OFFSET %(off)s""",
        {**params, "lim": limite, "off": (max(pagina, 1) - 1) * limite}).fetchall()
    total = linhas[0]["_total"] if linhas else 0
    for linha in linhas:
        del linha["_total"]
    return {"itens": linhas, "total": total, "pagina": pagina, "limite": limite}


def _solicitacao(conn: Connection, usuario: dict, sid: int, travar: bool = False) -> dict:
    s = conn.execute(f"{BASE_SOLICITACOES} WHERE s.id = %s" + (" FOR UPDATE OF s" if travar else ""), (sid,)).fetchone()
    if s is None or not pode_ver_filial(usuario, s["filial_id"]):
        raise HTTPException(404, "Solicitação não encontrada")
    return s


@router.get("/solicitacoes/{sid}")
def detalhe_solicitacao(sid: int, usuario: dict = Depends(ver), conn: Connection = Depends(get_conn)):
    s = _solicitacao(conn, usuario, sid)
    s["eventos"] = conn.execute(
        """SELECT e.tipo, e.descricao, e.justificativa, e.criado_em, u.nome AS usuario
           FROM exposicao_eventos e JOIN usuarios u ON u.id = e.usuario_id
           WHERE e.solicitacao_id = %s ORDER BY e.id""", (sid,)).fetchall()
    s["evidencias"] = conn.execute(
        """SELECT e.id, e.nome_arquivo, e.tipo_conteudo, e.criado_em, u.nome AS usuario,
                  CASE WHEN e.solicitacao_id = %(s)s THEN 'conclusao' ELSE 'conferencia' END AS origem
           FROM exposicao_evidencias e JOIN usuarios u ON u.id = e.usuario_id
           WHERE e.solicitacao_id = %(s)s OR e.conferencia_id = %(c)s ORDER BY e.id""",
        {"s": sid, "c": s["conferencia_id"]}).fetchall()
    s["conferencia"] = conn.execute(
        """SELECT c.local, c.observacao, c.divergencia, c.criado_em, u.nome AS usuario
           FROM exposicao_conferencias c JOIN usuarios u ON u.id = c.usuario_id WHERE c.id = %s""",
        (s["conferencia_id"],)).fetchone()
    s["acoes"] = _acoes(usuario, s)
    return s


def _acoes(usuario: dict, s: dict) -> list[str]:
    if s["status"] not in ATIVAS:
        return []
    acoes = []
    if tem_perfil(usuario, *PERFIS_EXECUTAR):
        if s["status"] == "aguardando_exposicao":
            acoes.append("iniciar")
        acoes.append("concluir")
    if tem_perfil(usuario, *PERFIS_APROVAR):
        acoes += ["atribuir", "prorrogar", "cancelar"]
    return acoes


def _evento(conn: Connection, sid: int, tipo: str, usuario: dict, descricao: str | None = None,
            justificativa: str | None = None) -> None:
    conn.execute("""INSERT INTO exposicao_eventos (solicitacao_id, tipo, descricao, justificativa, usuario_id)
                    VALUES (%s, %s, %s, %s, %s)""", (sid, tipo, descricao, justificativa, usuario["id"]))


def _ativa(s: dict) -> None:
    if s["status"] not in ATIVAS:
        raise HTTPException(400, "Solicitação já encerrada")


class AtribuirIn(BaseModel):
    responsavel_id: int | None


@router.post("/solicitacoes/{sid}/atribuir")
def atribuir(sid: int, dados: AtribuirIn, usuario: dict = Depends(aprovar), conn: Connection = Depends(get_conn)):
    s = _solicitacao(conn, usuario, sid, travar=True)
    _ativa(s)
    nome = None
    if dados.responsavel_id:
        r = conn.execute(
            """SELECT u.nome, u.filial_id FROM usuarios u JOIN usuario_perfis up ON up.usuario_id = u.id
               WHERE u.id = %s AND u.ativo AND up.perfil IN ('responsavel_exposicao', 'gestor_filial')""",
            (dados.responsavel_id,)).fetchone()
        if r is None:
            raise HTTPException(400, "Usuário não é responsável pela exposição")
        nome = r["nome"]
    conn.execute("UPDATE exposicao_solicitacoes SET responsavel_id = %s WHERE id = %s", (dados.responsavel_id, sid))
    _evento(conn, sid, "atribuicao", usuario, f"Responsável: {nome or '(nenhum)'}")
    return {"ok": True}


@router.post("/solicitacoes/{sid}/iniciar")
def iniciar(sid: int, usuario: dict = Depends(executar), conn: Connection = Depends(get_conn)):
    s = _solicitacao(conn, usuario, sid, travar=True)
    if s["status"] != "aguardando_exposicao":
        raise HTTPException(400, "A execução já foi iniciada ou a solicitação está encerrada")
    conn.execute("""UPDATE exposicao_solicitacoes SET status = 'em_execucao',
                    responsavel_id = COALESCE(responsavel_id, %s) WHERE id = %s""", (usuario["id"], sid))
    _evento(conn, sid, "inicio", usuario, "Execução iniciada")
    return {"ok": True}


class ProrrogarIn(BaseModel):
    prazo: date
    justificativa: str = Field(min_length=3)


@router.post("/solicitacoes/{sid}/prorrogar")
def prorrogar(sid: int, dados: ProrrogarIn, usuario: dict = Depends(aprovar), conn: Connection = Depends(get_conn)):
    s = _solicitacao(conn, usuario, sid, travar=True)
    _ativa(s)
    if dados.prazo < date.today():
        raise HTTPException(400, "O novo prazo não pode ser no passado")
    conn.execute("UPDATE exposicao_solicitacoes SET prazo = %s WHERE id = %s", (dados.prazo, sid))
    _evento(conn, sid, "prorrogacao", usuario, f"Prazo: {s['prazo']:%d/%m/%Y} → {dados.prazo:%d/%m/%Y}",
            dados.justificativa.strip())
    return {"ok": True}


class CancelarIn(BaseModel):
    justificativa: str = Field(min_length=3)


@router.post("/solicitacoes/{sid}/cancelar")
def cancelar(sid: int, dados: CancelarIn, usuario: dict = Depends(aprovar), conn: Connection = Depends(get_conn)):
    s = _solicitacao(conn, usuario, sid, travar=True)
    _ativa(s)
    conn.execute("UPDATE exposicao_solicitacoes SET status = 'cancelado', concluida_em = now(), concluida_por = %s "
                 "WHERE id = %s", (usuario["id"], sid))
    _evento(conn, sid, "cancelamento", usuario, "Solicitação cancelada", dados.justificativa.strip())
    auditar(conn, usuario["id"], "exposicao_solicitacoes", sid, "cancelar", depois={"justificativa": dados.justificativa})
    return {"ok": True}


@router.post("/solicitacoes/{sid}/concluir")
def concluir(sid: int, local: str = Form(""), observacao: str = Form(""), fotos: list[UploadFile] = File(default=[]),
             requisitante_nome: str = Form(""), pecas: str = Form(""), quantidade: str = Form(""),
             usuario: dict = Depends(executar), conn: Connection = Depends(get_conn)):
    """Encerramento exige responsável, data e confirmação (com foto conforme parâmetro)."""
    s = _solicitacao(conn, usuario, sid, travar=True)
    _ativa(s)
    _exigir_foto(motor.parametros(conn)["foto_conclusao"], fotos)
    gravados: list[Path] = []
    try:
        conf = conn.execute(
            """INSERT INTO exposicao_conferencias (filial_id, produto_id, avaliacao_id, resultado, local, observacao,
                                                   usuario_id)
               VALUES (%s, %s, %s, 'exposto', %s, %s, %s) RETURNING id""",
            (s["filial_id"], s["produto_id"], s["avaliacao_id"], local.strip() or None,
             observacao.strip() or f"Conclusão da solicitação {s['numero']}", usuario["id"])).fetchone()
        _salvar_fotos(conn, usuario, fotos, gravados, conferencia_id=conf["id"], solicitacao_id=sid)
        requisicao = _lancar_no_mostruario(
            conn, usuario, s["filial_id"], s["produto_id"], requisitante_nome, _decimal(pecas, "Quantidade de peças"),
            _decimal(quantidade, "Quantidade"), conf["id"], f"solicitação de exposição {s['numero']}")
        conn.execute(
            """UPDATE exposicao_solicitacoes SET status = 'exposto', concluida_em = now(), concluida_por = %s,
                      responsavel_id = COALESCE(responsavel_id, %s), observacao = %s WHERE id = %s""",
            (usuario["id"], usuario["id"], observacao.strip() or None, sid))
        _evento(conn, sid, "conclusao", usuario, "Exposição concluída" + (f" — {local.strip()}" if local.strip() else ""),
                observacao.strip() or None)
        auditar(conn, usuario["id"], "exposicao_solicitacoes", sid, "concluir",
                depois={"local": local, "requisicao_id": requisicao["id"]})
    except Exception:
        _limpar_arquivos(gravados)
        raise
    return {"ok": True, "requisicao": requisicao}


@router.get("/responsaveis")
def responsaveis(filial_id: int | None = None, usuario: dict = Depends(ver), conn: Connection = Depends(get_conn)):
    return conn.execute(
        """SELECT DISTINCT u.id, u.nome FROM usuarios u JOIN usuario_perfis up ON up.usuario_id = u.id
           WHERE u.ativo AND up.perfil IN ('responsavel_exposicao', 'gestor_filial')
             AND (%(f)s::bigint IS NULL OR u.filial_id IS NULL OR u.filial_id = %(f)s
                  OR EXISTS (SELECT 1 FROM usuario_filiais uf WHERE uf.usuario_id = u.id AND uf.filial_id = %(f)s))
           ORDER BY u.nome""", {"f": filial_id}).fetchall()


# ---------------------------------------------------------------------------
# Resumo (tela inicial e menu) e painel gerencial
# ---------------------------------------------------------------------------

@router.get("/resumo")
def resumo(usuario: dict = Depends(ver), conn: Connection = Depends(get_conn)):
    params: dict = {"eu": usuario["id"]}
    onde_v = _abrangencia(usuario, "filial_id", params)
    r = conn.execute(
        f"""SELECT count(*) FILTER (WHERE situacao = 'pendente_conferencia') AS conferir,
                   count(*) FILTER (WHERE situacao = 'aguardando_aprovacao') AS aprovar
            FROM vw_exposicao_situacao WHERE {onde_v}""", params).fetchone()
    s = conn.execute(
        f"""SELECT count(*) FILTER (WHERE status IN ('aguardando_exposicao', 'em_execucao')) AS abertas,
                   count(*) FILTER (WHERE status IN ('aguardando_exposicao', 'em_execucao')
                                    AND (responsavel_id = %(eu)s OR responsavel_id IS NULL)) AS minhas,
                   count(*) FILTER (WHERE status IN ('aguardando_exposicao', 'em_execucao') AND prazo < current_date) AS atrasadas
            FROM exposicao_solicitacoes WHERE {onde_v}""", params).fetchone()
    filas = {}
    if tem_perfil(usuario, *PERFIS_CONFERIR):
        filas["conferir"] = r["conferir"]
    if tem_perfil(usuario, *PERFIS_APROVAR):
        filas["aprovar"] = r["aprovar"]
    if tem_perfil(usuario, *PERFIS_EXECUTAR):
        filas["executar"] = s["minhas"] if tem_perfil(usuario, "responsavel_exposicao") and not tem_perfil(
            usuario, *PERFIS_APROVAR) else s["abertas"]
    return {"filas": filas, "abertas": s["abertas"], "atrasadas": s["atrasadas"]}


def _razao(a, b):
    return round(float(a) / float(b), 4) if b else None


@router.get("/painel")
def painel(filtro: tuple = Depends(_filtros_dep), conn: Connection = Depends(get_conn),
           usuario: dict = Depends(ver)):
    onde, params = filtro
    base = f"SELECT * FROM ({BASE_ITENS}) x WHERE {onde}"
    um = lambda sql: conn.execute(sql, params).fetchone()  # noqa: E731
    tudo = lambda sql: conn.execute(sql, params).fetchall()  # noqa: E731

    ind = um(f"""
        SELECT count(*) AS elegiveis,
               count(*) FILTER (WHERE situacao = 'exposto_mostruario') AS expostos_mostruario,
               count(*) FILTER (WHERE situacao = 'exposto_confirmado') AS expostos_confirmados,
               count(*) FILTER (WHERE situacao IN ('aguardando_exposicao', 'em_execucao')) AS nao_expostos,
               count(*) FILTER (WHERE situacao = 'pendente_conferencia') AS pendentes,
               count(*) FILTER (WHERE situacao = 'pendente_conferencia' AND revalidacao) AS revalidacao,
               count(*) FILTER (WHERE situacao = 'nao_localizado') AS nao_localizados,
               count(*) FILTER (WHERE situacao IN ('nao_aplicavel', 'aguardando_aprovacao')) AS nao_aplicaveis,
               count(*) FILTER (WHERE area_exposicao_m2 IS NULL) AS sem_metragem,
               COALESCE(sum(area_exposicao_m2), 0) AS m2_potencial,
               COALESCE(sum(area_exposicao_m2) FILTER (WHERE situacao IN ('exposto_mostruario', 'exposto_confirmado')), 0) AS m2_exposto,
               COALESCE(sum(area_exposicao_m2) FILTER (WHERE situacao IN ('aguardando_exposicao', 'em_execucao')), 0) AS m2_nao_exposto,
               COALESCE(sum(valor_estoque) FILTER (WHERE situacao IN ('aguardando_exposicao', 'em_execucao')), 0) AS valor_nao_exposto,
               COALESCE(sum(valor_estoque) FILTER (WHERE situacao = 'pendente_conferencia'), 0) AS valor_pendente,
               COALESCE(sum(valor_estoque), 0) AS valor_elegivel,
               max(avaliado_em) AS avaliado_em
        FROM ({base}) b""")
    expostos = ind["expostos_mostruario"] + ind["expostos_confirmados"]
    validados = ind["elegiveis"] - ind["pendentes"]
    ind["pct_exposto"] = _razao(expostos, validados)
    ind["indice_validacao"] = _razao(validados, ind["elegiveis"])

    sparams: dict = {}
    onde_s = _abrangencia(usuario, "s.filial_id", sparams)
    if params.get("filial_id"):
        onde_s += " AND s.filial_id = %(filial_id)s"
        sparams["filial_id"] = params["filial_id"]
    sol = conn.execute(f"""
        SELECT count(*) FILTER (WHERE s.status IN ('aguardando_exposicao', 'em_execucao')) AS abertas,
               count(*) FILTER (WHERE s.status IN ('aguardando_exposicao', 'em_execucao') AND s.prazo < current_date) AS atrasadas,
               count(*) FILTER (WHERE s.status = 'exposto') AS concluidas,
               count(*) FILTER (WHERE s.status = 'exposto' AND s.concluida_em::date <= s.prazo) AS no_prazo,
               count(*) FILTER (WHERE s.status = 'cancelado') AS canceladas,
               round(avg(extract(epoch FROM s.concluida_em - s.aberta_em) / 86400)
                     FILTER (WHERE s.status = 'exposto')::numeric, 1) AS dias_medios
        FROM exposicao_solicitacoes s WHERE {onde_s}""", sparams).fetchone()
    sol["taxa_conclusao"] = _razao(sol["concluidas"], sol["concluidas"] + sol["canceladas"])
    sol["taxa_no_prazo"] = _razao(sol["no_prazo"], sol["concluidas"])
    divergencias = conn.execute(
        f"""SELECT count(*) AS n FROM exposicao_conferencias s WHERE s.divergencia
            AND s.criado_em >= now() - interval '90 days' AND {onde_s}""", sparams).fetchone()["n"]

    def agrupar(chave: str, ordem: str = "elegiveis DESC") -> list[dict]:
        return tudo(f"""
        SELECT {chave} AS grupo, count(*) AS elegiveis,
               count(*) FILTER (WHERE situacao IN ('exposto_mostruario', 'exposto_confirmado')) AS expostos,
               count(*) FILTER (WHERE situacao IN ('aguardando_exposicao', 'em_execucao')) AS nao_expostos,
               count(*) FILTER (WHERE situacao = 'pendente_conferencia') AS pendentes,
               count(*) FILTER (WHERE situacao NOT IN ('exposto_mostruario', 'exposto_confirmado',
                     'aguardando_exposicao', 'em_execucao', 'pendente_conferencia')) AS outros,
               COALESCE(sum(area_exposicao_m2), 0) AS m2_potencial,
               COALESCE(sum(area_exposicao_m2) FILTER (WHERE situacao IN ('exposto_mostruario', 'exposto_confirmado')), 0) AS m2_exposto,
               COALESCE(sum(valor_estoque) FILTER (WHERE situacao IN ('aguardando_exposicao', 'em_execucao')), 0) AS valor_nao_exposto
        FROM ({base}) b GROUP BY 1 ORDER BY {ordem} LIMIT 12""")

    return {
        "indicadores": ind, "solicitacoes": sol, "divergencias": divergencias,
        "situacao": tudo(f"SELECT situacao, count(*) AS n FROM ({base}) b GROUP BY 1"),
        "por_filial": agrupar("filial"),
        "por_curva": agrupar("COALESCE(upper(curva_abc), '—')", "grupo"),
        "por_prioridade": agrupar("prioridade", "min(ordem_prioridade)"),
        "por_departamento": agrupar("COALESCE(departamento, '(sem departamento)')", "m2_potencial DESC"),
        "por_fornecedor": agrupar("COALESCE(fornecedor, '(sem fornecedor)')", "valor_nao_exposto DESC, elegiveis DESC"),
    }


# ---------------------------------------------------------------------------
# Relatórios (tabela + Excel/CSV)
# ---------------------------------------------------------------------------

NOMES_SITUACAO = {
    "pendente_conferencia": "Pendente de conferência", "exposto_mostruario": "Exposto (Mostruário)",
    "exposto_confirmado": "Exposto (conferência)", "aguardando_exposicao": "Aguardando exposição",
    "em_execucao": "Em execução", "nao_localizado": "Não localizado", "aguardando_aprovacao": "Aguardando aprovação",
    "nao_aplicavel": "Não aplicável", "exposto": "Exposto", "cancelado": "Cancelado",
    "critica": "Crítica", "alta": "Alta", "media": "Média", "baixa": "Baixa",
}

AGRUPADO = """
    SELECT {chave}, count(*) AS elegiveis,
           count(*) FILTER (WHERE situacao IN ('exposto_mostruario', 'exposto_confirmado')) AS expostos,
           count(*) FILTER (WHERE situacao IN ('aguardando_exposicao', 'em_execucao')) AS nao_expostos,
           count(*) FILTER (WHERE situacao = 'pendente_conferencia') AS pendentes,
           round(count(*) FILTER (WHERE situacao IN ('exposto_mostruario', 'exposto_confirmado'))::numeric
                 / NULLIF(count(*) FILTER (WHERE situacao <> 'pendente_conferencia'), 0), 4) AS pct_exposto,
           sum(area_exposicao_m2) AS m2_potencial,
           sum(area_exposicao_m2) FILTER (WHERE situacao IN ('exposto_mostruario', 'exposto_confirmado')) AS m2_exposto,
           count(*) FILTER (WHERE area_exposicao_m2 IS NULL) AS sem_metragem,
           sum(valor_estoque) FILTER (WHERE situacao IN ('aguardando_exposicao', 'em_execucao')) AS valor_nao_exposto
    FROM ({{base}}) b GROUP BY {grupo} ORDER BY {grupo}
"""
COLS_AGRUPADO = [("elegiveis", "Elegíveis", "int"), ("expostos", "Expostos", "int"),
                 ("nao_expostos", "Não expostos", "int"), ("pendentes", "Pendentes", "int"),
                 ("pct_exposto", "% exposto", "pct"), ("m2_potencial", "m² potencial", "qtd"),
                 ("m2_exposto", "m² exposto", "qtd"), ("sem_metragem", "Sem metragem", "int"),
                 ("valor_nao_exposto", "Valor não exposto", "moeda")]

RELATORIOS: dict[str, Relatorio] = {
    "itens": Relatorio("Situação dos produtos elegíveis", [
        ("filial", "Filial", "texto"), ("sku", "SKU", "texto"), ("descricao", "Produto", "texto"),
        ("fornecedor", "Fornecedor", "texto"), ("departamento", "Departamento", "texto"),
        ("curva_abc", "Curva", "texto"), ("prioridade_nome", "Prioridade", "texto"),
        ("pontuacao", "Pontos", "int"), ("situacao_nome", "Situação", "texto"), ("quantidade", "Estoque", "qtd"),
        ("unidade", "Un.", "texto"), ("valor_estoque", "Valor do estoque", "moeda"),
        ("area_exposicao_m2", "m² exposição", "qtd"), ("ultima_entrada", "Última entrada", "data"),
        ("conferido_em", "Conferido em", "datahora"), ("solicitacao_numero", "Solicitação", "texto"),
        ("motivo", "Motivo da seleção", "texto")],
        "SELECT * FROM ({base}) b ORDER BY ordem_prioridade, pontuacao DESC, descricao LIMIT 20000", False),
    "filial": Relatorio("Exposição por filial", [("grupo", "Filial", "texto")] + COLS_AGRUPADO,
                        AGRUPADO.format(chave="filial AS grupo", grupo="filial"), False),
    "departamento": Relatorio("Exposição por departamento", [("grupo", "Departamento", "texto")] + COLS_AGRUPADO,
                              AGRUPADO.format(chave="COALESCE(departamento, '(sem departamento)') AS grupo",
                                              grupo="COALESCE(departamento, '(sem departamento)')"), False),
    "fornecedor": Relatorio("Exposição por fornecedor", [("grupo", "Fornecedor", "texto")] + COLS_AGRUPADO,
                            AGRUPADO.format(chave="fornecedor AS grupo", grupo="fornecedor"), False),
    "curva": Relatorio("Exposição por curva ABC", [("grupo", "Curva", "texto")] + COLS_AGRUPADO,
                       AGRUPADO.format(chave="upper(curva_abc) AS grupo", grupo="upper(curva_abc)"), False),
    "solicitacoes": Relatorio("Solicitações de exposição", [
        ("numero", "Número", "texto"), ("filial", "Filial", "texto"), ("sku", "SKU", "texto"),
        ("descricao", "Produto", "texto"), ("prioridade_nome", "Prioridade", "texto"),
        ("status_nome", "Status", "texto"), ("responsavel", "Responsável", "texto"),
        ("aberta_em", "Aberta em", "datahora"), ("prazo", "Prazo", "data"), ("atraso", "Dias de atraso", "int"),
        ("concluida_em", "Concluída em", "datahora"), ("dias", "Dias até concluir", "qtd")],
        "SELECT * FROM ({base}) b ORDER BY aberta_em DESC LIMIT 20000", True),
    "conferencias": Relatorio("Histórico de conferências", [
        ("criado_em", "Data", "datahora"), ("filial", "Filial", "texto"), ("sku", "SKU", "texto"),
        ("descricao", "Produto", "texto"), ("resultado_nome", "Resultado", "texto"), ("local", "Local", "texto"),
        ("divergencia_nome", "Divergência", "texto"), ("usuario", "Conferente", "texto"),
        ("observacao", "Observação", "texto")],
        "SELECT * FROM ({base}) b ORDER BY criado_em DESC LIMIT 20000", True),
}


class _Periodo:
    def __init__(self, inicio: date, fim: date):
        self.inicio, self.fim = inicio, fim


@router.get("/relatorios/{nome}")
def relatorio(nome: str, formato: str = "json", inicio: date | None = None, fim: date | None = None,
              status: str = "", filtro: tuple = Depends(_filtros_dep), usuario: dict = Depends(ver),
              conn: Connection = Depends(get_conn)):
    rel = RELATORIOS.get(nome)
    if rel is None:
        raise HTTPException(404, "Relatório inexistente")
    fim = fim or date.today()
    inicio = inicio or (fim - timedelta(days=89))
    if nome == "solicitacoes":
        p = filtro[1]
        onde, params = _filtros_solicitacoes(usuario, status, p.get("filial_id"), ",".join(p.get("prioridade", [])),
                                             inicio=inicio, fim=fim)
        base = f"""SELECT x.*, CASE WHEN x.atrasada THEN current_date - x.prazo END AS atraso,
                          round((extract(epoch FROM x.concluida_em - x.aberta_em) / 86400)::numeric, 1) AS dias
                   FROM ({BASE_SOLICITACOES} WHERE {onde}) x"""
    elif nome == "conferencias":
        params: dict = {"inicio": inicio, "fim": fim + timedelta(days=1)}
        onde = _abrangencia(usuario, "c.filial_id", params)
        if filtro[1].get("filial_id"):
            onde += " AND c.filial_id = %(filial_id)s"
            params["filial_id"] = filtro[1]["filial_id"]
        base = f"""SELECT c.*, f.nome AS filial, p.sku, p.descricao, u.nome AS usuario,
                          CASE WHEN c.divergencia THEN 'Sim' END AS divergencia_nome
                   FROM exposicao_conferencias c JOIN filiais f ON f.id = c.filial_id
                   JOIN produtos p ON p.id = c.produto_id JOIN usuarios u ON u.id = c.usuario_id
                   WHERE c.criado_em >= %(inicio)s AND c.criado_em < %(fim)s AND {onde}"""
    else:
        onde, params = filtro
        base = f"SELECT * FROM ({BASE_ITENS}) x WHERE {onde}"
    linhas = conn.execute(rel.sql.replace("{base}", base), params).fetchall()
    for linha in linhas:
        for campo in ("situacao", "prioridade", "status"):
            if campo in linha:
                linha[f"{campo}_nome"] = NOMES_SITUACAO.get(linha[campo], linha[campo])
        if "resultado" in linha:
            linha["resultado_nome"] = {"exposto": "Exposto", "nao_exposto": "Não exposto",
                                       "nao_localizado": "Não localizado",
                                       "nao_aplicavel": "Não aplicável"}.get(linha["resultado"])
    if formato == "json":
        return {"titulo": rel.titulo, "usa_periodo": rel.usa_periodo,
                "colunas": [{"campo": c, "rotulo": r, "tipo": t} for c, r, t in rel.colunas], "linhas": linhas}
    periodo = _Periodo(inicio, fim)
    if formato == "xlsx":
        conteudo, tipo, ext = _formatar_xlsx(rel, linhas, periodo), \
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"
    elif formato == "csv":
        conteudo, tipo, ext = _formatar_csv(rel, linhas), "text/csv; charset=utf-8", "csv"
    else:
        raise HTTPException(400, "Formato inválido")
    return StreamingResponse(io.BytesIO(conteudo), media_type=tipo,
                             headers={"Content-Disposition": f'attachment; filename="exposicao_{nome}_{fim:%Y%m%d}.{ext}"'})


# ---------------------------------------------------------------------------
# Estoque do grupo: produtos com estoque em qualquer filial (ex.: atacado que abastece
# as lojas) e sem exposição — no grupo todo ou numa loja escolhida.
# ---------------------------------------------------------------------------

SQL_ESTOQUE_GRUPO = """
    WITH ultima AS (SELECT filial_id, max(importacao_id) AS imp FROM estoque_posicoes GROUP BY filial_id)
    SELECT e.produto_id, e.filial_id, f.codigo AS filial_codigo, f.nome AS filial, e.quantidade, e.unidade,
           e.curva_abc, e.custo_unitario, e.ultima_entrada,
           p.sku, p.descricao, p.departamento, p.fornecedor_id, p.unidade AS unidade_produto,
           p.peca_largura_cm, p.peca_comprimento_cm, p.custo_referencia, fo.razao_social AS fornecedor
    FROM estoque_posicoes e
    JOIN ultima u ON u.filial_id = e.filial_id AND u.imp = e.importacao_id
    JOIN produtos p ON p.id = e.produto_id
    JOIN filiais f ON f.id = e.filial_id
    LEFT JOIN fornecedores fo ON fo.id = p.fornecedor_id
    WHERE e.quantidade > 0 AND p.ativo
"""

REL_GRUPO = Relatorio("Estoque do grupo sem exposição", [
    ("sku", "SKU", "texto"), ("descricao", "Produto", "texto"), ("fornecedor", "Fornecedor", "texto"),
    ("departamento", "Departamento", "texto"), ("tamanho", "Tamanho", "texto"), ("tipo_peca", "Tipo", "texto"),
    ("curva_abc", "Curva", "texto"), ("estoque", "Estoque no grupo", "qtd"), ("unidade", "Unidade", "texto"),
    ("valor", "Valor do estoque", "moeda"), ("onde_tem", "Onde tem estoque", "texto"),
    ("exposto_em", "Exposto em", "texto"), ("ultima_entrada", "Última entrada", "data"),
], "", usa_periodo=False)


def _qtd_txt(v: Decimal) -> str:
    return f"{v.normalize():f}".replace(".", ",")


@router.get("/grupo")
def estoque_grupo(loja_id: int | None = None, estoque_filial_id: int | None = None, busca: str = "",
                  fornecedor_id: int | None = None, departamento: str = "", tamanho: str = "", tipo: str = "",
                  curva: str = "", pagina: int = 1, limite: int = 50, formato: str = "json",
                  usuario: dict = Depends(ver), conn: Connection = Depends(get_conn)):
    """Sem loja: produtos sem exposição em nenhuma filial. Com loja: produtos não expostos naquela loja."""
    if loja_id:
        _filial_visivel(usuario, loja_id)
    exposto: dict[int, dict[str, Decimal]] = {}
    for r in conn.execute(
            """SELECT v.produto_id, v.filial_id, f.codigo, sum(v.qtd_em_loja) AS q FROM vw_posicao_item v
               JOIN filiais f ON f.id = v.filial_id WHERE v.qtd_em_loja > 0
               GROUP BY v.produto_id, v.filial_id, f.codigo"""):
        exposto.setdefault(r["produto_id"], {})[r["codigo"]] = r["q"]
    loja_cod = None
    if loja_id:
        loja_cod = conn.execute("SELECT codigo FROM filiais WHERE id = %s", (loja_id,)).fetchone()
        loja_cod = loja_cod and loja_cod["codigo"]

    termo = busca.strip().lower()
    deptos = [d.strip() for d in departamento.split(",") if d.strip()]
    produtos: dict[int, dict] = {}
    for e in conn.execute(SQL_ESTOQUE_GRUPO).fetchall():
        p = produtos.get(e["produto_id"])
        if p is None:
            p = produtos[e["produto_id"]] = {
                "produto_id": e["produto_id"], "sku": e["sku"], "descricao": e["descricao"],
                "fornecedor_id": e["fornecedor_id"], "fornecedor": e["fornecedor"],
                "departamento": e["departamento"], "unidade": e["unidade"] or e["unidade_produto"],
                **medidas.classificar(e["descricao"], e["peca_largura_cm"], e["peca_comprimento_cm"]),
                "estoque": Decimal(0), "valor": Decimal(0), "curva_abc": None, "ultima_entrada": None,
                "estoques": [], "custo_referencia": e["custo_referencia"]}
        p["estoque"] += e["quantidade"]
        custo = e["custo_unitario"] if e["custo_unitario"] is not None else e["custo_referencia"] or 0
        p["valor"] += round(e["quantidade"] * custo, 2)
        if e["curva_abc"] and (p["curva_abc"] is None or e["curva_abc"] < p["curva_abc"]):
            p["curva_abc"] = e["curva_abc"]
        if e["ultima_entrada"] and (p["ultima_entrada"] is None or e["ultima_entrada"] > p["ultima_entrada"]):
            p["ultima_entrada"] = e["ultima_entrada"]
        p["estoques"].append({"filial_id": e["filial_id"], "filial_codigo": e["filial_codigo"],
                              "filial": e["filial"], "quantidade": e["quantidade"]})

    def passa(p: dict) -> bool:
        expo = exposto.get(p["produto_id"], {})
        if (loja_cod and loja_cod in expo) or (not loja_id and expo):
            return False
        if estoque_filial_id and all(x["filial_id"] != estoque_filial_id for x in p["estoques"]):
            return False
        if termo and termo not in f"{p['sku']} {p['descricao']}".lower():
            return False
        if fornecedor_id and p["fornecedor_id"] != fornecedor_id:
            return False
        if deptos and (p["departamento"] or "") not in deptos:
            return False
        if tamanho and (p["tamanho"] or "") != tamanho.upper().replace(" ", "").replace("×", "X"):
            return False
        if tipo and (p["tipo_peca"] or "") != tipo.upper():
            return False
        return not curva or (p["curva_abc"] or "") in curva.upper().split(",")

    lista = sorted((p for p in produtos.values() if passa(p)), key=lambda p: (-p["valor"], p["sku"]))
    for p in lista:
        p["estoques"].sort(key=lambda x: -x["quantidade"])
        p["onde_tem"] = " · ".join(f"{x['filial_codigo']}: {_qtd_txt(x['quantidade'])}" for x in p["estoques"])
        expo = exposto.get(p["produto_id"], {})
        p["exposto_em"] = " · ".join(f"{c}: {_qtd_txt(q)}" for c, q in sorted(expo.items())) or None
        p["so_fora_da_loja"] = bool(loja_id) and all(x["filial_id"] != loja_id for x in p["estoques"])

    if formato in ("xlsx", "csv"):
        if formato == "xlsx":
            conteudo, tipo_mime = _formatar_xlsx(REL_GRUPO, lista, None), \
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        else:
            conteudo, tipo_mime = _formatar_csv(REL_GRUPO, lista), "text/csv; charset=utf-8"
        return StreamingResponse(io.BytesIO(conteudo), media_type=tipo_mime, headers={
            "Content-Disposition": f'attachment; filename="estoque_grupo_sem_exposicao_{date.today():%Y%m%d}.{formato}"'})
    pagina, limite = max(1, pagina), min(max(1, limite), 200)
    filiais_estoque = sorted({(x["filial_id"], x["filial_codigo"], x["filial"])
                              for p in produtos.values() for x in p["estoques"]}, key=lambda x: x[1])
    return {"total": len(lista), "valor_total": sum((p["valor"] for p in lista), Decimal(0)),
            "itens": lista[(pagina - 1) * limite: pagina * limite],
            "filiais_estoque": [{"id": i, "codigo": c, "nome": n} for i, c, n in filiais_estoque]}
