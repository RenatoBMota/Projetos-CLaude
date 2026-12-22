import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { StatusBadgeProtocolo } from "../components/StatusBadge";
import { Pagination } from "../components/Pagination";
import { Tabs } from "../components/Tabs";
import { PROTOCOLOS_TABS } from "../navTabs";
import { nomeUnidade, type Protocolo, type StatusProtocolo, type TipoProtocolo, type Unidade } from "../api/types";
import { formatarDataHora } from "../utils/formatar";

const PAGE_SIZE = 20;

interface FilaProtocolosResponse {
  dados: Protocolo[];
  total: number;
  pagina: number;
  totalPaginas: number;
}

const STATUS_OPCOES: { valor: StatusProtocolo; label: string }[] = [
  { valor: "IMPORTADO", label: "Importado" },
  { valor: "PENDENTE", label: "Pendente" },
  { valor: "EM_ATENDIMENTO", label: "Em atendimento" },
  { valor: "PARCIALMENTE_ATENDIDO", label: "Parcialmente atendido" },
  { valor: "CONCLUIDO", label: "Concluído" },
  { valor: "CANCELADO", label: "Cancelado" },
];

export function FilaProtocolos() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [protocolos, setProtocolos] = useState<Protocolo[] | null>(null);
  const [paginacao, setPaginacao] = useState({ total: 0, totalPaginas: 1 });
  const [erro, setErro] = useState<string | null>(null);

  const origemId = searchParams.get("origemId") ?? "";
  const destinoId = searchParams.get("destinoId") ?? "";
  const status = (searchParams.get("status") ?? "") as StatusProtocolo | "";
  const tipo = (searchParams.get("tipo") ?? "") as TipoProtocolo | "";
  const numero = searchParams.get("numero") ?? "";
  const pagina = Number(searchParams.get("page") ?? "1") || 1;

  function atualizarFiltro(chave: string, valor: string) {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (valor) next.set(chave, valor);
        else next.delete(chave);
        next.delete("page");
        return next;
      },
      { replace: true },
    );
  }

  function irParaPagina(novaPagina: number) {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("page", String(novaPagina));
        return next;
      },
      { replace: true },
    );
  }

  useEffect(() => {
    api.get<Unidade[]>("/unidades").then(setUnidades).catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (origemId) params.set("origemId", origemId);
      if (destinoId) params.set("destinoId", destinoId);
      if (status) params.set("status", status);
      if (tipo) params.set("tipo", tipo);
      if (numero) params.set("numero", numero);
      params.set("page", String(pagina));
      params.set("pageSize", String(PAGE_SIZE));

      api
        .get<FilaProtocolosResponse>(`/protocolos?${params.toString()}`)
        .then((resposta) => {
          setProtocolos(resposta.dados);
          setPaginacao({ total: resposta.total, totalPaginas: resposta.totalPaginas });
        })
        .catch((err) => setErro(err.message));
    }, 300);

    return () => clearTimeout(timer);
  }, [origemId, destinoId, status, tipo, numero, pagina]);

  if (erro) return <div className="error-box">{erro}</div>;

  return (
    <div>
      <h1>Protocolos de solicitação</h1>
      <Tabs itens={PROTOCOLOS_TABS} />

      <div className="card">
        <div className="form-row">
          <div className="field">
            <label>Protocolo</label>
            <input type="text" placeholder="TRF-2026-..." value={numero} onChange={(e) => atualizarFiltro("numero", e.target.value)} />
          </div>
          <div className="field">
            <label>Tipo</label>
            <select value={tipo} onChange={(e) => atualizarFiltro("tipo", e.target.value)}>
              <option value="">Todos</option>
              <option value="PEDIDO">Sugestão de pedido</option>
              <option value="AJUSTE_GERENCIAL">Ajuste gerencial</option>
            </select>
          </div>
          <div className="field">
            <label>Origem</label>
            <select value={origemId} onChange={(e) => atualizarFiltro("origemId", e.target.value)}>
              <option value="">Todas</option>
              {unidades.map((u) => (<option key={u.id} value={u.id}>{nomeUnidade(u)}</option>))}
            </select>
          </div>
          <div className="field">
            <label>Destino</label>
            <select value={destinoId} onChange={(e) => atualizarFiltro("destinoId", e.target.value)}>
              <option value="">Todas</option>
              {unidades.map((u) => (<option key={u.id} value={u.id}>{nomeUnidade(u)}</option>))}
            </select>
          </div>
          <div className="field">
            <label>Status</label>
            <select value={status} onChange={(e) => atualizarFiltro("status", e.target.value)}>
              <option value="">Todos</option>
              {STATUS_OPCOES.map((o) => (<option key={o.valor} value={o.valor}>{o.label}</option>))}
            </select>
          </div>
        </div>
      </div>

      {!protocolos ? (
        <p>Carregando...</p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Protocolo</th>
                <th>Tipo</th>
                <th>Origem</th>
                <th>Destino</th>
                <th>Data</th>
                <th>Itens</th>
                <th>Solicitado</th>
                <th>Atendido</th>
                <th>Pendente</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {protocolos.map((p) => {
                const solicitado = p.itens.reduce((a, i) => a + i.quantidadeSolicitada, 0);
                const atendido = p.itens.reduce((a, i) => a + i.quantidadeAtendida, 0);
                const pendente = p.itens.reduce((a, i) => a + i.quantidadePendente, 0);
                return (
                  <tr key={p.id}>
                    <td>{p.numero}</td>
                    <td>{p.tipo === "PEDIDO" ? "Sugestão de pedido" : "Ajuste gerencial"}</td>
                    <td>{nomeUnidade(p.origem)}</td>
                    <td>{nomeUnidade(p.destino)}</td>
                    <td>{formatarDataHora(p.createdAt)}</td>
                    <td>{p.itens.length}</td>
                    <td>{solicitado}</td>
                    <td>{atendido}</td>
                    <td>{pendente}</td>
                    <td><StatusBadgeProtocolo status={p.status} /></td>
                    <td><Link to={`/protocolos/${p.id}`}>Ver</Link></td>
                  </tr>
                );
              })}
              {protocolos.length === 0 && (
                <tr><td colSpan={11} style={{ color: "var(--text-muted)" }}>Nenhum protocolo encontrado.</td></tr>
              )}
            </tbody>
          </table>
          <Pagination
            pagina={pagina}
            totalPaginas={paginacao.totalPaginas}
            total={paginacao.total}
            pageSize={PAGE_SIZE}
            onPaginaChange={irParaPagina}
          />
        </div>
      )}
    </div>
  );
}
