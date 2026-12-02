import { useSearchParams } from "react-router-dom";
import {
  Ban,
  CalendarPlus,
  Camera,
  CheckCircle2,
  Clock,
  Flag,
  Play,
  Search,
  UserCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import { FormEvent, ReactNode, useCallback, useEffect, useState } from "react";
import { api, Pagina } from "../../api";
import { useVersao } from "../../componentes/atualizacao";
import { Modal } from "../../componentes/Modal";
import { Carregando, useToast, Vazio } from "../../componentes/ui";
import { data, dataHora, qtd, useFiliais } from "../../formato";
import { Foto, PRIORIDADES, prazoTexto, Selo, STATUS_SOLICITACAO, useAtrasado, anexarMostruario, CamposMostruario, type DadosMostruario } from "./comum";

interface Solicitacao {
  id: number;
  area_peca_m2: number | null;
  unidade_produto: string | null;
  numero: string;
  filial_id: number;
  filial: string;
  sku: string;
  descricao: string;
  fornecedor: string | null;
  prioridade: string;
  status: string;
  motivo: string;
  quantidade: number | null;
  unidade: string | null;
  area_exposicao_m2: number | null;
  responsavel: string | null;
  responsavel_id: number | null;
  prazo: string;
  aberta_em: string;
  concluida_em: string | null;
  atrasada: boolean;
  dias_para_prazo: number | null;
  observacao: string | null;
}

interface Detalhe extends Solicitacao {
  acoes: string[];
  eventos: { tipo: string; descricao: string | null; justificativa: string | null; criado_em: string; usuario: string }[];
  evidencias: { id: number; nome_arquivo: string; origem: string }[];
  conferencia: { local: string | null; observacao: string | null; divergencia: boolean; criado_em: string; usuario: string } | null;
}

const ABAS: [string, string, Record<string, string>][] = [
  ["abertas", "Abertas", { status: "aguardando_exposicao,em_execucao" }],
  ["minhas", "Minhas", { status: "aguardando_exposicao,em_execucao", minhas: "true" }],
  ["atrasadas", "Atrasadas", { atrasadas: "true" }],
  ["concluidas", "Concluídas", { status: "exposto" }],
  ["canceladas", "Canceladas", { status: "cancelado" }],
  ["todas", "Todas", {}],
];

export function Solicitacoes() {
  const filiais = useFiliais();
  const [parametros] = useSearchParams();
  const [aba, setAba] = useState(parametros.get("aba") || "abertas");
  const [busca, setBusca] = useState("");
  const [filial, setFilial] = useState("");
  const [prioridade, setPrioridade] = useState("");
  const [limite, setLimite] = useState(50);
  const [dados, setDados] = useState<Pagina<Solicitacao> | null>(null);
  const [aberta, setAberta] = useState<number | null>(null);
  const versao = useVersao();
  const termo = useAtrasado(busca);

  const q = new URLSearchParams({ ...ABAS.find((a) => a[0] === aba)![2], busca: termo, limite: String(limite) });
  if (filial) q.set("filial_id", filial);
  if (prioridade) q.set("prioridade", prioridade);
  const consulta = q.toString();
  useEffect(() => setDados(null), [aba, termo, filial, prioridade]);
  useEffect(() => {
    api<Pagina<Solicitacao>>(`/api/exposicao/solicitacoes?${consulta}`).then(setDados);
  }, [consulta, versao]);

  return (
    <>
      <nav className="subabas">
        {ABAS.map(([v, r]) => (
          <button key={v} className={aba === v ? "ativa" : ""} onClick={() => (setAba(v), setLimite(50))}>
            {r}
          </button>
        ))}
      </nav>
      <div className="barra">
        <div className="campo-icone busca">
          <Search size={16} />
          <input placeholder="Número, SKU ou produto" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        {filiais.length > 1 && (
          <select className="filtro" value={filial} onChange={(e) => setFilial(e.target.value)} aria-label="Filial">
            <option value="">Todas as filiais</option>
            {filiais.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
        )}
        <select className="filtro" value={prioridade} onChange={(e) => setPrioridade(e.target.value)} aria-label="Prioridade">
          <option value="">Todas as prioridades</option>
          {Object.entries(PRIORIDADES).map(([v, p]) => (
            <option key={v} value={v}>
              {p.rotulo}
            </option>
          ))}
        </select>
      </div>

      {!dados ? (
        <div className="cartao">
          <Carregando />
        </div>
      ) : dados.itens.length === 0 ? (
        <div className="cartao">
          <Vazio icone={Wrench} titulo="Nenhuma solicitação" texto="As solicitações nascem quando a conferência registra que o produto não está exposto." />
        </div>
      ) : (
        <>
          <section className="cartao so-desktop" style={{ padding: "0 18px" }}>
            <div className="tabela-rolagem">
              <table className="clicavel">
                <thead>
                  <tr>
                    <th>Número</th>
                    <th>Produto</th>
                    <th>Filial</th>
                    <th>Prioridade</th>
                    <th>Responsável</th>
                    <th>Prazo</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {dados.itens.map((s) => (
                    <tr key={s.id} onClick={() => setAberta(s.id)}>
                      <td className="protocolo">{s.numero}</td>
                      <td className="texto-longo" title={s.descricao}>
                        {s.sku} · {s.descricao}
                      </td>
                      <td>{s.filial}</td>
                      <td>
                        <Selo mapa={PRIORIDADES} valor={s.prioridade} />
                      </td>
                      <td>{s.responsavel ?? <span className="sutil">—</span>}</td>
                      <td>
                        <Prazo s={s} />
                      </td>
                      <td>
                        <Selo mapa={STATUS_SOLICITACAO} valor={s.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <div className="lista-cartoes so-celular">
            {dados.itens.map((s) => (
              <button key={s.id} className="item-cartao" onClick={() => setAberta(s.id)}>
                <div className="topo-item">
                  <span className="protocolo">{s.numero}</span>
                  <Selo mapa={STATUS_SOLICITACAO} valor={s.status} />
                </div>
                <strong style={{ display: "block", textAlign: "left" }}>{s.descricao}</strong>
                <div className="meta">
                  <span>{s.filial}</span>
                  <Selo mapa={PRIORIDADES} valor={s.prioridade} />
                  <Prazo s={s} />
                </div>
              </button>
            ))}
          </div>
          {dados.total > dados.itens.length && (
            <button style={{ marginTop: 14, width: "100%" }} onClick={() => setLimite((n) => n + 50)}>
              Mostrar mais ({dados.total - dados.itens.length} restantes)
            </button>
          )}
        </>
      )}
      {aberta && <ModalSolicitacao id={aberta} aoFechar={() => setAberta(null)} />}
    </>
  );
}

function Prazo({ s }: { s: Solicitacao }) {
  if (s.status === "exposto") return <span className="sutil">{data(s.concluida_em)}</span>;
  if (s.status === "cancelado") return <span className="sutil">—</span>;
  return (
    <span className={s.atrasada ? "texto-ruim" : ""} title={prazoTexto(s.dias_para_prazo)}>
      {s.atrasada && <Flag size={12} />} {data(s.prazo + "T12:00")}
    </span>
  );
}

const ICONE_EVENTO: Record<string, [typeof Clock, string]> = {
  abertura: [Clock, "info"],
  atribuicao: [UserCheck, ""],
  inicio: [Play, "info"],
  prorrogacao: [CalendarPlus, ""],
  conclusao: [CheckCircle2, "ok"],
  cancelamento: [XCircle, "ruim"],
};

function ModalSolicitacao({ id, aoFechar }: { id: number; aoFechar: () => void }) {
  const [s, setS] = useState<Detalhe | null>(null);
  const [acao, setAcao] = useState<string | null>(null);
  const versao = useVersao();
  const carregar = useCallback(() => {
    api<Detalhe>(`/api/exposicao/solicitacoes/${id}`).then(setS);
  }, [id]);
  useEffect(carregar, [carregar, versao]);

  const concluido = () => {
    setAcao(null);
    carregar();
  };

  return (
    <Modal titulo={s ? `Solicitação ${s.numero}` : "Solicitação"} aoFechar={aoFechar} largo>
      {!s ? (
        <div className="formulario">
          <Carregando />
        </div>
      ) : (
        <div className="formulario">
          <div className="botoes" style={{ gap: 6 }}>
            <Selo mapa={STATUS_SOLICITACAO} valor={s.status} />
            <Selo mapa={PRIORIDADES} valor={s.prioridade} />
            {s.atrasada && (
              <span className="selo ruim">
                <Flag /> {prazoTexto(s.dias_para_prazo)}
              </span>
            )}
          </div>
          <div className="dados">
            <div className="largo">
              <span>Produto</span>
              {s.sku} · {s.descricao}
            </div>
            <div>
              <span>Filial</span>
              {s.filial}
            </div>
            <div>
              <span>Estoque na abertura</span>
              {s.quantidade != null ? `${qtd(s.quantidade)} ${s.unidade ?? ""}` : "—"}
            </div>
            <div>
              <span>Área de exposição</span>
              {s.area_exposicao_m2 != null ? `${qtd(s.area_exposicao_m2)} m²` : "não cadastrada"}
            </div>
            <div>
              <span>Prazo</span>
              {data(s.prazo + "T12:00")}
              {s.dias_para_prazo != null && <small className="sutil"> · {prazoTexto(s.dias_para_prazo)}</small>}
            </div>
            <div>
              <span>Responsável</span>
              {s.responsavel ?? "—"}
            </div>
            <div>
              <span>Aberta em</span>
              {dataHora(s.aberta_em)}
            </div>
            {s.conferencia && (
              <div className="largo">
                <span>Conferência</span>
                {s.conferencia.usuario} em {dataHora(s.conferencia.criado_em)}
                {s.conferencia.local && ` · ${s.conferencia.local}`}
                {s.conferencia.observacao && ` · “${s.conferencia.observacao}”`}
                {s.conferencia.divergencia && <span className="selo ruim" style={{ marginLeft: 6 }}>divergência</span>}
              </div>
            )}
            <div className="largo">
              <span>Motivo da seleção</span>
              <small>{s.motivo}</small>
            </div>
          </div>

          {s.evidencias.length > 0 && (
            <div>
              <h3 className="titulo-secao">Fotos</h3>
              <div className="fotos">
                {s.evidencias.map((e) => (
                  <Foto key={e.id} id={e.id} nome={e.nome_arquivo} />
                ))}
              </div>
            </div>
          )}

          <div>
            <h3 className="titulo-secao">Histórico</h3>
            <ol className="linha-tempo">
              {s.eventos.map((e, n) => {
                const [Icone, cor] = ICONE_EVENTO[e.tipo] ?? [Clock, ""];
                return (
                  <li key={n} className={cor}>
                    <span className="marcador">
                      <Icone />
                    </span>
                    <div className="corpo">
                      <div>{e.descricao}</div>
                      {e.justificativa && <div className="sutil">“{e.justificativa}”</div>}
                      <div className="quando">
                        {e.usuario} · {dataHora(e.criado_em)}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {s.acoes.length > 0 && !acao && (
            <footer className="acoes-solicitacao">
              {s.acoes.includes("cancelar") && (
                <button type="button" className="perigo" onClick={() => setAcao("cancelar")}>
                  <Ban size={16} /> Cancelar
                </button>
              )}
              {s.acoes.includes("prorrogar") && (
                <button type="button" onClick={() => setAcao("prorrogar")}>
                  <CalendarPlus size={16} /> Prorrogar
                </button>
              )}
              {s.acoes.includes("atribuir") && (
                <button type="button" onClick={() => setAcao("atribuir")}>
                  <UserCheck size={16} /> Responsável
                </button>
              )}
              {s.acoes.includes("iniciar") && <Iniciar id={s.id} aoConcluir={concluido} />}
              {s.acoes.includes("concluir") && (
                <button type="button" className="primario" onClick={() => setAcao("concluir")}>
                  <CheckCircle2 size={16} /> Concluir exposição
                </button>
              )}
            </footer>
          )}
          {acao === "concluir" && <Concluir s={s} aoVoltar={() => setAcao(null)} aoConcluir={concluido} />}
          {acao === "prorrogar" && <Prorrogar s={s} aoVoltar={() => setAcao(null)} aoConcluir={concluido} />}
          {acao === "atribuir" && <Atribuir s={s} aoVoltar={() => setAcao(null)} aoConcluir={concluido} />}
          {acao === "cancelar" && <Cancelar s={s} aoVoltar={() => setAcao(null)} aoConcluir={concluido} />}
        </div>
      )}
    </Modal>
  );
}

function useAcao(aoConcluir: () => void, mensagem: string) {
  const toast = useToast();
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const executar = async (url: string, corpo: unknown) => {
    setErro("");
    setEnviando(true);
    try {
      await api(url, { method: "POST", body: corpo instanceof FormData ? corpo : JSON.stringify(corpo) });
      toast({ tipo: "ok", texto: mensagem });
      aoConcluir();
    } catch (e) {
      setErro((e as Error).message);
      setEnviando(false);
    }
  };
  return { erro, setErro, enviando, executar };
}

function Bloco({
  titulo,
  children,
  aoVoltar,
  enviando,
  rotulo,
  erro,
  aoEnviar,
  perigo,
}: {
  titulo: string;
  children: ReactNode;
  aoVoltar: () => void;
  enviando: boolean;
  rotulo: string;
  erro: string;
  aoEnviar: (e: FormEvent) => void;
  perigo?: boolean;
}) {
  return (
    <form className="formulario bloco-acao" onSubmit={aoEnviar}>
      <h3 className="titulo-secao">{titulo}</h3>
      {children}
      {erro && <div className="erro">{erro}</div>}
      <footer>
        <button type="button" onClick={aoVoltar}>
          Voltar
        </button>
        <button className={perigo ? "perigo-cheio" : "primario"} disabled={enviando}>
          {enviando ? "Salvando…" : rotulo}
        </button>
      </footer>
    </form>
  );
}

function Iniciar({ id, aoConcluir }: { id: number; aoConcluir: () => void }) {
  const { enviando, executar } = useAcao(aoConcluir, "Execução iniciada.");
  return (
    <button type="button" disabled={enviando} onClick={() => executar(`/api/exposicao/solicitacoes/${id}/iniciar`, {})}>
      <Play size={16} /> Iniciar execução
    </button>
  );
}

interface PropsAcao {
  s: Detalhe;
  aoVoltar: () => void;
  aoConcluir: () => void;
}

function Concluir({ s, aoVoltar, aoConcluir }: PropsAcao) {
  const { erro, setErro, enviando, executar } = useAcao(aoConcluir, "Exposição concluída e lançada no Mostruário.");
  const [mostruario, setMostruario] = useState<DadosMostruario>({ nome: "", quantidade: "" });
  const [local, setLocal] = useState("");
  const [observacao, setObservacao] = useState("");
  const [fotos, setFotos] = useState<File[]>([]);
  const [modo, setModo] = useState("obrigatoria");
  useEffect(() => {
    api<{ parametros: { foto_conclusao: string } }>("/api/exposicao/config").then((c) => setModo(c.parametros.foto_conclusao));
  }, []);
  return (
    <Bloco
      titulo="Concluir exposição"
      aoVoltar={aoVoltar}
      enviando={enviando}
      erro={erro}
      rotulo="Confirmar exposição"
      aoEnviar={(e) => {
        e.preventDefault();
        if (modo === "obrigatoria" && !fotos.length) return setErro("A foto da exposição é obrigatória");
        const form = new FormData();
        form.append("local", local);
        form.append("observacao", observacao);
        const problema = anexarMostruario(form, mostruario, !!s.area_peca_m2);
        if (problema) return setErro(problema);
        fotos.forEach((f) => form.append("fotos", f));
        executar(`/api/exposicao/solicitacoes/${s.id}/concluir`, form);
      }}
    >
      <CamposMostruario d={mostruario} setD={setMostruario} areaPeca={s.area_peca_m2} unidade={s.unidade_produto} />
      <label>
        Onde ficou exposto
        <input value={local} onChange={(e) => setLocal(e.target.value)} placeholder="Ex.: ilha 2, painel central" />
      </label>
      <label>
        Observação
        <textarea rows={2} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
      </label>
      {modo !== "dispensada" && (
        <label>
          Foto da exposição{modo === "obrigatoria" ? " *" : " (opcional)"}
          <span className="campo-foto">
            <Camera size={16} />
            <input type="file" accept="image/*,application/pdf" capture="environment" multiple onChange={(e) => setFotos(Array.from(e.target.files ?? []))} />
          </span>
        </label>
      )}
    </Bloco>
  );
}

function Prorrogar({ s, aoVoltar, aoConcluir }: PropsAcao) {
  const { erro, enviando, executar } = useAcao(aoConcluir, "Prazo alterado.");
  const [prazo, setPrazo] = useState(s.prazo);
  const [justificativa, setJustificativa] = useState("");
  return (
    <Bloco
      titulo="Alterar prazo"
      aoVoltar={aoVoltar}
      enviando={enviando}
      erro={erro}
      rotulo="Salvar prazo"
      aoEnviar={(e) => {
        e.preventDefault();
        executar(`/api/exposicao/solicitacoes/${s.id}/prorrogar`, { prazo, justificativa });
      }}
    >
      <label>
        Novo prazo
        <input type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} required />
      </label>
      <label>
        Justificativa *
        <input value={justificativa} onChange={(e) => setJustificativa(e.target.value)} required minLength={3} />
      </label>
    </Bloco>
  );
}

function Atribuir({ s, aoVoltar, aoConcluir }: PropsAcao) {
  const { erro, enviando, executar } = useAcao(aoConcluir, "Responsável definido.");
  const [lista, setLista] = useState<{ id: number; nome: string }[]>([]);
  const [resp, setResp] = useState(String(s.responsavel_id ?? ""));
  useEffect(() => {
    api<{ id: number; nome: string }[]>(`/api/exposicao/responsaveis?filial_id=${s.filial_id}`).then(setLista);
  }, [s.filial_id]);
  return (
    <Bloco
      titulo="Responsável pela exposição"
      aoVoltar={aoVoltar}
      enviando={enviando}
      erro={erro}
      rotulo="Salvar"
      aoEnviar={(e) => {
        e.preventDefault();
        executar(`/api/exposicao/solicitacoes/${s.id}/atribuir`, { responsavel_id: resp ? Number(resp) : null });
      }}
    >
      <label>
        Responsável
        <select value={resp} onChange={(e) => setResp(e.target.value)}>
          <option value="">(sem responsável)</option>
          {lista.map((u) => (
            <option key={u.id} value={u.id}>
              {u.nome}
            </option>
          ))}
        </select>
      </label>
    </Bloco>
  );
}

function Cancelar({ s, aoVoltar, aoConcluir }: PropsAcao) {
  const { erro, enviando, executar } = useAcao(aoConcluir, "Solicitação cancelada.");
  const [justificativa, setJustificativa] = useState("");
  return (
    <Bloco
      titulo="Cancelar solicitação"
      aoVoltar={aoVoltar}
      enviando={enviando}
      erro={erro}
      rotulo="Cancelar solicitação"
      perigo
      aoEnviar={(e) => {
        e.preventDefault();
        executar(`/api/exposicao/solicitacoes/${s.id}/cancelar`, { justificativa });
      }}
    >
      <p className="sutil">O produto volta para a fila de conferência.</p>
      <label>
        Justificativa *
        <input value={justificativa} onChange={(e) => setJustificativa(e.target.value)} required minLength={3} />
      </label>
    </Bloco>
  );
}
