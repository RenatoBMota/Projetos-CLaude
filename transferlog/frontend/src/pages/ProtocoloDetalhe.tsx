import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useConfirm } from "../context/ConfirmContext";
import { useToast } from "../context/ToastContext";
import { Button } from "../components/Button";
import { StatusBadgeItemProtocolo, StatusBadgeProtocolo } from "../components/StatusBadge";
import {
  nomeUnidade,
  type Protocolo,
  type ProtocoloItem,
  type StatusTratativa,
  type TipoDivergencia,
  type TipoEventoProtocolo,
} from "../api/types";
import { formatarDataHora } from "../utils/formatar";

const LABEL_EVENTO: Record<TipoEventoProtocolo, string> = {
  IMPORTACAO: "Importação da planilha",
  CONFIRMACAO_RECEBIMENTO: "Recebimento confirmado",
  CORRECAO: "Correção",
  ESTORNO: "Estorno",
  CANCELAMENTO_PROTOCOLO: "Protocolo cancelado",
  CANCELAMENTO_ITEM: "Item cancelado",
};

const LABEL_TRATATIVA: Record<StatusTratativa, string> = {
  ABERTA: "Aberta",
  EM_ANDAMENTO: "Em andamento",
  RESOLVIDA: "Resolvida",
};

const LABEL_DIVERGENCIA: Record<TipoDivergencia, string> = {
  FALTOU: "Faltou",
  SOBROU: "Sobrou",
  QUEBRADO: "Quebrado",
  PRODUTO_ERRADO: "Produto errado",
};

interface DivergenciaLinha {
  tipo: TipoDivergencia | "";
  qtd: string;
  obs: string;
}

function TratativaBlocoProtocolo({
  protocolo,
  carregando,
  acao,
}: {
  protocolo: Protocolo;
  carregando: boolean;
  acao: (chave: string, fn: () => Promise<unknown>, mensagemSucesso: string) => Promise<void>;
}) {
  const { usuario } = useAuth();
  const podeEditar = usuario && ["SUPERVISOR", "ADMINISTRADOR", "AUDITORIA"].includes(usuario.perfil);
  const [status, setStatus] = useState<StatusTratativa>(protocolo.tratativaStatus ?? "ABERTA");
  const [prazo, setPrazo] = useState(protocolo.tratativaPrazo ? protocolo.tratativaPrazo.slice(0, 10) : "");
  const [observacao, setObservacao] = useState(protocolo.tratativaObservacao ?? "");

  if (!podeEditar) {
    return (
      <div className="card">
        <h2>Tratativa da divergência</h2>
        <p>
          Status: <strong>{LABEL_TRATATIVA[protocolo.tratativaStatus ?? "ABERTA"]}</strong>
          {" — "}Responsável: <strong>{protocolo.tratativaResponsavel?.nome ?? "Ninguém assumiu ainda"}</strong>
        </p>
        {protocolo.tratativaObservacao && <p>{protocolo.tratativaObservacao}</p>}
      </div>
    );
  }

  return (
    <div className="card">
      <h2>Tratativa da divergência</h2>
      <div className="form-row">
        <div className="field">
          <label>Status</label>
          <select value={status} onChange={(e) => setStatus(e.target.value as StatusTratativa)}>
            {(Object.keys(LABEL_TRATATIVA) as StatusTratativa[]).map((s) => (
              <option key={s} value={s}>{LABEL_TRATATIVA[s]}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Prazo de resolução</label>
          <input type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} />
        </div>
        <div className="field">
          <label>Responsável atual</label>
          <strong>{protocolo.tratativaResponsavel?.nome ?? "Ninguém assumiu ainda"}</strong>
        </div>
      </div>
      <div className="field">
        <label>Observação</label>
        <input value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="O que está sendo feito para resolver..." />
      </div>
      <Button
        className="primary"
        style={{ marginTop: 12 }}
        loading={carregando}
        onClick={() =>
          acao(
            "tratativa",
            () =>
              api.patch(`/protocolos/${protocolo.id}/tratativa`, {
                status,
                prazo: prazo || undefined,
                observacao: observacao || undefined,
              }),
            "Tratativa salva.",
          )
        }
      >
        Salvar tratativa (assume como responsável)
      </Button>
    </div>
  );
}

export function ProtocoloDetalhe() {
  const { id } = useParams<{ id: string }>();
  const { usuario } = useAuth();
  const { promptText } = useConfirm();
  const { mostrarToast } = useToast();
  const [protocolo, setProtocolo] = useState<Protocolo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [acaoAtiva, setAcaoAtiva] = useState<string | null>(null);
  const [divergencias, setDivergencias] = useState<Record<string, DivergenciaLinha>>({});

  const podeLiberar =
    usuario?.perfil === "CONFERENTE" || usuario?.perfil === "OPERADOR" || usuario?.perfil === "SUPERVISOR" || usuario?.perfil === "ADMINISTRADOR";
  const podeCancelar = usuario?.perfil === "SUPERVISOR" || usuario?.perfil === "ADMINISTRADOR";

  async function recarregar() {
    if (!id) return;
    const dados = await api.get<Protocolo>(`/protocolos/${id}`);
    setProtocolo(dados);
  }

  useEffect(() => {
    recarregar().catch((err) => setErro(err.message));
  }, [id]);

  async function acao<T>(chave: string, fn: () => Promise<T>, mensagemSucesso: string) {
    setErro(null);
    setAcaoAtiva(chave);
    try {
      await fn();
      await recarregar();
      mostrarToast(mensagemSucesso);
    } catch (err) {
      const mensagem = err instanceof ApiError ? err.message : "Erro ao executar ação";
      setErro(mensagem);
      mostrarToast(mensagem, "erro");
    } finally {
      setAcaoAtiva(null);
    }
  }

  function atualizarDivergencia(itemId: string, patch: Partial<DivergenciaLinha>) {
    setDivergencias((prev) => {
      const atual: DivergenciaLinha = prev[itemId] ?? { tipo: "", qtd: "", obs: "" };
      return { ...prev, [itemId]: { ...atual, ...patch } };
    });
  }

  function liberarTodos() {
    if (!id) return;
    const entradas = Object.entries(divergencias).filter(([, linha]) => linha.tipo);
    for (const [, linha] of entradas) {
      const qtd = Number(linha.qtd);
      if (!Number.isInteger(qtd) || qtd <= 0) {
        setErro("Informe uma quantidade divergente válida (inteiro maior que zero) para cada item com divergência.");
        return;
      }
    }
    acao(
      "liberar",
      async () => {
        await api.post(`/protocolos/${id}/liberar`, {
          divergencias: entradas.map(([protocoloItemId, linha]) => ({
            protocoloItemId,
            divergenciaTipo: linha.tipo,
            divergenciaQtd: Number(linha.qtd),
            divergenciaObs: linha.obs || undefined,
          })),
        });
        setDivergencias({});
      },
      "Itens liberados.",
    );
  }

  async function cancelarItem(item: ProtocoloItem) {
    const temSaldo = item.quantidadeAtendida > 0 && item.quantidadePendente > 0;
    const justificativa = await promptText({
      titulo: temSaldo ? "Cancelar saldo pendente" : "Cancelar item",
      mensagem: temSaldo
        ? `Isso cancela as ${item.quantidadePendente} unidade(s) deste item que ainda não foram faturadas. As ${item.quantidadeAtendida} já atendidas continuam registradas normalmente. Essa ação não pode ser desfeita.`
        : "Essa ação não pode ser desfeita.",
      label: "Justificativa",
      placeholder: temSaldo ? "Motivo (ex: fornecedor não entregará o restante)..." : "Motivo do cancelamento...",
      textoConfirmar: temSaldo ? "Cancelar saldo" : "Cancelar item",
    });
    if (!justificativa) return;
    acao(
      `cancelar-${item.id}`,
      () => api.post(`/protocolos/itens/${item.id}/cancelar`, { justificativa }),
      temSaldo ? "Saldo cancelado." : "Item cancelado.",
    );
  }

  async function cancelarProtocolo() {
    if (!id) return;
    const justificativa = await promptText({
      titulo: "Cancelar protocolo",
      mensagem: "Essa ação cancela o protocolo inteiro e não pode ser desfeita.",
      label: "Justificativa",
      placeholder: "Motivo do cancelamento...",
      textoConfirmar: "Cancelar protocolo",
    });
    if (!justificativa) return;
    acao("protocolo", () => api.post(`/protocolos/${id}/cancelar`, { justificativa }), "Protocolo cancelado.");
  }

  if (erro && !protocolo) return <div className="error-box">{erro}</div>;
  if (!protocolo) return <p>Carregando...</p>;

  const p = protocolo;
  const podeMexerNoItem = (statusItem: string) =>
    p.status !== "CANCELADO" && statusItem !== "CANCELADO" && statusItem !== "ATENDIDO" && statusItem !== "DIVERGENTE";
  const itensLiberaveis = p.itens.filter((item) => podeMexerNoItem(item.status));
  const temDivergenciaAberta = p.itens.some((item) => item.divergenciaTipo);

  return (
    <div>
      <h1>Protocolo {p.numero}</h1>
      {erro && <div className="error-box">{erro}</div>}

      <div className="card">
        <div className="form-row">
          <div className="field"><label>Tipo</label><strong>{p.tipo === "PEDIDO" ? "Sugestão de pedido" : "Ajuste gerencial"}</strong></div>
          <div className="field"><label>Origem</label><strong>{nomeUnidade(p.origem)}</strong></div>
          <div className="field"><label>Destino</label><strong>{nomeUnidade(p.destino)}</strong></div>
          <div className="field"><label>Responsável</label><strong>{p.responsavel.nome}</strong></div>
          <div className="field"><label>Criado em</label><strong>{formatarDataHora(p.createdAt)}</strong></div>
          <div className="field"><label>Status</label><StatusBadgeProtocolo status={p.status} /></div>
        </div>
        {p.importacao && (
          <p style={{ marginTop: 12, color: "var(--text-muted)" }}>
            Importado de <strong>{p.importacao.nomeArquivoOriginal}</strong> — {p.importacao.totalLinhas} linha(s) válida(s),{" "}
            {p.importacao.quantidadeTotalSolicitada} unidade(s) solicitada(s).
            {p.importacao.resultadoValidacao.length > 0 && (
              <> {p.importacao.resultadoValidacao.length} linha(s) foram ignoradas por inconsistência na planilha original.</>
            )}
          </p>
        )}
        {p.transferenciasConciliadas && p.transferenciasConciliadas.length > 0 && (
          <p style={{ marginTop: 12, color: "var(--text-muted)" }}>
            Conciliado pela(s) NF:{" "}
            {p.transferenciasConciliadas.map((t, i) => (
              <span key={t.id}>
                {i > 0 && ", "}
                <Link to={`/transferencias/${t.id}`}>{t.numeroNF}/{t.serie}</Link>
              </span>
            ))}
          </p>
        )}
        {podeCancelar && p.status !== "CANCELADO" && p.status !== "CONCLUIDO" && (
          <div className="actions">
            <Button
              className="danger"
              loading={acaoAtiva === "protocolo"}
              disabled={acaoAtiva !== null}
              onClick={cancelarProtocolo}
            >
              Cancelar protocolo
            </Button>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Produtos</h2>
        {p.tipo === "AJUSTE_GERENCIAL" && (
          <p style={{ color: "var(--text-muted)", marginTop: -8 }}>
            Ao liberar, todo item sem divergência marcada é considerado recebido exatamente como solicitado.
          </p>
        )}
        <table>
          <thead>
            <tr>
              <th>Código</th><th>Descrição</th><th>Solicitado</th><th>Atendido</th><th>Pendente</th><th>Status</th>
              {p.tipo === "AJUSTE_GERENCIAL" && <th>Divergência</th>}
              {podeCancelar && <th></th>}
            </tr>
          </thead>
          <tbody>
            {p.itens.map((item) => {
              const linha = divergencias[item.id] ?? { tipo: "", qtd: "", obs: "" };
              return (
                <tr key={item.id}>
                  <td>{item.codigoInterno}</td>
                  <td>{item.descricao}</td>
                  <td>{item.quantidadeSolicitada}</td>
                  <td>{item.quantidadeAtendida}</td>
                  <td>{item.quantidadePendente}</td>
                  <td><StatusBadgeItemProtocolo status={item.status} quantidadeAtendida={item.quantidadeAtendida} /></td>
                  {p.tipo === "AJUSTE_GERENCIAL" && (
                    <td>
                      {podeLiberar && podeMexerNoItem(item.status) ? (
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <select
                            value={linha.tipo}
                            onChange={(e) => atualizarDivergencia(item.id, { tipo: e.target.value as TipoDivergencia | "" })}
                          >
                            <option value="">Sem divergência</option>
                            <option value="FALTOU">Faltou</option>
                            <option value="SOBROU">Sobrou</option>
                            <option value="QUEBRADO">Quebrado</option>
                            <option value="PRODUTO_ERRADO">Produto errado</option>
                          </select>
                          <input
                            type="number"
                            style={{ width: 70 }}
                            placeholder="Qtd"
                            disabled={!linha.tipo}
                            value={linha.qtd}
                            onChange={(e) => atualizarDivergencia(item.id, { qtd: e.target.value })}
                          />
                          <input
                            style={{ width: 160 }}
                            placeholder="Observação"
                            disabled={!linha.tipo}
                            value={linha.obs}
                            onChange={(e) => atualizarDivergencia(item.id, { obs: e.target.value })}
                          />
                        </div>
                      ) : item.divergenciaTipo ? (
                        `${LABEL_DIVERGENCIA[item.divergenciaTipo]} (${item.divergenciaQtd})${item.divergenciaObs ? ` — ${item.divergenciaObs}` : ""}`
                      ) : (
                        "—"
                      )}
                    </td>
                  )}
                  {podeCancelar && (
                    <td>
                      {podeMexerNoItem(item.status) && (
                        <Button
                          className="danger"
                          loading={acaoAtiva === `cancelar-${item.id}`}
                          disabled={acaoAtiva !== null}
                          onClick={() => cancelarItem(item)}
                        >
                          {item.quantidadeAtendida > 0 && item.quantidadePendente > 0 ? "Cancelar saldo" : "Cancelar item"}
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {p.tipo === "AJUSTE_GERENCIAL" && podeLiberar && itensLiberaveis.length > 0 && (
          <div className="actions">
            <Button
              className="primary"
              loading={acaoAtiva === "liberar"}
              disabled={acaoAtiva !== null}
              onClick={liberarTodos}
            >
              Liberar todos os itens pendentes
            </Button>
          </div>
        )}
      </div>

      {p.tipo === "AJUSTE_GERENCIAL" && temDivergenciaAberta && (
        <TratativaBlocoProtocolo protocolo={p} carregando={acaoAtiva === "tratativa"} acao={acao} />
      )}

      <div className="card">
        <h2>Histórico</h2>
        <table>
          <thead><tr><th>Data</th><th>Evento</th><th>Usuário</th><th>Observação</th></tr></thead>
          <tbody>
            {(p.historico ?? []).map((h) => (
              <tr key={h.id}>
                <td>{formatarDataHora(h.dataHora)}</td>
                <td>{LABEL_EVENTO[h.tipo]}</td>
                <td>{h.usuario.nome}</td>
                <td>{h.observacao ?? "—"}</td>
              </tr>
            ))}
            {(p.historico ?? []).length === 0 && (
              <tr><td colSpan={4} style={{ color: "var(--text-muted)" }}>Sem eventos registrados.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
