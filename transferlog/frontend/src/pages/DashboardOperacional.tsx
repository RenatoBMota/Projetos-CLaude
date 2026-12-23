import { useEffect, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import {
  nomeUnidade,
  type BacklogProtocolos as BacklogProtocolosData,
  type DashboardOperacional as DashboardOperacionalData,
  type Unidade,
} from "../api/types";
import { formatarDuracao, formatarMoeda } from "../utils/formatar";
import { KpiTile } from "../components/KpiTile";
import { RadialGauge } from "../components/charts/RadialGauge";
import { BarraHorizontal, type ItemBarra } from "../components/charts/BarraHorizontal";
import { BarraSegmentada } from "../components/charts/BarraSegmentada";
import { MeterLista, type ItemMeter } from "../components/charts/MeterLista";
import { TrendChart } from "../components/charts/TrendChart";
import { SectionHeader } from "../components/SectionHeader";
import {
  IconAlertTriangle,
  IconBox,
  IconClipboard,
  IconClipboardCheck,
  IconClock,
  IconDollar,
  IconLayers,
  IconTarget,
  IconTrendUp,
  IconTruck,
} from "../components/icons";

interface FilialDashboard extends DashboardOperacionalData {
  unidade: Unidade;
}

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

function otifTexto(otif: number | null): string {
  return otif === null ? "—" : `${otif.toFixed(1)}%`;
}

function tomOtif(otif: number | null): "ok" | "warn" | "danger" {
  if (otif === null) return "warn";
  if (otif >= 90) return "ok";
  if (otif >= 70) return "warn";
  return "danger";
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

/** Substitui uma grade inteira de cards "Sem dados" por uma única mensagem,
 * quando nenhum dos rankings da seção tem o que mostrar. */
function SemDadosCard({ mensagem }: { mensagem: string }) {
  return (
    <div className="card">
      <p style={{ color: "var(--text-muted)", margin: 0 }}>{mensagem}</p>
    </div>
  );
}

function tomBacklogIdade(dias: number): "ok" | "warn" | "danger" {
  if (dias >= 7) return "danger";
  if (dias >= 3) return "warn";
  return "ok";
}

/** Resumo do backlog de protocolos (pedidos ainda não recebidos) — vale pra
 * qualquer perfil, independente do filtro de período da tela. */
function BacklogSection({ backlog }: { backlog: BacklogProtocolosData | null }) {
  if (!backlog) return null;

  const barras: ItemBarra[] = backlog.porRota.map((r) => ({
    label: `${r.origem} → ${r.destino}`,
    valor: r.quantidadePendente,
    valorExibido: `${r.quantidadePendente} un.`,
    tom: tomBacklogIdade(r.maisAntigoDias),
  }));

  return (
    <>
      <SectionHeader
        icone={<IconClipboard />}
        titulo="Backlog de protocolos"
        subtitulo="Pedidos de transferência ainda não recebidos, independente do período selecionado"
      />
      <div className="kpi-row">
        <KpiTile icone={<IconClipboard />} tom="warn" valor={backlog.skusPendentes} label="SKUs pendentes" />
        <KpiTile icone={<IconClipboardCheck />} tom="ok" valor={backlog.skusAtendidos} label="SKUs atendidos" />
        <KpiTile icone={<IconLayers />} tom="accent" valor={backlog.protocolosAbertos} label="Protocolos em aberto" />
        <KpiTile
          icone={<IconClock />}
          tom={backlog.maisAntigo ? tomBacklogIdade(backlog.maisAntigo.dias) : "accent"}
          valor={backlog.maisAntigo ? `${backlog.maisAntigo.dias} dia(s)` : "—"}
          label="Backlog mais antigo"
        />
      </div>
      <div className="card">
        <div className="card-header">
          <h2>Quantidade pendente por rota</h2>
        </div>
        <BarraHorizontal itens={barras} vazio="Nenhum protocolo em aberto no momento." />
      </div>
    </>
  );
}

const STATUS_OTIF: Record<"ok" | "warn" | "danger", string> = {
  ok: "Dentro da meta",
  warn: "Abaixo da meta, mas recuperável",
  danger: "Fora da meta — atenção",
};

function HeroOtif({ otif, titulo, subtitulo }: { otif: number | null; titulo: string; subtitulo?: string }) {
  const tom = tomOtif(otif);
  return (
    <div className="card hero-otif">
      <div className="hero-otif__gauge">
        <RadialGauge percentual={otif} />
        <div className="hero-otif__gauge-centro">
          <div className={`hero-otif__valor hero-otif__valor--${tom}`}>{otifTexto(otif)}</div>
          <div className="hero-otif__rotulo">OTIF</div>
        </div>
      </div>
      <div className="hero-otif__meta">
        <div className="hero-otif__titulo">{titulo}</div>
        {subtitulo && <div className="hero-otif__subtitulo">{subtitulo}</div>}
        <div className={`hero-otif__status hero-otif__status--${tom}`}>{STATUS_OTIF[tom]}</div>
      </div>
    </div>
  );
}

export function DashboardOperacional() {
  const { usuario } = useAuth();
  const verGerencial =
    usuario?.perfil === "ADMINISTRADOR" || usuario?.perfil === "SUPERVISOR" || usuario?.perfil === "AUDITORIA";

  const [dataInicio, setDataInicio] = useState(primeiroDiaMesAtual);
  const [dataFim, setDataFim] = useState(ultimoDiaMesAtual);

  const [dados, setDados] = useState<DashboardOperacionalData | null>(null);
  const [porFilial, setPorFilial] = useState<FilialDashboard[] | null>(null);
  const [gerencial, setGerencial] = useState<DashboardGerencialData | null>(null);
  const [backlog, setBacklog] = useState<BacklogProtocolosData | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (verGerencial) {
      api
        .get<FilialDashboard[]>("/dashboard/operacional-por-filial")
        .then(setPorFilial)
        .catch((err) => setErro(err.message));
    } else {
      api
        .get<DashboardOperacionalData>("/dashboard/operacional")
        .then(setDados)
        .catch((err) => setErro(err.message));
    }
    api.get<BacklogProtocolosData>("/protocolos/backlog").then(setBacklog).catch(() => {});
  }, [verGerencial]);

  useEffect(() => {
    if (!verGerencial) return;
    const params = new URLSearchParams();
    if (dataInicio) params.set("dataInicio", dataInicio);
    if (dataFim) params.set("dataFim", dataFim);
    api
      .get<DashboardGerencialData>(`/dashboard/gerencial?${params.toString()}`)
      .then(setGerencial)
      .catch((err) => setErro(err.message));
  }, [verGerencial, dataInicio, dataFim]);

  if (erro) return <div className="error-box">{erro}</div>;

  if (verGerencial) {
    if (!porFilial || !gerencial) return <p>Carregando...</p>;

    const barrasOtifFilial: ItemBarra[] = porFilial.map((f) => ({
      label: nomeUnidade(f.unidade),
      valor: f.otifPercentual ?? 0,
      valorExibido: otifTexto(f.otifPercentual),
      tom: tomOtif(f.otifPercentual),
    }));

    const totais = porFilial.reduce(
      (acc, f) => ({
        aguardandoSeparacao: acc.aguardandoSeparacao + f.aguardandoSeparacao,
        carregadas: acc.carregadas + f.carregadas,
        emTransito: acc.emTransito + f.emTransito,
        aguardandoConferencia: acc.aguardandoConferencia + f.aguardandoConferencia,
        comDivergencia: acc.comDivergencia + f.comDivergencia,
      }),
      { aguardandoSeparacao: 0, carregadas: 0, emTransito: 0, aguardandoConferencia: 0, comDivergencia: 0 },
    );

    const etapasPipeline = [
      { label: "Separação", valor: gerencial.tempoMedioSeparacaoHoras },
      { label: "Faturamento → carregamento", valor: gerencial.tempoMedioFaturamentoCarregamentoHoras },
      { label: "Em trânsito", valor: gerencial.tempoMedioTransitoHoras },
      { label: "Conferência", valor: gerencial.tempoMedioConferenciaHoras },
    ]
      .filter((i): i is { label: string; valor: number } => i.valor !== null)
      .map((i) => ({ label: i.label, valor: i.valor, valorExibido: formatarDuracao(i.valor) }));

    const tempoTotalPedidoFinalizacao = gerencial.tempoMedioPedidoFinalizacaoHoras;

    const metasOtifFilial: ItemMeter[] = gerencial.otifPorFilial.map((f) => ({
      label: f.nome,
      percentual: f.percentual,
      valorExibido: `${f.percentual.toFixed(0)}% (${f.total})`,
    }));
    const metasOtifRota: ItemMeter[] = gerencial.otifPorRota.map((f) => ({
      label: f.nome,
      percentual: f.percentual,
      valorExibido: `${f.percentual.toFixed(0)}% (${f.total})`,
    }));
    const metasOnTimeFilial: ItemMeter[] = gerencial.onTimePorFilial.map((f) => ({
      label: f.nome,
      percentual: f.percentual,
      valorExibido: `${f.percentual.toFixed(0)}% (${f.total})`,
    }));
    const metasInFullFilial: ItemMeter[] = gerencial.inFullPorFilial.map((f) => ({
      label: f.nome,
      percentual: f.percentual,
      valorExibido: `${f.percentual.toFixed(0)}% (${f.total})`,
    }));

    return (
      <div>
        <div className="dashboard-toolbar">
          <h1>Painel gerencial</h1>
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

        <div className="painel-topo">
          <HeroOtif otif={gerencial.otifGeralPercentual} titulo="OTIF geral do período" subtitulo="Pedido entregue completo (In Full) e no prazo (On Time) — meta 90%" />
          <div>
            <SectionHeader icone={<IconBox />} titulo="Operação agora" subtitulo="Situação ao vivo, independente do período selecionado" />
            <div className="kpi-row">
              <KpiTile icone={<IconClock />} tom="accent" valor={totais.aguardandoSeparacao} label="Aguardando separação" />
              <KpiTile icone={<IconBox />} tom="accent" valor={totais.carregadas} label="Carregadas" />
              <KpiTile icone={<IconTruck />} tom="accent" valor={totais.emTransito} label="Em trânsito" />
              <KpiTile icone={<IconClipboardCheck />} tom="accent" valor={totais.aguardandoConferencia} label="Aguardando conferência" />
              <KpiTile
                icone={<IconAlertTriangle />}
                tom={totais.comDivergencia > 0 ? "danger" : "ok"}
                valor={totais.comDivergencia}
                label="Com divergência"
              />
            </div>
            <div className="card">
              <div className="card-header">
                <h2>OTIF por filial (operação atual)</h2>
              </div>
              <BarraHorizontal itens={barrasOtifFilial} vazio="Nenhuma unidade cadastrada ainda." />
            </div>
          </div>
        </div>

        <div className="kpi-row">
          <KpiTile icone={<IconLayers />} tom="accent" valor={gerencial.transferenciasEmAberto} label="Em aberto" />
          <KpiTile icone={<IconTruck />} tom="accent" valor={gerencial.totalTransferenciasPeriodo} label="Total no período" />
          <KpiTile icone={<IconDollar />} tom="accent" valor={formatarMoeda(gerencial.valorFinanceiroTransferenciasPendentes)} label="Valor pendente" />
          <KpiTile icone={<IconDollar />} tom="accent" valor={formatarMoeda(gerencial.valorFreteTotal)} label="Custo de frete no período" />
        </div>

        <div className="card">
          <div className="card-header">
            <h2>Transferências em aberto por etapa</h2>
          </div>
          <BarraSegmentada
            itens={gerencial.abertasPorStatus.map((s) => ({ label: s.label, valor: s.quantidade }))}
            vazio="Nenhuma transferência em aberto."
          />
        </div>

        <BacklogSection backlog={backlog} />

        <SectionHeader icone={<IconTrendUp />} titulo="Tendência" subtitulo="Volume de transferências criadas dia a dia no período" />
        <div className="card">
          <TrendChart
            pontos={gerencial.serieDiaria.map((p) => ({ data: p.data, valor: p.quantidade }))}
            formatarValor={(v) => `${v} transferência${v === 1 ? "" : "s"}`}
          />
        </div>

        {(etapasPipeline.length > 0 || tempoTotalPedidoFinalizacao !== null) && (
          <>
            <SectionHeader icone={<IconClock />} titulo="Tempos de ciclo" subtitulo="Duração média de cada etapa, em sequência" />
            <div className="card">
              {etapasPipeline.length > 0 ? (
                <BarraSegmentada itens={etapasPipeline} vazio="Sem dados de tempo no período." />
              ) : (
                <p style={{ color: "var(--text-muted)" }}>Sem dados de tempo no período.</p>
              )}
              {tempoTotalPedidoFinalizacao !== null && (
                <div className="tempo-total-destaque">
                  <span className="tempo-total-destaque__label">Pedido → finalização (ponta a ponta)</span>
                  <span className="tempo-total-destaque__valor">{formatarDuracao(tempoTotalPedidoFinalizacao)}</span>
                </div>
              )}
            </div>
          </>
        )}

        <SectionHeader icone={<IconTarget />} titulo="Cumprimento de prazo" subtitulo="OTIF: pedido entregue completo (In Full) e no prazo (On Time) — meta 90%" />
        <div className="section-grid">
          <div className="card">
            <div className="card-header">
              <h2>OTIF por filial</h2>
            </div>
            <MeterLista itens={metasOtifFilial} />
          </div>
          <div className="card">
            <div className="card-header">
              <h2>OTIF por rota</h2>
            </div>
            <MeterLista itens={metasOtifRota} />
          </div>
          <div className="card">
            <div className="card-header">
              <h2>On Time por filial (transporte)</h2>
            </div>
            <MeterLista itens={metasOnTimeFilial} />
          </div>
          <div className="card">
            <div className="card-header">
              <h2>In Full por filial (separação)</h2>
            </div>
            <MeterLista itens={metasInFullFilial} />
          </div>
        </div>

        <SectionHeader icone={<IconAlertTriangle />} titulo="Atrasos" subtitulo="Onde o prazo está estourando, e por quê" />
        {gerencial.atrasadasPorOrigem.length === 0 &&
        gerencial.atrasadasPorDestino.length === 0 &&
        gerencial.heatmapRotasCriticas.length === 0 &&
        gerencial.atrasosPorEtapa.length === 0 ? (
          <SemDadosCard mensagem="Nenhum atraso no período. 🎉" />
        ) : (
          <div className="section-grid">
            <RankingCard titulo="Atrasadas por origem" tomPadrao="danger" itens={gerencial.atrasadasPorOrigem.map((f) => ({ label: f.nome, valor: f.quantidade }))} />
            <RankingCard titulo="Atrasadas por destino" tomPadrao="danger" itens={gerencial.atrasadasPorDestino.map((f) => ({ label: f.nome, valor: f.quantidade }))} />
            <RankingCard titulo="Rotas críticas (mais atrasos)" tomPadrao="danger" itens={gerencial.heatmapRotasCriticas.map((f) => ({ label: f.rota, valor: f.quantidadeAtrasos }))} />
            <div className="card">
              <div className="card-header">
                <h2>Atrasos por etapa (causa raiz)</h2>
              </div>
              <BarraSegmentada itens={gerencial.atrasosPorEtapa.map((f) => ({ label: f.nome, valor: f.quantidade }))} />
            </div>
          </div>
        )}

        <SectionHeader icone={<IconClipboardCheck />} titulo="Qualidade e divergências" subtitulo="Indício de problema de processo, não acaso" />
        {gerencial.rankingDivergenciasPorFilial.length === 0 && gerencial.rankingProdutosMaisDivergentes.length === 0 ? (
          <SemDadosCard mensagem="Nenhuma divergência no período." />
        ) : (
          <div className="section-grid">
            <div className="card">
              <div className="card-header">
                <h2>Filiais com mais divergências</h2>
              </div>
              <BarraSegmentada itens={gerencial.rankingDivergenciasPorFilial.map((f) => ({ label: f.nome, valor: f.quantidade }))} />
            </div>
            <RankingCard titulo="Produtos mais divergentes" tomPadrao="danger" itens={gerencial.rankingProdutosMaisDivergentes.map((f) => ({ label: f.produto, valor: f.quantidade }))} />
          </div>
        )}

        <SectionHeader icone={<IconTruck />} titulo="Transporte e custo" />
        {gerencial.rankingTransportadoras.length === 0 && gerencial.valorPorRota.length === 0 ? (
          <SemDadosCard mensagem="Nenhuma transferência com transportadora ou frete no período." />
        ) : (
          <div className="section-grid">
            <RankingCard titulo="Transportadoras mais usadas" tomPadrao="accent" itens={gerencial.rankingTransportadoras.map((f) => ({ label: f.transportadora, valor: f.quantidade }))} />
            <RankingCard
              titulo="Valor por rota"
              tomPadrao="accent"
              itens={gerencial.valorPorRota.map((f) => ({ label: f.rota, valor: f.valor, valorExibido: formatarMoeda(f.valor) }))}
            />
          </div>
        )}
      </div>
    );
  }

  if (!dados) return <p>Carregando...</p>;

  return (
    <div>
      <h1>Painel da unidade</h1>
      <HeroOtif otif={dados.otifPercentual} titulo="OTIF da unidade" subtitulo="Meta 90%" />
      <div className="kpi-row">
        <KpiTile icone={<IconClock />} tom="accent" valor={dados.aguardandoSeparacao} label="Aguardando separação" />
        <KpiTile icone={<IconBox />} tom="accent" valor={dados.carregadas} label="Carregadas" />
        <KpiTile icone={<IconTruck />} tom="accent" valor={dados.emTransito} label="Em trânsito" />
        <KpiTile icone={<IconClipboardCheck />} tom="accent" valor={dados.aguardandoConferencia} label="Aguardando conferência" />
        <KpiTile
          icone={<IconAlertTriangle />}
          tom={dados.comDivergencia > 0 ? "danger" : "ok"}
          valor={dados.comDivergencia}
          label="Com divergência"
        />
      </div>
      <BacklogSection backlog={backlog} />
    </div>
  );
}
