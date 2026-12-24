import { Router } from "express";
import multer from "multer";
import { Perfil } from "@prisma/client";
import { authenticate, requirePerfil } from "../middlewares/auth";
import { obterStatusCatalogoProdutos, substituirCatalogoProdutos } from "../services/produtoCatalogoService";

export const estoqueRouter = Router();
estoqueRouter.use(authenticate);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const permitido = file.originalname.toLowerCase().endsWith(".csv");
    if (permitido) {
      cb(null, true);
    } else {
      cb(new Error("Somente arquivos CSV (.csv) são aceitos"));
    }
  },
});

estoqueRouter.get("/status", async (_req, res) => {
  const status = await obterStatusCatalogoProdutos();
  res.json(status);
});

/** Substitui a base de produtos inteira pelo conteúdo do arquivo enviado. */
estoqueRouter.post(
  "/importar",
  requirePerfil(Perfil.ANALISTA, Perfil.SUPERVISOR),
  upload.single("arquivo"),
  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "Nenhum arquivo enviado" });
    }
    try {
      const resultado = await substituirCatalogoProdutos(req.file.buffer, req.file.originalname, req.auth!.sub);
      res.json(resultado);
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  },
);
