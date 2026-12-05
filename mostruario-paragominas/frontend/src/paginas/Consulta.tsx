import { AlertTriangle, ArrowRight, CheckCircle2, Clock, PackagePlus, ScanSearch, Store, Trash2, X, XCircle } from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, Pagina } from "../api";
import { Cabecalho, Carregando, SeloStatus } from "../componentes/ui";
import { data, qtd, useFiliais } from "../formato";
import { PERFIS_REQUISITANTE, temPerfil, useSessao } from "../sessao";

interface Achado {
  id: number;
  sku: string;
  descricao: string;
  fornecedor_nome: string | null;
}

interface Ficha {
  produto: { id: number; sku: string; descricao: string; ativo: boolean; fornecedor: string | null; tamanho: string | null; unidade: string };
  exposicao: { filial_id: number; filial: string; filial_codigo: string; quantidade: number; desde: string | null }[];
  estoque: { filial_id: number; filial_codigo: string; quantidade: number; unidade: string | null }[];
  requisicoes: { id: number; protocolo: string; status: string; filial: string; criado_em: string }[];
}

interface NaLista {
  id: number;
  sku: string;
  descricao: string;
}

/** Requisição que ainda vai trazer a amostra (não precisa pedir de novo). */
const EM_ANDAMENTO = ["aguardando_aprovacao_comercial", "aguardando_aprovacao_logistica", "aguardando_expedicao"];
const CHAVE_LISTA = "consulta.lista";
const CHAVE_LOJA = "consulta.loja";

const ler = <T,>(chave: string, padrao: T): T => {
  try {
    const v = localStorage.getItem(chave);
    return v ? (JSON.parse(v) as T) : padrao;
  } catch {
    return padrao;
  }
};
const gravar = (chave: string, v: unknown) => {
  try {
    localStorage.setItem(chave, JSON.stringify(v));
  } catch {
    /* sem armazenamento: a lista vale só enquanto a tela está aberta */
  }
};

/**
 * Consulta rápida para quem anda pela loja: digita o código, avança e vê se o produto já está no
 * mostruário. Se não estiver, põe na lista; no fim, uma requisição só com todos.
 */
export function Consulta() {
  const { usuario } = useSessao();
  const navegar = useNavigate();
  const todasFiliais = useFiliais();
  const pede = temPerfil(usuario, ...PERFIS_REQUISITANTE);
  const permitidas = new Set([...(usuario?.filiais ?? []), ...(usuario?.filial_id ? [usuario.filial_id] : [])]);
  const lojas = permitidas.size && !temPerfil(usuario, "gestor", "admin") ? todasFiliais.filter((f) => permitidas.has(f.id)) : todasFiliais;
  const [loja, setLoja] = useState<number | null>(() => ler<number | null>(CHAVE_LOJA, usuario?.filial_id ?? null));
  const [codigo, setCodigo] = useState("");
  const [opcoes, setOpcoes] = useState<Achado[] | null>(null);
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [lista, setLista] = useState<NaLista[]>(() => ler(CHAVE_LISTA, []));
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!loja && lojas.length) setLoja(lojas[0].id);
  }, [lojas.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => gravar(CHAVE_LISTA, lista), [lista]);
  useEffect(() => gravar(CHAVE_LOJA, loja), [loja]);

  const recomecar = () => {
    setCodigo("");
    setOpcoes(null);
    setFicha(null);
    setAviso("");
    setTimeout(() => campo.current?.focus(), 0);
  };

  const abrir = (id: number) => {
    setOpcoes(null);
    setBuscando(true);
    api<Ficha>(`/api/produtos/${id}/ficha`)
      .then(setFicha)
      .catch((e) => setAviso(e.message))
      .finally(() => setBuscando(false));
  };

  const avancar = async (e: FormEvent) => {
    e.preventDefault();
    const termo = codigo.trim();
    if (!termo) return;
    setFicha(null);
    setOpcoes(null);
    setAviso("");
    setBuscando(true);
    try {
      const q = new URLSearchParams({ busca: termo, ativos: "true", limite: "15" });
      const r = await api<Pagina<Achado>>(`/api/cadastros/produtos?${q}`);
      const exato = r.itens.find((p) => p.sku.toLowerCase() === termo.toLowerCase());
      if (exato || r.itens.length === 1) return abrir((exato ?? r.itens[0]).id);
      setBuscando(false);
      if (!r.itens.length) setAviso(`Nenhum produto ativo com “${termo}”. Confira o código.`);
      else setOpcoes(r.itens);
    } catch (err) {
      setBuscando(false);
      setAviso((err as Error).message);
    }
  };

  const naLista = (id: number) => lista.some((l) => l.id === id);
  const adicionar = (f: Ficha) => {
    if (!naLista(f.produto.id)) setLista([...lista, { id: f.produto.id, sku: f.produto.sku, descricao: f.produto.descricao }]);
    recomecar();
  };
  const criarRequisicao = () => {
    const q = new URLSearchParams({ produtos: lista.map((l) => l.id).join(",") });
    if (loja) q.set("filial", String(loja));
    setLista([]);
    navegar(`/requisicoes/nova?${q}`);
  };

  const nomeLoja = lojas.find((l) => l.id === loja)?.nome ?? "esta loja";

  return (
    <>
      <Cabecalho titulo="Consultar produto" subtitulo="Digite o código e veja se o produto já está no mostruário da loja." />

      <form className="cartao consulta-busca" onSubmit={avancar}>
        {lojas.length > 1 && (
          <label className="loja-consulta">
            Loja
            <select value={loja ?? ""} onChange={(e) => setLoja(Number(e.target.value))}>
              {lojas.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="linha-consulta">
          <div className="campo-icone busca">
            <ScanSearch size={18} />
            <input
              ref={campo}
              autoFocus
              inputMode="search"
              enterKeyHint="go"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              onFocus={(e) => e.target.select()}
              placeholder="Código (SKU) ou descrição"
              aria-label="Código do produto"
            />
          </div>
          <button className="primario" disabled={!codigo.trim() || buscando}>
            Avançar <ArrowRight size={16} />
          </button>
        </div>
      </form>

      {buscando && (
        <div className="cartao">
          <Carregando linhas={3} />
        </div>
      )}
      {aviso && <div className="erro">{aviso}</div>}

      {opcoes && (
        <section className="cartao">
          <h2 className="titulo-cartao">Qual destes?</h2>
          <ul className="achados-busca consulta-opcoes">
            {opcoes.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => abrir(p.id)}>
                  <span>
                    <b>{p.sku}</b> {p.descricao}
                    {p.fornecedor_nome && <small>{p.fornecedor_nome}</small>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {ficha && <Resultado f={ficha} loja={loja} nomeLoja={nomeLoja} pede={pede} naLista={naLista(ficha.produto.id)} aoAdicionar={() => adicionar(ficha)} aoProximo={recomecar} />}

      {pede && lista.length > 0 && (
        <section className="cartao lista-consulta">
          <div className="cabeca-lista">
            <h2 className="titulo-cartao">
              <PackagePlus size={16} /> Para pedir ({lista.length})
            </h2>
            <button className="link" onClick={() => setLista([])}>
              <Trash2 size={14} /> Limpar
            </button>
          </div>
          <ul>
            {lista.map((l) => (
              <li key={l.id}>
                <span>
                  <b>{l.sku}</b> {l.descricao}
                </span>
                <button className="icone" aria-label={`Tirar ${l.sku} da lista`} onClick={() => setLista(lista.filter((x) => x.id !== l.id))}>
                  <X size={16} />
                </button>
              </li>
            ))}
          </ul>
          <button className="primario largo" onClick={criarRequisicao}>
            Criar requisição com {lista.length} produto{lista.length > 1 ? "s" : ""} <ArrowRight size={16} />
          </button>
        </section>
      )}
    </>
  );
}

function Resultado({
  f,
  loja,
  nomeLoja,
  pede,
  naLista,
  aoAdicionar,
  aoProximo,
}: {
  f: Ficha;
  loja: number | null;
  nomeLoja: string;
  pede: boolean;
  naLista: boolean;
  aoAdicionar: () => void;
  aoProximo: () => void;
}) {
  const p = f.produto;
  const aqui = f.exposicao.find((e) => e.filial_id === loja);
  const outras = f.exposicao.filter((e) => e.filial_id !== loja);
  const pedido = f.requisicoes.find((r) => EM_ANDAMENTO.includes(r.status) && (!loja || r.filial === nomeLoja));
  const estoque = f.estoque.map((e) => `${e.filial_codigo}: ${qtd(e.quantidade)}`).join(" · ");

  const situacao = aqui
    ? { classe: "ok", Icone: CheckCircle2, titulo: `Já está no mostruário de ${nomeLoja}`, texto: `${qtd(aqui.quantidade)} ${p.unidade} desde ${data(aqui.desde)}. Não precisa pedir.` }
    : pedido
      ? { classe: "info", Icone: Clock, titulo: "Já foi pedido", texto: `Requisição ${pedido.protocolo} em andamento — a amostra está a caminho.` }
      : { classe: "aviso", Icone: XCircle, titulo: `Não está no mostruário de ${nomeLoja}`, texto: pede ? "Adicione à lista para pedir a amostra." : "" };

  return (
    <section className={`cartao resultado-consulta ${situacao.classe}`}>
      <div className="faixa-situacao">
        <situacao.Icone size={26} />
        <div>
          <strong>{situacao.titulo}</strong>
          {situacao.texto && <span>{situacao.texto}</span>}
        </div>
      </div>
      <div className="produto-consulta">
        <b>{p.descricao}</b>
        <small className="sutil">{[p.sku, p.fornecedor, p.tamanho].filter(Boolean).join(" · ")}</small>
      </div>
      <dl className="fatos-consulta">
        <div>
          <dt>
            <Store size={14} /> Exposto em outras lojas
          </dt>
          <dd>{outras.length ? outras.map((o) => `${o.filial_codigo}: ${qtd(o.quantidade)}`).join(" · ") : "nenhuma"}</dd>
        </div>
        <div>
          <dt>Estoque no grupo</dt>
          <dd>{estoque || "sem estoque na última importação"}</dd>
        </div>
        {pedido && (
          <div>
            <dt>Pedido</dt>
            <dd>
              <Link to={`/requisicoes/${pedido.id}`}>{pedido.protocolo}</Link> <SeloStatus status={pedido.status} />
            </dd>
          </div>
        )}
      </dl>
      {!p.ativo && (
        <p className="texto-aviso">
          <AlertTriangle size={14} /> Produto inativo no cadastro: não pode ser pedido.
        </p>
      )}
      <div className="acoes-consulta">
        <Link to={`/produtos/${p.id}`} className="botao">
          Ver ficha completa
        </Link>
        {pede && !aqui && p.ativo && (
          naLista ? (
            <button onClick={aoProximo}>Já está na lista · próximo</button>
          ) : (
            <button className="primario" onClick={aoAdicionar}>
              <PackagePlus size={16} /> Adicionar à requisição
            </button>
          )
        )}
        {(aqui || !pede || naLista) && (
          <button className={aqui ? "primario" : ""} onClick={aoProximo}>
            Próximo produto <ArrowRight size={16} />
          </button>
        )}
      </div>
    </section>
  );
}
