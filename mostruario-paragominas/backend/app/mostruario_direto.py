"""Lançamentos diretos no Mostruário, sem o fluxo de aprovação.

Usado quando a peça já está na loja (conferência do Armazenado não exposto,
sobra de inventário): cria uma requisição normal, com as duas aprovações
automáticas e a expedição registrada, e baixa saldos por ajuste de inventário.
"""
from decimal import Decimal

from fastapi import HTTPException
from psycopg import Connection

from .db import auditar

MOTIVO_INVENTARIO = "Ajuste de inventário"


def registrar_ja_exposto(conn: Connection, usuario: dict, filial_id: int, itens: list[dict], solicitante_nome: str | None,
                         finalidade: str, chave: str) -> dict:
    """itens: [{produto_id, quantidade, pecas, observacao}]. Devolve {id, protocolo}."""
    sid = conn.execute(
        """INSERT INTO solicitacoes (filial_id, requisitante_id, solicitante_nome, finalidade, status, enviado_em)
           VALUES (%s, %s, %s, %s, 'aguardando_expedicao', now()) RETURNING id""",
        (filial_id, usuario["id"], solicitante_nome, finalidade)).fetchone()["id"]
    for n, it in enumerate(itens):
        custo = conn.execute("SELECT custo_referencia FROM produtos WHERE id = %s",
                             (it["produto_id"],)).fetchone()["custo_referencia"]
        item_id = conn.execute(
            """INSERT INTO itens_solicitacao (solicitacao_id, produto_id, quantidade_solicitada, quantidade_pecas,
                                              custo_referencia, observacao)
               VALUES (%s, %s, %s, %s, %s, %s) RETURNING id""",
            (sid, it["produto_id"], it["quantidade"], it.get("pecas"), custo, it.get("observacao"))).fetchone()["id"]
        conn.execute(
            """INSERT INTO movimentacoes (item_id, tipo, quantidade, observacao, usuario_id, chave_idempotencia)
               VALUES (%s, 'expedicao', %s, %s, %s, %s)""",
            (item_id, it["quantidade"], f"Já estava na loja — {finalidade}", usuario["id"], f"{chave}:{n}"))
    for etapa in ("comercial", "logistica"):
        conn.execute(
            """INSERT INTO aprovacoes (solicitacao_id, etapa, decisao, aprovador_id, observacao)
               VALUES (%s, %s, 'aprovada', %s, %s)""",
            (sid, etapa, usuario["id"], f"Aprovação automática: produto já estava exposto ({finalidade})"))
    conn.execute("UPDATE solicitacoes SET status = 'em_exposicao' WHERE id = %s", (sid,))
    auditar(conn, usuario["id"], "solicitacoes", sid, "criar",
            depois={"status": "em_exposicao", "solicitante": solicitante_nome, "origem": finalidade})
    return conn.execute("SELECT id, protocolo FROM solicitacoes WHERE id = %s", (sid,)).fetchone()


def quantidade_em_m2(conn: Connection, produto_id: int, pecas: Decimal | None, quantidade: Decimal | None):
    """Converte peças na unidade do produto (m²) pela medida da peça. Devolve (quantidade, pecas)."""
    p = conn.execute("SELECT sku, area_peca_m2 FROM produtos WHERE id = %s", (produto_id,)).fetchone()
    if p is None:
        raise HTTPException(404, "Produto não encontrado")
    if pecas is not None and pecas > 0:
        if not p["area_peca_m2"]:
            raise HTTPException(400, f"{p['sku']}: produto sem medida da peça; informe a quantidade")
        return round(pecas * Decimal(p["area_peca_m2"]), 3), pecas
    if quantidade is None or quantidade <= 0:
        raise HTTPException(400, "Informe a quantidade")
    return quantidade, None


def motivo_inventario(conn: Connection) -> int:
    r = conn.execute("SELECT id FROM motivos WHERE tipo = 'perda' AND descricao = %s", (MOTIVO_INVENTARIO,)).fetchone()
    if r:
        return r["id"]
    return conn.execute("INSERT INTO motivos (tipo, descricao) VALUES ('perda', %s) RETURNING id",
                        (MOTIVO_INVENTARIO,)).fetchone()["id"]


def em_loja_por_produto(conn: Connection, filial_id: int, produtos: list[int] | None = None) -> dict[int, Decimal]:
    filtro = "AND produto_id = ANY(%(p)s)" if produtos is not None else ""
    return {r["produto_id"]: r["q"] for r in conn.execute(
        f"""SELECT produto_id, sum(qtd_em_loja) AS q FROM vw_posicao_item
            WHERE filial_id = %(f)s AND qtd_em_loja > 0 {filtro} GROUP BY produto_id""",
        {"f": filial_id, "p": produtos})}


def baixar_por_inventario(conn: Connection, usuario: dict, filial_id: int, produto_id: int, quantidade: Decimal,
                          observacao: str, chave: str) -> set[int]:
    """Baixa a quantidade do saldo em loja, das amostras mais antigas para as mais novas.
    Devolve as requisições afetadas (para recalcular o status)."""
    motivo = motivo_inventario(conn)
    restante, afetadas = quantidade, set()
    for item in conn.execute(
            """SELECT item_id, solicitacao_id, qtd_em_loja FROM vw_posicao_item
               WHERE filial_id = %s AND produto_id = %s AND qtd_em_loja > 0
               ORDER BY primeira_expedicao_em, item_id""", (filial_id, produto_id)).fetchall():
        if restante <= 0:
            break
        q = min(restante, item["qtd_em_loja"])
        conn.execute(
            """INSERT INTO movimentacoes (item_id, tipo, quantidade, motivo_id, observacao, usuario_id, chave_idempotencia)
               VALUES (%s, 'perda', %s, %s, %s, %s, %s)""",
            (item["item_id"], q, motivo, observacao, usuario["id"], f"{chave}:{item['item_id']}"))
        restante -= q
        afetadas.add(item["solicitacao_id"])
    return afetadas
