import type { ItemTransferencia, StatusProtocolo, StatusProtocoloItem, StatusTransferencia } from "../api/types";

const LABELS: Record<StatusTransferencia, string> = {
  PENDENTE_SEPARACAO: "Pendente de separação",
  EM_SEPARACAO: "Em separação",
  CARREGADO: "Separado / pronto p/ carregar",
  EM_TRANSITO: "Em trânsito",
  RECEBIDO: "Aguardando conferência",
  CONFERIDO_OK: "Recebido OK",
  CONFERIDO_DIVERGENTE: "Recebido com divergência",
  FINALIZADO: "Finalizado",
  CANCELADO: "Cancelado",
};

const TONES: Record<StatusTransferencia, "neutral" | "ok" | "warn" | "danger"> = {
  PENDENTE_SEPARACAO: "neutral",
  EM_SEPARACAO: "warn",
  CARREGADO: "warn",
  EM_TRANSITO: "warn",
  RECEBIDO: "warn",
  CONFERIDO_OK: "ok",
  CONFERIDO_DIVERGENTE: "danger",
  FINALIZADO: "ok",
  CANCELADO: "danger",
};

export function temDivergencia(itens: ItemTransferencia[]): boolean {
  return itens.some(
    (i) => i.divergenciaTipo !== null || (i.quantidadeConferida !== null && i.quantidadeConferida !== i.quantidade),
  );
}

export function StatusBadge({
  status,
  itens,
}: {
  status: StatusTransferencia;
  itens?: ItemTransferencia[];
}) {
  const finalizadoComDivergencia = status === "FINALIZADO" && !!itens && temDivergencia(itens);
  const label = finalizadoComDivergencia ? "Finalizado com divergência" : LABELS[status];
  const tone = finalizadoComDivergencia ? "danger" : TONES[status];
  return <span className={`badge ${tone}`}>{label}</span>;
}

const LABELS_PROTOCOLO: Record<StatusProtocolo, string> = {
  IMPORTADO: "Importado",
  PENDENTE: "Pendente",
  EM_ATENDIMENTO: "Em atendimento",
  PARCIALMENTE_ATENDIDO: "Parcialmente atendido",
  CONCLUIDO: "Concluído",
  CANCELADO: "Cancelado",
};

const TONES_PROTOCOLO: Record<StatusProtocolo, "neutral" | "ok" | "warn" | "danger"> = {
  IMPORTADO: "neutral",
  PENDENTE: "neutral",
  EM_ATENDIMENTO: "warn",
  PARCIALMENTE_ATENDIDO: "warn",
  CONCLUIDO: "ok",
  CANCELADO: "danger",
};

export function StatusBadgeProtocolo({ status }: { status: StatusProtocolo }) {
  return <span className={`badge ${TONES_PROTOCOLO[status]}`}>{LABELS_PROTOCOLO[status]}</span>;
}

const LABELS_ITEM: Record<StatusProtocoloItem, string> = {
  PENDENTE: "Pendente",
  PARCIAL: "Parcial",
  ATENDIDO: "Atendido",
  DIVERGENTE: "Divergente",
  CANCELADO: "Cancelado",
};

const TONES_ITEM: Record<StatusProtocoloItem, "neutral" | "ok" | "warn" | "danger"> = {
  PENDENTE: "neutral",
  PARCIAL: "warn",
  ATENDIDO: "ok",
  DIVERGENTE: "danger",
  CANCELADO: "danger",
};

export function StatusBadgeItemProtocolo({
  status,
  quantidadeAtendida,
}: {
  status: StatusProtocoloItem;
  /** Quando informado, distingue "Cancelado" (nada atendido) de "Cancelado (saldo)" — só o restante foi cancelado. */
  quantidadeAtendida?: number;
}) {
  const label =
    status === "CANCELADO" && quantidadeAtendida && quantidadeAtendida > 0 ? "Cancelado (saldo)" : LABELS_ITEM[status];
  return <span className={`badge ${TONES_ITEM[status]}`}>{label}</span>;
}
