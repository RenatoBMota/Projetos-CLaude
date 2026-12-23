import { useId } from "react";

interface RadialGaugeProps {
  percentual: number | null;
  tamanho?: number;
  espessura?: number;
}

function tomGauge(percentual: number | null): "ok" | "warn" | "danger" {
  if (percentual === null) return "warn";
  if (percentual >= 90) return "ok";
  if (percentual >= 70) return "warn";
  return "danger";
}

/** Anel de progresso para uma única razão contra uma meta (ex.: OTIF) — a
 * versão radial do Meter, para o número de destaque de um painel. */
export function RadialGauge({ percentual, tamanho = 176, espessura = 16 }: RadialGaugeProps) {
  const raio = (tamanho - espessura) / 2;
  const circunferencia = 2 * Math.PI * raio;
  const pct = percentual === null ? 0 : Math.max(0, Math.min(100, percentual));
  const offset = circunferencia * (1 - pct / 100);
  const tom = tomGauge(percentual);
  const centro = tamanho / 2;
  const gradId = useId();

  return (
    <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} className="radial-gauge">
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" className={`radial-gauge__stop1 radial-gauge__stop1--${tom}`} />
          <stop offset="100%" className={`radial-gauge__stop2 radial-gauge__stop2--${tom}`} />
        </linearGradient>
      </defs>
      <circle cx={centro} cy={centro} r={raio} className="radial-gauge__trilho" strokeWidth={espessura} fill="none" />
      <circle
        cx={centro}
        cy={centro}
        r={raio}
        stroke={`url(#${gradId})`}
        strokeWidth={espessura}
        fill="none"
        strokeDasharray={circunferencia}
        strokeDashoffset={offset}
        strokeLinecap="round"
        className="radial-gauge__fill"
        transform={`rotate(-90 ${centro} ${centro})`}
      />
    </svg>
  );
}
