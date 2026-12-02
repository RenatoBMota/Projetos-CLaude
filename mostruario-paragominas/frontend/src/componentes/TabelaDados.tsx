import { BarChart3, Download } from "lucide-react";
import { ReactNode, useEffect, useState } from "react";
import { api, baixar } from "../api";
import { data, dataHora, moeda, qtd } from "../formato";
import { useVersao } from "./atualizacao";
import { Carregando, Vazio } from "./ui";

const LONGOS = /produto|descricao|observacao|justificativa|finalidade/;

export const pct = (v: number | null | undefined) =>
  v == null ? "—" : (Number(v) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";

export function Grafico({
  titulo,
  subtitulo,
  children,
  vazio,
  textoVazio = "Sem dados no período",
}: {
  titulo: string;
  subtitulo?: string;
  children: ReactNode;
  vazio?: boolean;
  textoVazio?: string;
}) {
  return (
    <section className="cartao">
      <div className="cartao-cabecalho">
        <div>
          <h2>{titulo}</h2>
          {subtitulo && <p>{subtitulo}</p>}
        </div>
      </div>
      {vazio ? <Vazio icone={BarChart3} titulo={textoVazio} /> : children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Tabela genérica com exportação
// ---------------------------------------------------------------------------

interface Coluna {
  campo: string;
  rotulo: string;
  tipo: "texto" | "qtd" | "moeda" | "data" | "datahora" | "pct" | "int";
}

interface Dados {
  titulo: string;
  usa_periodo: boolean;
  colunas: Coluna[];
  linhas: Record<string, unknown>[];
}

const NUMERICOS = new Set(["qtd", "moeda", "pct", "int"]);

export function celula(v: unknown, tipo: Coluna["tipo"]) {
  if (v == null || v === "") return "—";
  switch (tipo) {
    case "moeda":
      return moeda(v);
    case "qtd":
      return qtd(v);
    case "int":
      return String(v);
    case "pct":
      return pct(Number(v));
    case "data":
      return data(v);
    case "datahora":
      return dataHora(v);
    default:
      return String(v);
  }
}

/** Tabela de relatório vinda da API ({titulo, colunas, linhas}), com totais e exportação Excel/CSV. */
export function TabelaDados({
  url,
  arquivo,
  barra,
  ajuda,
  vazio = "Nada encontrado",
}: {
  url: string;
  arquivo: string;
  barra?: string;
  ajuda?: string;
  vazio?: string;
}) {
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  const versao = useVersao();

  useEffect(() => setD(null), [url]);
  useEffect(() => {
    setErro("");
    api<Dados>(url)
      .then(setD)
      .catch((e) => setErro(e.message));
  }, [url, versao]);

  const exportar = (formato: "xlsx" | "csv") =>
    baixar(`${url}${url.includes("?") ? "&" : "?"}formato=${formato}`, `${arquivo}.${formato}`).catch((e) => setErro(e.message));

  const maximo = barra && d ? Math.max(0, ...d.linhas.map((l) => Number(l[barra] ?? 0))) : 0;
  const totais: Record<string, number> = {};
  if (d)
    for (const c of d.colunas)
      if (["moeda", "qtd", "int"].includes(c.tipo) && !/dias|idade/.test(c.campo))
        totais[c.campo] = d.linhas.reduce((t, l) => t + Number(l[c.campo] ?? 0), 0);

  return (
    <section className="cartao relatorio">
      <div className="cartao-cabecalho">
        <div>
          <h2>
            {d?.titulo ?? "…"} {d && !d.usa_periodo && <span className="selo">posição atual</span>}
          </h2>
          {ajuda && <p>{ajuda}</p>}
        </div>
        <div className="botoes sem-impressao">
          <button className="pequeno" onClick={() => exportar("xlsx")}>
            <Download size={14} /> Excel
          </button>
          <button className="pequeno" onClick={() => exportar("csv")}>
            <Download size={14} /> CSV
          </button>
        </div>
      </div>
      {erro && <div className="erro">{erro}</div>}
      {!d && !erro && <Carregando />}
      {d && d.linhas.length === 0 && <Vazio icone={BarChart3} titulo={vazio} texto="Ajuste os filtros." />}
      {d && d.linhas.length > 0 && (
        <div className="tabela-rolagem">
          <table className="tabela-dados">
            <thead>
              <tr>
                {d.colunas.map((c) => (
                  <th key={c.campo} className={NUMERICOS.has(c.tipo) ? "num" : ""}>
                    {c.rotulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.linhas.map((l, n) => (
                <tr key={n}>
                  {d.colunas.map((c) => (
                    <td
                      key={c.campo}
                      className={NUMERICOS.has(c.tipo) ? "num" : c.tipo === "texto" ? (LONGOS.test(c.campo) ? "texto-quebra largo" : "texto-quebra") : c.tipo === "datahora" ? "texto-quebra" : ""}
                      title={c.tipo === "texto" && l[c.campo] ? String(l[c.campo]) : undefined}
                    >
                      {c.campo === barra && maximo > 0 ? (
                        <div className="barra-dado" title={`${l[d.colunas[0].campo]}: ${celula(l[c.campo], c.tipo)}`}>
                          <span>{celula(l[c.campo], c.tipo)}</span>
                          <i style={{ width: `${(Number(l[c.campo] ?? 0) / maximo) * 100}%` }} />
                        </div>
                      ) : (
                        celula(l[c.campo], c.tipo)
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {d.linhas.length > 1 && Object.keys(totais).length > 0 && (
              <tfoot>
                <tr>
                  {d.colunas.map((c, i) => (
                    <td key={c.campo} className={NUMERICOS.has(c.tipo) ? "num" : ""}>
                      {i === 0 ? "Total" : c.campo in totais ? celula(totais[c.campo], c.tipo) : ""}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </section>
  );
}
