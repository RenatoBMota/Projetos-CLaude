import { useEffect, useState, type DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { nomeUnidade, type Prioridade, type Protocolo, type ResultadoConciliacao, type Unidade } from "../api/types";
import { formatarData, formatarDataHora } from "../utils/formatar";
import { Button } from "../components/Button";
import { useToast } from "../context/ToastContext";

interface NfeItemEditavel {
  codigoInterno: string;
  descricao: string;
  ncm: string;
  cfop: string;
  quantidade: number;
}

interface ResumoResponse {
  nfe: {
    numeroNF: string;
    serie: string;
    numeroPedido: string;
    emitenteCnpj: string;
    destinatarioCnpj: string;
    dataEmissao: string;
    dataEmissaoConfiavel: boolean;
    valorTotal: number;
    qtdVolumes: number;
    pesoBruto: number;
    itens: NfeItemEditavel[];
  };
  origem: Unidade;
  destino: Unidade;
  prazoHoras: number;
  qtdSku: number;
  qtdItensTotal: number;
  arquivoPath: string;
  fonte: "XML" | "PDF_OCR";
}

interface TransferenciaCriada {
  id: string;
  conciliacao: ResultadoConciliacao | null;
}

export function UploadNota() {
  const navigate = useNavigate();
  const { mostrarToast } = useToast();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [resumo, setResumo] = useState<ResumoResponse | null>(null);
  const [campos, setCampos] = useState({ numeroNF: "", serie: "", numeroPedido: "", valorTotal: 0, qtdVolumes: 0, pesoBruto: 0 });
  const [dataPedido, setDataPedido] = useState("");
  const [prioridade, setPrioridade] = useState<Prioridade>("NORMAL");
  const [itens, setItens] = useState<NfeItemEditavel[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [protocolosAbertos, setProtocolosAbertos] = useState<Protocolo[]>([]);
  const [protocoloId, setProtocoloId] = useState("");

  useEffect(() => {
    if (!resumo) {
      setProtocolosAbertos([]);
      setProtocoloId("");
      return;
    }
    api
      .get<Protocolo[]>(`/protocolos/abertos?origemId=${resumo.origem.id}&destinoId=${resumo.destino.id}`)
      .then((lista) => {
        setProtocolosAbertos(lista);
        setProtocoloId(lista.length === 1 ? lista[0].id : "");
      })
      .catch(() => setProtocolosAbertos([]));
  }, [resumo]);

  const protocoloSelecionado = protocolosAbertos.find((p) => p.id === protocoloId) ?? null;

  interface ItemComSituacao extends NfeItemEditavel {
    situacao: "Corresponde" | "Excedente" | "Fora do protocolo";
    itemProtocolo?: Protocolo["itens"][number];
  }

  function previaConciliacao(protocolo: Protocolo): ItemComSituacao[] {
    return itens.map((item) => {
      const itemProtocolo = protocolo.itens.find((i) => i.codigoInterno === item.codigoInterno);
      if (!itemProtocolo) {
        return { ...item, situacao: "Fora do protocolo" };
      }
      const excedente = item.quantidade > itemProtocolo.quantidadePendente;
      return { ...item, situacao: excedente ? "Excedente" : "Corresponde", itemProtocolo };
    });
  }

  async function lerNf(file: File) {
    setErro(null);
    setCarregando(true);
    try {
      const formData = new FormData();
      formData.append("arquivo", file);
      const dados = await api.upload<ResumoResponse>("/transferencias/resumo", formData);
      setResumo(dados);
      setCampos({
        numeroNF: dados.nfe.numeroNF,
        serie: dados.nfe.serie,
        numeroPedido: dados.nfe.numeroPedido,
        valorTotal: dados.nfe.valorTotal,
        qtdVolumes: dados.nfe.qtdVolumes,
        pesoBruto: dados.nfe.pesoBruto,
      });
      setDataPedido("");
      setItens(dados.nfe.itens);
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : "Não foi possível ler o arquivo");
    } finally {
      setCarregando(false);
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) {
      setArquivo(file);
      lerNf(file);
    }
  }

  function atualizarItem(index: number, patch: Partial<NfeItemEditavel>) {
    setItens((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function adicionarItem() {
    setItens((prev) => [...prev, { codigoInterno: "", descricao: "", ncm: "", cfop: "", quantidade: 1 }]);
  }

  function removerItem(index: number) {
    setItens((prev) => prev.filter((_, i) => i !== index));
  }

  function validarFormulario(): string | null {
    if (!dataPedido) {
      return "Informe a data do pedido antes de criar a transferência.";
    }
    if (itens.length === 0) {
      return "Adicione ao menos um item antes de criar a transferência.";
    }
    const itemInvalido = itens.some(
      (item) =>
        !item.codigoInterno.trim() ||
        !item.descricao.trim() ||
        !item.ncm.trim() ||
        !item.cfop.trim() ||
        !Number.isInteger(item.quantidade) ||
        item.quantidade <= 0,
    );
    if (itemInvalido) {
      return "Preencha código, descrição, NCM, CFOP e uma quantidade válida (inteiro maior que zero) em todos os itens.";
    }
    return null;
  }

  function prazoPrevistoPreview(): Date | null {
    if (!dataPedido || !resumo) return null;
    return new Date(new Date(dataPedido).getTime() + resumo.prazoHoras * 60 * 60 * 1000);
  }

  async function criarTransferencia() {
    if (!resumo) return;
    const erroValidacao = validarFormulario();
    if (erroValidacao) {
      setErro(erroValidacao);
      return;
    }
    setErro(null);
    setCarregando(true);
    try {
      const transferencia = await api.post<TransferenciaCriada>("/transferencias", {
        arquivoPath: resumo.arquivoPath,
        numeroNF: campos.numeroNF,
        serie: campos.serie,
        numeroPedido: campos.numeroPedido,
        emitenteCnpj: resumo.nfe.emitenteCnpj,
        destinatarioCnpj: resumo.nfe.destinatarioCnpj,
        dataPedido: new Date(dataPedido).toISOString(),
        dataEmissao: resumo.nfe.dataEmissao,
        dataEmissaoConfiavel: resumo.nfe.dataEmissaoConfiavel,
        valorTotal: campos.valorTotal,
        qtdVolumes: campos.qtdVolumes,
        pesoBruto: campos.pesoBruto,
        prioridade,
        itens,
        protocoloId: protocoloId || undefined,
      });
      const conciliacao = transferencia.conciliacao;
      if (conciliacao) {
        const foraTexto =
          conciliacao.itensForaDoProtocolo.length > 0
            ? ` ${conciliacao.itensForaDoProtocolo.length} item(ns) da NF não pertence(m) ao protocolo.`
            : "";
        mostrarToast(
          `Transferência criada e protocolo ${conciliacao.protocoloNumero} conciliado: ${conciliacao.itensAtendidos.length} item(ns) atualizado(s).${foraTexto}`,
        );
      } else {
        mostrarToast(`Transferência do pedido ${campos.numeroPedido} criada com sucesso.`);
      }
      navigate(`/transferencias/${transferencia.id}`);
    } catch (err) {
      const mensagem = err instanceof ApiError ? err.message : "Não foi possível criar a transferência";
      setErro(mensagem);
      mostrarToast(mensagem, "erro");
    } finally {
      setCarregando(false);
    }
  }

  if (resumo) {
    const isOcr = resumo.fonte === "PDF_OCR";
    return (
      <div>
        <h1>Resumo da NF</h1>
        {erro && <div className="error-box">{erro}</div>}
        {isOcr && (
          <div className="error-box" style={{ background: "var(--warn-bg)", color: "var(--warn)" }}>
            Dados extraídos de PDF por OCR — menos confiável que o XML. Revise e corrija os campos
            abaixo antes de confirmar.
          </div>
        )}
        <div className="card">
          <div className="form-row">
            <div className="field">
              <label>NF</label>
              <input value={campos.numeroNF} onChange={(e) => setCampos((c) => ({ ...c, numeroNF: e.target.value }))} />
            </div>
            <div className="field">
              <label>Série</label>
              <input value={campos.serie} onChange={(e) => setCampos((c) => ({ ...c, serie: e.target.value }))} />
            </div>
            <div className="field">
              <label>Pedido</label>
              <input value={campos.numeroPedido} onChange={(e) => setCampos((c) => ({ ...c, numeroPedido: e.target.value }))} />
            </div>
            <div className="field"><label>Origem</label><strong>{nomeUnidade(resumo.origem)}</strong></div>
            <div className="field"><label>Destino</label><strong>{nomeUnidade(resumo.destino)}</strong></div>
          </div>
          <div className="form-row">
            <div className="field">
              <label>Data do Pedido *</label>
              <input
                type="datetime-local"
                value={dataPedido}
                onChange={(e) => setDataPedido(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Data de emissão da NF (faturamento)</label>
              <strong>
                {resumo.nfe.dataEmissaoConfiavel
                  ? formatarDataHora(resumo.nfe.dataEmissao)
                  : formatarData(resumo.nfe.dataEmissao)}
              </strong>
            </div>
            <div className="field">
              <label>
                Prazo previsto ({prioridade === "URGENTE" ? "urgente: mesmo dia útil até 18h" : `SLA: ${resumo.prazoHoras}h a partir do pedido`})
              </label>
              <strong>
                {prioridade === "URGENTE"
                  ? "Calculado ao criar (mesmo dia útil, ou o próximo, sempre até 18h)"
                  : (() => {
                      const preview = prazoPrevistoPreview();
                      return preview ? formatarDataHora(preview) : "Informe a data do pedido";
                    })()}
              </strong>
            </div>
            <div className="field">
              <label>Prioridade</label>
              <select value={prioridade} onChange={(e) => setPrioridade(e.target.value as Prioridade)}>
                <option value="NORMAL">Normal</option>
                <option value="URGENTE">Urgente</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label>Valor</label>
              <input
                type="number"
                step="0.01"
                value={campos.valorTotal}
                onChange={(e) => setCampos((c) => ({ ...c, valorTotal: Number(e.target.value) }))}
              />
            </div>
            <div className="field">
              <label>Volumes</label>
              <input
                type="number"
                value={campos.qtdVolumes}
                onChange={(e) => setCampos((c) => ({ ...c, qtdVolumes: Number(e.target.value) }))}
              />
            </div>
            <div className="field">
              <label>Peso (kg)</label>
              <input
                type="number"
                step="0.01"
                value={campos.pesoBruto}
                onChange={(e) => setCampos((c) => ({ ...c, pesoBruto: Number(e.target.value) }))}
              />
            </div>
            <div className="field"><label>SKUs</label><strong>{itens.length}</strong></div>
            <div className="field"><label>Itens totais</label><strong>{itens.reduce((a, i) => a + i.quantidade, 0)}</strong></div>
          </div>
        </div>
        <div className="card">
          <h2>Produtos</h2>
          {itens.length === 0 && (
            <p style={{ color: "var(--text-muted)" }}>
              Nenhum item foi identificado automaticamente. Adicione manualmente abaixo.
            </p>
          )}
          <table>
            <thead>
              <tr><th>Código</th><th>Descrição</th><th>NCM</th><th>CFOP</th><th>Qtd</th><th></th></tr>
            </thead>
            <tbody>
              {itens.map((item, index) => (
                <tr key={index}>
                  <td><input style={{ width: 90 }} value={item.codigoInterno} onChange={(e) => atualizarItem(index, { codigoInterno: e.target.value })} /></td>
                  <td><input style={{ width: 220 }} value={item.descricao} onChange={(e) => atualizarItem(index, { descricao: e.target.value })} /></td>
                  <td><input style={{ width: 90 }} value={item.ncm} onChange={(e) => atualizarItem(index, { ncm: e.target.value })} /></td>
                  <td><input style={{ width: 70 }} value={item.cfop} onChange={(e) => atualizarItem(index, { cfop: e.target.value })} /></td>
                  <td><input style={{ width: 70 }} type="number" value={item.quantidade} onChange={(e) => atualizarItem(index, { quantidade: Number(e.target.value) })} /></td>
                  <td><button className="danger" onClick={() => removerItem(index)}>Remover</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button style={{ marginTop: 12 }} onClick={adicionarItem}>+ Adicionar item</button>
        </div>
        {protocolosAbertos.length > 0 && (
          <div className="card">
            <h2>Vincular a um protocolo</h2>
            <div className="field" style={{ maxWidth: 420 }}>
              <label>Protocolo em aberto para esta rota (opcional)</label>
              <select value={protocoloId} onChange={(e) => setProtocoloId(e.target.value)}>
                <option value="">Nenhum — transferência avulsa</option>
                {protocolosAbertos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.numero} — {p.itens.filter((i) => i.status !== "CANCELADO").length} item(ns) pendente(s)
                  </option>
                ))}
              </select>
            </div>
            {protocoloSelecionado && (
              <>
                <p style={{ color: "var(--text-muted)", marginTop: 12 }}>
                  Ao confirmar, os produtos abaixo serão conciliados com o protocolo {protocoloSelecionado.numero}.
                </p>
                <table>
                  <thead>
                    <tr><th>Código</th><th>Descrição</th><th>Qtd na NF</th><th>Pendente no protocolo</th><th>Situação</th></tr>
                  </thead>
                  <tbody>
                    {previaConciliacao(protocoloSelecionado).map((item, index) => (
                      <tr key={index}>
                        <td>{item.codigoInterno}</td>
                        <td>{item.descricao}</td>
                        <td>{item.quantidade}</td>
                        <td>{item.itemProtocolo ? item.itemProtocolo.quantidadePendente : "—"}</td>
                        <td>
                          <span
                            className={`badge ${
                              item.situacao === "Corresponde" ? "ok" : item.situacao === "Excedente" ? "warn" : "neutral"
                            }`}
                          >
                            {item.situacao}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        )}
        <div className="actions">
          <Button className="primary" loading={carregando} disabled={itens.length === 0 || !dataPedido} onClick={criarTransferencia}>
            Criar Transferência
          </Button>
          <button onClick={() => { setResumo(null); setArquivo(null); }}>Cancelar</button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h1>Upload de Nota</h1>
      {erro && <div className="error-box">{erro}</div>}
      <div
        className={`dropzone ${dragOver ? "dragover" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <p>Arraste o XML ou PDF da NF-e aqui</p>
        <p style={{ margin: "12px 0" }}>ou</p>
        <input
          type="file"
          accept=".xml,.pdf,text/xml,application/xml,application/pdf"
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            setArquivo(file);
            if (file) lerNf(file);
          }}
        />
        {arquivo && <p style={{ marginTop: 12 }}>{arquivo.name}</p>}
      </div>
      {carregando && <p style={{ marginTop: 12 }}>Lendo NF... (PDFs podem levar alguns segundos, pois usam OCR)</p>}
    </div>
  );
}
