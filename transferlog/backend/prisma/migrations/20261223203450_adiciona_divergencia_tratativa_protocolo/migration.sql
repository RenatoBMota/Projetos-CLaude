-- AlterTable
ALTER TABLE "Protocolo" ADD COLUMN     "tratativaObservacao" TEXT,
ADD COLUMN     "tratativaPrazo" TIMESTAMP(3),
ADD COLUMN     "tratativaResponsavelId" TEXT,
ADD COLUMN     "tratativaStatus" "StatusTratativa";

-- AlterTable
ALTER TABLE "ProtocoloItem" ADD COLUMN     "divergenciaObs" TEXT,
ADD COLUMN     "divergenciaQtd" INTEGER,
ADD COLUMN     "divergenciaTipo" "TipoDivergencia";

-- AddForeignKey
ALTER TABLE "Protocolo" ADD CONSTRAINT "Protocolo_tratativaResponsavelId_fkey" FOREIGN KEY ("tratativaResponsavelId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
