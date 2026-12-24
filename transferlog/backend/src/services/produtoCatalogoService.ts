import { prisma } from "../prisma";
import { parseCsvLinhas } from "./csvUtil";

export interface ResultadoImportacaoEstoque {
  totalCodigos: number;
  erros: string[];
}

/**
 * Substitui a base de produtos inteira pelo conteúdo do arquivo (coluna A ignorada,
 * B = código, C = descrição) — mantém o banco sempre igual ao último arquivo enviado.
 */
export async function substituirCatalogoProdutos(
  buffer: Buffer,
  nomeArquivo: string,
  usuarioId: string,
): Promise<ResultadoImportacaoEstoque> {
  const linhasArquivo = parseCsvLinhas(buffer);
  const erros: string[] = [];
  const codigosVistos = new Map<string, number>();
  const produtos: { codigoInterno: string; descricao: string }[] = [];

  linhasArquivo.forEach((campos, indice) => {
    const numeroLinha = indice + 1;
    const codigoInterno = campos[1] ?? "";
    const descricao = campos[2] ?? "";

    if (!codigoInterno) {
      erros.push(`Linha ${numeroLinha}: código vazio.`);
      return;
    }
    if (!descricao) {
      erros.push(`Linha ${numeroLinha}: descrição vazia para o código "${codigoInterno}".`);
      return;
    }
    const chave = codigoInterno.toLowerCase();
    if (codigosVistos.has(chave)) {
      erros.push(
        `Linha ${numeroLinha}: código "${codigoInterno}" duplicado (já aparece na linha ${codigosVistos.get(chave)}).`,
      );
      return;
    }
    codigosVistos.set(chave, numeroLinha);
    produtos.push({ codigoInterno, descricao });
  });

  if (produtos.length === 0) {
    throw new Error("Nenhum produto válido encontrado no arquivo.");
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
