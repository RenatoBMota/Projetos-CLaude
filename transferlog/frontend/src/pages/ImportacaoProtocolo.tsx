import { useEffect, useState, type DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { nomeUnidade, type PreviaImportacaoProtocolo, type Protocolo, type TipoProtocolo, type Unidade } from "../api/types";
import { Button } from "../components/Button";
import { Tabs } from "../components/Tabs";
import { PROTOCOLOS_TABS } from "../navTabs";
import { useToast } from "../context/ToastContext";

export function ImportacaoProtocolo() {
  const navigate = useNavigate();
  const { mostrarToast } = useToast();
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [tipo, setTipo] = useState<TipoProtocolo>("PEDIDO");
  const [origemId, setOrigemId] = useState("");
  const [destinoId, setDestinoId] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [previa, setPrevia] = useState<PreviaImportacaoProtocolo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    api.get<Unidade[]>("/unidades").then(setUnidades).catch(() => {});
  }, []);

  async function lerPlanilha(file: File) {
    setErro(null);
    setCarregando(true);
    try {
      const formData = new FormData();
      formData.append("arquivo", file);
      const dados = await api.upload<PreviaImportacaoProtocolo>("/protocolos/previa", formData);
      setPrevia(dados);
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : "Não foi possível ler a planilha");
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
      lerPlanilha(file);
    }
  }

  async function confirmarImportacao() {
    if (!previa) return;
    if (!origemId || !destinoId) {
      setErro("Selecione a filial de origem e a de destino.");
      return;
    }
    if (origemId === destinoId) {
      setErro("Origem e destino não podem ser a mesma filial.");
      return;
    }
    if (previa.linhas.length === 0) {
      setErro("Não há itens válidos nesta planilha para importar.");
      return;
    }
    setErro(null);
    setCarregando(true);
    try {
      const protocolo = await api.post<Protocolo>("/protocolos", {
        tipo,
        origemId,
        destinoId,
        arquivoPath: previa.arquivoPath,
        arquivoNomeOriginal: previa.arquivoNomeOriginal,
        totalLinhas: previa.totalLinhas,
        quantidadeTotalSolicitada: previa.quantidadeTotalSolicitada,
        erros: previa.erros,
        linhas: previa.linhas,
      });
      mostrarToast(`Protocolo ${protocolo.numero} criado com sucesso.`);
      navigate(`/protocolos/${protocolo.id}`);
    } catch (err) {
      const mensagem = err instanceof ApiError ? err.message : "Não foi possível criar o protocolo";
      setErro(mensagem);
      mostrarToast(mensagem, "erro");
    } finally {
      setCarregando(false);
    }
  }

  if (previa) {
    return (
      <div>
        <h1>Prévia da importação</h1>
        {erro && <div className="error-box">{erro}</div>}
        <div className="card">
          <div className="form-row">
            <div className="field">
              <label>Tipo de operação *</label>
              <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoProtocolo)}>
                <option value="PEDIDO">Sugestão de pedido (concilia com NF)</option>
                <option value="AJUSTE_GERENCIAL">Ajuste gerencial (confirmação manual)</option>
              </select>
            </div>
            <div className="field">
              <label>Filial de origem *</label>
              <select value={origemId} onChange={(e) => setOrigemId(e.target.value)}>
                <option value="">Selecione...</option>
                {unidades.map((u) => (
                  <option key={u.id} value={u.id}>{nomeUnidade(u)}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Filial de destino *</label>
              <select value={destinoId} onChange={(e) => setDestinoId(e.target.value)}>
                <option value="">Selecione...</option>
                {unidades.map((u) => (
                  <option key={u.id} value={u.id}>{nomeUnidade(u)}</option>
                ))}
              </select>
            </div>
            <div className="field"><label>Arquivo</label><strong>{previa.arquivoNomeOriginal}</strong></div>
            <div className="field"><label>Linhas válidas</label><strong>{previa.totalLinhas}</strong></div>
            <div className="field"><label>Qtd. total solicitada</label><strong>{previa.quantidadeTotalSolicitada}</strong></div>
          </div>
        </div>

        {previa.erros.length > 0 && (
          <div className="error-box">
            <strong>{previa.erros.length} inconsistência(s) encontrada(s) — essas linhas não serão importadas:</strong>
            <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>
              {previa.erros.map((e, i) => (<li key={i}>{e}</li>))}
            </ul>
          </div>
        )}

        {previa.avisos && previa.avisos.length > 0 && (
          <div className="warning-box">
            <strong>{previa.avisos.length} aviso(s) — essas linhas foram importadas mesmo assim:</strong>
            <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>
              {previa.avisos.map((a, i) => (<li key={i}>{a}</li>))}
            </ul>
          </div>
        )}

        <div className="card">
          <h2>Produtos</h2>
          <table>
            <thead>
              <tr><th>Linha</th><th>Código</th><th>Descrição</th><th>Quantidade</th></tr>
            </thead>
            <tbody>
              {previa.linhas.map((l) => (
                <tr key={l.linha}>
                  <td>{l.linha}</td>
                  <td>{l.codigoInterno}</td>
                  <td>{l.descricao}</td>
                  <td>{l.quantidade}</td>
                </tr>
              ))}
              {previa.linhas.length === 0 && (
                <tr><td colSpan={4} style={{ color: "var(--text-muted)" }}>Nenhum item válido encontrado.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="actions">
          <Button
            className="primary"
            loading={carregando}
            disabled={previa.linhas.length === 0 || !origemId || !destinoId}
            onClick={confirmarImportacao}
          >
            Confirmar importação
          </Button>
          <button onClick={() => { setPrevia(null); setArquivo(null); }}>Cancelar</button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h1>Importar solicitação de transferência</h1>
      <Tabs itens={PROTOCOLOS_TABS} />
      {erro && <div className="error-box">{erro}</div>}
      <div
        className={`dropzone ${dragOver ? "dragover" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <p>Arraste a planilha Excel (.xlsx) ou o CSV do pedido (.csv) aqui</p>
        <p style={{ margin: "12px 0" }}>ou</p>
        <input
          type="file"
          accept=".xlsx,.csv"
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            setArquivo(file);
            if (file) lerPlanilha(file);
          }}
        />
        {arquivo && <p style={{ marginTop: 12 }}>{arquivo.name}</p>}
      </div>
      <p style={{ marginTop: 12, color: "var(--text-muted)" }}>
        A planilha Excel deve ter as colunas <strong>Código</strong>, <strong>Descrição</strong> e <strong>Quantidade</strong>.
        O CSV do pedido (sem cabeçalho, separado por ";") usa a 2ª coluna como <strong>Código</strong> e a 3ª como{" "}
        <strong>Quantidade</strong> — a descrição é buscada na base de estoque cadastrada em Cadastros.
      </p>
      {carregando && <p style={{ marginTop: 12 }}>Lendo planilha...</p>}
    </div>
  );
}
