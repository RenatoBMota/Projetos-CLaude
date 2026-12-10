import { MultiSelecao } from "../../componentes/MultiSelecao";
import { SeletorArquivo } from "../../componentes/SeletorArquivo";
import { CalendarDays, Download, FileUp, History, ListFilter, Pencil, Plus, RefreshCw, Save, SlidersHorizontal, Trash2, Upload, X } from "lucide-react";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, baixar, enviar, Pagina } from "../../api";
import { useVersao } from "../../componentes/atualizacao";
import { Modal } from "../../componentes/Modal";
import { Carregando, useToast, Vazio } from "../../componentes/ui";
import { data, dataHora, moeda, qtd, useFiliais } from "../../formato";

const ABAS = [
  ["estoque", "Estoque", FileUp],
  ["politicas", "Políticas", ListFilter],
  ["parametros", "Prioridade e prazos", SlidersHorizontal],
  ["feriados", "Feriados", CalendarDays],
] as const;

export function ConfiguracaoExposicao() {
  // A sub-aba fica no endereço (/configuracao/exposicao/politicas): dá para voltar e compartilhar o link
  const { "*": trecho } = useParams();
  const aba = ABAS.some(([v]) => v === trecho) ? (trecho as string) : "estoque";
  return (
    <>
      <nav className="subabas">
        {ABAS.map(([v, r, Icone]) => (
          <Link key={v} to={v === "estoque" ? "/configuracao/exposicao" : `/configuracao/exposicao/${v}`} className={aba === v ? "active" : ""}>
            <Icone size={14} /> {r}
          </Link>
        ))}
      </nav>
      {aba === "estoque" && <Estoque />}
      {aba === "politicas" && <Politicas />}
      {aba === "parametros" && <Parametros />}
      {aba === "feriados" && <Feriados />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Estoque
// ---------------------------------------------------------------------------

interface Previa {
  linhas: number;
  validas: number;
  total_erros: number;
  erros: { linha: number; mensagem: string }[];
  filiais: { codigo: string; nome: string; linhas: number }[];
  produtos_novos: number;
  ja_importado: { criado_em: string; usuario: string } | null;
  filiais_zeradas: { codigo: string; nome: string }[];
  amostra: Record<string, unknown>[];
  importado: boolean;
  avaliacoes?: { filial_id: number; analisados: number; elegiveis: number }[];
}

interface Importacao {
  id: number;
  arquivo: string;
  data_referencia: string;
  linhas: number;
  ignoradas: number;
  criado_em: string;
  usuario: string;
  filiais: string;
}

function Estoque() {
  const toast = useToast();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [referencia, setReferencia] = useState("");
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [chave, setChave] = useState(0);
  const [historico, setHistorico] = useState<Importacao[] | null>(null);
  const versao = useVersao();

  useEffect(() => {
    api<Importacao[]>("/api/exposicao/estoque/importacoes").then(setHistorico);
  }, [versao]);

  const mandar = async (confirmar: boolean) => {
    if (!arquivo) return;
    setErro("");
    setEnviando(true);
    const form = new FormData();
    form.append("arquivo", arquivo);
    form.append("confirmar", String(confirmar));
    if (referencia) form.append("data_referencia", referencia);
    try {
      const r = await api<Previa>("/api/exposicao/estoque/importar", { method: "POST", body: form });
      if (confirmar) {
        const eleg = (r.avaliacoes ?? []).reduce((t, a) => t + a.elegiveis, 0);
        toast({ tipo: "ok", texto: `Estoque importado: ${r.validas} linhas. ${eleg} produtos elegíveis.` });
        setPrevia(null);
        setArquivo(null);
        setChave((n) => n + 1);
      } else setPrevia(r);
    } catch (e) {
      setErro((e as Error).message);
    }
    setEnviando(false);
  };

  const reprocessar = async () => {
    try {
      const r = await enviar<{ elegiveis: number }[]>("/api/exposicao/processar", "POST", {});
      toast({ tipo: "ok", texto: `Políticas reaplicadas: ${r.reduce((t, a) => t + a.elegiveis, 0)} produtos elegíveis.` });
    } catch (e) {
      toast({ tipo: "erro", texto: (e as Error).message });
    }
  };

  return (
    <>
      <section className="cartao">
        <div className="cartao-cabecalho">
          <div>
            <h2>Importar estoque do Winthor</h2>
            <p>
              Planilha .xlsx ou .csv com <b>filial, sku, quantidade</b> e, se tiver, unidade, curva, custo, ultima_entrada,
              descricao, fornecedor e departamento. O sistema valida, mostra a prévia e só grava quando você confirmar.
            </p>
            <p className="nota">
              Cada importação substitui todo o estoque anterior: o que não estiver na planilha nova passa a não ter
              estoque. Suba sempre a planilha completa, com todas as filiais.
            </p>
          </div>
          <div className="botoes">
            <button className="pequeno" onClick={() => baixar("/api/exposicao/estoque/modelo", "modelo_estoque.xlsx")}>
              <Download size={14} /> Planilha modelo
            </button>
          </div>
        </div>
        <div className="filtros" style={{ marginBottom: 0 }}>
          <label>
            Arquivo
            <SeletorArquivo
              key={chave}
              accept=".xlsx,.csv"
              arquivos={arquivo ? [arquivo] : []}
              dica="Planilha .xlsx ou .csv — ou arraste e solte aqui"
              aoEscolher={(l) => {
                setArquivo(l[0] ?? null);
                setPrevia(null);
              }}
            />
          </label>
          <label>
            Data de referência
            <input type="date" value={referencia} onChange={(e) => setReferencia(e.target.value)} />
          </label>
          <button className="primario" disabled={!arquivo || enviando} onClick={() => mandar(false)}>
            <Upload size={16} /> {enviando && !previa ? "Validando…" : "Validar planilha"}
          </button>
        </div>
        {erro && <div className="erro" style={{ marginTop: 12 }}>{erro}</div>}
        {previa && (
          <div className="previa">
            {previa.ja_importado && (
              <div className="erro">
                Este arquivo já foi importado em {dataHora(previa.ja_importado.criado_em)} por {previa.ja_importado.usuario}.
              </div>
            )}
            {previa.filiais_zeradas?.length > 0 && (
              <div className="aviso-escopo">
                <b>
                  {previa.filiais_zeradas.length === 1 ? "Uma filial ficará" : `${previa.filiais_zeradas.length} filiais ficarão`} sem
                  estoque: {previa.filiais_zeradas.map((f) => f.nome).join(", ")}
                </b>
                <span>Elas têm estoque hoje, mas não estão nesta planilha. Se não for isso, use a planilha com todas as filiais.</span>
              </div>
            )}
            <div className="dados">
              <div>
                <span>Linhas válidas</span>
                <b>{previa.validas}</b> de {previa.linhas}
              </div>
              <div>
                <span>Com erro (ignoradas)</span>
                <b className={previa.total_erros ? "texto-ruim" : ""}>{previa.total_erros}</b>
              </div>
              <div>
                <span>Produtos novos</span>
                {previa.produtos_novos}
              </div>
              <div>
                <span>Filiais</span>
                {previa.filiais.map((f) => `${f.codigo} (${f.linhas})`).join(", ") || "—"}
              </div>
            </div>
            {previa.erros.length > 0 && (
              <details open={previa.total_erros <= 10}>
                <summary>Linhas com erro</summary>
                <ul className="lista-simples">
                  {previa.erros.map((e) => (
                    <li key={e.linha}>
                      Linha {e.linha}: {e.mensagem}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {previa.amostra.length > 0 && (
              <div className="tabela-rolagem">
                <table>
                  <thead>
                    <tr>
                      <th>Linha</th>
                      <th>Filial</th>
                      <th>SKU</th>
                      <th>Descrição</th>
                      <th className="num">Quantidade</th>
                      <th>Curva</th>
                      <th className="num">Custo</th>
                      <th>Últ. entrada</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previa.amostra.map((a) => (
                      <tr key={String(a.linha)}>
                        <td>{String(a.linha)}</td>
                        <td>{String(a.filial)}</td>
                        <td>{String(a.sku)}</td>
                        <td className="texto-longo">{a.descricao ? String(a.descricao) : "—"}</td>
                        <td className="num">
                          {qtd(a.quantidade)} {a.unidade ? String(a.unidade) : ""}
                        </td>
                        <td>{a.curva_abc ? String(a.curva_abc) : "—"}</td>
                        <td className="num">{a.custo_unitario != null ? moeda(a.custo_unitario) : "—"}</td>
                        <td>{a.ultima_entrada ? data(String(a.ultima_entrada) + "T12:00") : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="botoes">
              <button onClick={() => setPrevia(null)}>Cancelar</button>
              <button className="primario" disabled={enviando || !previa.validas || !!previa.ja_importado} onClick={() => mandar(true)}>
                <Save size={16} /> {enviando ? "Importando…" : `Importar ${previa.validas} linhas`}
                {previa.total_erros > 0 && ` (ignorar ${previa.total_erros})`}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="cartao" style={{ marginTop: 16 }}>
        <div className="cartao-cabecalho">
          <div>
            <h2>Importações anteriores</h2>
            <p>Cada filial usa a importação mais recente que a inclui. Depois de mudar políticas, reaplique sobre o estoque atual.</p>
          </div>
          <div className="botoes">
            <button className="pequeno" onClick={reprocessar}>
              <RefreshCw size={14} /> Reaplicar políticas
            </button>
          </div>
        </div>
        {!historico ? (
          <Carregando />
        ) : !historico.length ? (
          <Vazio icone={History} titulo="Nenhuma importação ainda" />
        ) : (
          <div className="tabela-rolagem">
            <table>
              <thead>
                <tr>
                  <th>Importado em</th>
                  <th>Referência</th>
                  <th>Arquivo</th>
                  <th>Filiais</th>
                  <th className="num">Linhas</th>
                  <th className="num">Ignoradas</th>
                  <th>Por</th>
                </tr>
              </thead>
              <tbody>
                {historico.map((h) => (
                  <tr key={h.id}>
                    <td>{dataHora(h.criado_em)}</td>
                    <td>{data(h.data_referencia + "T12:00")}</td>
                    <td className="texto-longo">{h.arquivo}</td>
                    <td>{h.filiais}</td>
                    <td className="num">{h.linhas}</td>
                    <td className="num">{h.ignoradas}</td>
                    <td>{h.usuario}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------
// Políticas
// ---------------------------------------------------------------------------

interface Condicao {
  campo: string;
  operador: string;
  valor: unknown;
}

interface Politica {
  id: number;
  nome: string;
  filial_id: number | null;
  filial: string | null;
  regras: { grupos: { condicoes: Condicao[] }[] };
  incluir_skus: string[];
  excluir_skus: string[];
  versao: number;
  ativo: boolean;
  alterado_em: string | null;
  alterado_por: string | null;
}

interface Meta {
  campos: { campo: string; tipo: string; rotulo: string }[];
  operadores: { operador: string; rotulo: string }[];
}

function useMeta() {
  const [meta, setMeta] = useState<Meta | null>(null);
  useEffect(() => {
    api<Meta>("/api/exposicao/config").then(setMeta);
  }, []);
  return meta;
}

function useFornecedores() {
  const [lista, setLista] = useState<{ id: number; razao_social: string }[]>([]);
  useEffect(() => {
    api<Pagina<{ id: number; razao_social: string }>>("/api/cadastros/fornecedores?ativos=true&limite=500").then((r) => setLista(r.itens));
  }, []);
  return lista;
}

function textoCondicao(c: Condicao, meta: Meta, fornecedores: { id: number; razao_social: string }[]) {
  const campo = meta.campos.find((x) => x.campo === c.campo)?.rotulo ?? c.campo;
  const op = meta.operadores.find((x) => x.operador === c.operador)?.rotulo ?? c.operador;
  const nome = (v: unknown) => (c.campo === "fornecedor_id" ? fornecedores.find((f) => f.id === Number(v))?.razao_social ?? v : v);
  const fmt = (v: unknown) => (typeof v === "number" ? v.toLocaleString("pt-BR") : String(nome(v)));
  const valor = Array.isArray(c.valor)
    ? c.operador === "entre"
      ? `${fmt(c.valor[0])} e ${fmt(c.valor[1])}`
      : c.valor.map(fmt).join(", ")
    : fmt(c.valor);
  return `${campo} ${op} ${valor}`;
}

function Politicas() {
  const meta = useMeta();
  const fornecedores = useFornecedores();
  const [lista, setLista] = useState<Politica[] | null>(null);
  const [editando, setEditando] = useState<Politica | "nova" | null>(null);
  const [versoes, setVersoes] = useState<Politica | null>(null);
  const versao = useVersao();
  const carregar = useCallback(() => {
    api<Politica[]>("/api/exposicao/politicas").then(setLista);
  }, []);
  useEffect(carregar, [carregar, versao]);

  if (!lista || !meta)
    return (
      <div className="cartao">
        <Carregando />
      </div>
    );
  return (
    <>
      <div className="barra">
        <p className="sutil" style={{ margin: 0, flex: 1, fontSize: 13.5 }}>
          Um produto é elegível se atender a <b>qualquer</b> política ativa. A política de uma filial substitui as globais
          naquela filial. Produtos inativos ou sem estoque nunca entram.
        </p>
        <button className="primario" onClick={() => setEditando("nova")}>
          <Plus size={16} /> Nova política
        </button>
      </div>
      {!lista.length ? (
        <div className="cartao">
          <Vazio icone={ListFilter} titulo="Nenhuma política" texto="Crie a primeira, por exemplo: curva A ou B e estoque acima de 10 m²." />
        </div>
      ) : (
        <div className="lista-cartoes">
          {lista.map((p) => (
            <article key={p.id} className={`cartao ${p.ativo ? "" : "inativo"}`}>
              <div className="topo-item">
                <div>
                  <strong>{p.nome}</strong>{" "}
                  <span className="selo">{p.filial ?? "Global"}</span> {!p.ativo && <span className="selo ruim">inativa</span>}
                  <small className="sutil" style={{ display: "block" }}>
                    versão {p.versao}
                    {p.alterado_por && ` · ${p.alterado_por} em ${dataHora(p.alterado_em)}`}
                  </small>
                </div>
                <div className="botoes">
                  <button className="pequeno" onClick={() => setVersoes(p)}>
                    <History size={14} /> Versões
                  </button>
                  <button className="pequeno" onClick={() => setEditando(p)}>
                    <Pencil size={14} /> Editar
                  </button>
                </div>
              </div>
              <div className="regras">
                {p.regras.grupos.map((g, n) => (
                  <div key={n}>
                    {n > 0 && <span className="ou">OU</span>}
                    <div className="grupo-regra">
                      {g.condicoes.map((c, k) => (
                        <span key={k}>
                          {k > 0 && <b> E </b>}
                          {textoCondicao(c, meta, fornecedores)}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
                {p.incluir_skus.length > 0 && <small>Sempre incluir: {p.incluir_skus.join(", ")}</small>}
                {p.excluir_skus.length > 0 && <small>Nunca incluir: {p.excluir_skus.join(", ")}</small>}
              </div>
            </article>
          ))}
        </div>
      )}
      {editando && (
        <EditorPolitica
          politica={editando === "nova" ? null : editando}
          meta={meta}
          fornecedores={fornecedores}
          aoFechar={() => setEditando(null)}
          aoSalvar={() => {
            setEditando(null);
            carregar();
          }}
        />
      )}
      {versoes && <Versoes politica={versoes} meta={meta} fornecedores={fornecedores} aoFechar={() => setVersoes(null)} />}
    </>
  );
}

function Versoes({
  politica,
  meta,
  fornecedores,
  aoFechar,
}: {
  politica: Politica;
  meta: Meta;
  fornecedores: { id: number; razao_social: string }[];
  aoFechar: () => void;
}) {
  const [lista, setLista] = useState<{ versao: number; dados: Politica; criado_em: string; usuario: string }[] | null>(null);
  useEffect(() => {
    api<typeof lista>(`/api/exposicao/politicas/${politica.id}/versoes`).then(setLista);
  }, [politica.id]);
  return (
    <Modal titulo={`Versões — ${politica.nome}`} aoFechar={aoFechar} largo>
      <div className="formulario">
        {!lista ? (
          <Carregando />
        ) : (
          <ul className="lista-simples">
            {lista.map((v) => (
              <li key={v.versao}>
                <b>Versão {v.versao}</b> · {v.usuario} em {dataHora(v.criado_em)} {!v.dados.ativo && <span className="selo ruim">inativa</span>}
                <div style={{ fontSize: 13 }}>
                  {v.dados.regras.grupos
                    .map((g) => g.condicoes.map((c) => textoCondicao(c, meta, fornecedores)).join(" E "))
                    .join("  OU  ") || "(sem regras)"}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

const OPERADORES_POR_TIPO: Record<string, string[]> = {
  numero: ["maior", "maior_igual", "menor", "menor_igual", "igual", "diferente", "entre"],
  texto: ["incluir", "excluir", "igual", "diferente"],
  id: ["incluir", "excluir"],
};

const listaTexto = (v: unknown) => (Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v));
const separar = (t: string) =>
  t
    .split(/[,;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

function EditorPolitica({
  politica,
  meta,
  fornecedores,
  aoFechar,
  aoSalvar,
}: {
  politica: Politica | null;
  meta: Meta;
  fornecedores: { id: number; razao_social: string }[];
  aoFechar: () => void;
  aoSalvar: () => void;
}) {
  const filiais = useFiliais();
  const toast = useToast();
  const [nome, setNome] = useState(politica?.nome ?? "");
  const [filial, setFilial] = useState(String(politica?.filial_id ?? ""));
  const [ativo, setAtivo] = useState(politica?.ativo ?? true);
  const [grupos, setGrupos] = useState<Condicao[][]>(
    politica?.regras.grupos.map((g) => g.condicoes) ?? [
      [
        { campo: "curva_abc", operador: "incluir", valor: ["A", "B"] },
        { campo: "estoque", operador: "maior", valor: 10 },
      ],
    ],
  );
  const [incluir, setIncluir] = useState(politica?.incluir_skus.join(", ") ?? "");
  const [excluir, setExcluir] = useState(politica?.excluir_skus.join(", ") ?? "");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const tipo = (campo: string) => meta.campos.find((c) => c.campo === campo)?.tipo ?? "texto";
  const mudar = (g: number, k: number, novo: Partial<Condicao>) =>
    setGrupos(grupos.map((gr, i) => (i === g ? gr.map((c, j) => (j === k ? { ...c, ...novo } : c)) : gr)));

  const valorPadrao = (campo: string, operador: string): unknown => {
    if (operador === "entre") return [0, 100];
    if (operador === "incluir" || operador === "excluir") return [];
    return tipo(campo) === "numero" ? 0 : "";
  };

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    const corpo = {
      nome,
      filial_id: filial ? Number(filial) : null,
      ativo,
      regras: { grupos: grupos.filter((g) => g.length).map((condicoes) => ({ condicoes })) },
      incluir_skus: separar(incluir),
      excluir_skus: separar(excluir),
    };
    try {
      await enviar(politica ? `/api/exposicao/politicas/${politica.id}` : "/api/exposicao/politicas", politica ? "PUT" : "POST", corpo);
      toast({ tipo: "ok", texto: "Política salva. Use “Reaplicar políticas” (aba Estoque) para recalcular os elegíveis." });
      aoSalvar();
    } catch (err) {
      setErro((err as Error).message);
      setEnviando(false);
    }
  };

  return (
    <Modal titulo={politica ? "Editar política" : "Nova política"} aoFechar={aoFechar} largo>
      <form className="formulario" onSubmit={salvar}>
        <div className="linha">
          <label>
            Nome *
            <input value={nome} onChange={(e) => setNome(e.target.value)} required minLength={2} />
          </label>
          <label>
            Vale para
            <select value={filial} onChange={(e) => setFilial(e.target.value)}>
              <option value="">Todas as filiais (global)</option>
              {filiais.map((f) => (
                <option key={f.id} value={f.id}>
                  Somente {f.nome}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} /> Ativa
        </label>

        <div className="editor-regras">
          {grupos.map((g, gi) => (
            <div key={gi}>
              {gi > 0 && <span className="ou">OU</span>}
              <fieldset className="grupo-editor">
                <legend>Grupo {gi + 1} — todas as condições</legend>
                {g.map((c, ci) => {
                  const t = tipo(c.campo);
                  return (
                    <div key={ci} className="condicao">
                      <select
                        value={c.campo}
                        aria-label="Campo"
                        onChange={(e) => {
                          const campo = e.target.value;
                          const operador = OPERADORES_POR_TIPO[tipo(campo)][0];
                          mudar(gi, ci, { campo, operador, valor: valorPadrao(campo, operador) });
                        }}
                      >
                        {meta.campos.map((x) => (
                          <option key={x.campo} value={x.campo}>
                            {x.rotulo}
                          </option>
                        ))}
                      </select>
                      <select
                        value={c.operador}
                        aria-label="Operador"
                        onChange={(e) => mudar(gi, ci, { operador: e.target.value, valor: valorPadrao(c.campo, e.target.value) })}
                      >
                        {OPERADORES_POR_TIPO[t].map((o) => (
                          <option key={o} value={o}>
                            {meta.operadores.find((x) => x.operador === o)?.rotulo}
                          </option>
                        ))}
                      </select>
                      <ValorCondicao c={c} tipo={t} fornecedores={fornecedores} aoMudar={(valor) => mudar(gi, ci, { valor })} />
                      <button
                        type="button"
                        className="icone"
                        aria-label="Remover condição"
                        onClick={() => setGrupos(grupos.map((gr, i) => (i === gi ? gr.filter((_, j) => j !== ci) : gr)).filter((gr) => gr.length))}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  );
                })}
                <button
                  type="button"
                  className="link"
                  onClick={() =>
                    setGrupos(grupos.map((gr, i) => (i === gi ? [...gr, { campo: "estoque", operador: "maior", valor: 0 }] : gr)))
                  }
                >
                  <Plus size={14} /> E… (condição)
                </button>
              </fieldset>
            </div>
          ))}
          <button type="button" onClick={() => setGrupos([...grupos, [{ campo: "curva_abc", operador: "incluir", valor: ["A"] }]])}>
            <Plus size={14} /> OU… (novo grupo)
          </button>
        </div>

        <div className="linha">
          <label>
            Sempre incluir (SKUs)
            <textarea rows={2} value={incluir} onChange={(e) => setIncluir(e.target.value)} placeholder="Separados por vírgula" />
          </label>
          <label>
            Nunca incluir (SKUs)
            <textarea rows={2} value={excluir} onChange={(e) => setExcluir(e.target.value)} placeholder="Separados por vírgula" />
          </label>
        </div>
        {erro && <div className="erro">{erro}</div>}
        <footer>
          <button type="button" onClick={aoFechar}>
            Voltar
          </button>
          <button className="primario" disabled={enviando}>
            <Save size={16} /> {enviando ? "Salvando…" : politica ? `Salvar versão ${politica.versao + 1}` : "Criar política"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function ValorCondicao({
  c,
  tipo,
  fornecedores,
  aoMudar,
}: {
  c: Condicao;
  tipo: string;
  fornecedores: { id: number; razao_social: string }[];
  aoMudar: (v: unknown) => void;
}) {
  if (tipo === "id")
    return (
      <select
        multiple
        className="valor-multiplo"
        aria-label="Fornecedores"
        value={(Array.isArray(c.valor) ? c.valor : []).map(String)}
        onChange={(e) => aoMudar(Array.from(e.target.selectedOptions, (o) => Number(o.value)))}
      >
        {fornecedores.map((f) => (
          <option key={f.id} value={f.id}>
            {f.razao_social}
          </option>
        ))}
      </select>
    );
  if (c.operador === "entre") {
    const [a, b] = Array.isArray(c.valor) ? c.valor : [0, 0];
    return (
      <span className="valor-entre">
        <input type="number" step="any" value={String(a)} onChange={(e) => aoMudar([Number(e.target.value), b])} aria-label="De" />
        e
        <input type="number" step="any" value={String(b)} onChange={(e) => aoMudar([a, Number(e.target.value)])} aria-label="Até" />
      </span>
    );
  }
  if (c.campo === "departamento" && (c.operador === "incluir" || c.operador === "excluir"))
    return <ValorDepartamentos valor={c.valor} aoMudar={aoMudar} />;
  if (c.operador === "incluir" || c.operador === "excluir")
    return <ListaValores key={`${c.campo}-${c.operador}`} valor={c.valor} aoMudar={aoMudar} exemplo={EXEMPLOS[c.campo]} />;
  if (tipo === "numero")
    return <input type="number" step="any" value={String(c.valor ?? "")} onChange={(e) => aoMudar(Number(e.target.value))} aria-label="Valor" />;
  return <input value={String(c.valor ?? "")} onChange={(e) => aoMudar(e.target.value)} aria-label="Valor" />;
}

/** Departamentos do cadastro para marcar (a planilha traz a loja inteira: escolha só o que o mostruário expõe). */
function ValorDepartamentos({ valor, aoMudar }: { valor: unknown; aoMudar: (v: string[]) => void }) {
  const [todos, setTodos] = useState<string[]>([]);
  useEffect(() => {
    api<{ todos_departamentos: string[] }>("/api/exposicao/opcoes")
      .then((o) => setTodos(o.todos_departamentos))
      .catch(() => {});
  }, []);
  const atuais = Array.isArray(valor) ? valor.map(String) : [];
  const opcoes = [...new Set([...todos, ...atuais])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return (
    <MultiSelecao
      opcoes={opcoes}
      valor={atuais.join(",")}
      todosVazio={false}
      aoMudar={(v) => aoMudar(v ? v.split(",") : [])}
      rotulo="Escolha os departamentos"
      plural="departamentos"
    />
  );
}

/** Lista separada por vírgula, mantendo o texto enquanto a pessoa digita. */
const EXEMPLOS: Record<string, string> = {
  tamanho: "Ex.: 46X46, 60X60",
  tipo_peca: "Ex.: A, B",
  curva_abc: "Ex.: A, B",
  departamento: "Ex.: Revestimentos",
  sku: "Ex.: 12345, 67890",
};

function ListaValores({ valor, aoMudar, exemplo }: { valor: unknown; aoMudar: (v: string[]) => void; exemplo?: string }) {
  const [texto, setTexto] = useState(listaTexto(valor));
  return (
    <input
      value={texto}
      placeholder={exemplo ?? "Separe por vírgula"}
      aria-label="Valores"
      onChange={(e) => {
        setTexto(e.target.value);
        aoMudar(separar(e.target.value));
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// Parâmetros
// ---------------------------------------------------------------------------

interface Params {
  pesos: {
    curva: Record<string, number>;
    estoque_acima: { limite: number; pontos: number };
    entrada_recente: { dias: number; pontos: number };
    fornecedores_estrategicos: { ids: number[]; pontos: number };
    valor_alto: { limite: number; pontos: number };
  };
  faixas: { critica: number; alta: number; media: number };
  prazos: { critica: number; alta: number; media: number; baixa: number };
  validade_confirmacao_dias: number;
  foto_conferencia: string;
  foto_conclusao: string;
}

function Numero({ rotulo, valor, aoMudar, sufixo }: { rotulo: string; valor: number; aoMudar: (n: number) => void; sufixo?: string }) {
  return (
    <label>
      {rotulo}
      <span className="campo-sufixo">
        <input type="number" step="any" min={0} value={valor} onChange={(e) => aoMudar(Number(e.target.value))} />
        {sufixo && <small>{sufixo}</small>}
      </span>
    </label>
  );
}

function Parametros() {
  const toast = useToast();
  const fornecedores = useFornecedores();
  const [p, setP] = useState<Params | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    api<{ parametros: Params }>("/api/exposicao/config").then((c) => setP(c.parametros));
  }, []);
  if (!p)
    return (
      <div className="cartao">
        <Carregando />
      </div>
    );
  const pesos = p.pesos;
  const setPesos = (novo: Partial<Params["pesos"]>) => setP({ ...p, pesos: { ...pesos, ...novo } });

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    try {
      await enviar("/api/exposicao/config", "PUT", p);
      toast({ tipo: "ok", texto: "Parâmetros salvos. Reaplique as políticas para recalcular as prioridades." });
    } catch (err) {
      setErro((err as Error).message);
    }
    setEnviando(false);
  };

  return (
    <form className="cartao formulario" onSubmit={salvar}>
      <h3 className="titulo-secao">Pontuação de prioridade</h3>
      <p className="sutil" style={{ margin: 0 }}>
        Só ordena a fila — não torna elegível quem não atende a política.
      </p>
      <div className="grade-3">
        {["A", "B", "C"].map((c) => (
          <Numero
            key={c}
            rotulo={`Curva ${c}`}
            sufixo="pts"
            valor={pesos.curva[c] ?? 0}
            aoMudar={(n) => setPesos({ curva: { ...pesos.curva, [c]: n } })}
          />
        ))}
      </div>
      <div className="grade-3">
        <Numero rotulo="Estoque acima de" valor={pesos.estoque_acima.limite} aoMudar={(n) => setPesos({ estoque_acima: { ...pesos.estoque_acima, limite: n } })} />
        <Numero rotulo="… vale" sufixo="pts" valor={pesos.estoque_acima.pontos} aoMudar={(n) => setPesos({ estoque_acima: { ...pesos.estoque_acima, pontos: n } })} />
        <span />
        <Numero
          rotulo="Entrada nos últimos"
          sufixo="dias"
          valor={pesos.entrada_recente.dias}
          aoMudar={(n) => setPesos({ entrada_recente: { ...pesos.entrada_recente, dias: n } })}
        />
        <Numero rotulo="… vale" sufixo="pts" valor={pesos.entrada_recente.pontos} aoMudar={(n) => setPesos({ entrada_recente: { ...pesos.entrada_recente, pontos: n } })} />
        <span />
        <Numero rotulo="Valor do estoque a partir de (R$)" valor={pesos.valor_alto.limite} aoMudar={(n) => setPesos({ valor_alto: { ...pesos.valor_alto, limite: n } })} />
        <Numero rotulo="… vale" sufixo="pts" valor={pesos.valor_alto.pontos} aoMudar={(n) => setPesos({ valor_alto: { ...pesos.valor_alto, pontos: n } })} />
      </div>
      <div className="linha">
        <label>
          Fornecedores estratégicos
          <select
            multiple
            className="valor-multiplo"
            value={pesos.fornecedores_estrategicos.ids.map(String)}
            onChange={(e) =>
              setPesos({ fornecedores_estrategicos: { ...pesos.fornecedores_estrategicos, ids: Array.from(e.target.selectedOptions, (o) => Number(o.value)) } })
            }
          >
            {fornecedores.map((f) => (
              <option key={f.id} value={f.id}>
                {f.razao_social}
              </option>
            ))}
          </select>
        </label>
        <Numero
          rotulo="… valem"
          sufixo="pts"
          valor={pesos.fornecedores_estrategicos.pontos}
          aoMudar={(n) => setPesos({ fornecedores_estrategicos: { ...pesos.fornecedores_estrategicos, pontos: n } })}
        />
      </div>

      <h3 className="titulo-secao">Faixas de prioridade (pontos mínimos)</h3>
      <div className="grade-3">
        <Numero rotulo="Crítica" sufixo="pts" valor={p.faixas.critica} aoMudar={(n) => setP({ ...p, faixas: { ...p.faixas, critica: n } })} />
        <Numero rotulo="Alta" sufixo="pts" valor={p.faixas.alta} aoMudar={(n) => setP({ ...p, faixas: { ...p.faixas, alta: n } })} />
        <Numero rotulo="Média" sufixo="pts" valor={p.faixas.media} aoMudar={(n) => setP({ ...p, faixas: { ...p.faixas, media: n } })} />
      </div>

      <h3 className="titulo-secao">Prazo da solicitação (dias úteis)</h3>
      <div className="grade-3">
        {(["critica", "alta", "media", "baixa"] as const).map((k) => (
          <Numero
            key={k}
            rotulo={{ critica: "Crítica", alta: "Alta", media: "Média", baixa: "Baixa" }[k]}
            sufixo="dias"
            valor={p.prazos[k]}
            aoMudar={(n) => setP({ ...p, prazos: { ...p.prazos, [k]: n } })}
          />
        ))}
      </div>

      <h3 className="titulo-secao">Conferência</h3>
      <div className="grade-3">
        <Numero
          rotulo="Confirmação vale por"
          sufixo="dias"
          valor={p.validade_confirmacao_dias}
          aoMudar={(n) => setP({ ...p, validade_confirmacao_dias: n })}
        />
        <label>
          Foto ao confirmar "exposto"
          <select value={p.foto_conferencia} onChange={(e) => setP({ ...p, foto_conferencia: e.target.value })}>
            <option value="obrigatoria">Obrigatória</option>
            <option value="opcional">Opcional</option>
            <option value="dispensada">Dispensada</option>
          </select>
        </label>
        <label>
          Foto ao concluir a solicitação
          <select value={p.foto_conclusao} onChange={(e) => setP({ ...p, foto_conclusao: e.target.value })}>
            <option value="obrigatoria">Obrigatória</option>
            <option value="opcional">Opcional</option>
            <option value="dispensada">Dispensada</option>
          </select>
        </label>
      </div>
      {erro && <div className="erro">{erro}</div>}
      <footer>
        <button className="primario" disabled={enviando}>
          <Save size={16} /> {enviando ? "Salvando…" : "Salvar parâmetros"}
        </button>
      </footer>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Feriados
// ---------------------------------------------------------------------------

function Feriados() {
  const filiais = useFiliais();
  const toast = useToast();
  const [lista, setLista] = useState<{ id: number; data: string; descricao: string; filial: string | null }[] | null>(null);
  const [dia, setDia] = useState("");
  const [descricao, setDescricao] = useState("");
  const [filial, setFilial] = useState("");
  const carregar = useCallback(() => {
    api<typeof lista>("/api/exposicao/feriados").then(setLista);
  }, []);
  useEffect(carregar, [carregar]);

  const incluir = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await enviar("/api/exposicao/feriados", "POST", { data: dia, descricao, filial_id: filial ? Number(filial) : null });
      setDia("");
      setDescricao("");
      carregar();
    } catch (err) {
      toast({ tipo: "erro", texto: (err as Error).message });
    }
  };
  const excluir = async (id: number) => {
    await api(`/api/exposicao/feriados/${id}`, { method: "DELETE" });
    carregar();
  };

  return (
    <section className="cartao">
      <div className="cartao-cabecalho">
        <div>
          <h2>Feriados</h2>
          <p>Não contam como dia útil no prazo das solicitações. Sábados e domingos já são descontados.</p>
        </div>
      </div>
      <form className="filtros" onSubmit={incluir}>
        <label>
          Data
          <input type="date" value={dia} onChange={(e) => setDia(e.target.value)} required />
        </label>
        <label>
          Descrição
          <input value={descricao} onChange={(e) => setDescricao(e.target.value)} required minLength={2} />
        </label>
        <label>
          Filial
          <select value={filial} onChange={(e) => setFilial(e.target.value)}>
            <option value="">Todas</option>
            {filiais.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
        </label>
        <button className="primario">
          <Plus size={16} /> Incluir
        </button>
      </form>
      {!lista ? (
        <Carregando />
      ) : !lista.length ? (
        <Vazio icone={CalendarDays} titulo="Nenhum feriado cadastrado" />
      ) : (
        <div className="tabela-rolagem">
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Descrição</th>
                <th>Filial</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lista.map((f) => (
                <tr key={f.id}>
                  <td>{data(f.data + "T12:00")}</td>
                  <td>{f.descricao}</td>
                  <td>{f.filial ?? "Todas"}</td>
                  <td className="num">
                    <button className="icone" aria-label="Excluir" onClick={() => excluir(f.id)}>
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
