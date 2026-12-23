import { Meter } from "./Meter";

export interface ItemMeter {
  label: string;
  percentual: number | null;
  valorExibido?: string;
}

/**
 * Lista de medidores: cada linha é uma razão contra a mesma meta (ex.: OTIF
 * por filial, todas contra 90%). Diferente do ranking por magnitude — aqui o
 * que importa é a distância até a meta, marcada no trilho de cada item.
 */
export function MeterLista({ itens, meta = 90, vazio = "Sem dados" }: { itens: ItemMeter[]; meta?: number; vazio?: string }) {
  if (itens.length === 0) {
    return <p style={{ color: "var(--text-muted)" }}>{vazio}</p>;
  }

  return (
    <div className="meter-lista">
      {itens.map((item) => (
        <div
          className="meter-lista__linha"
          key={item.label}
          title={`${item.label}: ${item.valorExibido ?? (item.percentual === null ? "sem dados" : `${item.percentual.toFixed(1)}%`)} — meta ${meta}%`}
        >
          <div className="meter-lista__topo">
            <span className="meter-lista__label">{item.label}</span>
            <span className="meter-lista__valor">{item.valorExibido ?? (item.percentual === null ? "—" : `${item.percentual.toFixed(1)}%`)}</span>
          </div>
          <Meter percentual={item.percentual} meta={meta} />
        </div>
      ))}
    </div>
  );
}
