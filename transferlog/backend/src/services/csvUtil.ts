/**
 * Decodifica o buffer do arquivo detectando a codificação. Muitos exports de
 * planilha no Windows (Excel "Texto Unicode", alguns ERPs) salvam o CSV em
 * UTF-16 — lido como UTF-8 isso gera um byte 0x00 entre cada caractere, que o
 * Postgres rejeita de cara ("invalid byte sequence ... 0x00").
 */
function decodificarTexto(buffer: Buffer): string {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.toString("utf16le", 2);
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    const semBom = Buffer.from(buffer.subarray(2));
    for (let i = 0; i + 1 < semBom.length; i += 2) {
      const tmp = semBom[i];
      semBom[i] = semBom[i + 1];
      semBom[i + 1] = tmp;
    }
    return semBom.toString("utf16le");
  }
  // Sem BOM mas com cara de UTF-16LE (byte alto 0x00 alternado) — ainda assim comum nesses exports.
  if (buffer.length >= 4 && buffer[1] === 0x00 && buffer[3] === 0x00) {
    return buffer.toString("utf16le");
  }
  return buffer.toString("utf-8").replace(/^\uFEFF/, "");
}

/**
 * Parse simples de CSV separado por ";", sem cabeçalho e sem suporte a aspas/escapes —
 * formato usado no arquivo de pedido (coluna B = código, C = quantidade, 1ª ignorada).
 */
export function parseCsvLinhas(buffer: Buffer): string[][] {
  // eslint-disable-next-line no-control-regex
  const texto = decodificarTexto(buffer).replace(/\u0000/g, "");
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
