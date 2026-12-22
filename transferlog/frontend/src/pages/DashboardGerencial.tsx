import { useEffect, useState } from "react";
import { api } from "../api/client";
import { formatarDuracao, formatarMoeda } from "../utils/formatar";
import { KpiTile } from "../components/KpiTile";
import { Meter } from "../components/charts/Meter";
import { BarraHorizontal, type ItemBarra } from "../components/charts/BarraHorizontal";
import { BarraSegmentada } from "../components/charts/BarraSegmentada";
import { TrendChart } from "../components/charts/TrendChart";
import { SectionHeader } from "../components/SectionHeader";
import { Tabs } from "../components/Tabs";
import { relatoriosTabs } from "../navTabs";
import {
  IconAlertTriangle,
  IconClipboardCheck,
  IconClock,
  IconDollar,
  IconLayers,
  IconTarget,
  IconTrendUp,
  IconTruck,
} from "../components/icons";

interface DashboardGerencialData {
  totalTransferenciasPeriodo: number;
  transferenciasEmAberto: number;
  atrasadasPorOrigem: Array<{ nome: string; quantidade: number }>;
  atrasadasPorDestino: Array<{ nome: string; quantidade: number }>;
  tempoMedioFaturamentoCarregamentoHoras: number | null;
  tempoMedioTransitoHoras: number | null;
  tempoMedioSeparacaoHoras: number | null;
  tempoMedioConferenciaHoras: number | null;
  tempoMedioPedidoFinalizacaoHoras: number | null;
  otifGeralPercentual: number | null;
  otifPorFilial: Array<{ nome: string; percentual: number; total: number }>;
  otifPorRota: Array<{ nome: string; percentual: number; total: number }>;
  onTimePorFilial: Array<{ nome: string; percentual: number; total: number }>;
  inFullPorFilial: Array<{ nome: string; percentual: number; total: number }>;
  atrasosPorEtapa: Array<{ nome: string; quantidade: number }>;
  rankingDivergenciasPorFilial: Array<{ nome: string; quantidade: number }>;
  rankingProdutosMaisDivergentes: Array<{ produto: string; quantidade: number }>;
  rankingTransportadoras: Array<{ transportadora: string; quantidade: number }>;
  valorFinanceiroTransferenciasPendentes: number;
  valorFreteTotal: number;
  heatmapRotasCriticas: Array<{ rota: string; quantidadeAtrasos: number }>;
  valorPorRota: Array<{ rota: string; valor: number }>;
  serieDiaria: Array<{ data: string; quantidade: number }>;
  abertasPorStatus: Array<{ status: string; label: string; quantidade: number }>;
}

function paraInputDate(d: Date): string {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function primeiroDiaMesAtual(): string {
  const hoje = new Date();
  return paraInputDate(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
}

function ultimoDiaMesAtual(): string {
  const hoje = new Date();
  return paraInputDate(new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0));
}

function tomOtif(percentual: number): "ok" | "warn" | "danger" {
  if (percentual >= 90) return "ok";
  if (percentual >= 70) return "warn";
  return "danger";
}

function RankingCard({ titulo, itens, tomPadrao, vazio }: { titulo: string; itens: ItemBarra[]; tomPadrao?: "accent" | "danger"; vazio?: string }) {
  return (
    <div className="card">
      <div className="card-header">
        <h2>{titulo}</h2>
      </div>
      <BarraHorizontal itens={itens} tomPadrao={tomPadrao} vazio={vazio} />
    </div>
  );
}

export function DashboardGerencial() {
  const [dataInicio, setDataInicio] = useState(primeiroDiaMesAtual);
  const [dataFim, setDataFim] = useState(ultimoDiaMesAtual);
  const [dados, setDados] = useState<DashboardGerencialData | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams();
    if (dataInicio) params.set("dataInicio", dataInicio);
    if (dataFim) params.set("dataFim", dataFim);
    api
      .get<DashboardGerencialData>(`/dashboard/gerencial?${params.toString()}`)
      .then(setDados)
      .catch((err) => setErro(err.message));
  }, [dataInicio, dataFim]);

  if (erro) return <div className="error-box">{erro}</div>;
  if (!dados) return <p>Carregando...</p>;

  const otif = dados.otifGeralPercentual;
  const tomGeral = otif === null ? "warn" : tomOtif(otif);

  const itensTempos: ItemBarra[] = [
    { chave: "separacao", label: "Separação", valor: dados.tempoMedioSeparacaoHoras },
    { chave: "faturamento", label: "Faturamento → carregamento", valor: dados.tempoMedioFaturamentoCarregamentoHoras },
    { chave: "transito", label: "Em trânsito", valor: dados.tempoMedioTransitoHoras },
    { chave: "conferencia", label: "Conferência", valor: dados.tempoMedioConferenciaHoras },
    { chave: "total", label: "Pedido → finalização", valor: dados.tempoMedioPedidoFinalizacaoHoras },
  ]
    .filter((i): i is { chave: string; label: string; valor: number } => i.valor !== null)
    .map((i) => ({ label: i.label, valor: i.valor, valorExibido: formatarDuracao(i.valor) }));

  return (
    <div>
      <Tabs itens={relatoriosTabs(true)} />
      <div className="dashboard-toolbar">
        <h1>Dashboard gerencial</h1>
        <div className="dashboard-toolbar__filtros">
          <div className="field-inline">
            <label htmlFor="dataInicio">De</label>
            <input id="dataInicio" type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} />
          </div>
          <div className="field-inline">
            <label htmlFor="dataFim">Até</label>
            <input id="dataFim" type="date" value={dataFim} onChange={(e) => setDataFim(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="kpi-row">
        <KpiTile icone={<IconLayers />} tom="accent" valor={dados.transferenciasEmAberto} label="Em aberto" />
        <KpiTile icone={<IconTruck />} tom="accent" valor={dados.totalTransferenciasPeriodo} label="Total no período" />
        <KpiTile
          icone={<IconDollar />}
          tom="accent"
          valor={dados.valorFinanceiroTransferenciasPendentes.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
          label="Valor pendente"
        />
        <KpiTile
          icone={<IconDollar />}
          tom="accent"
          valor={dados.valorFreteTotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
          label="Custo de frete no período"
        />
      </div>

      <div className="card">
        <div className="card-header">
          <h2>Transferências em aberto por etapa</h2>
        </div>
        <BarraSegmentada
          itens={dados.abertasPorStatus.map((s) => ({ label: s.label, valor: s.quantidade }))}
          vazio="Nenhuma transferência em aberto."
        />
      </div>

      <SectionHeader icone={<IconTrendUp />} titulo="Tendência" subtitulo="Volume de transferências criadas dia a dia no período" />
      <div className="card">
        <TrendChart
          pontos={dados.serieDiaria.map((p) => ({ data: p.data, valor: p.quantidade }))}
          formatarValor={(v) => `${v} transferência${v === 1 ? "" : "s"}`}
        />
      </div>

      {itensTempos.length > 0 && (
        <>
          <SectionHeader icone={<IconClock />} titulo="Tempos de ciclo" subtitulo="Duração média de cada etapa da operação" />
          <div className="card">
            <BarraHorizontal itens={itensTempos} tomPadrao="accent" />
          </div>
        </>
      )}

      <SectionHeader icone={<IconTarget />} titulo="Cumprimento de prazo" subtitulo="OTIF: pedido entregue completo (In Full) e no prazo (On Time)" />
      <div className="card hero-stat">
        <div className={`hero-stat__value hero-stat__value--${tomGeral}`}>{otif === null ? "—" : `${otif.toFixed(1)}%`}</div>
        <div className="hero-stat__meta">
          <div className="hero-stat__label">OTIF geral do período — meta 90%</div>
          <Meter percentual={otif} />
        </div>
      </div>
      <div className="section-grid">
        <RankingCard
          titulo="OTIF por filial"
          itens={dados.otifPorFilial.map((f) => ({
            label: f.nome,
            valor: f.percentual,
            valorExibido: `${f.percentual.toFixed(0)}% (${f.total})`,
            tom: tomOtif(f.percentual),
          }))}
        />
        <RankingCard
          titulo="OTIF por rota"
          itens={dados.otifPorRota.map((f) => ({
            label: f.nome,
            valor: f.percentual,
            valorExibido: `${f.percentual.toFixed(0)}% (${f.total})`,
            tom: tomOtif(f.percentual),
          }))}
        />
        <RankingCard
          titulo="On Time por filial (transporte)"
          itens={dados.onTimePorFilial.map((f) => ({
            label: f.nome,
            valor: f.percentual,
            valorExibido: `${f.percentual.toFixed(0)}% (${f.total})`,
            tom: tomOtif(f.percentual),
          }))}
        />
        <RankingCard
          titulo="In Full por filial (separação)"
          itens={dados.inFullPorFilial.map((f) => ({
            label: f.nome,
            valor: f.percentual,
            valorExibido: `${f.percentual.toFixed(0)}% (${f.total})`,
            tom: tomOtif(f.percentual),
          }))}
        />
      </div>

      <SectionHeader icone={<IconAlertTriangle />} titulo="Atrasos" subtitulo="Onde o prazo está estourando, e por quê" />
      <div className="section-grid">
        <RankingCard titulo="Atrasadas por origem" tomPadrao="danger" itens={dados.atrasadasPorOrigem.map((f) => ({ label: f.nome, valor: f.quantidade }))} />
        <RankingCard titulo="Atrasadas por destino" tomPadrao="danger" itens={dados.atrasadasPorDestino.map((f) => ({ label: f.nome, valor: f.quantidade }))} />
        <RankingCard titulo="Rotas críticas (mais atrasos)" tomPadrao="danger" itens={dados.heatmapRotasCriticas.map((f) => ({ label: f.rota, valor: f.quantidadeAtrasos }))} />
        <RankingCard titulo="Atrasos por etapa (causa raiz)" tomPadrao="danger" itens={dados.atrasosPorEtapa.map((f) => ({ label: f.nome, valor: f.quantidade }))} />
      </div>

      <SectionHeader icone={<IconClipboardCheck />} titulo="Qualidade e divergências" subtitulo="Indício de problema de processo, não acaso" />
      <div className="section-grid">
        <RankingCard titulo="Filiais com mais divergências" tomPadrao="danger" itens={dados.rankingDivergenciasPorFilial.map((f) => ({ label: f.nome, valor: f.quantidade }))} />
        <RankingCard titulo="Produtos mais divergentes" tomPadrao="danger" itens={dados.rankingProdutosMaisDivergentes.map((f) => ({ label: f.produto, valor: f.quantidade }))} />
      </div>

      <SectionHeader icone={<IconTruck />} titulo="Transporte e custo" />
      <div className="section-grid">
        <RankingCard titulo="Transportadoras mais usadas" tomPadrao="accent" itens={dados.rankingTransportadoras.map((f) => ({ label: f.transportadora, valor: f.quantidade }))} />
        <RankingCard
          titulo="Valor por rota"
          tomPadrao="accent"
          itens={dados.valorPorRota.map((f) => ({ label: f.rota, valor: f.valor, valorExibido: formatarMoeda(f.valor) }))}
        />
      </div>
    </div>
  );
}
