import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { api, Pagina, token } from "../../api";
import { useFiliais } from "../../formato";

export { PERFIS_EXPOSICAO } from "../../sessao";
export const PERFIS_CONFIGURAR = ["admin", "gestor"];
export const PERFIS_CONFERIR = ["conferente", "gestor_filial", "gestor", "admin"];
export const PERFIS_APROVAR = ["gestor_filial", "gestor", "admin"];
export const PERFIS_EXECUTAR = ["responsavel_exposicao", "gestor_filial", "gestor", "admin"];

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

export const STATUS_SOLICITACAO: Record<string, { rotulo: string; cor: string }> = {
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

export function Selo({ mapa, valor }: { mapa: Record<string, { rotulo: string; cor: string }>; valor: string }) {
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
  categoria: string | null;
  codigo_fabrica: string | null;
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
  categoria: string;
  busca: string;
}

export const FILTROS_VAZIOS: Filtros = {
  filial: "",
  situacao: "",
  prioridade: "",
  curva: "",
  fornecedor: "",
  departamento: "",
  categoria: "",
  busca: "",
};

export function consultaFiltros(f: Partial<Filtros>, extra: Record<string, string> = {}) {
  const q = new URLSearchParams(extra);
  const mapa: Record<string, string> = { filial: "filial_id", fornecedor: "fornecedor_id" };
  for (const [k, v] of Object.entries(f)) if (v) q.set(mapa[k] ?? k, v);
  return q.toString();
}

interface Opcoes {
  departamentos: string[];
  categorias: string[];
  curvas: string[];
}

function useOpcoes() {
  const [o, setO] = useState<Opcoes>({ departamentos: [], categorias: [], curvas: [] });
  const [fornecedores, setFornecedores] = useState<{ id: number; razao_social: string }[]>([]);
  useEffect(() => {
    api<Opcoes>("/api/exposicao/opcoes").then(setO).catch(() => {});
    api<Pagina<{ id: number; razao_social: string }>>("/api/cadastros/fornecedores?ativos=true&limite=500")
      .then((r) => setFornecedores(r.itens))
      .catch(() => {});
  }, []);
  return { ...o, fornecedores };
}

type Campo = keyof Filtros;

export function BarraFiltros({
  f,
  setF,
  campos = ["busca", "filial", "situacao", "prioridade", "curva", "departamento", "categoria", "fornecedor"],
}: {
  f: Filtros;
  setF: (f: Filtros) => void;
  campos?: Campo[];
}) {
  const filiais = useFiliais();
  const o = useOpcoes();
  const muda = (c: Campo) => (e: { target: { value: string } }) => setF({ ...f, [c]: e.target.value });
  const tem = (c: Campo) => campos.includes(c);
  return (
    <div className="barra">
      {tem("busca") && (
        <div className="campo-icone busca">
          <Search size={16} />
          <input placeholder="SKU, produto ou código de fábrica" value={f.busca} onChange={muda("busca")} />
        </div>
      )}
      {tem("filial") && filiais.length > 1 && (
        <select className="filtro" value={f.filial} onChange={muda("filial")} aria-label="Filial">
          <option value="">Todas as filiais</option>
          {filiais.map((x) => (
            <option key={x.id} value={x.id}>
              {x.nome}
            </option>
          ))}
        </select>
      )}
      {tem("situacao") && (
        <select className="filtro" value={f.situacao} onChange={muda("situacao")} aria-label="Situação">
          <option value="">Todas as situações</option>
          <option value="exposto_mostruario,exposto_confirmado">Expostos</option>
          <option value="aguardando_exposicao,em_execucao">Não expostos (em solicitação)</option>
          {Object.entries(SITUACOES).map(([v, s]) => (
            <option key={v} value={v}>
              {s.rotulo}
            </option>
          ))}
        </select>
      )}
      {tem("prioridade") && (
        <select className="filtro" value={f.prioridade} onChange={muda("prioridade")} aria-label="Prioridade">
          <option value="">Todas as prioridades</option>
          {Object.entries(PRIORIDADES).map(([v, s]) => (
            <option key={v} value={v}>
              {s.rotulo}
            </option>
          ))}
        </select>
      )}
      {tem("curva") && o.curvas.length > 0 && (
        <select className="filtro" value={f.curva} onChange={muda("curva")} aria-label="Curva ABC">
          <option value="">Curva ABC</option>
          {o.curvas.map((c) => (
            <option key={c} value={c}>
              Curva {c}
            </option>
          ))}
        </select>
      )}
      {tem("departamento") && o.departamentos.length > 0 && (
        <select className="filtro" value={f.departamento} onChange={muda("departamento")} aria-label="Departamento">
          <option value="">Departamentos</option>
          {o.departamentos.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      )}
      {tem("categoria") && o.categorias.length > 0 && (
        <select className="filtro" value={f.categoria} onChange={muda("categoria")} aria-label="Categoria">
          <option value="">Categorias</option>
          {o.categorias.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      )}
      {tem("fornecedor") && o.fornecedores.length > 0 && (
        <select className="filtro" value={f.fornecedor} onChange={muda("fornecedor")} aria-label="Fornecedor">
          <option value="">Fornecedores</option>
          {o.fornecedores.map((x) => (
            <option key={x.id} value={x.id}>
              {x.razao_social}
            </option>
          ))}
        </select>
      )}
      {Object.entries(f).some(([k, v]) => v && campos.includes(k as Campo)) && (
        <button className="link" onClick={() => setF({ ...f, ...Object.fromEntries(campos.map((c) => [c, ""])) })}>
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
    fetch(`/api/exposicao/evidencias/${id}`, { headers: { Authorization: `Bearer ${token.ler()}` } })
      .then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((b) => setUrl((u = URL.createObjectURL(b))))
      .catch(() => {});
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [id]);
  if (!url) return <span className="foto-evidencia vazia">{nome}</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="foto-evidencia" title={nome}>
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
