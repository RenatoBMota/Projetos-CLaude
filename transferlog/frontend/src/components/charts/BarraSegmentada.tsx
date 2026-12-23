export interface ItemSegmento {
  label: string;
  valor: number;
  valorExibido?: string;
}

const CORES_SERIE = [
  "var(--series-1)",
  "var(--series-2)",
  "var(--series-3)",
  "var(--series-4)",
  "var(--series-5)",
  "var(--series-6)",
];

/**
 * Uma única barra dividida em partes proporcionais ao total — "o todo em uma
 * olhada" (ex.: transferências em aberto por etapa). Até 6 partes; cada
 * bloco mostra seu % quando cabe, a legenda sempre lista nome + quantidade.
 */
export function BarraSegmentada({ itens, vazio = "Sem dados" }: { itens: ItemSegmento[]; vazio?: string }) {
  const total = itens.reduce((acc, i) => acc + i.valor, 0);
  const comValor = itens.filter((i) => i.valor > 0);

  if (total === 0 || comValor.length === 0) {
    return <p style={{ color: "var(--text-muted)" }}>{vazio}</p>;
  }

  return (
    <div>
      <div className="barra-segmentada">
        {comValor.map((item, i) => {
          const pct = (item.valor / total) * 100;
          return (
            <div
              key={item.label}
              className="barra-segmentada__bloco"
              style={{ flexGrow: item.valor, flexBasis: 0, background: CORES_SERIE[i % CORES_SERIE.length] }}
              title={`${item.label}: ${item.valorExibido ?? item.valor} (${pct.toFixed(0)}%)`}
            >
              {pct >= 15 && <span>{item.valorExibido ?? `${pct.toFixed(0)}%`}</span>}
            </div>
          );
        })}
      </div>
      <div className="barra-segmentada__legenda">
        {comValor.map((item, i) => (
          <div key={item.label} className="barra-segmentada__legenda-item">
            <span className="barra-segmentada__swatch" style={{ background: CORES_SERIE[i % CORES_SERIE.length] }} />
            {item.label} <strong>{item.valorExibido ?? item.valor}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
