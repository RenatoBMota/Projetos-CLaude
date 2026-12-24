import ExcelJS from "exceljs";
import {
  Prisma,
  StatusProtocolo,
  StatusProtocoloItem,
  StatusTratativa,
  TipoDivergencia,
  TipoEventoProtocolo,
  TipoProtocolo,
} from "@prisma/client";
import { prisma } from "../prisma";
import { nomeUnidade } from "./unidadeService";
import { parseCsvLinhas } from "./csvUtil";
import { buscarDescricoes } from "./produtoCatalogoService";

const STATUS_PROTOCOLO_ABERTO: StatusProtocolo[] = [
  StatusProtocolo.IMPORTADO,
  StatusProtocolo.PENDENTE,
  StatusProtocolo.EM_ATENDIMENTO,
  StatusProtocolo.PARCIALMENTE_ATENDIDO,
];

function diasDesde(data: Date, agora: Date): number {
  return Math.floor((agora.getTime() - data.getTime()) / (1000 * 60 * 60 * 24));
}

export interface BacklogRota {
  origem: string;
  destino: string;
  protocolosAbertos: number;
  skusPendentes: number;
  quantidadePendente: number;
  maisAntigoDias: number;
}

export interface BacklogProtocolos {
  skusPendentes: number;
  skusAtendidos: number;
  protocolosAbertos: number;
  maisAntigo: { data: Date; dias: number } | null;
  maisRecente: { data: Date; dias: number } | null;
  porRota: BacklogRota[];
}

/**
 * Painel de backlog: visão de fila (não de throughput histórico) — por isso
 * "em aberto" considera só protocolos ainda não concluídos/cancelados, mas as
 * contagens de SKUs pendentes/atendidos olham o status de cada item
 * individualmente (um protocolo cancelado após já ter atendido alguns itens
 * não deve apagar o que de fato foi entregue).
 */
export async function obterBacklogProtocolos(escopoUnidadeIds: string[] | null): Promise<BacklogProtocolos> {
  const agora = new Date();

  const protocolos = await prisma.protocolo.findMany({
    where: {
      status: { not: StatusProtocolo.CANCELADO },
      ...(escopoUnidadeIds
        ? { OR: [{ origemId: { in: escopoUnidadeIds } }, { destinoId: { in: escopoUnidadeIds } }] }
        : {}),
    },
    include: { origem: true, destino: true, itens: true },
  });

  let skusPendentes = 0;
  let skusAtendidos = 0;
  for (const p of protocolos) {
    for (const item of p.itens) {
      if (item.status === StatusProtocoloItem.PENDENTE || item.status === StatusProtocoloItem.PARCIAL) {
        skusPendentes++;
      } else if (item.status === StatusProtocoloItem.ATENDIDO) {
        skusAtendidos++;
      }
    }
  }

  const abertos = protocolos.filter((p) => STATUS_PROTOCOLO_ABERTO.includes(p.status));

  const datasAbertos = abertos.map((p) => p.createdAt).sort((a, b) => a.getTime() - b.getTime());
  const maisAntigo = datasAbertos[0]
    ? { data: datasAbertos[0], dias: diasDesde(datasAbertos[0], agora) }
    : null;
  const maisRecente = datasAbertos.length
    ? { data: datasAbertos[datasAbertos.length - 1], dias: diasDesde(datasAbertos[datasAbertos.length - 1], agora) }
    : null;

  const porRotaMap = new Map<string, BacklogRota>();
  for (const p of abertos) {
    const chave = `${p.origemId}>${p.destinoId}`;
    const atual = porRotaMap.get(chave) ?? {
      origem: nomeUnidade(p.origem),
      destino: nomeUnidade(p.destino),
      protocolosAbertos: 0,
      skusPendentes: 0,
      quantidadePendente: 0,
      maisAntigoDias: diasDesde(p.createdAt, agora),
    };
    atual.protocolosAbertos += 1;
    atual.maisAntigoDias = Math.max(atual.maisAntigoDias, diasDesde(p.createdAt, agora));
    for (const item of p.itens) {
      if (item.status === StatusProtocoloItem.PENDENTE || item.status === StatusProtocoloItem.PARCIAL) {
        atual.skusPendentes += 1;
        atual.quantidadePendente += item.quantidadePendente;
      }
    }
    porRotaMap.set(chave, atual);
  }

  return {
    skusPendentes,
    skusAtendidos,
    protocolosAbertos: abertos.length,
    maisAntigo,
    maisRecente,
    porRota: Array.from(porRotaMap.values()).sort((a, b) => b.quantidadePendente - a.quantidadePendente),
  };
}

/**
 * Gera o próximo número sequencial do protocolo (ex.: TRF-2026-000001), reiniciando
 * por ano. O INSERT ... ON CONFLICT DO UPDATE é atômico no Postgres — duas
 * importações simultâneas serializam no índice único de "ano" em vez de gerar o
 * mesmo número.
 */
export async function proximoNumeroProtocolo(dataReferencia: Date = new Date()): Promise<string> {
  const ano = dataReferencia.getFullYear();
  const [contador] = await prisma.$queryRaw<{ ultimoNumero: number }[]>(Prisma.sql`
    INSERT INTO "ProtocoloContador" ("ano", "ultimoNumero") VALUES (${ano}, 1)
    ON CONFLICT ("ano") DO UPDATE SET "ultimoNumero" = "ProtocoloContador"."ultimoNumero" + 1
    RETURNING "ultimoNumero"
  `);
  return `TRF-${ano}-${String(contador.ultimoNumero).padStart(6, "0")}`;
}

export interface LinhaImportada {
  linha: number;
  codigoInterno: string;
  descricao: string;
  quantidade: number;
}

export interface PreviaImportacao {
  linhas: LinhaImportada[];
  totalLinhas: number;
  quantidadeTotalSolicitada: number;
  erros: string[];
  avisos: string[];
}

function normalizarCabecalho(valor: unknown): string {
  return String(valor ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

const SINONIMOS_CODIGO = ["codigo", "codigo interno", "cod", "sku"];
const SINONIMOS_DESCRICAO = ["descricao", "produto", "descricao do produto"];
const SINONIMOS_QUANTIDADE = ["quantidade", "qtd", "qtde", "quantidade solicitada"];

/**
 * Lê a planilha e aponta inconsistências (seção 2.2 do roadmap) sem persistir nada.
 * Observação: este sistema não possui um cadastro mestre de produtos (os itens vêm
 * livremente da NF/planilha), então a checagem "produto não encontrado no cadastro"
 * do roadmap original não se aplica aqui — fica como gap conhecido, não como bug.
 */
export async function montarPreviaImportacaoExcel(buffer: Buffer): Promise<PreviaImportacao> {
  const workbook = new ExcelJS.Workbook();
  // exceljs declara seu próprio shim local `interface Buffer extends ArrayBuffer`,
  // incompatível com o Buffer real do @types/node atual — problema só de tipos,
  // não de runtime (é um Buffer de verdade sendo passado).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await workbook.xlsx.load(buffer as any);
  const planilha = workbook.worksheets[0];
  if (!planilha) {
    return { linhas: [], totalLinhas: 0, quantidadeTotalSolicitada: 0, erros: ["A planilha está vazia."], avisos: [] };
  }

  const headerRow = planilha.getRow(1);
  let colCodigo = -1;
  let colDescricao = -1;
  let colQuantidade = -1;
  headerRow.eachCell((cell, colNumber) => {
    const normalizado = normalizarCabecalho(cell.value);
    if (SINONIMOS_CODIGO.includes(normalizado)) colCodigo = colNumber;
    else if (SINONIMOS_DESCRICAO.includes(normalizado)) colDescricao = colNumber;
    else if (SINONIMOS_QUANTIDADE.includes(normalizado)) colQuantidade = colNumber;
  });

  const erros: string[] = [];
  if (colCodigo === -1 || colDescricao === -1 || colQuantidade === -1) {
    erros.push(
      "Não foi possível identificar as colunas da planilha. Use os cabeçalhos: Código, Descrição e Quantidade.",
    );
    return { linhas: [], totalLinhas: 0, quantidadeTotalSolicitada: 0, erros, avisos: [] };
  }

  const linhas: LinhaImportada[] = [];
  const codigosVistos = new Map<string, number>();

  for (let numeroLinha = 2; numeroLinha <= planilha.rowCount; numeroLinha++) {
    const row = planilha.getRow(numeroLinha);
    const codigoBruto = row.getCell(colCodigo).value;
    const descricaoBruta = row.getCell(colDescricao).value;
    const quantidadeBruta = row.getCell(colQuantidade).value;

    const linhaVazia = codigoBruto == null && descricaoBruta == null && quantidadeBruta == null;
    if (linhaVazia) continue;

    const codigoInterno = String(codigoBruto ?? "").trim();
    const descricao = String(descricaoBruta ?? "").trim();
    const quantidade = Number(quantidadeBruta);

    if (!codigoInterno) {
      erros.push(`Linha ${numeroLinha}: código do produto vazio.`);
      continue;
    }
    if (!descricao) {
      erros.push(`Linha ${numeroLinha}: descrição do produto vazia.`);
      continue;
    }
    if (!Number.isFinite(quantidade) || !Number.isInteger(quantidade) || quantidade <= 0) {
      erros.push(`Linha ${numeroLinha}: quantidade inválida para o produto "${codigoInterno}".`);
      continue;
    }

    const chave = codigoInterno.toLowerCase();
    if (codigosVistos.has(chave)) {
      erros.push(
        `Linha ${numeroLinha}: produto "${codigoInterno}" duplicado (já aparece na linha ${codigosVistos.get(chave)}).`,
      );
      continue;
    }
    codigosVistos.set(chave, numeroLinha);

    linhas.push({ linha: numeroLinha, codigoInterno, descricao, quantidade });
  }

  if (linhas.length === 0 && erros.length === 0) {
    erros.push("Nenhuma linha de produto encontrada na planilha.");
  }

  return {
    linhas,
    totalLinhas: linhas.length,
    quantidadeTotalSolicitada: linhas.reduce((acc, l) => acc + l.quantidade, 0),
    erros,
    avisos: [],
  };
}

const SEM_DESCRICAO_CADASTRADA = "Sem descrição cadastrada";

/**
 * Lê o CSV do pedido (sem cabeçalho, separado por ";": 1ª coluna ignorada,
 * 2ª = código, 3ª = quantidade) e completa a descrição buscando na base de
 * estoque (ver produtoCatalogoService). Código não encontrado na base não
 * bloqueia a linha — ela entra com descrição "Sem descrição cadastrada" e
 * um aviso (diferente de erro: aviso não exclui a linha da importação).
 */
export async function montarPreviaImportacaoCsv(buffer: Buffer): Promise<PreviaImportacao> {
  const linhasArquivo = parseCsvLinhas(buffer);
  if (linhasArquivo.length === 0) {
    return { linhas: [], totalLinhas: 0, quantidadeTotalSolicitada: 0, erros: ["O arquivo está vazio."], avisos: [] };
  }

  const erros: string[] = [];
  const codigosVistos = new Map<string, number>();
  const pendentes: { linha: number; codigoInterno: string; quantidade: number }[] = [];

  linhasArquivo.forEach((campos, indice) => {
    const numeroLinha = indice + 1;
    const codigoInterno = campos[1] ?? "";
    const quantidade = Number(campos[2]);

    if (!codigoInterno) {
      erros.push(`Linha ${numeroLinha}: código do produto vazio.`);
      return;
    }
    if (!Number.isFinite(quantidade) || !Number.isInteger(quantidade) || quantidade <= 0) {
      erros.push(`Linha ${numeroLinha}: quantidade inválida para o produto "${codigoInterno}".`);
      return;
    }
    const chave = codigoInterno.toLowerCase();
    if (codigosVistos.has(chave)) {
      erros.push(
        `Linha ${numeroLinha}: produto "${codigoInterno}" duplicado (já aparece na linha ${codigosVistos.get(chave)}).`,
      );
      return;
    }
    codigosVistos.set(chave, numeroLinha);
    pendentes.push({ linha: numeroLinha, codigoInterno, quantidade });
  });

  const descricoes = await buscarDescricoes(pendentes.map((p) => p.codigoInterno));
  const avisos: string[] = [];
  const linhas: LinhaImportada[] = pendentes.map((p) => {
    const descricao = descricoes.get(p.codigoInterno);
    if (descricao == null) {
      avisos.push(`Linha ${p.linha}: código "${p.codigoInterno}" não encontrado na base de estoque.`);
    }
    return { linha: p.linha, codigoInterno: p.codigoInterno, descricao: descricao ?? SEM_DESCRICAO_CADASTRADA, quantidade: p.quantidade };
  });

  if (linhas.length === 0 && erros.length === 0) {
    erros.push("Nenhuma linha de produto encontrada no arquivo.");
  }

  return {
    linhas,
    totalLinhas: linhas.length,
    quantidadeTotalSolicitada: linhas.reduce((acc, l) => acc + l.quantidade, 0),
    erros,
    avisos,
  };
}

export interface CriarProtocoloInput {
  tipo: TipoProtocolo;
  origemId: string;
  destinoId: string;
  responsavelId: string;
  linhas: LinhaImportada[];
  arquivoNomeOriginal: string;
  arquivoPath: string;
  totalLinhas: number;
  quantidadeTotalSolicitada: number;
  resultadoValidacao: string[];
}

/** Confirma a importação já validada: cria o protocolo, os itens e preserva o arquivo. */
export async function criarProtocolo(input: CriarProtocoloInput) {
  if (input.linhas.length === 0) {
    throw new Error("Não há itens válidos para importar");
  }

  const numero = await proximoNumeroProtocolo();

  return prisma.protocolo.create({
    data: {
      numero,
      tipo: input.tipo,
      origemId: input.origemId,
      destinoId: input.destinoId,
      responsavelId: input.responsavelId,
      status: StatusProtocolo.PENDENTE,
      itens: {
        create: input.linhas.map((l) => ({
          codigoInterno: l.codigoInterno,
          descricao: l.descricao,
          quantidadeSolicitada: l.quantidade,
          quantidadeAtendida: 0,
          quantidadePendente: l.quantidade,
          status: StatusProtocoloItem.PENDENTE,
        })),
      },
      importacao: {
        create: {
          nomeArquivoOriginal: input.arquivoNomeOriginal,
          arquivoPath: input.arquivoPath,
          totalLinhas: input.totalLinhas,
          quantidadeTotalSolicitada: input.quantidadeTotalSolicitada,
          resultadoValidacao: input.resultadoValidacao,
          importadoPorId: input.responsavelId,
        },
      },
      historico: {
        create: {
          tipo: TipoEventoProtocolo.IMPORTACAO,
          usuarioId: input.responsavelId,
          observacao: `Importação de ${input.totalLinhas} item(ns), ${input.quantidadeTotalSolicitada} unidade(s) solicitada(s).`,
        },
      },
    },
    include: { itens: true, origem: true, destino: true, importacao: true },
  });
}

/** Protocolos do tipo Pedido ainda em aberto para a rota (origem/destino) da NF — usados para sugerir a conciliação na tela de upload. */
export async function listarProtocolosAbertosPedido(origemId: string, destinoId: string) {
  return prisma.protocolo.findMany({
    where: {
      tipo: TipoProtocolo.PEDIDO,
      origemId,
      destinoId,
      status: { in: STATUS_PROTOCOLO_ABERTO },
    },
    include: { itens: { where: { status: { not: StatusProtocoloItem.CANCELADO } } } },
    orderBy: { createdAt: "asc" },
  });
}

function calcularStatusItem(quantidadeSolicitada: number, quantidadeAtendida: number): StatusProtocoloItem {
  if (quantidadeAtendida <= 0) return StatusProtocoloItem.PENDENTE;
  if (quantidadeAtendida >= quantidadeSolicitada) return StatusProtocoloItem.ATENDIDO;
  return StatusProtocoloItem.PARCIAL;
}

/**
 * Status do protocolo calculado a partir dos itens (seção 5.1 do roadmap).
 * Decisão de implementação (o próprio roadmap deixa em aberto, seção 5): tratamos
 * "em atendimento" como um estado transitório que nunca fica persistido — assim que
 * existe qualquer quantidade atendida, o protocolo já é "parcialmente atendido" até
 * que todos os itens (não cancelados) sejam concluídos.
 */
function calcularStatusProtocolo(itens: { status: StatusProtocoloItem }[]): StatusProtocolo {
  const ativos = itens.filter((i) => i.status !== StatusProtocoloItem.CANCELADO);
  if (ativos.length === 0) return StatusProtocolo.CANCELADO;

  const todosAtendidos = ativos.every((i) => i.status === StatusProtocoloItem.ATENDIDO);
  if (todosAtendidos) return StatusProtocolo.CONCLUIDO;

  const algumAtendimento = ativos.some(
    (i) =>
      i.status === StatusProtocoloItem.ATENDIDO ||
      i.status === StatusProtocoloItem.PARCIAL ||
      i.status === StatusProtocoloItem.DIVERGENTE,
  );
  return algumAtendimento ? StatusProtocolo.PARCIALMENTE_ATENDIDO : StatusProtocolo.PENDENTE;
}

export interface ItemNfeParaConciliacao {
  codigoInterno: string;
  descricao: string;
  quantidade: number;
}

export interface ResultadoConciliacao {
  protocoloId: string;
  protocoloNumero: string;
  protocoloStatus: StatusProtocolo;
  itensAtendidos: Array<{ codigoInterno: string; descricao: string; quantidade: number; status: StatusProtocoloItem; excedente: boolean }>;
  itensForaDoProtocolo: Array<{ codigoInterno: string; descricao: string; quantidade: number }>;
}

/**
 * Conciliação automática do tipo Pedido: ao confirmar a criação da transferência
 * a partir de uma NF vinculada a um protocolo, casa os itens da NF com os itens
 * do protocolo pelo código interno e credita a quantidade recebida — sem exigir
 * confirmação manual item a item (essa continua existindo à parte, para a
 * modalidade Ajuste gerencial). Roda dentro da mesma transação que cria a
 * transferência, recebendo o client transacional (tx) do chamador.
 */
export async function conciliarProtocoloComNfe(
  tx: Prisma.TransactionClient,
  protocoloId: string,
  itensNfe: ItemNfeParaConciliacao[],
  usuarioId: string,
  numeroNF: string,
  serieNF: string,
): Promise<ResultadoConciliacao> {
  const protocolo = await tx.protocolo.findUniqueOrThrow({
    where: { id: protocoloId },
    include: { itens: true },
  });

  if (protocolo.status === StatusProtocolo.CANCELADO || protocolo.status === StatusProtocolo.CONCLUIDO) {
    throw new Error(`Protocolo ${protocolo.numero} não está em aberto para conciliação`);
  }

  const itensAtuais = [...protocolo.itens];
  const itensAtendidos: ResultadoConciliacao["itensAtendidos"] = [];
  const itensForaDoProtocolo: ResultadoConciliacao["itensForaDoProtocolo"] = [];

  for (const itemNfe of itensNfe) {
    const idx = itensAtuais.findIndex(
      (i) => i.codigoInterno === itemNfe.codigoInterno && i.status !== StatusProtocoloItem.CANCELADO,
    );
    if (idx === -1) {
      itensForaDoProtocolo.push({
        codigoInterno: itemNfe.codigoInterno,
        descricao: itemNfe.descricao,
        quantidade: itemNfe.quantidade,
      });
      continue;
    }

    const item = itensAtuais[idx];
    const novaQuantidadeAtendida = item.quantidadeAtendida + itemNfe.quantidade;
    const excedente = novaQuantidadeAtendida > item.quantidadeSolicitada;
    const novoStatus = calcularStatusItem(item.quantidadeSolicitada, novaQuantidadeAtendida);

    const itemAtualizado = await tx.protocoloItem.update({
      where: { id: item.id },
      data: {
        quantidadeAtendida: novaQuantidadeAtendida,
        quantidadePendente: Math.max(item.quantidadeSolicitada - novaQuantidadeAtendida, 0),
        status: novoStatus,
      },
    });
    itensAtuais[idx] = itemAtualizado;

    await tx.protocoloRecebimento.create({
      data: {
        protocoloItemId: item.id,
        quantidadeRecebida: itemNfe.quantidade,
        justificativa: excedente
          ? `Conciliação automática via NF ${numeroNF}/${serieNF} — quantidade recebida (${novaQuantidadeAtendida}) maior que a solicitada (${item.quantidadeSolicitada}).`
          : undefined,
        usuarioId,
      },
    });

    await tx.protocoloHistorico.create({
      data: {
        protocoloId,
        protocoloItemId: item.id,
        tipo: TipoEventoProtocolo.CONFIRMACAO_RECEBIMENTO,
        usuarioId,
        observacao: `Conciliado automaticamente via NF ${numeroNF}/${serieNF}: ${itemNfe.quantidade} unidade(s)${
          excedente ? " (excedeu a quantidade solicitada)" : ""
        } — saldo pendente ${itemAtualizado.quantidadePendente}.`,
      },
    });

    itensAtendidos.push({
      codigoInterno: item.codigoInterno,
      descricao: item.descricao,
      quantidade: itemNfe.quantidade,
      status: novoStatus,
      excedente,
    });
  }

  if (itensForaDoProtocolo.length > 0) {
    await tx.protocoloHistorico.create({
      data: {
        protocoloId,
        tipo: TipoEventoProtocolo.CONFIRMACAO_RECEBIMENTO,
        usuarioId,
        observacao: `NF ${numeroNF}/${serieNF} trouxe ${itensForaDoProtocolo.length} produto(s) fora deste protocolo: ${itensForaDoProtocolo
          .map((i) => i.codigoInterno)
          .join(", ")}.`,
      },
    });
  }

  const novoStatusProtocolo = calcularStatusProtocolo(itensAtuais);
  await tx.protocolo.update({ where: { id: protocoloId }, data: { status: novoStatusProtocolo } });

  return {
    protocoloId,
    protocoloNumero: protocolo.numero,
    protocoloStatus: novoStatusProtocolo,
    itensAtendidos,
    itensForaDoProtocolo,
  };
}

export interface DivergenciaItemInput {
  protocoloItemId: string;
  divergenciaTipo: TipoDivergencia;
  divergenciaQtd: number;
  divergenciaObs?: string;
}

const TIPOS_DIVERGENCIA_DESCONTAM: TipoDivergencia[] = [TipoDivergencia.FALTOU, TipoDivergencia.PRODUTO_ERRADO];

/**
 * Libera de uma vez todos os itens ainda pendentes do protocolo (modalidade
 * Ajuste gerencial) partindo do princípio de que tudo chegou certo — só é
 * preciso informar o que teve divergência (faltou/sobrou/quebrado/produto
 * errado), bem mais rápido do que confirmar quantidade recebida item a item.
 * Um item com divergência fica com status DIVERGENTE e some a Qtd solicitada
 * à respectiva divergência; os demais são marcados como Atendido integralmente.
 */
export async function liberarTodosItens(
  protocoloId: string,
  usuarioId: string,
  divergencias: DivergenciaItemInput[],
) {
  return prisma.$transaction(async (tx) => {
    const protocolo = await tx.protocolo.findUniqueOrThrow({
      where: { id: protocoloId },
      include: { itens: true },
    });

    if (protocolo.status === StatusProtocolo.CANCELADO || protocolo.status === StatusProtocolo.CONCLUIDO) {
      throw new Error(`Protocolo ${protocolo.numero} não está em aberto`);
    }

    const divergenciaPorItem = new Map(divergencias.map((d) => [d.protocoloItemId, d]));
    const itensProcessar = protocolo.itens.filter(
      (i) =>
        i.status !== StatusProtocoloItem.CANCELADO &&
        i.status !== StatusProtocoloItem.ATENDIDO &&
        i.status !== StatusProtocoloItem.DIVERGENTE,
    );
    if (itensProcessar.length === 0) {
      throw new Error("Não há itens pendentes para liberar neste protocolo");
    }

    const itensAtuais = [...protocolo.itens];

    for (const item of itensProcessar) {
      const divergencia = divergenciaPorItem.get(item.id);
      let quantidadeRecebida: number;

      if (divergencia) {
        if (divergencia.divergenciaQtd <= 0) {
          throw new Error("A quantidade divergente precisa ser maior que zero");
        }
        if (TIPOS_DIVERGENCIA_DESCONTAM.includes(divergencia.divergenciaTipo)) {
          quantidadeRecebida = Math.max(item.quantidadeSolicitada - divergencia.divergenciaQtd, 0);
        } else if (divergencia.divergenciaTipo === TipoDivergencia.SOBROU) {
          quantidadeRecebida = item.quantidadeSolicitada + divergencia.divergenciaQtd;
        } else {
          // QUEBRADO: a quantidade solicitada chegou fisicamente, só que parte dela avariada.
          quantidadeRecebida = item.quantidadeSolicitada;
        }
      } else {
        quantidadeRecebida = item.quantidadeSolicitada;
      }

      const itemAtualizado = await tx.protocoloItem.update({
        where: { id: item.id },
        data: {
          quantidadeAtendida: quantidadeRecebida,
          quantidadePendente: Math.max(item.quantidadeSolicitada - quantidadeRecebida, 0),
          status: divergencia ? StatusProtocoloItem.DIVERGENTE : StatusProtocoloItem.ATENDIDO,
          divergenciaTipo: divergencia?.divergenciaTipo ?? null,
          divergenciaQtd: divergencia?.divergenciaQtd ?? null,
          divergenciaObs: divergencia?.divergenciaObs ?? null,
        },
      });
      itensAtuais[itensAtuais.findIndex((i) => i.id === item.id)] = itemAtualizado;

      await tx.protocoloRecebimento.create({
        data: {
          protocoloItemId: item.id,
          quantidadeRecebida,
          justificativa: divergencia
            ? `Divergência (${divergencia.divergenciaTipo}): ${divergencia.divergenciaObs ?? "sem observação"}`
            : undefined,
          usuarioId,
        },
      });

      await tx.protocoloHistorico.create({
        data: {
          protocoloId,
          protocoloItemId: item.id,
          tipo: TipoEventoProtocolo.CONFIRMACAO_RECEBIMENTO,
          usuarioId,
          observacao: divergencia
            ? `Liberado com divergência (${divergencia.divergenciaTipo}): ${divergencia.divergenciaQtd} unidade(s)${
                divergencia.divergenciaObs ? ` — ${divergencia.divergenciaObs}` : ""
              }.`
            : `Liberado integralmente: ${item.quantidadeSolicitada} unidade(s).`,
        },
      });
    }

    const novoStatusProtocolo = calcularStatusProtocolo(itensAtuais);
    const protocoloAtualizado = await tx.protocolo.update({
      where: { id: protocoloId },
      data: { status: novoStatusProtocolo },
      include: { itens: true, origem: true, destino: true },
    });

    return protocoloAtualizado;
  });
}

/** Fecha o loop de uma divergência do protocolo — mesmo fluxo usado na tratativa da Transferencia. */
export async function atualizarTratativaProtocolo(
  protocoloId: string,
  usuarioId: string,
  dados: { status: StatusTratativa; prazo?: Date; observacao?: string },
) {
  return prisma.protocolo.update({
    where: { id: protocoloId },
    data: {
      tratativaStatus: dados.status,
      tratativaResponsavelId: usuarioId,
      tratativaPrazo: dados.prazo,
      tratativaObservacao: dados.observacao,
    },
    include: { tratativaResponsavel: { select: { id: true, nome: true } } },
  });
}

/** Protocolos (Ajuste gerencial) com tratativa de divergência ainda em aberto — usado na tela de Atenção. */
export async function listarProtocolosComTratativaAberta(escopoUnidadeIds: string[] | null) {
  return prisma.protocolo.findMany({
    where: {
      tratativaStatus: { in: [StatusTratativa.ABERTA, StatusTratativa.EM_ANDAMENTO] },
      ...(escopoUnidadeIds
        ? { OR: [{ origemId: { in: escopoUnidadeIds } }, { destinoId: { in: escopoUnidadeIds } }] }
        : {}),
    },
    include: { origem: true, destino: true, tratativaResponsavel: { select: { id: true, nome: true } } },
    orderBy: { updatedAt: "asc" },
  });
}

/** Cancela um item do protocolo, sempre com justificativa e histórico preservado. */
export async function cancelarItem(protocoloItemId: string, usuarioId: string, justificativa: string) {
  if (!justificativa.trim()) {
    throw new Error("Cancelamento de item exige justificativa");
  }

  return prisma.$transaction(async (tx) => {
    const item = await tx.protocoloItem.findUniqueOrThrow({
      where: { id: protocoloItemId },
      include: { protocolo: { include: { itens: true } } },
    });
    if (item.status === StatusProtocoloItem.CANCELADO) {
      throw new Error("Item já está cancelado");
    }

    const itemAtualizado = await tx.protocoloItem.update({
      where: { id: item.id },
      data: { status: StatusProtocoloItem.CANCELADO, quantidadePendente: 0 },
    });

    await tx.protocoloHistorico.create({
      data: {
        protocoloId: item.protocoloId,
        protocoloItemId: item.id,
        tipo: TipoEventoProtocolo.CANCELAMENTO_ITEM,
        usuarioId,
        observacao: justificativa,
      },
    });

    const itensAtuais = item.protocolo.itens.map((i) => (i.id === item.id ? itemAtualizado : i));
    const protocolo = await tx.protocolo.update({
      where: { id: item.protocoloId },
      data: { status: calcularStatusProtocolo(itensAtuais) },
      include: { itens: true },
    });

    return { item: itemAtualizado, protocolo };
  });
}

/** Cancela o protocolo inteiro, sempre com justificativa e histórico preservado. */
export async function cancelarProtocolo(protocoloId: string, usuarioId: string, justificativa: string) {
  if (!justificativa.trim()) {
    throw new Error("Cancelamento exige justificativa");
  }

  const protocolo = await prisma.protocolo.findUniqueOrThrow({ where: { id: protocoloId } });
  if (protocolo.status === StatusProtocolo.CONCLUIDO) {
    throw new Error("Protocolo já concluído não pode ser cancelado");
  }
  if (protocolo.status === StatusProtocolo.CANCELADO) {
    throw new Error("Protocolo já está cancelado");
  }

  return prisma.protocolo.update({
    where: { id: protocoloId },
    data: {
      status: StatusProtocolo.CANCELADO,
      historico: {
        create: {
          tipo: TipoEventoProtocolo.CANCELAMENTO_PROTOCOLO,
          usuarioId,
          observacao: justificativa,
        },
      },
    },
    include: { itens: true },
  });
}
