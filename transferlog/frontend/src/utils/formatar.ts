import type { CSSProperties } from "react";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Formata data e hora como DD/MM/AAAA HH:MM:SS. */
export function formatarDataHora(valor: string | Date): string {
  const date = typeof valor === "string" ? new Date(valor) : valor;
  const dia = pad(date.getDate());
  const mes = pad(date.getMonth() + 1);
  const ano = date.getFullYear();
  const hora = pad(date.getHours());
  const min = pad(date.getMinutes());
  const seg = pad(date.getSeconds());
  return `${dia}/${mes}/${ano} ${hora}:${min}:${seg}`;
}

/** Formata somente a data como DD/MM/AAAA, sem horário (quando a hora não é confiável). */
export function formatarData(valor: string | Date): string {
  const date = typeof valor === "string" ? new Date(valor) : valor;
  const dia = pad(date.getDate());
  const mes = pad(date.getMonth() + 1);
  const ano = date.getFullYear();
  return `${dia}/${mes}/${ano}`;
}

/** Formata uma duração em horas decimais como HH:MM:SS. */
export function formatarDuracao(horasDecimais: number | null): string {
  if (horasDecimais === null) return "—";
  const totalSegundos = Math.round(horasDecimais * 3600);
  const h = Math.floor(totalSegundos / 3600);
  const m = Math.floor((totalSegundos % 3600) / 60);
  const s = totalSegundos % 60;
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

/** Formata um valor numérico (ou string decimal) como moeda BRL. */
export function formatarMoeda(valor: string | number): string {
  return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Estilo inline de "data bar" (estilo Excel/Power BI): preenche a célula da
 * tabela proporcionalmente ao percentual, com a mesma cor de tom usada nos badges. */
export function estiloBarraDados(percentual: number, tom: "ok" | "warn" | "danger" | "accent"): CSSProperties {
  const pct = Math.max(0, Math.min(100, percentual));
  const cor = `var(--${tom}-bg)`;
  return { background: `linear-gradient(to right, ${cor} ${pct}%, transparent ${pct}%)` };
}
