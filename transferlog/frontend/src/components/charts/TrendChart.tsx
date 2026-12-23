import { useId, useRef, useState } from "react";

export interface PontoTendencia {
  data: string;
  valor: number;
}

interface TrendChartProps {
  pontos: PontoTendencia[];
  formatarValor?: (v: number) => string;
  vazio?: string;
}

const VB_W = 640;
const VB_H = 240;
const MARGEM = { topo: 30, baixo: 26, esquerda: 38, direita: 10 };
const PLOT_X0 = MARGEM.esquerda;
const PLOT_X1 = VB_W - MARGEM.direita;
const PLOT_Y0 = MARGEM.topo;
const PLOT_Y1 = VB_H - MARGEM.baixo;
const PLOT_W = PLOT_X1 - PLOT_X0;
const PLOT_H = PLOT_Y1 - PLOT_Y0;

function dataCurta(iso: string): string {
  const [, mes, dia] = iso.split("-");
  return `${dia}/${mes}`;
}

export function TrendChart({ pontos, formatarValor = (v) => String(v), vazio = "Sem dados no período" }: TrendChartProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const gradId = useId();

  if (pontos.length === 0) {
    return <p style={{ color: "var(--text-muted)" }}>{vazio}</p>;
  }

  const n = pontos.length;
  const maxValor = Math.max(...pontos.map((p) => p.valor), 1);
  const domainMax = maxValor * 1.25;

  function x(i: number): number {
    return n === 1 ? (PLOT_X0 + PLOT_X1) / 2 : PLOT_X0 + (i / (n - 1)) * PLOT_W;
  }
  function y(valor: number): number {
    return PLOT_Y1 - (valor / domainMax) * PLOT_H;
  }

  const linha = pontos.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.valor).toFixed(1)}`).join(" ");
  const area = `${linha} L${x(n - 1).toFixed(1)},${PLOT_Y1} L${x(0).toFixed(1)},${PLOT_Y1} Z`;

  // Regressão linear simples (mínimos quadrados), só sobre os dias já decorridos —
  // dias futuros do período vêm zerados por preenchimento e não são "queda" real.
  const hojeISO = new Date().toISOString().slice(0, 10);
  const m = pontos.filter((p) => p.data <= hojeISO).length || n;
  const mediaI = (m - 1) / 2;
  const mediaValor = pontos.slice(0, m).reduce((acc, p) => acc + p.valor, 0) / m;
  let numerador = 0;
  let denominador = 0;
  for (let i = 0; i < m; i++) {
    numerador += (i - mediaI) * (pontos[i].valor - mediaValor);
    denominador += (i - mediaI) ** 2;
  }
  const inclinacao = denominador === 0 ? 0 : numerador / denominador;
  const intercepto = mediaValor - inclinacao * mediaI;
  const regressaoInicio = intercepto;
  const regressaoFim = intercepto + inclinacao * (m - 1);
  const variacaoRelativa = mediaValor > 0 ? (inclinacao * (m - 1)) / mediaValor : 0;
  const direcao: "alta" | "queda" | "estavel" =
    m < 2 || Math.abs(variacaoRelativa) < 0.05 ? "estavel" : variacaoRelativa > 0 ? "alta" : "queda";
  const TEXTO_DIRECAO: Record<typeof direcao, string> = {
    alta: "↑ Tendência de alta",
    queda: "↓ Tendência de queda",
    estavel: "→ Estável",
  };

  const ticksY = [0, 0.5, 1].map((f) => ({
    y: PLOT_Y1 - f * PLOT_H,
    valor: Math.round(domainMax * f),
  }));

  const indicesEixoX =
    n <= 5 ? pontos.map((_, i) => i) : [0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round((3 * (n - 1)) / 4), n - 1];

  function aoMover(e: React.PointerEvent<SVGSVGElement>) {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const fracao = (e.clientX - rect.left) / rect.width;
    const vbX = fracao * VB_W;
    const i = Math.round(((vbX - PLOT_X0) / PLOT_W) * (n - 1));
    setHoverIndex(Math.min(Math.max(i, 0), n - 1));
  }

  const hover = hoverIndex !== null ? pontos[hoverIndex] : null;
  const hoverPctLeft = hoverIndex !== null ? (x(hoverIndex) / VB_W) * 100 : 0;

  const ultimo = pontos[n - 1];
  const ultimoX = x(n - 1);
  const ultimoY = y(ultimo.valor);
  const rotuloFinalEsquerda = ultimoX > VB_W - 56;

  function yClamp(valor: number): number {
    return Math.min(Math.max(y(valor), PLOT_Y0 - 4), PLOT_Y1 + 4);
  }

  return (
    <div className="trend-chart">
      {m >= 2 && (
        <div className="trend-chart__header">
          <span className="badge neutral">{TEXTO_DIRECAO[direcao]}</span>
        </div>
      )}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        preserveAspectRatio="none"
        className="trend-chart__svg"
        onPointerMove={aoMover}
        onPointerLeave={() => setHoverIndex(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" className="trend-chart__stop-topo" />
            <stop offset="100%" className="trend-chart__stop-base" />
          </linearGradient>
        </defs>

        {ticksY.map((t) => (
          <g key={t.y}>
            <line x1={PLOT_X0} x2={PLOT_X1} y1={t.y} y2={t.y} className="trend-chart__grid" />
            <text x={PLOT_X0 - 8} y={t.y + 3} textAnchor="end" className="trend-chart__tick">
              {t.valor}
            </text>
          </g>
        ))}

        {indicesEixoX.map((i) => (
          <text key={i} x={x(i)} y={VB_H - 8} textAnchor="middle" className="trend-chart__tick">
            {dataCurta(pontos[i].data)}
          </text>
        ))}

        <path d={area} className="trend-chart__area" style={{ fill: `url(#${gradId})` }} />
        {m >= 2 && (
          <path
            d={`M${x(0).toFixed(1)},${yClamp(regressaoInicio).toFixed(1)} L${x(m - 1).toFixed(1)},${yClamp(regressaoFim).toFixed(1)}`}
            className="trend-chart__regressao"
          />
        )}
        <path d={linha} className="trend-chart__linha" />

        <circle cx={ultimoX} cy={ultimoY} r={5.5} className="trend-chart__ponto-atual" />
        <text
          x={ultimoX + (rotuloFinalEsquerda ? -10 : 10)}
          y={Math.max(ultimoY - 10, 12)}
          textAnchor={rotuloFinalEsquerda ? "end" : "start"}
          className="trend-chart__rotulo-final"
        >
          {formatarValor(ultimo.valor)}
        </text>

        {hoverIndex !== null && (
          <>
            <line x1={x(hoverIndex)} x2={x(hoverIndex)} y1={PLOT_Y0} y2={PLOT_Y1} className="trend-chart__crosshair" />
            <circle cx={x(hoverIndex)} cy={y(pontos[hoverIndex].valor)} r={4.5} className="trend-chart__ponto" />
          </>
        )}
      </svg>

      {hover && (
        <div
          className="trend-chart__tooltip"
          style={{
            left: `${hoverPctLeft}%`,
            transform: hoverPctLeft > 80 ? "translateX(-100%)" : hoverPctLeft < 20 ? "translateX(0)" : "translateX(-50%)",
          }}
        >
          <strong>{formatarValor(hover.valor)}</strong>
          <span>{dataCurta(hover.data)}</span>
        </div>
      )}
    </div>
  );
}
