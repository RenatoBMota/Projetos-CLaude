import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useConfirm } from "../context/ConfirmContext";
import { useToast } from "../context/ToastContext";
import { Button } from "../components/Button";
import { StatusBadgeItemProtocolo, StatusBadgeProtocolo } from "../components/StatusBadge";
import { nomeUnidade, type Protocolo, type TipoEventoProtocolo } from "../api/types";
import { formatarDataHora } from "../utils/formatar";

const LABEL_EVENTO: Record<TipoEventoProtocolo, string> = {
  IMPORTACAO: "Importação da planilha",
  CONFIRMACAO_RECEBIMENTO: "Recebimento confirmado",
  CORRECAO: "Correção",
  ESTORNO: "Estorno",
  CANCELAMENTO_PROTOCOLO: "Protocolo cancelado",
  CANCELAMENTO_ITEM: "Item cancelado",
};

export function ProtocoloDetalhe() {
  const { id } = useParams<{ id: string }>();
  const { usuario } = useAuth();
  const { promptText } = useConfirm();
  const { mostrarToast } = useToast();
  const [protocolo, setProtocolo] = useState<Protocolo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [acaoAtiva, setAcaoAtiva] = useState<string | null>(null);
  const [quantidades, setQuantidades] = useState<Record<string, string>>({});

  const podeConfirmarRecebimento =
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

  function confirmarRecebimento(itemId: string) {
    const valor = Number(quantidades[itemId]);
    if (!Number.isInteger(valor) || valor <= 0) {
      setErro("Informe uma quantidade válida (inteiro maior que zero) para confirmar o recebimento.");
      return;
    }
    acao(
      `confirmar-${itemId}`,
      async () => {
        await api.post(`/protocolos/itens/${itemId}/recebimento`, { quantidade: valor });
        setQuantidades((prev) => ({ ...prev, [itemId]: "" }));
      },
      "Recebimento confirmado.",
    );
  }

  async function cancelarItem(itemId: string) {
    const justificativa = await promptText({
      titulo: "Cancelar item",
      mensagem: "Essa ação não pode ser desfeita.",
      label: "Justificativa",
      placeholder: "Motivo do cancelamento...",
      textoConfirmar: "Cancelar item",
    });
    if (!justificativa) return;
    acao(`cancelar-${itemId}`, () => api.post(`/protocolos/itens/${itemId}/cancelar`, { justificativa }), "Item cancelado.");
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
  const podeMexerNoItem = (statusItem: string) => p.status !== "CANCELADO" && statusItem !== "CANCELADO" && statusItem !== "ATENDIDO";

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
        <table>
          <thead>
            <tr>
              <th>Código</th><th>Descrição</th><th>Solicitado</th><th>Atendido</th><th>Pendente</th><th>Status</th>
              {p.tipo === "AJUSTE_GERENCIAL" && <th>Confirmar recebimento</th>}
              {podeCancelar && <th></th>}
            </tr>
          </thead>
          <tbody>
            {p.itens.map((item) => (
              <tr key={item.id}>
                <td>{item.codigoInterno}</td>
                <td>{item.descricao}</td>
                <td>{item.quantidadeSolicitada}</td>
                <td>{item.quantidadeAtendida}</td>
                <td>{item.quantidadePendente}</td>
                <td><StatusBadgeItemProtocolo status={item.status} /></td>
                {p.tipo === "AJUSTE_GERENCIAL" && (
                  <td>
                    {podeConfirmarRecebimento && podeMexerNoItem(item.status) ? (
                      <div style={{ display: "flex", gap: 6 }}>
                        <input
                          type="number"
                          style={{ width: 70 }}
                          placeholder="Qtd"
                          value={quantidades[item.id] ?? ""}
                          onChange={(e) => setQuantidades((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        />
                        <Button
                          loading={acaoAtiva === `confirmar-${item.id}`}
                          disabled={acaoAtiva !== null}
                          onClick={() => confirmarRecebimento(item.id)}
                        >
                          Confirmar
                        </Button>
                      </div>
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
                        onClick={() => cancelarItem(item.id)}
                      >
                        Cancelar item
                      </Button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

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
