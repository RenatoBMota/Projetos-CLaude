/**
 * Parse simples de CSV separado por ";", sem cabeçalho e sem suporte a aspas/escapes —
 * formato usado no arquivo de pedido (coluna B = código, C = quantidade, 1ª ignorada).
 */
export function parseCsvLinhas(buffer: Buffer): string[][] {
  const texto = buffer.toString("utf-8").replace(/^\uFEFF/, "");
  return texto
    .split(/\r?\n/)
    .map((linha) => linha.trim())
    .filter((linha) => linha.length > 0)
    .map((linha) => linha.split(";").map((campo) => campo.trim()));
}

/** Normaliza o texto de um cabeçalho de planilha para comparar com os sinônimos abaixo. */
export function normalizarCabecalho(valor: unknown): string {
  return String(valor ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export const SINONIMOS_CODIGO = ["codigo", "codigo interno", "cod", "sku"];
export const SINONIMOS_DESCRICAO = ["descricao", "produto", "descricao do produto"];
export const SINONIMOS_QUANTIDADE = ["quantidade", "qtd", "qtde", "quantidade solicitada"];
