/**
 * Parse simples de CSV separado por ";", sem cabeçalho e sem suporte a aspas/escapes —
 * formato usado nos arquivos de pedido (coluna B = código, C = quantidade) e de base de
 * estoque (coluna B = código, C = descrição), sempre ignorando a primeira coluna.
 */
export function parseCsvLinhas(buffer: Buffer): string[][] {
  const texto = buffer.toString("utf-8").replace(/^\uFEFF/, "");
  return texto
    .split(/\r?\n/)
    .map((linha) => linha.trim())
    .filter((linha) => linha.length > 0)
    .map((linha) => linha.split(";").map((campo) => campo.trim()));
}
