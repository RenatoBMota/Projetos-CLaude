import { useState } from "react";
import { TabelaDados } from "../../componentes/TabelaDados";
import { BarraFiltros, consultaFiltros, useAtrasado, type Filtros } from "./comum";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const RELATORIOS: [string, string, string | undefined, boolean][] = [
  // [nome, rótulo, coluna com barra, usa período]
  ["filial", "Por filial", "valor_nao_exposto", false],
  ["categoria", "Metragem por categoria", "m2_potencial", false],
  ["fornecedor", "Por fornecedor", "valor_nao_exposto", false],
  ["curva", "Por curva ABC", "elegiveis", false],
  ["itens", "Produtos (completo)", undefined, false],
  ["solicitacoes", "Solicitações", undefined, true],
  ["conferencias", "Conferências", undefined, true],
];

const AJUDA: Record<string, string> = {
  filial: "Expostos = Mostruário + conferência. % exposto não conta os pendentes de conferência.",
  categoria: "m² potencial = soma da área de exposição dos elegíveis; produtos sem metragem aparecem na coluna própria.",
  fornecedor: "Valor não exposto = estoque dos produtos confirmados como não expostos (em solicitação).",
  itens: "Todos os produtos elegíveis com a situação atual — use os filtros acima.",
  solicitacoes: "Solicitações abertas no período, com prazo, atraso e tempo até a conclusão.",
  conferencias: "Todas as conferências físicas registradas no período.",
};

export function RelatoriosExposicao({ f, setF }: { f: Filtros; setF: (f: Filtros) => void }) {
  const [nome, setNome] = useState("filial");
  const [inicio, setInicio] = useState(iso(new Date(Date.now() - 89 * 86400000)));
  const [fim, setFim] = useState(iso(new Date()));
  const filtros = useAtrasado(f);
  const [, , barra, periodo] = RELATORIOS.find((r) => r[0] === nome)!;
  const consulta = consultaFiltros(filtros, periodo ? { inicio, fim } : {});
  return (
    <>
      <nav className="subabas">
        {RELATORIOS.map(([v, r]) => (
          <button key={v} className={nome === v ? "ativa" : ""} onClick={() => setNome(v)}>
            {r}
          </button>
        ))}
      </nav>
      <BarraFiltros
        f={f}
        setF={setF}
        campos={periodo ? ["filial", "prioridade"] : ["busca", "filial", "situacao", "prioridade", "curva", "departamento", "categoria", "fornecedor"]}
      />
      {periodo && (
        <div className="filtros">
          <label>
            De
            <input type="date" value={inicio} max={fim} onChange={(e) => e.target.value && setInicio(e.target.value)} />
          </label>
          <label>
            Até
            <input type="date" value={fim} min={inicio} onChange={(e) => e.target.value && setFim(e.target.value)} />
          </label>
        </div>
      )}
      <TabelaDados
        key={nome}
        url={`/api/exposicao/relatorios/${nome}?${consulta}`}
        arquivo={`armazenado_nao_exposto_${nome}_${fim}`}
        barra={barra}
        ajuda={AJUDA[nome]}
      />
    </>
  );
}
