import { Router } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs/promises";
import { z } from "zod";
import { Perfil, StatusProtocolo, StatusTratativa, TipoDivergencia, TipoProtocolo } from "@prisma/client";
import { prisma } from "../prisma";
import { authenticate, requirePerfil } from "../middlewares/auth";
import {
  atualizarTratativaProtocolo,
  cancelarItem,
  cancelarProtocolo,
  criarProtocolo,
  liberarTodosItens,
  listarProtocolosAbertosPedido,
  montarPreviaImportacaoCsv,
  montarPreviaImportacaoExcel,
  obterBacklogProtocolos,
} from "../services/protocoloService";

export const protocolosRouter = Router();
protocolosRouter.use(authenticate);

const UPLOAD_DIR = process.env.UPLOAD_DIR ?? "./uploads";
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, path.join(UPLOAD_DIR, "protocolos")),
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const nome = file.originalname.toLowerCase();
    const permitido =
      file.mimetype === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      file.mimetype === "application/vnd.ms-excel" ||
      file.mimetype === "text/csv" ||
      nome.endsWith(".xlsx") ||
      nome.endsWith(".csv");
    if (permitido) {
      cb(null, true);
    } else {
      cb(new Error("Somente planilhas Excel (.xlsx) ou CSV (.csv) são aceitas"));
    }
  },
});

/** Lê e valida a planilha sem persistir nada (tela de prévia da importação). */
protocolosRouter.post(
  "/previa",
  requirePerfil(Perfil.ANALISTA, Perfil.SUPERVISOR),
  upload.single("arquivo"),
  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "Nenhum arquivo enviado" });
    }
    try {
      const buffer = await fs.readFile(req.file.path);
      const ehCsv = req.file.originalname.toLowerCase().endsWith(".csv");
      const previa = ehCsv ? await montarPreviaImportacaoCsv(buffer) : await montarPreviaImportacaoExcel(buffer);
      res.json({ ...previa, arquivoPath: req.file.path, arquivoNomeOriginal: req.file.originalname });
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  },
);

const criarProtocoloSchema = z.object({
  tipo: z.nativeEnum(TipoProtocolo),
  origemId: z.string().min(1),
  destinoId: z.string().min(1),
  arquivoPath: z.string(),
  arquivoNomeOriginal: z.string(),
  totalLinhas: z.number().int().nonnegative(),
  quantidadeTotalSolicitada: z.number().int().nonnegative(),
  erros: z.array(z.string()),
  linhas: z
    .array(
      z.object({
        linha: z.number().int(),
        codigoInterno: z.string().min(1),
        descricao: z.string().min(1),
        quantidade: z.number().int().positive(),
      }),
    )
    .min(1),
});

/** Confirma a importação já revisada na prévia, criando o protocolo e os itens. */
protocolosRouter.post("/", requirePerfil(Perfil.ANALISTA, Perfil.SUPERVISOR), async (req, res) => {
  const parsed = criarProtocoloSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  if (parsed.data.origemId === parsed.data.destinoId) {
    return res.status(422).json({ error: "Filial de origem e destino não podem ser a mesma" });
  }

  try {
    const { arquivoPath, arquivoNomeOriginal, totalLinhas, quantidadeTotalSolicitada, erros, linhas, ...dados } =
      parsed.data;
    const protocolo = await criarProtocolo({
      ...dados,
      responsavelId: req.auth!.sub,
      linhas,
      arquivoPath,
      arquivoNomeOriginal,
      totalLinhas,
      quantidadeTotalSolicitada,
      resultadoValidacao: erros,
    });
    res.status(201).json(protocolo);
  } catch (err) {
    res.status(422).json({ error: (err as Error).message });
  }
});

const PAGE_SIZE_PADRAO = 20;

const filaQuerySchema = z.object({
  status: z.nativeEnum(StatusProtocolo).optional(),
  tipo: z.nativeEnum(TipoProtocolo).optional(),
  origemId: z.string().optional(),
  destinoId: z.string().optional(),
  numero: z.string().trim().min(1).optional(),
  responsavelId: z.string().optional(),
  dataInicio: z.coerce.date().optional(),
  dataFim: z.coerce.date().optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(PAGE_SIZE_PADRAO),
});

/** Fila de protocolos visíveis para o usuário autenticado (origem ou destino), paginada. */
protocolosRouter.get("/", async (req, res) => {
  const parsed = filaQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  const { status, tipo, origemId, destinoId, numero, responsavelId, dataInicio, dataFim, page, pageSize } = parsed.data;
  const auth = req.auth!;
  const isAdmin = auth.perfil === Perfil.ADMINISTRADOR;
  const dataFimFimDoDia = dataFim ? new Date(dataFim.getTime() + 24 * 60 * 60 * 1000 - 1) : undefined;

  const where = {
    ...(status ? { status } : {}),
    ...(tipo ? { tipo } : {}),
    ...(origemId ? { origemId } : {}),
    ...(destinoId ? { destinoId } : {}),
    ...(numero ? { numero: { contains: numero, mode: "insensitive" as const } } : {}),
    ...(responsavelId ? { responsavelId } : {}),
    ...(dataInicio || dataFimFimDoDia
      ? { createdAt: { ...(dataInicio ? { gte: dataInicio } : {}), ...(dataFimFimDoDia ? { lte: dataFimFimDoDia } : {}) } }
      : {}),
    ...(isAdmin ? {} : { OR: [{ origemId: { in: auth.unidadeIds } }, { destinoId: { in: auth.unidadeIds } }] }),
  };

  const [total, protocolos] = await Promise.all([
    prisma.protocolo.count({ where }),
    prisma.protocolo.findMany({
      where,
      include: { origem: true, destino: true, responsavel: { select: { id: true, nome: true } }, itens: true },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  res.json({
    dados: protocolos,
    total,
    pagina: page,
    totalPaginas: Math.max(1, Math.ceil(total / pageSize)),
  });
});

const abertosQuerySchema = z.object({
  origemId: z.string().min(1),
  destinoId: z.string().min(1),
});

/**
 * Protocolos do tipo Pedido, em aberto, para a rota da NF que está sendo
 * carregada — usado na tela de upload para sugerir a qual protocolo a
 * transferência deve se conciliar.
 */
protocolosRouter.get("/abertos", async (req, res) => {
  const parsed = abertosQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  const { origemId, destinoId } = parsed.data;
  const auth = req.auth!;
  const isAdmin = auth.perfil === Perfil.ADMINISTRADOR;
  if (!isAdmin && !auth.unidadeIds.includes(origemId) && !auth.unidadeIds.includes(destinoId)) {
    return res.status(403).json({ error: "Sem acesso a esta rota" });
  }

  const protocolos = await listarProtocolosAbertosPedido(origemId, destinoId);
  res.json(protocolos);
});

/** Painel de backlog: fila por rota, SKUs pendentes/atendidos e idade do backlog. */
protocolosRouter.get("/backlog", async (req, res) => {
  const auth = req.auth!;
  const escopo = auth.perfil === Perfil.ADMINISTRADOR ? null : auth.unidadeIds;
  const dados = await obterBacklogProtocolos(escopo);
  res.json(dados);
});

/** Detalhe do protocolo: itens, recebimentos e histórico completo. */
protocolosRouter.get("/:id", async (req, res) => {
  const protocolo = await prisma.protocolo.findUnique({
    where: { id: req.params.id },
    include: {
      origem: true,
      destino: true,
      responsavel: { select: { id: true, nome: true } },
      importacao: true,
      itens: { include: { recebimentos: { include: { usuario: { select: { id: true, nome: true } } } } } },
      historico: { include: { usuario: { select: { id: true, nome: true } } }, orderBy: { dataHora: "asc" } },
      transferenciasConciliadas: { select: { id: true, numeroNF: true, serie: true, status: true } },
      tratativaResponsavel: { select: { id: true, nome: true } },
    },
  });
  if (!protocolo) {
    return res.status(404).json({ error: "Protocolo não encontrado" });
  }

  const auth = req.auth!;
  const isAdmin = auth.perfil === Perfil.ADMINISTRADOR;
  if (!isAdmin && !auth.unidadeIds.includes(protocolo.origemId) && !auth.unidadeIds.includes(protocolo.destinoId)) {
    return res.status(403).json({ error: "Sem acesso a este protocolo" });
  }

  res.json(protocolo);
});

const liberarSchema = z.object({
  divergencias: z.array(
    z.object({
      protocoloItemId: z.string().min(1),
      divergenciaTipo: z.nativeEnum(TipoDivergencia),
      divergenciaQtd: z.number().int().positive(),
      divergenciaObs: z.string().trim().optional(),
    }),
  ),
});

/**
 * Libera de uma vez todos os itens pendentes do protocolo (modalidade Ajuste
 * gerencial) — parte do princípio de que tudo chegou certo, só é preciso
 * informar o que teve divergência.
 */
protocolosRouter.post(
  "/:id/liberar",
  requirePerfil(Perfil.CONFERENTE, Perfil.OPERADOR, Perfil.SUPERVISOR),
  async (req, res) => {
    const parsed = liberarSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      const protocolo = await liberarTodosItens(req.params.id, req.auth!.sub, parsed.data.divergencias);
      res.json(protocolo);
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  },
);

const tratativaSchema = z.object({
  status: z.nativeEnum(StatusTratativa),
  prazo: z.coerce.date().optional(),
  observacao: z.string().trim().optional(),
});

/** Fecha o loop de uma divergência do protocolo: quem atualiza a tratativa assume como responsável. */
protocolosRouter.patch(
  "/:id/tratativa",
  requirePerfil(Perfil.SUPERVISOR, Perfil.ADMINISTRADOR, Perfil.AUDITORIA),
  async (req, res) => {
    const parsed = tratativaSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    const atualizado = await atualizarTratativaProtocolo(req.params.id, req.auth!.sub, parsed.data);
    res.json(atualizado);
  },
);

const justificativaSchema = z.object({ justificativa: z.string().trim().min(1) });

/** Cancela um item do protocolo (sempre com justificativa). */
protocolosRouter.post(
  "/itens/:itemId/cancelar",
  requirePerfil(Perfil.SUPERVISOR, Perfil.ADMINISTRADOR),
  async (req, res) => {
    const parsed = justificativaSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      const resultado = await cancelarItem(req.params.itemId, req.auth!.sub, parsed.data.justificativa);
      res.json(resultado);
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  },
);

/** Cancela o protocolo inteiro (sempre com justificativa). */
protocolosRouter.post(
  "/:id/cancelar",
  requirePerfil(Perfil.SUPERVISOR, Perfil.ADMINISTRADOR),
  async (req, res) => {
    const parsed = justificativaSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      const protocolo = await cancelarProtocolo(req.params.id, req.auth!.sub, parsed.data.justificativa);
      res.json(protocolo);
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  },
);
