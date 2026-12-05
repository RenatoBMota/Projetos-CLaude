import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ClipboardList,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { api, enviar } from "../api";
import { useVersao } from "../componentes/atualizacao";
import { Modal } from "../componentes/Modal";
import {
  Cabecalho,
  Carregando,
  Indicador,
  useToast,
  Vazio,
} from "../componentes/ui";
import { dataHora, moeda, qtd, useFiliais } from "../formato";
import { temPerfil, useSessao } from "../sessao";

const PERFIS_GERIR = ["admin", "gestor", "deposito", "gestor_filial"];

const STATUS: Record<string, { rotulo: string; cor: string }> = {
  aberto: { rotulo: "Em contagem", cor: "info" },
  fechado: { rotulo: "Fechado", cor: "ok" },
  cancelado: { rotulo: "Cancelado", cor: "" },
};

const SeloStatus = ({ s }: { s: string }) => (
  <span className={`selo ${STATUS[s]?.cor ?? ""}`}>
    {STATUS[s]?.rotulo ?? s}
  </span>
);

export function Inventario() {
  return (
    <Routes>
      <Route index element={<Lista />} />
      <Route path=":id" element={<Detalhe />} />
    </Routes>
  );
}

// ---------------------------------------------------------------------------
// Lista
// ---------------------------------------------------------------------------

interface Resumo {
  produtos: number;
  contados: number;
  nao_contados: number;
  iguais: number;
  sobras: number;
  faltas: number;
  valor_sobra: number;
  valor_falta: number;
  pendencias: number;
}

interface LinhaInventario {
  id: number;
  numero: string;
  filial: string;
  descricao: string | null;
  escopo_texto: string;
  status: string;
  aberto_em: string;
  aberto_por_nome: string;
  encerrado_em: string | null;
  lancamentos: number;
  resumo: Resumo | null;
}

const ABAS = [
  ["aberto", "Em contagem"],
  ["fechado", "Fechados"],
  ["cancelado", "Cancelados"],
  ["", "Todos"],
] as const;

function Lista() {
  const { usuario } = useSessao();
  const gerir = temPerfil(usuario, ...PERFIS_GERIR);
  const [aba, setAba] = useState<string>("aberto");
  const [lista, setLista] = useState<LinhaInventario[] | null>(null);
  const [novo, setNovo] = useState(false);
  const versao = useVersao();
  const navegar = useNavigate();

  useEffect(() => {
    api<LinhaInventario[]>(`/api/inventarios?status=${aba}`).then(setLista);
  }, [aba, versao]);

  return (
    <>
      <Cabecalho
        titulo="Inventário"
        subtitulo="Conte o que está exposto nas lojas. No fechamento, o contado passa a ser o saldo do Mostruário."
        acoes={
          gerir && (
            <button className="primario" onClick={() => setNovo(true)}>
              <Plus size={18} /> Abrir inventário
            </button>
          )
        }
      />
      <nav className="subabas">
        {ABAS.map(([v, r]) => (
          <button
            key={v}
            className={aba === v ? "ativa" : ""}
            onClick={() => setAba(v)}
          >
            {r}
          </button>
        ))}
      </nav>
      {!lista ? (
        <div className="cartao">
          <Carregando />
        </div>
      ) : !lista.length ? (
        <div className="cartao">
          <Vazio
            icone={ClipboardList}
            titulo={
              aba === "aberto"
                ? "Nenhum inventário em contagem"
                : "Nenhum inventário"
            }
            texto={
              gerir
                ? "Abra um inventário por fornecedor, tamanho, departamento ou produtos."
                : undefined
            }
          />
        </div>
      ) : (
        <div className="lista-cartoes">
          {lista.map((i) => (
            <Link key={i.id} to={`/inventario/${i.id}`} className="item-cartao">
              <div className="topo-item">
                <span className="protocolo">{i.numero}</span>
                <SeloStatus s={i.status} />
              </div>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>
                {i.descricao || i.escopo_texto}
              </div>
              <div className="meta">
                <span>{i.filial}</span>
                {i.descricao && <span>{i.escopo_texto}</span>}
                <span>
                  Aberto por {i.aberto_por_nome} em {dataHora(i.aberto_em)}
                </span>
                <span>{i.lancamentos} lançamento(s)</span>
                {i.resumo && (
                  <span>
                    {i.resumo.sobras} sobra(s) · {i.resumo.faltas} falta(s)
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
      {novo && (
        <NovoInventario
          aoFechar={() => setNovo(false)}
          aoCriar={(id) => navegar(`/inventario/${id}`)}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Abrir inventário
// ---------------------------------------------------------------------------

/** Opções do escopo: só o que está exposto hoje na filial, com quantos produtos cada uma tem. */
interface Contagem {
  valor: string;
  produtos: number;
}
interface Opcoes {
  fornecedores: { id: number; razao_social: string; produtos: number }[];
  departamentos: Contagem[];
  tamanhos: Contagem[];
  tipos: Contagem[];
  produtos: (ProdutoBusca & { qtd_em_loja: number })[];
}
const ESCOPO_VAZIO = { fornecedor_ids: [], departamentos: [], tamanhos: [], tipos: [], produto_ids: [] };

interface Escopo {
  fornecedor_ids: number[];
  departamentos: string[];
  tamanhos: string[];
  tipos: string[];
  produto_ids: number[];
}

function Chips<T extends string | number>({
  opcoes,
  valor,
  aoMudar,
  filtro,
}: {
  opcoes: { valor: T; rotulo: string }[];
  valor: T[];
  aoMudar: (v: T[]) => void;
  filtro?: boolean;
}) {
  const [busca, setBusca] = useState("");
  const visiveis = busca
    ? opcoes.filter(
        (o) =>
          o.rotulo.toLowerCase().includes(busca.toLowerCase()) ||
          valor.includes(o.valor),
      )
    : opcoes;
  if (!opcoes.length)
    return (
      <span className="sutil" style={{ fontSize: 13 }}>
        Nada exposto com esta informação
      </span>
    );
  return (
    <div className="chips">
      {filtro && opcoes.length > 12 && (
        <input
          className="filtro-chips"
          placeholder="Filtrar…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      )}
      {visiveis.map((o) => {
        const ativo = valor.includes(o.valor);
        return (
          <button
            type="button"
            key={String(o.valor)}
            className={`chip ${ativo ? "ativo" : ""}`}
            aria-pressed={ativo}
            onClick={() =>
              aoMudar(
                ativo
                  ? valor.filter((v) => v !== o.valor)
                  : [...valor, o.valor],
              )
            }
          >
            {o.rotulo}
          </button>
        );
      })}
    </div>
  );
}

interface ProdutoBusca {
  id: number;
  sku: string;
  descricao: string;
}

function NovoInventario({
  aoFechar,
  aoCriar,
}: {
  aoFechar: () => void;
  aoCriar: (id: number) => void;
}) {
  const filiais = useFiliais();
  const { usuario } = useSessao();
  const toast = useToast();
  const [filial, setFilial] = useState(
    usuario?.filial_id ? String(usuario.filial_id) : "",
  );
  const [descricao, setDescricao] = useState("");
  const [op, setOp] = useState<Opcoes | null>(null);
  const [e, setE] = useState<Escopo>(ESCOPO_VAZIO);
  const [busca, setBusca] = useState("");
  const [previa, setPrevia] = useState<{
    produtos: number;
    no_mostruario: number;
    qtd_em_loja: number;
    escopo_texto: string;
  } | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  // As opções dependem da filial: só o que está exposto lá
  useEffect(() => {
    setOp(null);
    setE(ESCOPO_VAZIO);
    if (!filial) return;
    api<Opcoes>(`/api/inventarios/opcoes?filial_id=${filial}`).then(setOp);
  }, [filial]);
  useEffect(() => {
    if (!filial && filiais.length === 1) setFilial(String(filiais[0].id));
  }, [filiais, filial]);
  useEffect(() => {
    if (!filial) return setPrevia(null);
    const t = setTimeout(() => {
      enviar<typeof previa>("/api/inventarios/previa", "POST", {
        filial_id: Number(filial),
        escopo: e,
      })
        .then(setPrevia)
        .catch(() => setPrevia(null));
    }, 250);
    return () => clearTimeout(t);
  }, [filial, e]);
  const termo = busca.trim().toLowerCase();
  const achados =
    termo.length < 2 || !op
      ? []
      : op.produtos
          .filter((p) => `${p.sku} ${p.descricao}`.toLowerCase().includes(termo) && !e.produto_ids.includes(p.id))
          .slice(0, 12);
  const escolhidos = (op?.produtos ?? []).filter((p) => e.produto_ids.includes(p.id));
  const comContagem = (l: Contagem[]) => l.map((x) => ({ valor: x.valor, rotulo: `${x.valor} · ${x.produtos}` }));

  const salvar = async (ev: FormEvent) => {
    ev.preventDefault();
    setErro("");
    setEnviando(true);
    try {
      const r = await enviar<{ id: number; numero: string }>(
        "/api/inventarios",
        "POST",
        {
          filial_id: Number(filial),
          descricao,
          escopo: e,
        },
      );
      toast({ tipo: "ok", texto: `Inventário ${r.numero} aberto.` });
      aoCriar(r.id);
    } catch (err) {
      setErro((err as Error).message);
      setEnviando(false);
    }
  };

  return (
    <Modal titulo="Abrir inventário" aoFechar={aoFechar} largo>
      <form className="formulario" onSubmit={salvar}>
        <div className="linha">
          <label>
            Filial *
            <select
              value={filial}
              onChange={(x) => setFilial(x.target.value)}
              required
            >
              <option value="">Selecione</option>
              {filiais.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
          </label>
          <label>
            Descrição
            <input
              value={descricao}
              onChange={(x) => setDescricao(x.target.value)}
              placeholder="Ex.: Porcelanatos Eliane — painel da entrada"
            />
          </label>
        </div>
        <p className="nota" style={{ margin: 0 }}>
          As opções abaixo mostram só o que está <b>exposto hoje</b> nesta filial (o número é a quantidade de
          produtos). Sem nada marcado, conta-se todo o mostruário da filial.
        </p>
        {!filial ? (
          <p className="sutil">Escolha a filial para ver o que está exposto.</p>
        ) : !op ? (
          <Carregando linhas={3} />
        ) : !op.produtos.length ? (
          <Vazio
            icone={ClipboardList}
            titulo="Nada consta no Mostruário desta filial"
            texto="Se há peças expostas na loja, abra o inventário e lance o que encontrar: elas entram no Mostruário no fechamento."
          />
        ) : (
          <>
            <fieldset className="grupo-editor">
              <legend>Fornecedor</legend>
              <Chips
                filtro
                opcoes={op.fornecedores.map((f) => ({
                  valor: f.id,
                  rotulo: `${f.razao_social} · ${f.produtos}`,
                }))}
                valor={e.fornecedor_ids}
                aoMudar={(v) => setE({ ...e, fornecedor_ids: v })}
              />
            </fieldset>
            <fieldset className="grupo-editor">
              <legend>Tamanho da peça (cm)</legend>
              <Chips
                filtro
                opcoes={comContagem(op.tamanhos)}
                valor={e.tamanhos}
                aoMudar={(v) => setE({ ...e, tamanhos: v })}
              />
            </fieldset>
            <div className="linha">
              <fieldset className="grupo-editor">
                <legend>Tipo da peça</legend>
                <Chips
                  opcoes={comContagem(op.tipos)}
                  valor={e.tipos}
                  aoMudar={(v) => setE({ ...e, tipos: v })}
                />
              </fieldset>
              <fieldset className="grupo-editor">
                <legend>Departamento</legend>
                <Chips
                  opcoes={comContagem(op.departamentos)}
                  valor={e.departamentos}
                  aoMudar={(v) => setE({ ...e, departamentos: v })}
                />
              </fieldset>
            </div>
            <fieldset className="grupo-editor">
              <legend>Produtos específicos</legend>
              <div
                className="campo-icone busca"
                style={{ width: "100%", maxWidth: "none" }}
              >
                <Search size={16} />
                <input
                  placeholder="Buscar entre os produtos expostos"
                  value={busca}
                  onChange={(x) => setBusca(x.target.value)}
                />
              </div>
              {achados.length > 0 && (
                <div className="chips">
                  {achados.map((p) => (
                    <button
                      type="button"
                      key={p.id}
                      className="chip"
                      onClick={() => {
                        setE({ ...e, produto_ids: [...e.produto_ids, p.id] });
                        setBusca("");
                      }}
                    >
                      <Plus size={12} /> {p.sku} · {p.descricao} ({qtd(p.qtd_em_loja)})
                    </button>
                  ))}
                </div>
              )}
              {termo.length >= 2 && !achados.length && (
                <p className="nota">Nenhum produto exposto com “{busca}”.</p>
              )}
              {escolhidos.length > 0 && (
                <div className="chips">
                  {escolhidos.map((p) => (
                    <button
                      type="button"
                      key={p.id}
                      className="chip ativo"
                      onClick={() => {
                        setE({
                          ...e,
                          produto_ids: e.produto_ids.filter((x) => x !== p.id),
                        });
                      }}
                    >
                      {p.sku} · {p.descricao} <X size={12} />
                    </button>
                  ))}
                </div>
              )}
            </fieldset>
          </>
        )}
        {previa && (
          <div className="aviso-escopo">
            <b>{previa.escopo_texto}</b>
            <span>
              {previa.no_mostruario
                ? `${previa.no_mostruario} produto(s) expostos para contar (${qtd(previa.qtd_em_loja)} no sistema).`
                : "Nenhum produto exposto no sistema."}{" "}
              Produtos achados na loja que não constam também podem ser lançados.
            </span>
          </div>
        )}
        {erro && <div className="erro">{erro}</div>}
        <footer>
          <button type="button" onClick={aoFechar}>
            Voltar
          </button>
          <button
            className="primario"
            disabled={enviando || !filial || previa?.produtos === 0}
          >
            <ClipboardList size={16} />{" "}
            {enviando ? "Abrindo…" : "Abrir inventário"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Detalhe: contagem e fechamento
// ---------------------------------------------------------------------------

interface Linha {
  id: number;
  produto_id: number;
  quantidade: number;
  pecas: number | null;
  local: string | null;
  usuario: string;
  criado_em: string;
}

interface ItemComparativo {
  produto_id: number;
  sku: string;
  descricao: string;
  unidade: string | null;
  tamanho?: string | null;
  area_peca_m2?: number | null;
  qtd_sistema: number;
  qtd_contada: number;
  diferenca: number;
  valor_diferenca: number;
  contado?: boolean;
  linhas?: Linha[];
  pendencia?: string | null;
  locais?: string | null;
}

interface DetalheInv {
  id: number;
  numero: string;
  filial: string;
  filial_id: number;
  descricao: string | null;
  escopo_texto: string;
  status: string;
  aberto_por_nome: string;
  aberto_em: string;
  encerrado_por_nome: string | null;
  encerrado_em: string | null;
  observacao: string | null;
  requisicao_id: number | null;
  requisicao_protocolo: string | null;
  itens: ItemComparativo[];
  linhas?: Linha[];
  resumo_atual: Resumo | null;
  pode_gerir: boolean;
}

const FILTROS = [
  ["todos", "Todos"],
  ["divergentes", "Com diferença"],
  ["nao_contados", "Não contados"],
  ["pendencias", "Local pendente"],
] as const;

const quantidadeTexto = (
  q: number,
  pecas: number | null | undefined,
  unidade: string | null | undefined,
) =>
  pecas != null
    ? `${qtd(pecas)} pç (${qtd(q)} ${unidade ?? ""})`
    : `${qtd(q)} ${unidade ?? ""}`;

function Detalhe() {
  const { id } = useParams();
  const [d, setD] = useState<DetalheInv | null>(null);
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState<string>("todos");
  const [editando, setEditando] = useState<{
    linha: Linha;
    item: ItemComparativo;
  } | null>(null);
  const [fechar, setFechar] = useState(false);
  const [cancelar, setCancelar] = useState(false);
  const versao = useVersao();
  const carregar = useCallback(() => {
    api<DetalheInv>(`/api/inventarios/${id}`)
      .then(setD)
      .catch((e) => setErro(e.message));
  }, [id]);
  useEffect(carregar, [carregar, versao]);

  if (erro) return <div className="erro">{erro}</div>;
  if (!d)
    return (
      <div className="cartao">
        <Carregando linhas={6} />
      </div>
    );
  const aberto = d.status === "aberto";
  const r = d.resumo_atual;
  const itens = d.itens.filter((i) =>
    filtro === "divergentes"
      ? Number(i.diferenca) !== 0
      : filtro === "nao_contados"
        ? aberto && !i.contado
        : filtro === "pendencias"
          ? !!i.pendencia
          : true,
  );

  return (
    <>
      <Cabecalho
        voltar={{ para: "/inventario", rotulo: "Inventários" }}
        titulo={
          <>
            {d.numero} <SeloStatus s={d.status} />
          </>
        }
        subtitulo={`${d.filial} · ${d.descricao ? `${d.descricao} · ` : ""}${d.escopo_texto}`}
        acoes={
          aberto &&
          d.pode_gerir && (
            <>
              <button className="perigo" onClick={() => setCancelar(true)}>
                <Ban size={16} /> Cancelar
              </button>
              <button className="primario" onClick={() => setFechar(true)}>
                <Lock size={16} /> Fechar inventário
              </button>
            </>
          )
        }
      />

      {aberto && <Lancar inv={d} aoLancar={carregar} />}

      {r && (
        <div
          className="indicadores"
          style={aberto ? { marginTop: 16 } : undefined}
        >
          <Indicador
            icone={ClipboardList}
            rotulo="Produtos"
            valor={r.produtos}
            detalhe={`${r.contados} contado(s) · ${r.nao_contados} não contado(s)`}
          />
          <Indicador
            icone={CheckCircle2}
            rotulo="Sem diferença"
            valor={r.iguais}
          />
          <Indicador
            icone={TrendingUp}
            rotulo="Sobras"
            valor={r.sobras}
            detalhe={`${moeda(r.valor_sobra)} entram no Mostruário`}
          />
          <Indicador
            icone={TrendingDown}
            rotulo="Faltas"
            valor={r.faltas}
            detalhe={`${moeda(r.valor_falta)} baixados`}
          />
          {aberto && r.pendencias > 0 && (
            <Indicador
              icone={AlertTriangle}
              rotulo="Local pendente"
              valor={r.pendencias}
              detalhe="produtos lançados mais de uma vez"
              destaque
            />
          )}
        </div>
      )}

      {!aberto && (
        <section className="cartao" style={{ marginBottom: 16 }}>
          <div className="dados">
            <div>
              <span>Aberto</span>
              {d.aberto_por_nome} · {dataHora(d.aberto_em)}
            </div>
            <div>
              <span>{d.status === "fechado" ? "Fechado" : "Cancelado"}</span>
              {d.encerrado_por_nome} · {dataHora(d.encerrado_em)}
            </div>
            {d.requisicao_protocolo && (
              <div>
                <span>Sobras lançadas na requisição</span>
                <Link to={`/requisicoes/${d.requisicao_id}`}>
                  {d.requisicao_protocolo}
                </Link>
              </div>
            )}
            {d.observacao && (
              <div className="largo">
                <span>
                  {d.status === "fechado" ? "Observação" : "Justificativa"}
                </span>
                {d.observacao}
              </div>
            )}
          </div>
        </section>
      )}

      <section
        className="cartao"
        style={{ padding: "0 18px 14px", marginTop: 16 }}
      >
        <div className="cartao-cabecalho" style={{ paddingTop: 14 }}>
          <div>
            <h2>{aberto ? "Sistema x contado" : "Resultado"}</h2>
            <p>
              {aberto
                ? "O sistema é o saldo atual do Mostruário. Produtos sem contagem serão zerados no fechamento."
                : "Saldo do Mostruário antes do fechamento e o que foi contado."}
            </p>
          </div>
        </div>
        <nav className="subabas">
          {FILTROS.filter(
            ([v]) => aberto || v === "todos" || v === "divergentes",
          ).map(([v, rot]) => (
            <button
              key={v}
              className={filtro === v ? "ativa" : ""}
              onClick={() => setFiltro(v)}
            >
              {rot}
            </button>
          ))}
        </nav>
        {!itens.length ? (
          <Vazio icone={CheckCircle2} titulo="Nada aqui" />
        ) : (
          <>
            <div className="lista-cartoes so-celular">
              {itens.map((i) => {
                const dif = Number(i.diferenca);
                return (
                  <div
                    key={i.produto_id}
                    className={`item-cartao ${i.pendencia ? "pendente" : ""}`}
                  >
                    <div style={{ fontWeight: 600 }}>
                      {i.sku} · {i.descricao}
                    </div>
                    {i.pendencia && (
                      <small
                        className="texto-aviso"
                        style={{ display: "block" }}
                      >
                        <AlertTriangle size={12} /> {i.pendencia}
                      </small>
                    )}
                    <div className="meta" style={{ margin: "6px 0" }}>
                      <span>Sistema {qtd(i.qtd_sistema)}</span>
                      <span>
                        {aberto && !i.contado
                          ? "não contado"
                          : `Contado ${qtd(i.qtd_contada)}`}
                      </span>
                      <b
                        className={
                          dif > 0 ? "texto-ok" : dif < 0 ? "texto-ruim" : ""
                        }
                      >
                        {dif > 0 ? "+" : ""}
                        {qtd(dif)} {i.unidade ?? ""}
                      </b>
                    </div>
                    {aberto ? (
                      <Lancamentos
                        item={i}
                        aoEditar={(l) => setEditando({ linha: l, item: i })}
                      />
                    ) : (
                      i.locais && (
                        <small className="sutil">Locais: {i.locais}</small>
                      )
                    )}
                  </div>
                );
              })}
            </div>
            <div className="tabela-rolagem so-desktop">
              <table>
                <thead>
                  <tr>
                    <th>Produto</th>
                    <th className="num">Sistema</th>
                    <th className="num">Contado</th>
                    <th className="num">Diferença</th>
                    <th>{aberto ? "Lançamentos (local)" : "Locais"}</th>
                  </tr>
                </thead>
                <tbody>
                  {itens.map((i) => {
                    const dif = Number(i.diferenca);
                    return (
                      <tr
                        key={i.produto_id}
                        className={i.pendencia ? "linha-pendente" : ""}
                      >
                        <td className="texto-longo" title={i.descricao}>
                          <b>{i.sku}</b> · {i.descricao}
                          {i.pendencia && (
                            <small
                              className="texto-aviso"
                              style={{ display: "block" }}
                            >
                              <AlertTriangle size={12} /> {i.pendencia}
                            </small>
                          )}
                        </td>
                        <td className="num">{qtd(i.qtd_sistema)}</td>
                        <td className="num">
                          {aberto && !i.contado ? (
                            <span className="sutil">não contado</span>
                          ) : (
                            qtd(i.qtd_contada)
                          )}
                        </td>
                        <td
                          className={`num ${dif > 0 ? "texto-ok" : dif < 0 ? "texto-ruim" : ""}`}
                        >
                          {dif > 0 ? "+" : ""}
                          {qtd(dif)}
                          {dif !== 0 && (
                            <small style={{ display: "block" }}>
                              {moeda(i.valor_diferenca)}
                            </small>
                          )}
                        </td>
                        <td>
                          {aberto ? (
                            <Lancamentos
                              item={i}
                              aoEditar={(l) =>
                                setEditando({ linha: l, item: i })
                              }
                            />
                          ) : (
                            (i.locais ?? "—")
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {editando && (
        <EditarLancamento
          inv={d}
          linha={editando.linha}
          item={editando.item}
          aoFechar={() => setEditando(null)}
          aoSalvar={() => {
            setEditando(null);
            carregar();
          }}
        />
      )}
      {fechar && (
        <Fechar
          inv={d}
          aoFechar={() => setFechar(false)}
          aoConcluir={carregar}
        />
      )}
      {cancelar && (
        <Cancelar
          inv={d}
          aoFechar={() => setCancelar(false)}
          aoConcluir={carregar}
        />
      )}
    </>
  );
}

function Lancamentos({
  item,
  aoEditar,
}: {
  item: ItemComparativo;
  aoEditar: (l: Linha) => void;
}) {
  return (
    <ul className="lancamentos">
      {(item.linhas ?? []).map((l) => (
        <li key={l.id}>
          <span>
            {quantidadeTexto(l.quantidade, l.pecas, item.unidade)}
            {" · "}
            {l.local ? (
              <>
                <MapPin size={12} /> {l.local}
              </>
            ) : (
              <span className="sutil">sem local</span>
            )}
          </span>
          <button
            className="icone"
            aria-label="Editar"
            title={`${l.usuario} · ${dataHora(l.criado_em)}`}
            onClick={() => aoEditar(l)}
          >
            <Pencil size={14} />
          </button>
        </li>
      ))}
    </ul>
  );
}

interface ProdutoEscopo {
  id: number;
  sku: string;
  descricao: string;
  unidade: string | null;
  area_peca_m2: number | null;
  tamanho: string | null;
  tipo_peca: string | null;
  fornecedor: string | null;
  qtd_sistema: number;
}

function Lancar({ inv, aoLancar }: { inv: DetalheInv; aoLancar: () => void }) {
  const toast = useToast();
  const [busca, setBusca] = useState("");
  const [achados, setAchados] = useState<ProdutoEscopo[]>([]);
  const [produto, setProduto] = useState<ProdutoEscopo | null>(null);
  const [quantidade, setQuantidade] = useState("");
  const [local, setLocal] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const campoBusca = useRef<HTMLInputElement>(null);
  const campoQtd = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (produto || !busca.trim()) return setAchados([]);
    const t = setTimeout(() => {
      api<ProdutoEscopo[]>(
        `/api/inventarios/${inv.id}/produtos?busca=${encodeURIComponent(busca)}`,
      ).then(setAchados);
    }, 200);
    return () => clearTimeout(t);
  }, [busca, produto, inv.id]);

  const escolher = (p: ProdutoEscopo) => {
    setProduto(p);
    setAchados([]);
    setTimeout(() => campoQtd.current?.focus(), 50);
  };
  const ja = produto
    ? inv.itens.find((i) => i.produto_id === produto.id)
    : undefined;
  const porPeca = !!produto?.area_peca_m2;
  const n = Number(quantidade.replace(",", "."));

  const lancar = async (e: FormEvent) => {
    e.preventDefault();
    if (!produto) return;
    setErro("");
    if (!(n >= 0) || quantidade.trim() === "")
      return setErro("Informe a quantidade encontrada");
    if (ja?.contado && !local.trim())
      return setErro(
        "Este produto já foi lançado: informe o local de exposição deste lançamento",
      );
    setEnviando(true);
    try {
      await enviar(`/api/inventarios/${inv.id}/contagens`, "POST", {
        produto_id: produto.id,
        [porPeca ? "pecas" : "quantidade"]: n,
        local,
      });
      toast({
        tipo: "ok",
        texto: `${produto.sku}: ${qtd(n)} ${porPeca ? "pç" : (produto.unidade ?? "")} lançado(s).`,
      });
      setProduto(null);
      setBusca("");
      setQuantidade("");
      setLocal("");
      aoLancar();
      setTimeout(() => campoBusca.current?.focus(), 50);
    } catch (err) {
      setErro((err as Error).message);
    }
    setEnviando(false);
  };

  return (
    <section className="cartao lancar-inventario">
      <h2 style={{ margin: "0 0 10px", fontSize: 16 }}>Lançar contagem</h2>
      {!produto ? (
        <div className="busca-produto">
          <div className="campo-icone busca" style={{ maxWidth: "none" }}>
            <Search size={16} />
            <input
              ref={campoBusca}
              autoFocus
              placeholder="SKU ou descrição do produto encontrado"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
          {achados.length > 0 && (
            <ul className="resultados-busca">
              {achados.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => escolher(p)}>
                    <b>{p.sku}</b> · {p.descricao}
                    <small>
                      {[
                        p.tamanho,
                        p.tipo_peca && `tipo ${p.tipo_peca}`,
                        p.fornecedor,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      {" · "}sistema {qtd(p.qtd_sistema)} {p.unidade ?? ""}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {busca.trim() && !achados.length && (
            <p className="nota">Nenhum produto do escopo encontrado.</p>
          )}
        </div>
      ) : (
        <form className="formulario" onSubmit={lancar}>
          <div className="produto-escolhido">
            <div>
              <b>{produto.sku}</b> · {produto.descricao}
              <small className="sutil" style={{ display: "block" }}>
                Sistema: {qtd(produto.qtd_sistema)} {produto.unidade ?? ""}
                {ja?.contado &&
                  ` · já lançado: ${qtd(ja.qtd_contada)} em ${ja.linhas?.length} local(is)`}
              </small>
            </div>
            <button
              type="button"
              className="icone"
              aria-label="Trocar produto"
              onClick={() => setProduto(null)}
            >
              <X size={16} />
            </button>
          </div>
          <div className="linha">
            <label>
              {porPeca
                ? "Peças encontradas *"
                : `Quantidade encontrada (${produto.unidade ?? "un"}) *`}
              <input
                ref={campoQtd}
                inputMode="decimal"
                value={quantidade}
                onChange={(e) => setQuantidade(e.target.value)}
              />
              {porPeca && n > 0 && (
                <small className="sutil">
                  = {qtd(n * Number(produto.area_peca_m2))} m²
                </small>
              )}
            </label>
            <label>
              Local de exposição{ja?.contado ? " *" : ""}
              <input
                value={local}
                onChange={(e) => setLocal(e.target.value)}
                placeholder="Ex.: painel da entrada, ilha 2"
              />
            </label>
          </div>
          {erro && <div className="erro">{erro}</div>}
          <footer>
            <button className="primario" disabled={enviando}>
              <Plus size={16} /> {enviando ? "Lançando…" : "Lançar"}
            </button>
          </footer>
        </form>
      )}
    </section>
  );
}

function EditarLancamento({
  inv,
  linha,
  item,
  aoFechar,
  aoSalvar,
}: {
  inv: DetalheInv;
  linha: Linha;
  item: ItemComparativo;
  aoFechar: () => void;
  aoSalvar: () => void;
}) {
  const porPeca = linha.pecas != null && !!item.area_peca_m2;
  const [quantidade, setQuantidade] = useState(
    String(porPeca ? Number(linha.pecas) : Number(linha.quantidade)).replace(
      ".",
      ",",
    ),
  );
  const [local, setLocal] = useState(linha.local ?? "");
  const [erro, setErro] = useState("");
  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await enviar(`/api/inventarios/${inv.id}/contagens/${linha.id}`, "PUT", {
        produto_id: linha.produto_id,
        [porPeca ? "pecas" : "quantidade"]: Number(
          quantidade.replace(",", "."),
        ),
        local,
      });
      aoSalvar();
    } catch (err) {
      setErro((err as Error).message);
    }
  };
  const excluir = async () => {
    try {
      await api(`/api/inventarios/${inv.id}/contagens/${linha.id}`, {
        method: "DELETE",
      });
      aoSalvar();
    } catch (err) {
      setErro((err as Error).message);
    }
  };
  return (
    <Modal titulo={`${item.sku} · lançamento`} aoFechar={aoFechar}>
      <form className="formulario" onSubmit={salvar}>
        <p className="nota" style={{ margin: 0 }}>
          Lançado por {linha.usuario} em {dataHora(linha.criado_em)}
        </p>
        <label>
          {porPeca ? "Peças" : `Quantidade (${item.unidade ?? "un"})`}
          <input
            inputMode="decimal"
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
          />
        </label>
        <label>
          Local de exposição
          <input value={local} onChange={(e) => setLocal(e.target.value)} />
        </label>
        {erro && <div className="erro">{erro}</div>}
        <footer>
          <button
            type="button"
            className="perigo"
            onClick={excluir}
            style={{ marginRight: "auto" }}
          >
            <Trash2 size={16} /> Excluir
          </button>
          <button type="button" onClick={aoFechar}>
            Voltar
          </button>
          <button className="primario">
            <Save size={16} /> Salvar
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function Fechar({
  inv,
  aoFechar,
  aoConcluir,
}: {
  inv: DetalheInv;
  aoFechar: () => void;
  aoConcluir: () => void;
}) {
  const toast = useToast();
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const r = inv.resumo_atual!;
  const pendentes = inv.itens.filter((i) => i.pendencia);
  const naoContados = inv.itens.filter(
    (i) => !i.contado && Number(i.qtd_sistema) > 0,
  );

  const confirmar = async () => {
    setErro("");
    setEnviando(true);
    try {
      const res = await enviar<{ requisicao: { protocolo: string } | null }>(
        `/api/inventarios/${inv.id}/fechar`,
        "POST",
        { observacao },
      );
      toast({
        tipo: "ok",
        texto: `Inventário ${inv.numero} fechado. Mostruário atualizado${res.requisicao ? ` (sobras na requisição ${res.requisicao.protocolo})` : ""}.`,
      });
      aoFechar();
      aoConcluir();
    } catch (err) {
      setErro((err as Error).message);
      setEnviando(false);
    }
  };

  return (
    <Modal titulo={`Fechar ${inv.numero}`} aoFechar={aoFechar}>
      <div className="formulario">
        {pendentes.length > 0 ? (
          <div className="erro">
            <b>Informe o local de cada lançamento repetido antes de fechar:</b>
            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {pendentes.map((i) => (
                <li key={i.produto_id}>
                  {i.sku} · {i.descricao}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <>
            <p style={{ margin: 0 }}>
              O contado passa a ser o saldo do Mostruário nesta filial, com a
              justificativa “Inventário {inv.numero}”:
            </p>
            <ul className="lista-simples">
              <li>
                <TrendingUp size={14} /> <b>{r.sobras}</b> produto(s) com sobra
                ({moeda(r.valor_sobra)}) entram numa requisição já aprovada e
                expedida.
              </li>
              <li>
                <TrendingDown size={14} /> <b>{r.faltas}</b> produto(s) com
                falta ({moeda(r.valor_falta)}) são baixados com o motivo “Ajuste
                de inventário”.
              </li>
              <li>
                <CheckCircle2 size={14} /> <b>{r.iguais}</b> produto(s) sem
                diferença.
              </li>
            </ul>
            {naoContados.length > 0 && (
              <div className="aviso-escopo">
                <b>
                  <AlertTriangle size={14} /> {naoContados.length} produto(s)
                  com saldo no sistema não foram contados e serão zerados:
                </b>
                <span>
                  {naoContados
                    .slice(0, 8)
                    .map((i) => i.sku)
                    .join(", ") + (naoContados.length > 8 ? "…" : "")}
                </span>
              </div>
            )}
            <label>
              Observação
              <textarea
                rows={2}
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
              />
            </label>
          </>
        )}
        {erro && <div className="erro">{erro}</div>}
        <footer>
          <button type="button" onClick={aoFechar}>
            Voltar
          </button>
          {!pendentes.length && (
            <button
              className="primario"
              disabled={enviando}
              onClick={confirmar}
            >
              <Lock size={16} />{" "}
              {enviando ? "Fechando…" : "Fechar e atualizar o Mostruário"}
            </button>
          )}
        </footer>
      </div>
    </Modal>
  );
}

function Cancelar({
  inv,
  aoFechar,
  aoConcluir,
}: {
  inv: DetalheInv;
  aoFechar: () => void;
  aoConcluir: () => void;
}) {
  const [justificativa, setJustificativa] = useState("");
  const [erro, setErro] = useState("");
  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await enviar(`/api/inventarios/${inv.id}/cancelar`, "POST", {
        justificativa,
      });
      aoFechar();
      aoConcluir();
    } catch (err) {
      setErro((err as Error).message);
    }
  };
  return (
    <Modal titulo={`Cancelar ${inv.numero}`} aoFechar={aoFechar}>
      <form className="formulario" onSubmit={salvar}>
        <p className="nota" style={{ margin: 0 }}>
          As contagens ficam registradas, mas o Mostruário não muda.
        </p>
        <label>
          Justificativa *
          <textarea
            rows={2}
            value={justificativa}
            onChange={(e) => setJustificativa(e.target.value)}
            required
            minLength={3}
          />
        </label>
        {erro && <div className="erro">{erro}</div>}
        <footer>
          <button type="button" onClick={aoFechar}>
            Voltar
          </button>
          <button className="perigo">
            <Ban size={16} /> Cancelar inventário
          </button>
        </footer>
      </form>
    </Modal>
  );
}
