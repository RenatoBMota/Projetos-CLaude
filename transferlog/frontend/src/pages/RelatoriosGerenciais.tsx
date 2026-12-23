import { useEffect, useState } from "react";
import { api } from "../api/client";
import { Tabs } from "../components/Tabs";
import { relatoriosTabs } from "../navTabs";
import { KpiTile } from "../components/KpiTile";
import { Meter } from "../components/charts/Meter";
import { IconAlertTriangle, IconClipboard, IconDollar, IconTruck } from "../components/icons";
import { estiloBarraDados, formatarData, formatarDuracao, formatarMoeda } from "../utils/formatar";

interface CustoFreteItem {
  nome: string;
  valorTotal: number;
  quantidade: number;
  valorMedio: number;
}

interface CustoFreteData {
  porRota: CustoFreteItem[];
  porTransportadora: CustoFreteItem[];
}

interface PerformanceTransportadora {
  transportadora: string;
  totalTransferencias: number;
  onTimePercentual: number | null;
  atrasoMedioHoras: number | null;
  qtdTratativas: number;
  qtdDevolucoes: number;
}

interface DivergenciaRecorrente {
  produtoFilial: string;
  ocorrencias: number;
  qtdDivergente: number;
  ultimaOcorrencia: string;
}

interface AgingTratativa {
  id: string;
  origemTipo: "Transferência" | "Ajuste gerencial";
  numeroNF: string;
  numeroPedido: string;
  origem: string;
  destino: string;
  status: string;
  responsavel: string | null;
  prazo: string | null;
  diasEmAberto: number | null;
}

interface ResumoPrioridade {
  quantidade: number;
  valorFreteMedio: number | null;
  otifPercentual: number | null;
}

interface UrgenciasData {
  urgentes: ResumoPrioridade;
  normais: ResumoPrioridade;
  percentualUrgentes: number;
}

interface MotivoDevolucao {
  motivo: string;
  ocorrencias: number;
  quantidadeTotal: number;
}

interface MotivosDevolucaoData {
  totalDevolucoes: number;
  porMotivo: MotivoDevolucao[];
}

const LABEL_MOTIVO: Record<string, string> = {
  FALTOU: "Faltou",
  SOBROU: "Sobrou",
  QUEBRADO: "Quebrado",
  PRODUTO_ERRADO: "Produto errado",
  "Não identificado": "Não identificado",
};

const LABEL_STATUS_TRATATIVA: Record<string, string> = {
  ABERTA: "Aberta",
  EM_ANDAMENTO: "Em andamento",
};

const TOM_STATUS_TRATATIVA: Record<string, "neutral" | "warn"> = {
  ABERTA: "neutral",
  EM_ANDAMENTO: "warn",
};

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

function tomPercentual(percentual: number): "ok" | "warn" | "danger" {
  if (percentual >= 90) return "ok";
  if (percentual >= 70) return "warn";
  return "danger";
}

function corDiasEmAberto(dias: number | null): string {
  if (dias === null) return "var(--text)";
  if (dias > 3) return "var(--danger)";
  if (dias > 1) return "var(--warn)";
  return "var(--text)";
}

function TabelaVazia({ colSpan }: { colSpan: number }) {
  return (
    <tr>
      <td colSpan={colSpan} style={{ color: "var(--text-muted)" }}>Sem dados no período.</td>
    </tr>
  );
}

export function RelatoriosGerenciais() {
  const [dataInicio, setDataInicio] = useState(primeiroDiaMesAtual);
  const [dataFim, setDataFim] = useState(ultimoDiaMesAtual);

  const [custoFrete, setCustoFrete] = useState<CustoFreteData | null>(null);
  const [performance, setPerformance] = useState<PerformanceTransportadora[] | null>(null);
  const [divergencias, setDivergencias] = useState<DivergenciaRecorrente[] | null>(null);
  const [aging, setAging] = useState<AgingTratativa[] | null>(null);
  const [urgencias, setUrgencias] = useState<UrgenciasData | null>(null);
  const [devolucoes, setDevolucoes] = useState<MotivosDevolucaoData | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams();
    if (dataInicio) params.set("dataInicio", dataInicio);
    if (dataFim) params.set("dataFim", dataFim);
    const qs = params.toString();

    Promise.all([
      api.get<CustoFreteData>(`/relatorios-gerenciais/custo-frete?${qs}`),
      api.get<PerformanceTransportadora[]>(`/relatorios-gerenciais/performance-transportadoras?${qs}`),
      api.get<DivergenciaRecorrente[]>(`/relatorios-gerenciais/divergencias-recorrentes?${qs}`),
      api.get<AgingTratativa[]>("/relatorios-gerenciais/aging-tratativas"),
      api.get<UrgenciasData>(`/relatorios-gerenciais/urgencias?${qs}`),
      api.get<MotivosDevolucaoData>(`/relatorios-gerenciais/motivos-devolucao?${qs}`),
    ])
      .then(([cf, perf, div, ag, urg, dev]) => {
        setCustoFrete(cf);
        setPerformance(perf);
        setDivergencias(div);
        setAging(ag);
        setUrgencias(urg);
        setDevolucoes(dev);
      })
      .catch((err) => setErro(err.message));
  }, [dataInicio, dataFim]);

  if (erro) return <div className="error-box">{erro}</div>;

  const custoFreteTotal = custoFrete?.porRota.reduce((acc, r) => acc + r.valorTotal, 0) ?? null;
  const maxDivergente = Math.max(...(divergencias ?? []).map((d) => d.qtdDivergente), 1);
  const maxDevolucao = Math.max(...(devolucoes?.porMotivo ?? []).map((m) => m.quantidadeTotal), 1);

  return (
    <div>
      <Tabs itens={relatoriosTabs(true)} />
      <div className="dashboard-toolbar">
        <h1>Relatórios gerenciais</h1>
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
        <KpiTile icone={<IconDollar />} tom="accent" valor={custoFreteTotal === null ? "—" : formatarMoeda(custoFreteTotal)} label="Custo de frete no período" />
        <KpiTile icone={<IconTruck />} tom="accent" valor={performance?.length ?? "—"} label="Transportadoras no período" />
        <KpiTile icone={<IconClipboard />} tom={aging && aging.length > 0 ? "warn" : "ok"} valor={aging?.length ?? "—"} label="Tratativas em aberto (hoje)" />
        <KpiTile
          icone={<IconAlertTriangle />}
          tom={urgencias && urgencias.percentualUrgentes > 20 ? "danger" : "accent"}
          valor={urgencias ? `${urgencias.percentualUrgentes.toFixed(1)}%` : "—"}
          label="Transferências urgentes"
        />
      </div>

      <div className="section-grid">
        <div className="card">
          <h2>Custo de frete por rota</h2>
          <table className="tabela-relatorio">
            <thead>
              <tr><th>Rota</th><th className="num">Qtd.</th><th className="num">Custo total</th><th className="num">Custo médio</th></tr>
            </thead>
            <tbody>
              {!custoFrete ? (
                <tr><td colSpan={4}>Carregando...</td></tr>
              ) : custoFrete.porRota.length === 0 ? (
                <TabelaVazia colSpan={4} />
              ) : (
                custoFrete.porRota.map((r) => (
                  <tr key={r.nome}>
                    <td>{r.nome}</td>
                    <td className="num">{r.quantidade}</td>
                    <td className="num">{formatarMoeda(r.valorTotal)}</td>
                    <td className="num">{formatarMoeda(r.valorMedio)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="card">
          <h2>Custo de frete por transportadora</h2>
          <table className="tabela-relatorio">
            <thead>
              <tr><th>Transportadora</th><th className="num">Qtd.</th><th className="num">Custo total</th><th className="num">Custo médio</th></tr>
            </thead>
            <tbody>
              {!custoFrete ? (
                <tr><td colSpan={4}>Carregando...</td></tr>
              ) : custoFrete.porTransportadora.length === 0 ? (
                <TabelaVazia colSpan={4} />
              ) : (
                custoFrete.porTransportadora.map((r) => (
                  <tr key={r.nome}>
                    <td>{r.nome}</td>
                    <td className="num">{r.quantidade}</td>
                    <td className="num">{formatarMoeda(r.valorTotal)}</td>
                    <td className="num">{formatarMoeda(r.valorMedio)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>Performance por transportadora</h2>
        <p style={{ color: "var(--text-muted)", marginTop: -8 }}>
          Apoia decisão de manter, renegociar ou trocar transportadora.
        </p>
        <table className="tabela-relatorio">
          <thead>
            <tr>
              <th>Transportadora</th><th className="num">Total</th><th>On Time</th><th className="num">Atraso médio</th>
              <th className="num">Tratativas geradas</th><th className="num">Devoluções geradas</th>
            </tr>
          </thead>
          <tbody>
            {!performance ? (
              <tr><td colSpan={6}>Carregando...</td></tr>
            ) : performance.length === 0 ? (
              <TabelaVazia colSpan={6} />
            ) : (
              performance.map((p) => (
                <tr key={p.transportadora}>
                  <td>{p.transportadora}</td>
                  <td className="num">{p.totalTransferencias}</td>
                  <td style={p.onTimePercentual === null ? undefined : estiloBarraDados(p.onTimePercentual, tomPercentual(p.onTimePercentual))}>
                    {p.onTimePercentual === null ? "—" : `${p.onTimePercentual.toFixed(0)}%`}
                  </td>
                  <td className="num">{formatarDuracao(p.atrasoMedioHoras)}</td>
                  <td className="num">{p.qtdTratativas}</td>
                  <td className="num">{p.qtdDevolucoes}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Divergências recorrentes</h2>
        <p style={{ color: "var(--text-muted)", marginTop: -8 }}>
          Produto + filial de origem com mais ocorrências de sobra/falta/quebra — indício de problema de processo, não acaso.
        </p>
        <table className="tabela-relatorio">
          <thead>
            <tr><th>Produto (filial de origem)</th><th className="num">Ocorrências</th><th>Qtd. divergente acumulada</th><th className="num">Última ocorrência</th></tr>
          </thead>
          <tbody>
            {!divergencias ? (
              <tr><td colSpan={4}>Carregando...</td></tr>
            ) : divergencias.length === 0 ? (
              <TabelaVazia colSpan={4} />
            ) : (
              divergencias.map((d) => (
                <tr key={d.produtoFilial}>
                  <td>{d.produtoFilial}</td>
                  <td className="num">{d.ocorrencias}</td>
                  <td style={estiloBarraDados((d.qtdDivergente / maxDivergente) * 100, "danger")}>{d.qtdDivergente}</td>
                  <td className="num">{formatarData(d.ultimaOcorrencia)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Tratativas em aberto (aging)</h2>
        <p style={{ color: "var(--text-muted)", marginTop: -8 }}>
          Não depende do filtro de período — mostra tudo que ainda está pendente hoje.
        </p>
        <table className="tabela-relatorio">
          <thead>
            <tr><th>Tipo</th><th>NF</th><th>Pedido</th><th>Origem → Destino</th><th>Status</th><th>Responsável</th><th className="num">Prazo</th><th className="num">Dias em aberto</th></tr>
          </thead>
          <tbody>
            {!aging ? (
              <tr><td colSpan={8}>Carregando...</td></tr>
            ) : aging.length === 0 ? (
              <TabelaVazia colSpan={8} />
            ) : (
              aging.map((t) => (
                <tr key={t.id}>
                  <td><span className={`badge ${t.origemTipo === "Ajuste gerencial" ? "neutral" : "ok"}`}>{t.origemTipo}</span></td>
                  <td>{t.numeroNF}</td>
                  <td>{t.numeroPedido}</td>
                  <td>{t.origem} → {t.destino}</td>
                  <td><span className={`badge ${TOM_STATUS_TRATATIVA[t.status] ?? "neutral"}`}>{LABEL_STATUS_TRATATIVA[t.status] ?? t.status}</span></td>
                  <td>{t.responsavel ?? "Ninguém assumiu ainda"}</td>
                  <td className="num">{t.prazo ? formatarData(t.prazo) : "—"}</td>
                  <td className="num" style={{ color: corDiasEmAberto(t.diasEmAberto), fontWeight: 600 }}>{t.diasEmAberto ?? "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Urgências: frequência e custo</h2>
        <p style={{ color: "var(--text-muted)", marginTop: -8 }}>
          Se o percentual de urgentes for alto, pode valer investir em estoque de segurança para reduzir a necessidade de urgência.
        </p>
        {urgencias && (
          <div style={{ maxWidth: 420, marginBottom: 16 }}>
            <div style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 6 }}>
              {urgencias.percentualUrgentes.toFixed(1)}% das transferências do período foram urgentes
            </div>
            <Meter percentual={urgencias.percentualUrgentes} meta={20} />
          </div>
        )}
        <table className="tabela-relatorio">
          <thead>
            <tr><th>Prioridade</th><th className="num">Qtd. transferências</th><th className="num">Frete médio</th><th className="num">OTIF</th></tr>
          </thead>
          <tbody>
            {!urgencias ? (
              <tr><td colSpan={4}>Carregando...</td></tr>
            ) : (
              <>
                <tr>
                  <td>Urgente</td>
                  <td className="num">{urgencias.urgentes.quantidade}</td>
                  <td className="num">{urgencias.urgentes.valorFreteMedio === null ? "—" : formatarMoeda(urgencias.urgentes.valorFreteMedio)}</td>
                  <td className="num">{urgencias.urgentes.otifPercentual === null ? "—" : `${urgencias.urgentes.otifPercentual.toFixed(0)}%`}</td>
                </tr>
                <tr>
                  <td>Normal</td>
                  <td className="num">{urgencias.normais.quantidade}</td>
                  <td className="num">{urgencias.normais.valorFreteMedio === null ? "—" : formatarMoeda(urgencias.normais.valorFreteMedio)}</td>
                  <td className="num">{urgencias.normais.otifPercentual === null ? "—" : `${urgencias.normais.otifPercentual.toFixed(0)}%`}</td>
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Motivos de devolução</h2>
        <p style={{ color: "var(--text-muted)", marginTop: -8 }}>
          {devolucoes ? `${devolucoes.totalDevolucoes} devolução(ões) criada(s) no período.` : ""}
          {" "}Por volume (quantidade de itens) — o sistema ainda não rastreia valor unitário por item.
        </p>
        <table className="tabela-relatorio">
          <thead>
            <tr><th>Motivo original</th><th className="num">Ocorrências</th><th>Quantidade total</th></tr>
          </thead>
          <tbody>
            {!devolucoes ? (
              <tr><td colSpan={3}>Carregando...</td></tr>
            ) : devolucoes.porMotivo.length === 0 ? (
              <TabelaVazia colSpan={3} />
            ) : (
              devolucoes.porMotivo.map((m) => (
                <tr key={m.motivo}>
                  <td>{LABEL_MOTIVO[m.motivo] ?? m.motivo}</td>
                  <td className="num">{m.ocorrencias}</td>
                  <td style={estiloBarraDados((m.quantidadeTotal / maxDevolucao) * 100, "accent")}>{m.quantidadeTotal}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
