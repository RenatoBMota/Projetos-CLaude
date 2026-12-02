"""Ficha do produto: tudo sobre um SKU em uma consulta (exposição, estoque, armazenado, requisições)."""
from fastapi import APIRouter, Depends, HTTPException
from psycopg import Connection

from .. import medidas
from ..db import get_conn
from ..seguranca import filiais_permitidas, usuario_atual

router = APIRouter(prefix="/api/produtos", tags=["produtos"])


@router.get("/{pid}/ficha")
def ficha(pid: int, usuario: dict = Depends(usuario_atual), conn: Connection = Depends(get_conn)):
    p = conn.execute(
        """SELECT p.id, p.sku, p.descricao, p.unidade, p.ativo, p.departamento, p.custo_referencia,
                  p.area_peca_m2, p.pecas_caixa, p.peca_largura_cm, p.peca_comprimento_cm, p.area_exposicao_m2,
                  fo.razao_social AS fornecedor
           FROM produtos p LEFT JOIN fornecedores fo ON fo.id = p.fornecedor_id WHERE p.id = %s""", (pid,)).fetchone()
    if p is None:
        raise HTTPException(404, "Produto não encontrado")
    p.update(medidas.classificar(p["descricao"], p["peca_largura_cm"], p["peca_comprimento_cm"]))

    exposicao = conn.execute(
        """SELECT v.filial_id, f.nome AS filial, f.codigo AS filial_codigo, sum(v.qtd_em_loja) AS quantidade,
                  min(v.primeira_expedicao_em) AS desde, count(DISTINCT v.solicitacao_id) AS requisicoes
           FROM vw_posicao_item v JOIN filiais f ON f.id = v.filial_id
           WHERE v.produto_id = %s AND v.qtd_em_loja > 0 GROUP BY v.filial_id, f.nome, f.codigo ORDER BY f.nome""",
        (pid,)).fetchall()
    estoque = conn.execute(
        """WITH ultima AS (SELECT filial_id, max(importacao_id) AS imp FROM estoque_posicoes GROUP BY filial_id)
           SELECT e.filial_id, f.nome AS filial, f.codigo AS filial_codigo, e.quantidade, e.unidade, e.curva_abc,
                  e.ultima_entrada, i.data_referencia
           FROM estoque_posicoes e JOIN ultima u ON u.filial_id = e.filial_id AND u.imp = e.importacao_id
           JOIN filiais f ON f.id = e.filial_id JOIN estoque_importacoes i ON i.id = e.importacao_id
           WHERE e.produto_id = %s AND e.quantidade > 0 ORDER BY e.quantidade DESC""", (pid,)).fetchall()
    armazenado = conn.execute(
        """SELECT v.filial_id, f.nome AS filial, v.situacao, v.prioridade, v.motivo, v.conferido_em,
                  v.ultima_conferencia, v.solicitacao_id, v.solicitacao_numero, v.solicitacao_prazo
           FROM vw_exposicao_situacao v JOIN filiais f ON f.id = v.filial_id
           WHERE v.produto_id = %s ORDER BY f.nome""", (pid,)).fetchall()

    permitidas = filiais_permitidas(usuario)
    filtro = "" if permitidas is None else "AND s.filial_id = ANY(%(f)s)"
    requisicoes = conn.execute(
        f"""SELECT s.id, s.protocolo, s.status, s.criado_em, f.nome AS filial,
                   COALESCE(s.solicitante_nome, u.nome) AS solicitante,
                   i.quantidade_solicitada, COALESCE(sum(v.qtd_em_loja), 0) AS em_loja
            FROM itens_solicitacao i JOIN solicitacoes s ON s.id = i.solicitacao_id
            JOIN filiais f ON f.id = s.filial_id JOIN usuarios u ON u.id = s.requisitante_id
            LEFT JOIN vw_posicao_item v ON v.item_id = i.id
            WHERE i.produto_id = %(p)s AND s.status <> 'rascunho' {filtro}
            GROUP BY s.id, f.nome, u.nome, i.quantidade_solicitada
            ORDER BY s.criado_em DESC LIMIT 15""", {"p": pid, "f": list(permitidas or [])}).fetchall()
    return {"produto": p, "exposicao": exposicao, "estoque": estoque, "armazenado": armazenado,
            "requisicoes": requisicoes}
