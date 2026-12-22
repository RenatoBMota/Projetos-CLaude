import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { BacklogProtocolos as BacklogProtocolosData } from "../api/types";
import { KpiTile, type Tom } from "../components/KpiTile";
import { BarraHorizontal, type ItemBarra } from "../components/charts/BarraHorizontal";
import { IconClipboard, IconClipboardCheck, IconClock, IconLayers } from "../components/icons";
import { Tabs } from "../components/Tabs";
import { PROTOCOLOS_TABS } from "../navTabs";
import { formatarData } from "../utils/formatar";

function tomIdade(dias: number): Tom {
  if (dias >= 7) return "danger";
  if (dias >= 3) return "warn";
  return "ok";
}

export function BacklogProtocolos() {
  const [dados, setDados] = useState<BacklogProtocolosData | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    api.get<BacklogProtocolosData>("/protocolos/backlog").then(setDados).catch((err) => setErro(err.message));
  }, []);

  if (erro) return <div className="error-box">{erro}</div>;
  if (!dados) return <p>Carregando...</p>;

  const barras: ItemBarra[] = dados.porRota.map((r) => ({
    label: `${r.origem} → ${r.destino}`,
    valor: r.quantidadePendente,
    valorExibido: `${r.quantidadePendente} un.`,
    tom: tomIdade(r.maisAntigoDias),
  }));

  return (
    <div>
      <h1>Backlog de produtos</h1>
      <Tabs itens={PROTOCOLOS_TABS} />

      <div className="kpi-row">
        <KpiTile icone={<IconClipboard />} tom="warn" valor={dados.skusPendentes} label="SKUs pendentes" />
        <KpiTile icone={<IconClipboardCheck />} tom="ok" valor={dados.skusAtendidos} label="SKUs atendidos" />
        <KpiTile icone={<IconLayers />} tom="accent" valor={dados.protocolosAbertos} label="Protocolos em aberto" />
        <KpiTile
          icone={<IconClock />}
          tom={dados.maisAntigo ? tomIdade(dados.maisAntigo.dias) : "accent"}
          valor={dados.maisAntigo ? `${dados.maisAntigo.dias} dia(s)` : "—"}
          label="Backlog mais antigo"
        >
          {dados.maisAntigo && dados.maisRecente && (
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              {formatarData(dados.maisAntigo.data)} até {formatarData(dados.maisRecente.data)}
            </div>
          )}
        </KpiTile>
      </div>

      <div className="card">
        <div className="card-header">
          <h2>Quantidade pendente por rota</h2>
        </div>
        <BarraHorizontal itens={barras} vazio="Nenhum protocolo em aberto no momento." />
      </div>

      <div className="card">
        <h2>Fila por rota (Origem → Destino)</h2>
        <table>
          <thead>
            <tr>
              <th>Origem</th>
              <th>Destino</th>
              <th>Protocolos abertos</th>
              <th>SKUs pendentes</th>
              <th>Qtd. pendente</th>
              <th>Mais antigo</th>
            </tr>
          </thead>
          <tbody>
            {dados.porRota.map((r) => (
              <tr key={`${r.origem}>${r.destino}`}>
                <td>{r.origem}</td>
                <td>{r.destino}</td>
                <td>{r.protocolosAbertos}</td>
                <td>{r.skusPendentes}</td>
                <td>{r.quantidadePendente}</td>
                <td>{r.maisAntigoDias} dia(s)</td>
              </tr>
            ))}
            {dados.porRota.length === 0 && (
              <tr><td colSpan={6} style={{ color: "var(--text-muted)" }}>Nenhum protocolo em aberto no momento.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
