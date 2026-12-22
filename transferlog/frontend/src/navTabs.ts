import type { TabItem } from "./components/Tabs";

export const PROTOCOLOS_TABS: TabItem[] = [
  { to: "/protocolos", label: "Fila", end: true },
  { to: "/protocolos/backlog", label: "Backlog de produtos" },
  { to: "/protocolos/importar", label: "Importar solicitação" },
];

export function relatoriosTabs(isGerencial: boolean): TabItem[] {
  const itens: TabItem[] = [{ to: "/relatorio", label: "Relatório", end: true }];
  if (isGerencial) {
    itens.push({ to: "/dashboard-gerencial", label: "Dashboard gerencial" });
    itens.push({ to: "/relatorios-gerenciais", label: "Relatórios gerenciais" });
  }
  return itens;
}
