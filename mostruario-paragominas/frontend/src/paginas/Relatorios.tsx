import {
  Activity,
  BarChart3,
  Boxes,
  CalendarClock,
  ClipboardList,
  FileSpreadsheet,
  Hourglass,
  PackageX,
  Printer,
  Recycle,
  Store,
  Timer,
  Trash2,
  Truck,
  Wallet,
  Warehouse,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { api, Pagina } from "../api";
import { useVersao } from "../componentes/atualizacao";
import { Grafico, pct, TabelaDados } from "../componentes/TabelaDados";
import { Cabecalho, Carregando, Indicador } from "../componentes/ui";
import { data, moeda, qtd, STATUS, useFiliais } from "../formato";
import {
  PERFIS_EXPOSICAO,
  PERFIS_RELATORIOS,
  temPerfil,
  useSessao,
} from "../sessao";
import {
  filtrosIniciais,
  type Filtros as FiltrosExposicao,
} from "./exposicao/comum";
import { RelatoriosExposicao } from "./exposicao/RelatoriosExposicao";
import {
  GraficoDestino,
  GraficoIdade,
  GraficoMensal,
  GraficoRanking,
  type DestinoFilial,
  type Faixa,
  type Mes,
} from "./Graficos";

// ---------------------------------------------------------------------------
// Filtros compartilhados (período, filial, fornecedor)
// ---------------------------------------------------------------------------

interface Filtros {
  inicio: string;
  fim: string;
  filial: string;
  fornecedor: string;
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const diasAtras = (n: number) => iso(new Date(Date.now() - n * 86400000));

const PERIODOS: { rotulo: string; inicio: () => string }[] = [
  { rotulo: "30 dias", inicio: () => diasAtras(29) },
  { rotulo: "90 dias", inicio: () => diasAtras(89) },
  {
    rotulo: "6 meses",
    inicio: () =>
      iso(new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1)),
  },
  { rotulo: "Este ano", inicio: () => `${new Date().getFullYear()}-01-01` },
];

const consulta = (f: Filtros, extra: Record<string, string> = {}) => {
  const q = new URLSearchParams({ inicio: f.inicio, fim: f.fim, ...extra });
  if (f.filial) q.set("filial_id", f.filial);
  if (f.fornecedor) q.set("fornecedor_id", f.fornecedor);
  return q.toString();
};

const horas = (h: number | null | undefined) => {
  if (h == null) return "—";
  const n = Number(h);
  if (n < 1) return n * 60 < 1 ? "< 1 min" : `${Math.round(n * 60)} min`;
  return n < 48
    ? `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`
    : `${(n / 24).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} dias`;
};

export function Relatorios() {
  const { usuario } = useSessao();
  const mostruario = temPerfil(usuario, ...PERFIS_RELATORIOS);
  const exposicao = temPerfil(usuario, ...PERFIS_EXPOSICAO);
  const [fe, setFe] = useState<FiltrosExposicao>(filtrosIniciais);
  const naArmazenado = useLocation().pathname.startsWith(
    "/relatorios/armazenado",
  );
  return (
    <>
      <Cabecalho
        titulo="Relatórios"
        subtitulo="Indicadores e relatórios gerenciais."
        acoes={
          <button className="sem-impressao" onClick={() => window.print()}>
            <Printer size={16} /> Imprimir / PDF
          </button>
        }
      />
      {mostruario && exposicao && (
        <nav className="segmentos sem-impressao">
          <NavLink
            to="/relatorios"
            className={() => (naArmazenado ? "" : "ativa")}
          >
            <Store size={15} /> Mostruário
          </NavLink>
          <NavLink
            to="/relatorios/armazenado"
            className={() => (naArmazenado ? "ativa" : "")}
          >
            <Warehouse size={15} /> Armazenado não exposto
          </NavLink>
        </nav>
      )}
      <Routes>
        {exposicao && (
          <Route
            path="armazenado"
            element={<RelatoriosExposicao f={fe} setF={setFe} />}
          />
        )}
        <Route
          path="*"
          element={
            mostruario ? (
              <RelatoriosMostruario />
            ) : (
              <Navigate to="/relatorios/armazenado" replace />
            )
          }
        />
      </Routes>
    </>
  );
}

function RelatoriosMostruario() {
  const filiais = useFiliais();
  const [fornecedores, setFornecedores] = useState<
    { id: number; razao_social: string }[]
  >([]);
  const [f, setF] = useState<Filtros>({
    inicio: iso(
      new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1),
    ),
    fim: iso(new Date()),
    filial: "",
    fornecedor: "",
  });

  useEffect(() => {
    api<Pagina<{ id: number; razao_social: string }>>(
      "/api/cadastros/fornecedores?ativos=true&limite=500",
    ).then((r) => setFornecedores(r.itens));
  }, []);

  const abas: [string, string, typeof BarChart3][] = [
    ["painel", "Painel gerencial", BarChart3],
    ["exposicao", "Em exposição", Store],
    ["descarte", "Descarte e perda", Trash2],
    ["reintegrado", "Reintegrado", FileSpreadsheet],
    ["movimentacoes", "Movimentações", Activity],
    ["requisicoes", "Requisições", ClipboardList],
    ["pendentes", "Aprovações", Hourglass],
  ];

  return (
    <>
      <nav className="abas sem-impressao">
        {abas.map(([to, rotulo, Icone]) => (
          <NavLink key={to} to={to}>
            <Icone size={16} /> {rotulo}
          </NavLink>
        ))}
      </nav>
      <div className="filtros sem-impressao">
        <label>
          De
          <input
            type="date"
            value={f.inicio}
            max={f.fim}
            onChange={(e) =>
              e.target.value && setF({ ...f, inicio: e.target.value })
            }
          />
        </label>
        <label>
          Até
          <input
            type="date"
            value={f.fim}
            min={f.inicio}
            onChange={(e) =>
              e.target.value && setF({ ...f, fim: e.target.value })
            }
          />
        </label>
        <div className="atalhos">
          {PERIODOS.map((p) => (
            <button
              key={p.rotulo}
              className="link"
              onClick={() =>
                setF({ ...f, inicio: p.inicio(), fim: iso(new Date()) })
              }
            >
              {p.rotulo}
            </button>
          ))}
        </div>
        {filiais.length > 1 && (
          <label>
            Filial
            <select
              value={f.filial}
              onChange={(e) => setF({ ...f, filial: e.target.value })}
            >
              <option value="">Todas</option>
              {filiais.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Fornecedor
          <select
            value={f.fornecedor}
            onChange={(e) => setF({ ...f, fornecedor: e.target.value })}
          >
            <option value="">Todos</option>
            {fornecedores.map((x) => (
              <option key={x.id} value={x.id}>
                {x.razao_social}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="impressao-periodo sutil">
        Período: {data(f.inicio + "T12:00")} a {data(f.fim + "T12:00")}
      </p>
      <Routes>
        <Route path="painel" element={<Painel f={f} />} />
        <Route path="exposicao" element={<Exposicao f={f} />} />
        <Route
          path="descarte"
          element={
            <>
              <TabelaRelatorio nome="descarte_perda" f={f} />
              <TabelaRelatorio nome="motivos" f={f} barra="valor" />
            </>
          }
        />
        <Route
          path="reintegrado"
          element={
            <TabelaRelatorio
              nome="reintegrado_estoque"
              f={f}
              ajuda="Peças que voltaram em condição de uso e foram reintegradas ao estoque no período, somadas por SKU."
            />
          }
        />
        <Route
          path="movimentacoes"
          element={<TabelaRelatorio nome="movimentacoes" f={f} />}
        />
        <Route
          path="requisicoes"
          element={<TabelaRelatorio nome="requisicoes" f={f} />}
        />
        <Route
          path="pendentes"
          element={<TabelaRelatorio nome="aprovacoes_pendentes" f={f} />}
        />
        <Route path="*" element={<Navigate to="painel" replace />} />
      </Routes>
    </>
  );
}

// ---------------------------------------------------------------------------
// Painel gerencial
// ---------------------------------------------------------------------------

interface Ind {
  solicitacoes: number;
  qtd_solicitada: number;
  valor_solicitado: number;
  qtd_expedida: number;
  valor_expedido: number;
  qtd_estoque: number;
  valor_estoque: number;
  qtd_descarte: number;
  valor_descarte: number;
  qtd_perda: number;
  valor_perda: number;
  em_exposicao: {
    quantidade: number;
    valor: number;
    itens: number;
    idade_media_dias: number | null;
  };
  permanencia_media_dias: number | null;
  taxa_aprovacao_comercial: number | null;
  taxa_aprovacao_logistica: number | null;
  horas_aprovacao_comercial: number | null;
  horas_aprovacao_logistica: number | null;
  horas_ate_expedicao: number | null;
  taxa_reaproveitamento: number | null;
  taxa_descarte: number | null;
  taxa_perda: number | null;
  pendentes_aprovacao: number;
  pendentes_expedicao: number;
}

interface Gerencial {
  mensal: Mes[];
  destino_filial: DestinoFilial[];
  aging: Faixa[];
  exposicao_filial: { filial: string; valor: number; quantidade: number }[];
  top_produtos: {
    sku: string;
    descricao: string;
    valor: number;
    quantidade: number;
  }[];
  top_requisitantes: {
    requisitante: string;
    requisicoes: number;
    valor: number;
  }[];
  status: { status: string; n: number }[];
}

function Painel({ f }: { f: Filtros }) {
  const [d, setD] = useState<Ind | null>(null);
  const [g, setG] = useState<Gerencial | null>(null);
  const [erro, setErro] = useState("");
  const versao = useVersao();
  useEffect(() => {
    setD(null);
    setG(null);
  }, [f]);
  useEffect(() => {
    api<Ind>(`/api/relatorios/indicadores?${consulta(f)}`)
      .then(setD)
      .catch((e) => setErro(e.message));
    api<Gerencial>(`/api/relatorios/gerencial?${consulta(f)}`)
      .then(setG)
      .catch((e) => setErro(e.message));
  }, [f, versao]);
  if (erro) return <div className="erro">{erro}</div>;
  if (!d || !g)
    return (
      <div className="cartao">
        <Carregando linhas={6} />
      </div>
    );

  const semMov = g.mensal.every(
    (m) =>
      !Number(m.expedido) &&
      !Number(m.estoque) &&
      !Number(m.descarte) &&
      !Number(m.perda),
  );
  const statusOrdenado = [...g.status]
    .sort((a, b) => b.n - a.n)
    .map((s) => ({ status: STATUS[s.status]?.rotulo ?? s.status, n: s.n }));

  return (
    <>
      <div className="indicadores">
        <Indicador
          icone={Wallet}
          rotulo="Valor em exposição"
          valor={moeda(d.em_exposicao.valor)}
          detalhe={`${qtd(d.em_exposicao.quantidade)} unid. em ${d.em_exposicao.itens} item(ns)`}
          destaque
        />
        <Indicador
          icone={CalendarClock}
          rotulo="Idade média das amostras"
          valor={
            d.em_exposicao.idade_media_dias == null
              ? "—"
              : Number(d.em_exposicao.idade_media_dias) < 1
                ? "menos de 1 dia"
                : `${qtd(d.em_exposicao.idade_media_dias)} ${Number(d.em_exposicao.idade_media_dias) < 2 ? "dia" : "dias"}`
          }
          detalhe={
            d.permanencia_media_dias == null
              ? "desde a expedição"
              : `permanência das encerradas: ${qtd(d.permanencia_media_dias)} dias`
          }
        />
        <Indicador
          icone={ClipboardList}
          rotulo="Requisições no período"
          valor={d.solicitacoes}
          detalhe={moeda(d.valor_solicitado)}
        />
        <Indicador
          icone={Truck}
          rotulo="Expedido no período"
          valor={moeda(d.valor_expedido)}
          detalhe={`${qtd(d.qtd_expedida)} unidades`}
        />
        <Indicador
          icone={Recycle}
          rotulo="Reaproveitamento"
          valor={pct(d.taxa_reaproveitamento)}
          detalhe={d.taxa_reaproveitamento == null ? "nenhuma devolução no período" : `${qtd(d.qtd_estoque)} unid. voltaram ao estoque`}
        />
        <Indicador
          icone={PackageX}
          rotulo="Descarte + perda"
          valor={d.taxa_descarte == null ? "—" : moeda(Number(d.valor_descarte) + Number(d.valor_perda))}
          detalhe={d.taxa_descarte == null ? "nenhuma devolução no período" : `descarte ${pct(d.taxa_descarte)} · perda ${pct(d.taxa_perda)}`}
        />
        <Indicador
          icone={Timer}
          rotulo="Tempo de aprovação"
          valor={horas(
            d.horas_aprovacao_comercial == null &&
              d.horas_aprovacao_logistica == null
              ? null
              : Number(d.horas_aprovacao_comercial ?? 0) +
                  Number(d.horas_aprovacao_logistica ?? 0),
          )}
          detalhe={
            d.horas_aprovacao_comercial == null && d.horas_aprovacao_logistica == null
              ? "nenhuma aprovação no período"
              : `comercial ${horas(d.horas_aprovacao_comercial)} · logística ${horas(d.horas_aprovacao_logistica)}`
          }
        />
        <Indicador
          icone={Boxes}
          rotulo="Pendências agora"
          valor={d.pendentes_aprovacao + d.pendentes_expedicao}
          detalhe={
            d.pendentes_aprovacao + d.pendentes_expedicao === 0
              ? `nada parado${d.horas_ate_expedicao == null ? "" : ` · expedição em ${horas(d.horas_ate_expedicao)}`}`
              : `${d.pendentes_aprovacao} em aprovação · ${d.pendentes_expedicao} a expedir${d.horas_ate_expedicao == null ? "" : ` · expedição em ${horas(d.horas_ate_expedicao)}`}`
          }
        />
      </div>

      <Grafico
        titulo="Evolução mensal"
        subtitulo="Valor expedido para as lojas e valor que retornou ou foi baixado."
        vazio={semMov}
      >
        <GraficoMensal dados={g.mensal} />
      </Grafico>

      <div className="grade-2" style={{ marginTop: 16 }}>
        <Grafico
          titulo="Destino das devoluções por filial"
          subtitulo="% das unidades devolvidas no período."
          vazio={!g.destino_filial.length}
        >
          <GraficoDestino dados={g.destino_filial} />
        </Grafico>
        <Grafico
          titulo="Idade das amostras em loja"
          subtitulo="Valor em exposição por tempo desde a expedição."
          vazio={g.aging.every((a) => !a.itens)}
        >
          <GraficoIdade dados={g.aging} />
        </Grafico>
      </div>

      <div className="grade-2" style={{ marginTop: 16 }}>
        <Grafico
          titulo="Valor em exposição por filial"
          subtitulo="Posição atual."
          vazio={!g.exposicao_filial.length}
        >
          <GraficoRanking
            dados={g.exposicao_filial}
            rotulo="filial"
            valor="valor"
          />
        </Grafico>
        <Grafico
          titulo="Produtos com mais valor em exposição"
          subtitulo="10 maiores, posição atual."
          vazio={!g.top_produtos.length}
        >
          <GraficoRanking
            dados={g.top_produtos}
            rotulo="descricao"
            valor="valor"
          />
        </Grafico>
      </div>

      <div className="grade-2" style={{ marginTop: 16 }}>
        <Grafico
          titulo="Requisitantes"
          subtitulo="Valor solicitado no período (10 maiores)."
          vazio={!g.top_requisitantes.length}
        >
          <GraficoRanking
            dados={g.top_requisitantes}
            rotulo="requisitante"
            valor="valor"
          />
        </Grafico>
        <Grafico
          titulo="Requisições por situação"
          subtitulo="Enviadas no período."
          vazio={!statusOrdenado.length}
        >
          <GraficoRanking
            dados={statusOrdenado}
            rotulo="status"
            valor="n"
            formato={(v) => String(v)}
            nomeValor="Requisições"
          />
        </Grafico>
      </div>
    </>
  );
}

function Exposicao({ f }: { f: Filtros }) {
  const [agrupar, setAgrupar] = useState("filial");
  return (
    <>
      <nav className="subabas sem-impressao">
        {[
          ["filial", "Por filial"],
          ["fornecedor", "Por fornecedor"],
          ["produto", "Por produto"],
          ["requisitante", "Por requisitante"],
        ].map(([v, r]) => (
          <button
            key={v}
            className={agrupar === v ? "ativa" : ""}
            onClick={() => setAgrupar(v)}
          >
            {r}
          </button>
        ))}
      </nav>
      <TabelaRelatorio
        key={agrupar}
        nome={`exposicao_${agrupar}`}
        f={f}
        barra="valor"
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Tabela com exportação
// ---------------------------------------------------------------------------

function TabelaRelatorio({
  nome,
  f,
  barra,
  ajuda,
}: {
  nome: string;
  f: Filtros;
  barra?: string;
  ajuda?: string;
}) {
  return (
    <TabelaDados
      url={`/api/relatorios/${nome}?${consulta(f)}`}
      arquivo={`${nome}_${f.fim}`}
      barra={barra}
      ajuda={ajuda}
      vazio="Nada no período"
    />
  );
}
