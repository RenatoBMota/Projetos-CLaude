import ExcelJS from "exceljs";
import { prisma } from "../prisma";
import { normalizarCabecalho, parseCsvLinhas, SINONIMOS_CODIGO, SINONIMOS_DESCRICAO } from "./csvUtil";

export interface ResultadoImportacaoEstoque {
  totalCodigos: number;
  erros: string[];
}

interface ProdutoLinha {
  codigoInterno: string;
  descricao: string;
}

function validarLinhas(
  linhas: { numeroLinha: number; codigoInterno: string; descricao: string }[],
): { produtos: ProdutoLinha[]; erros: string[] } {
  const erros: string[] = [];
  const codigosVistos = new Map<string, number>();
  const produtos: ProdutoLinha[] = [];

  for (const { numeroLinha, codigoInterno, descricao } of linhas) {
    if (!codigoInterno) {
      erros.push(`Linha ${numeroLinha}: código vazio.`);
      continue;
    }
    if (!descricao) {
      erros.push(`Linha ${numeroLinha}: descrição vazia para o código "${codigoInterno}".`);
      continue;
    }
    const chave = codigoInterno.toLowerCase();
    if (codigosVistos.has(chave)) {
      erros.push(
        `Linha ${numeroLinha}: código "${codigoInterno}" duplicado (já aparece na linha ${codigosVistos.get(chave)}).`,
      );
      continue;
    }
    codigosVistos.set(chave, numeroLinha);
    produtos.push({ codigoInterno, descricao });
  }

  return { produtos, erros };
}

/** CSV sem cabeçalho: 1ª coluna = código, 2ª = descrição. */
function lerProdutosCsv(buffer: Buffer): { produtos: ProdutoLinha[]; erros: string[] } {
  const linhasArquivo = parseCsvLinhas(buffer);
  return validarLinhas(
    linhasArquivo.map((campos, indice) => ({
      numeroLinha: indice + 1,
      codigoInterno: campos[0] ?? "",
      descricao: campos[1] ?? "",
    })),
  );
}

/** Excel com cabeçalho: colunas Código e Descrição (em qualquer ordem). */
async function lerProdutosXlsx(buffer: Buffer): Promise<{ produtos: ProdutoLinha[]; erros: string[] }> {
  const workbook = new ExcelJS.Workbook();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await workbook.xlsx.load(buffer as any);
  const planilha = workbook.worksheets[0];
  if (!planilha) {
    return { produtos: [], erros: ["A planilha está vazia."] };
  }

  const headerRow = planilha.getRow(1);
  let colCodigo = -1;
  let colDescricao = -1;
  headerRow.eachCell((cell, colNumber) => {
    const normalizado = normalizarCabecalho(cell.value);
    if (SINONIMOS_CODIGO.includes(normalizado)) colCodigo = colNumber;
    else if (SINONIMOS_DESCRICAO.includes(normalizado)) colDescricao = colNumber;
  });

  if (colCodigo === -1 || colDescricao === -1) {
    return {
      produtos: [],
      erros: ["Não foi possível identificar as colunas da planilha. Use os cabeçalhos: Código e Descrição."],
    };
  }

  const linhas: { numeroLinha: number; codigoInterno: string; descricao: string }[] = [];
  for (let numeroLinha = 2; numeroLinha <= planilha.rowCount; numeroLinha++) {
    const row = planilha.getRow(numeroLinha);
    const codigoBruto = row.getCell(colCodigo).value;
    const descricaoBruta = row.getCell(colDescricao).value;
    if (codigoBruto == null && descricaoBruta == null) continue;
    linhas.push({
      numeroLinha,
      codigoInterno: String(codigoBruto ?? "").trim(),
      descricao: String(descricaoBruta ?? "").trim(),
    });
  }

  return validarLinhas(linhas);
}

/**
 * Substitui a base de produtos inteira pelo conteúdo do arquivo (CSV sem cabeçalho:
 * código, descrição; ou Excel com cabeçalho Código/Descrição) — mantém o banco sempre
 * igual ao último arquivo enviado.
 */
export async function substituirCatalogoProdutos(
  buffer: Buffer,
  nomeArquivo: string,
  usuarioId: string,
): Promise<ResultadoImportacaoEstoque> {
  const ehXlsx = nomeArquivo.toLowerCase().endsWith(".xlsx");
  const { produtos, erros } = ehXlsx ? await lerProdutosXlsx(buffer) : lerProdutosCsv(buffer);

  if (produtos.length === 0) {
    throw new Error(erros[0] ?? "Nenhum produto válido encontrado no arquivo.");
  }

  await prisma.$transaction([
    prisma.produtoCatalogo.deleteMany({}),
    prisma.produtoCatalogo.createMany({ data: produtos }),
    prisma.estoqueImportacao.create({
      data: { nomeArquivo, totalCodigos: produtos.length, usuarioId },
    }),
  ]);

  return { totalCodigos: produtos.length, erros };
}

/** Busca a descrição cadastrada para cada código, para completar planilhas que só trazem código+quantidade. */
export async function buscarDescricoes(codigos: string[]): Promise<Map<string, string>> {
  if (codigos.length === 0) return new Map();
  const produtos = await prisma.produtoCatalogo.findMany({
    where: { codigoInterno: { in: codigos } },
  });
  return new Map(produtos.map((p) => [p.codigoInterno, p.descricao]));
}

export interface StatusCatalogoProdutos {
  totalProdutos: number;
  ultimaImportacao: { nomeArquivo: string; totalCodigos: number; usuarioNome: string; createdAt: Date } | null;
}

export async function obterStatusCatalogoProdutos(): Promise<StatusCatalogoProdutos> {
  const [totalProdutos, ultimaImportacao] = await Promise.all([
    prisma.produtoCatalogo.count(),
    prisma.estoqueImportacao.findFirst({
      orderBy: { createdAt: "desc" },
      include: { usuario: { select: { nome: true } } },
    }),
  ]);

  return {
    totalProdutos,
    ultimaImportacao: ultimaImportacao
      ? {
          nomeArquivo: ultimaImportacao.nomeArquivo,
          totalCodigos: ultimaImportacao.totalCodigos,
          usuarioNome: ultimaImportacao.usuario.nome,
          createdAt: ultimaImportacao.createdAt,
        }
      : null,
  };
}
