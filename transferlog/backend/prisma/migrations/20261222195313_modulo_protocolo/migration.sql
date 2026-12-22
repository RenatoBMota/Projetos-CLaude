-- CreateEnum
CREATE TYPE "TipoProtocolo" AS ENUM ('PEDIDO', 'AJUSTE_GERENCIAL');

-- CreateEnum
CREATE TYPE "StatusProtocolo" AS ENUM ('IMPORTADO', 'PENDENTE', 'EM_ATENDIMENTO', 'PARCIALMENTE_ATENDIDO', 'CONCLUIDO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "StatusProtocoloItem" AS ENUM ('PENDENTE', 'PARCIAL', 'ATENDIDO', 'DIVERGENTE', 'CANCELADO');

-- CreateEnum
CREATE TYPE "TipoEventoProtocolo" AS ENUM ('IMPORTACAO', 'CONFIRMACAO_RECEBIMENTO', 'CORRECAO', 'ESTORNO', 'CANCELAMENTO_PROTOCOLO', 'CANCELAMENTO_ITEM');

-- CreateTable
CREATE TABLE "ProtocoloContador" (
    "ano" INTEGER NOT NULL,
    "ultimoNumero" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProtocoloContador_pkey" PRIMARY KEY ("ano")
);

-- CreateTable
CREATE TABLE "Protocolo" (
    "id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "tipo" "TipoProtocolo" NOT NULL,
    "origemId" TEXT NOT NULL,
    "destinoId" TEXT NOT NULL,
    "responsavelId" TEXT NOT NULL,
    "status" "StatusProtocolo" NOT NULL DEFAULT 'IMPORTADO',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Protocolo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProtocoloItem" (
    "id" TEXT NOT NULL,
    "protocoloId" TEXT NOT NULL,
    "codigoInterno" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "quantidadeSolicitada" INTEGER NOT NULL,
    "quantidadeAtendida" INTEGER NOT NULL DEFAULT 0,
    "quantidadePendente" INTEGER NOT NULL,
    "status" "StatusProtocoloItem" NOT NULL DEFAULT 'PENDENTE',

    CONSTRAINT "ProtocoloItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProtocoloImportacao" (
    "id" TEXT NOT NULL,
    "protocoloId" TEXT NOT NULL,
    "nomeArquivoOriginal" TEXT NOT NULL,
    "arquivoPath" TEXT NOT NULL,
    "totalLinhas" INTEGER NOT NULL,
    "quantidadeTotalSolicitada" INTEGER NOT NULL,
    "resultadoValidacao" JSONB NOT NULL,
    "importadoPorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProtocoloImportacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProtocoloRecebimento" (
    "id" TEXT NOT NULL,
    "protocoloItemId" TEXT NOT NULL,
    "quantidadeRecebida" INTEGER NOT NULL,
    "estorno" BOOLEAN NOT NULL DEFAULT false,
    "justificativa" TEXT,
    "usuarioId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProtocoloRecebimento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProtocoloHistorico" (
    "id" TEXT NOT NULL,
    "protocoloId" TEXT NOT NULL,
    "protocoloItemId" TEXT,
    "tipo" "TipoEventoProtocolo" NOT NULL,
    "observacao" TEXT,
    "usuarioId" TEXT NOT NULL,
    "dataHora" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProtocoloHistorico_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Protocolo_numero_key" ON "Protocolo"("numero");

-- CreateIndex
CREATE INDEX "Protocolo_origemId_status_idx" ON "Protocolo"("origemId", "status");

-- CreateIndex
CREATE INDEX "Protocolo_destinoId_status_idx" ON "Protocolo"("destinoId", "status");

-- CreateIndex
CREATE INDEX "ProtocoloItem_protocoloId_idx" ON "ProtocoloItem"("protocoloId");

-- CreateIndex
CREATE UNIQUE INDEX "ProtocoloImportacao_protocoloId_key" ON "ProtocoloImportacao"("protocoloId");

-- CreateIndex
CREATE INDEX "ProtocoloRecebimento_protocoloItemId_idx" ON "ProtocoloRecebimento"("protocoloItemId");

-- CreateIndex
CREATE INDEX "ProtocoloHistorico_protocoloId_idx" ON "ProtocoloHistorico"("protocoloId");

-- CreateIndex
CREATE INDEX "ProtocoloHistorico_protocoloItemId_idx" ON "ProtocoloHistorico"("protocoloItemId");

-- AddForeignKey
ALTER TABLE "Protocolo" ADD CONSTRAINT "Protocolo_origemId_fkey" FOREIGN KEY ("origemId") REFERENCES "Unidade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Protocolo" ADD CONSTRAINT "Protocolo_destinoId_fkey" FOREIGN KEY ("destinoId") REFERENCES "Unidade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Protocolo" ADD CONSTRAINT "Protocolo_responsavelId_fkey" FOREIGN KEY ("responsavelId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProtocoloItem" ADD CONSTRAINT "ProtocoloItem_protocoloId_fkey" FOREIGN KEY ("protocoloId") REFERENCES "Protocolo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProtocoloImportacao" ADD CONSTRAINT "ProtocoloImportacao_protocoloId_fkey" FOREIGN KEY ("protocoloId") REFERENCES "Protocolo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProtocoloImportacao" ADD CONSTRAINT "ProtocoloImportacao_importadoPorId_fkey" FOREIGN KEY ("importadoPorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProtocoloRecebimento" ADD CONSTRAINT "ProtocoloRecebimento_protocoloItemId_fkey" FOREIGN KEY ("protocoloItemId") REFERENCES "ProtocoloItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProtocoloRecebimento" ADD CONSTRAINT "ProtocoloRecebimento_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProtocoloHistorico" ADD CONSTRAINT "ProtocoloHistorico_protocoloId_fkey" FOREIGN KEY ("protocoloId") REFERENCES "Protocolo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProtocoloHistorico" ADD CONSTRAINT "ProtocoloHistorico_protocoloItemId_fkey" FOREIGN KEY ("protocoloItemId") REFERENCES "ProtocoloItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProtocoloHistorico" ADD CONSTRAINT "ProtocoloHistorico_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
