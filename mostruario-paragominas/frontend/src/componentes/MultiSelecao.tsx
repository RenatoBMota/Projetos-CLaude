import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** Lista suspensa de múltipla escolha. O valor é uma lista separada por vírgula ("" = todos). */
export function MultiSelecao({
  opcoes,
  valor,
  aoMudar,
  rotulo,
  plural,
  todosVazio = true,
}: {
  opcoes: string[];
  valor: string;
  aoMudar: (v: string) => void;
  /** Ex.: "Departamentos" — aparece quando nada está marcado */
  rotulo: string;
  /** Ex.: "departamentos" — usado em "3 departamentos" */
  plural: string;
  /** Filtro: marcar tudo = "" (sem filtro). Em uma regra, a lista é guardada como está. */
  todosVazio?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const caixa = useRef<HTMLDivElement>(null);
  const marcados = valor ? valor.split(",").filter(Boolean) : [];
  const conjunto = new Set(marcados);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => !caixa.current?.contains(e.target as Node) && setAberto(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  const definir = (lista: string[]) => aoMudar(todosVazio && lista.length === opcoes.length ? "" : lista.join(","));
  const alternar = (o: string) => definir(conjunto.has(o) ? marcados.filter((m) => m !== o) : [...marcados, o]);
  const visiveis = opcoes.filter((o) => o.toLowerCase().includes(busca.trim().toLowerCase()));
  const texto =
    marcados.length === 0 ? rotulo : marcados.length === 1 ? marcados[0] : `${marcados.length} ${plural}`;

  return (
    <div className={`multi-selecao ${marcados.length ? "com-valor" : ""}`} ref={caixa}>
      <button type="button" className="filtro gatilho" onClick={() => setAberto(!aberto)} aria-expanded={aberto} title={marcados.join(", ")}>
        <span>{texto}</span>
        <ChevronDown size={16} />
      </button>
      {aberto && (
        <div className="painel-multi" role="listbox" aria-multiselectable="true" aria-label={rotulo}>
          {opcoes.length > 8 && (
            <div className="busca-multi">
              <Search size={14} />
              <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={`Buscar ${plural}`} />
            </div>
          )}
          <div className="acoes-multi">
            <button type="button" className="link" onClick={() => aoMudar(todosVazio ? "" : opcoes.join(","))}>
              Todos
            </button>
            {!todosVazio && marcados.length > 0 && (
              <button type="button" className="link" onClick={() => aoMudar("")}>
                Nenhum
              </button>
            )}
            {busca && visiveis.length > 0 && (
              <button type="button" className="link" onClick={() => definir([...new Set([...marcados, ...visiveis])])}>
                Marcar os {visiveis.length} da busca
              </button>
            )}
          </div>
          <ul>
            {visiveis.map((o) => (
              <li key={o}>
                <button type="button" role="option" aria-selected={conjunto.has(o)} onClick={() => alternar(o)}>
                  <span className={`caixa ${conjunto.has(o) ? "marcada" : ""}`}>{conjunto.has(o) && <Check size={12} />}</span>
                  {o}
                </button>
              </li>
            ))}
            {visiveis.length === 0 && <li className="sutil nada">Nada encontrado</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
