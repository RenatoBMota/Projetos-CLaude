import { MultiSelecao } from "../../componentes/MultiSelecao";
import { Search, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { api, Pagina, token } from "../../api";
import { useFiliais } from "../../formato";

export { PERFIS_EXPOSICAO } from "../../sessao";
export const PERFIS_CONFIGURAR = ["admin", "gestor"];
export const PERFIS_CONFERIR = [
  "conferente",
  "gestor_filial",
  "gestor",
  "admin",
];
export const PERFIS_APROVAR = ["gestor_filial", "gestor", "admin"];
export const PERFIS_EXECUTAR = [
  "responsavel_exposicao",
  "gestor_filial",
  "gestor",
  "admin",
];

export const SITUACOES: Record<string, { rotulo: string; cor: string }> = {
  pendente_conferencia: { rotulo: "Pendente de conferência", cor: "info" },
  exposto_mostruario: { rotulo: "Exposto · Mostruário", cor: "ok" },
  exposto_confirmado: { rotulo: "Exposto · conferido", cor: "ok" },
  aguardando_exposicao: { rotulo: "Aguardando exposição", cor: "aviso" },
  em_execucao: { rotulo: "Em execução", cor: "aviso" },
  nao_localizado: { rotulo: "Não localizado", cor: "ruim" },
  aguardando_aprovacao: { rotulo: "Aguardando aprovação", cor: "" },
  nao_aplicavel: { rotulo: "Não aplicável", cor: "" },
};

export const STATUS_SOLICITACAO: Record<
  string,
  { rotulo: string; cor: string }
> = {
  aguardando_exposicao: { rotulo: "Aguardando exposição", cor: "aviso" },
  em_execucao: { rotulo: "Em execução", cor: "info" },
  exposto: { rotulo: "Exposto", cor: "ok" },
  cancelado: { rotulo: "Cancelado", cor: "ruim" },
};

export const PRIORIDADES: Record<string, { rotulo: string; cor: string }> = {
  critica: { rotulo: "Crítica", cor: "ruim" },
  alta: { rotulo: "Alta", cor: "aviso" },
  media: { rotulo: "Média", cor: "info" },
  baixa: { rotulo: "Baixa", cor: "" },
};

export const RESULTADOS: Record<string, string> = {
  exposto: "Exposto",
  nao_exposto: "Não exposto",
  nao_localizado: "Não localizado",
  nao_aplicavel: "Não aplicável",
};

export function Selo({
  mapa,
  valor,
}: {
  mapa: Record<string, { rotulo: string; cor: string }>;
  valor: string;
}) {
  const s = mapa[valor] ?? { rotulo: valor, cor: "" };
  return <span className={`selo ${s.cor}`}>{s.rotulo}</span>;
}

export interface Item {
  filial_id: number;
  produto_id: number;
  filial: string;
  filial_codigo: string;
  sku: string;
  descricao: string;
  fornecedor: string | null;
  departamento: string | null;
  curva_abc: string | null;
  prioridade: string;
  pontuacao: number;
  motivo: string;
  quantidade: number;
  unidade: string | null;
  valor_estoque: number | null;
  ultima_entrada: string | null;
  area_exposicao_m2: number | null;
  situacao: string;
  revalidacao: boolean | null;
  solicitacao_id: number | null;
  solicitacao_numero: string | null;
  solicitacao_prazo: string | null;
  conferido_em: string | null;
  ultima_conferencia: string | null;
  qtd_mostruario: number | null;
  area_peca_m2: number | null;
  unidade_produto: string | null;
}

// ---------------------------------------------------------------------------
// Filtros
// ---------------------------------------------------------------------------

export interface Filtros {
  filial: string;
  situacao: string;
  prioridade: string;
  curva: string;
  fornecedor: string;
  departamento: string;
  busca: string;
}

export const FILTROS_VAZIOS: Filtros = {
  filial: "",
  situacao: "",
  prioridade: "",
  curva: "",
  fornecedor: "",
  departamento: "",
  busca: "",
};

/** Os departamentos escolhidos ficam lembrados neste aparelho (a planilha traz a loja toda, não só piso). */
const CHAVE_DEPTOS = "exposicao.departamentos";
const lerDeptos = () => {
  try {
    return localStorage.getItem(CHAVE_DEPTOS) ?? "";
  } catch {
    return "";
  }
};
const gravarDeptos = (v: string) => {
  try {
    localStorage.setItem(CHAVE_DEPTOS, v);
  } catch {
    /* sem armazenamento: vale só nesta tela */
  }
};

/** Filtros iniciais: vazios, com os departamentos que a pessoa escolheu da última vez. */
export const filtrosIniciais = (): Filtros => ({ ...FILTROS_VAZIOS, departamento: lerDeptos() });

export function consultaFiltros(
  f: Partial<Filtros>,
  extra: Record<string, string> = {},
) {
  const q = new URLSearchParams(extra);
  const mapa: Record<string, string> = {
    filial: "filial_id",
    fornecedor: "fornecedor_id",
  };
  for (const [k, v] of Object.entries(f)) if (v) q.set(mapa[k] ?? k, v);
  return q.toString();
}

interface Opcoes {
  departamentos: string[];
  curvas: string[];
}

function useOpcoes() {
  const [o, setO] = useState<Opcoes>({ departamentos: [], curvas: [] });
  const [fornecedores, setFornecedores] = useState<
    { id: number; razao_social: string }[]
  >([]);
  useEffect(() => {
    api<Opcoes>("/api/exposicao/opcoes")
      .then(setO)
      .catch(() => {});
    api<Pagina<{ id: number; razao_social: string }>>(
      "/api/cadastros/fornecedores?ativos=true&limite=500",
    )
      .then((r) => setFornecedores(r.itens))
      .catch(() => {});
  }, []);
  return { ...o, fornecedores };
}

type Campo = keyof Filtros;

export function BarraFiltros({
  f,
  setF,
  campos = [
    "busca",
    "filial",
    "situacao",
    "prioridade",
    "curva",
    "departamento",
    "fornecedor",
  ],
}: {
  f: Filtros;
  setF: (f: Filtros) => void;
  campos?: Campo[];
}) {
  const filiais = useFiliais();
  const o = useOpcoes();
  const muda = (c: Campo) => (e: { target: { value: string } }) =>
    setF({ ...f, [c]: e.target.value });
  const mudaDeptos = (v: string) => {
    gravarDeptos(v);
    setF({ ...f, departamento: v });
  };
  const tem = (c: Campo) => campos.includes(c);
  const [aberto, setAberto] = useState(false);
  const ativos = campos.filter((c) => c !== "busca" && f[c]).length;
  return (
    <div className="barra">
      {tem("busca") && (
        <div className="campo-icone busca">
          <Search size={16} />
          <input
            placeholder="SKU ou produto"
            value={f.busca}
            onChange={muda("busca")}
          />
        </div>
      )}
      {campos.some((c) => c !== "busca") && (
        <button
          type="button"
          className={`so-celular botao-filtros ${ativos ? "com-filtro" : ""}`}
          onClick={() => setAberto(!aberto)}
        >
          <SlidersHorizontal size={16} /> Filtros{ativos ? ` (${ativos})` : ""}
        </button>
      )}
      <div className={`filtros-extra ${aberto ? "aberto" : ""}`}>
        {tem("filial") && filiais.length > 1 && (
          <select
            className="filtro"
            value={f.filial}
            onChange={muda("filial")}
            aria-label="Filial"
          >
            <option value="">Todas as filiais</option>
            {filiais.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nome}
              </option>
            ))}
          </select>
        )}
        {tem("situacao") && (
          <select
            className="filtro"
            value={f.situacao}
            onChange={muda("situacao")}
            aria-label="Situação"
          >
            <option value="">Todas as situações</option>
            <option value="exposto_mostruario,exposto_confirmado">
              Expostos
            </option>
            <option value="aguardando_exposicao,em_execucao">
              Não expostos (em solicitação)
            </option>
            {Object.entries(SITUACOES).map(([v, s]) => (
              <option key={v} value={v}>
                {s.rotulo}
              </option>
            ))}
          </select>
        )}
        {tem("prioridade") && (
          <select
            className="filtro"
            value={f.prioridade}
            onChange={muda("prioridade")}
            aria-label="Prioridade"
          >
            <option value="">Todas as prioridades</option>
            {Object.entries(PRIORIDADES).map(([v, s]) => (
              <option key={v} value={v}>
                {s.rotulo}
              </option>
            ))}
          </select>
        )}
        {tem("curva") && o.curvas.length > 0 && (
          <select
            className="filtro"
            value={f.curva}
            onChange={muda("curva")}
            aria-label="Curva ABC"
          >
            <option value="">Curva ABC</option>
            {o.curvas.map((c) => (
              <option key={c} value={c}>
                Curva {c}
              </option>
            ))}
          </select>
        )}
        {tem("departamento") && o.departamentos.length > 0 && (
          <MultiSelecao
            opcoes={o.departamentos}
            valor={f.departamento}
            aoMudar={mudaDeptos}
            rotulo="Departamentos"
            plural="departamentos"
          />
        )}
        {tem("fornecedor") && o.fornecedores.length > 0 && (
          <select
            className="filtro"
            value={f.fornecedor}
            onChange={muda("fornecedor")}
            aria-label="Fornecedor"
          >
            <option value="">Fornecedores</option>
            {o.fornecedores.map((x) => (
              <option key={x.id} value={x.id}>
                {x.razao_social}
              </option>
            ))}
          </select>
        )}
      </div>
      {Object.entries(f).some(([k, v]) => v && campos.includes(k as Campo)) && (
        <button
          className="link"
          onClick={() => {
            if (campos.includes("departamento")) gravarDeptos("");
            setF({ ...f, ...Object.fromEntries(campos.map((c) => [c, ""])) });
          }}
        >
          Limpar filtros
        </button>
      )}
    </div>
  );
}

/** Atrasa o valor (busca digitada) para não consultar a cada tecla. */
export function useAtrasado<T>(valor: T, ms = 250) {
  const [v, setV] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setV(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return v;
}

// ---------------------------------------------------------------------------
// Fotos (evidências) com autenticação
// ---------------------------------------------------------------------------

export function Foto({ id, nome }: { id: number; nome: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    fetch(`/api/exposicao/evidencias/${id}`, {
      headers: { Authorization: `Bearer ${token.ler()}` },
    })
      .then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((b) => setUrl((u = URL.createObjectURL(b))))
      .catch(() => {});
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [id]);
  if (!url) return <span className="foto-evidencia vazia">{nome}</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="foto-evidencia"
      title={nome}
    >
      <img src={url} alt={nome} />
    </a>
  );
}

export const prazoTexto = (dias: number | null | undefined) => {
  if (dias == null) return "";
  if (dias < 0) return `${-dias} ${dias === -1 ? "dia" : "dias"} de atraso`;
  if (dias === 0) return "vence hoje";
  return `${dias} ${dias === 1 ? "dia" : "dias"} para o prazo`;
};

// ---------------------------------------------------------------------------
// Lançamento no Mostruário ao confirmar que o produto está exposto
// ---------------------------------------------------------------------------

export interface DadosMostruario {
  nome: string;
  quantidade: string;
}

/** Valida e grava no FormData; devolve a mensagem de erro, se houver. */
export function anexarMostruario(
  form: FormData,
  d: DadosMostruario,
  porPeca: boolean,
): string | null {
  if (d.nome.trim().length < 2)
    return "Informe o nome de quem está confirmando (requisitante)";
  const n = Number(d.quantidade.replace(",", "."));
  if (!(n > 0))
    return porPeca
      ? "Informe a quantidade de peças expostas"
      : "Informe a quantidade exposta";
  form.append("requisitante_nome", d.nome.trim());
  form.append(porPeca ? "pecas" : "quantidade", String(n));
  return null;
}

export function CamposMostruario({
  d,
  setD,
  areaPeca,
  unidade,
}: {
  d: DadosMostruario;
  setD: (d: DadosMostruario) => void;
  areaPeca: number | null;
  unidade: string | null;
}) {
  const [nomes, setNomes] = useState<string[]>([]);
  useEffect(() => {
    api<{ nome: string }[]>(
      `/api/solicitacoes/solicitantes?busca=${encodeURIComponent(d.nome)}`,
    )
      .then((r) => setNomes(r.map((x) => x.nome)))
      .catch(() => {});
  }, [d.nome]);
  const n = Number(d.quantidade.replace(",", "."));
  const area = areaPeca ? Number(areaPeca) : null;
  return (
    <fieldset className="lancar-mostruario">
      <legend>Lançar no Mostruário</legend>
      <p className="nota" style={{ margin: 0 }}>
        Entra como requisição já aprovada e expedida, porque a peça já está na
        loja.
      </p>
      <label>
        Quem está confirmando (requisitante) *
        <input
          list="nomes-requisitantes"
          value={d.nome}
          onChange={(e) => setD({ ...d, nome: e.target.value })}
          autoComplete="off"
        />
        <datalist id="nomes-requisitantes">
          {nomes.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </label>
      <label>
        {area
          ? "Quantidade de peças expostas *"
          : `Quantidade exposta${unidade ? ` (${unidade})` : ""} *`}
        <input
          inputMode="decimal"
          value={d.quantidade}
          onChange={(e) => setD({ ...d, quantidade: e.target.value })}
        />
        {area && n > 0 && (
          <small className="sutil">
            = {(n * area).toLocaleString("pt-BR", { maximumFractionDigits: 3 })}{" "}
            m² ({area.toLocaleString("pt-BR", { maximumFractionDigits: 4 })} m²
            por peça)
          </small>
        )}
      </label>
    </fieldset>
  );
}
