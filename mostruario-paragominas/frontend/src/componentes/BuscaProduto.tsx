import { Package, Search, X } from "lucide-react";
import { KeyboardEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { api, Pagina } from "../api";

interface Achado {
  id: number;
  sku: string;
  descricao: string;
  fornecedor_nome: string | null;
}

/** Busca global de produtos (Ctrl+K ou "/"): abre a ficha do produto escolhido. */
export function BuscaProduto({ variante }: { variante: "menu" | "topo" }) {
  const [aberta, setAberta] = useState(false);

  useEffect(() => {
    if (variante !== "menu") return; // um só ouvinte de teclado
    const tecla = (e: globalThis.KeyboardEvent) => {
      const alvo = e.target as HTMLElement;
      const digitando = /INPUT|TEXTAREA|SELECT/.test(alvo.tagName) || alvo.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAberta(true);
      } else if (e.key === "/" && !digitando) {
        e.preventDefault();
        setAberta(true);
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [variante]);

  return (
    <>
      {variante === "menu" ? (
        <button type="button" className="busca-global" onClick={() => setAberta(true)}>
          <Search size={16} />
          <span>Buscar produto</span>
          <kbd>Ctrl K</kbd>
        </button>
      ) : (
        <button type="button" className="icone" onClick={() => setAberta(true)} aria-label="Buscar produto">
          <Search size={20} />
        </button>
      )}
      {aberta && createPortal(<JanelaBusca fechar={() => setAberta(false)} />, document.body)}
    </>
  );
}

function JanelaBusca({ fechar }: { fechar: () => void }) {
  const [termo, setTermo] = useState("");
  const [itens, setItens] = useState<Achado[] | null>(null);
  const [marcado, setMarcado] = useState(0);
  const navegar = useNavigate();
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => campo.current?.focus(), []);
  useEffect(() => {
    if (termo.trim().length < 2) {
      setItens(null);
      return;
    }
    const t = setTimeout(() => {
      const q = new URLSearchParams({ busca: termo.trim(), ativos: "true", limite: "12" });
      api<Pagina<Achado>>(`/api/cadastros/produtos?${q}`)
        .then((r) => {
          setItens(r.itens);
          setMarcado(0);
        })
        .catch(() => setItens([]));
    }, 180);
    return () => clearTimeout(t);
  }, [termo]);

  const abrir = (p: Achado) => {
    fechar();
    navegar(`/produtos/${p.id}`);
  };

  const teclas = (e: KeyboardEvent) => {
    if (e.key === "Escape") fechar();
    if (!itens?.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setMarcado((m) => Math.min(m + 1, itens.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setMarcado((m) => Math.max(m - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      abrir(itens[marcado]);
    }
  };

  return (
    <div className="fundo-modal alto" onMouseDown={(e) => e.target === e.currentTarget && fechar()}>
      <div className="modal janela-busca" role="dialog" aria-label="Buscar produto" onKeyDown={teclas}>
        <div className="campo-busca-global">
          <Search size={18} />
          <input
            ref={campo}
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="SKU, descrição ou fornecedor"
            aria-label="Buscar produto"
          />
          <button type="button" className="icone" onClick={fechar} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        {itens === null ? (
          <p className="dica-busca">Digite ao menos 2 letras. Use ↑ ↓ e Enter para abrir a ficha.</p>
        ) : itens.length === 0 ? (
          <p className="dica-busca">Nenhum produto ativo encontrado para “{termo}”.</p>
        ) : (
          <ul className="achados-busca">
            {itens.map((p, i) => (
              <li key={p.id}>
                <button
                  type="button"
                  className={i === marcado ? "marcado" : ""}
                  onMouseEnter={() => setMarcado(i)}
                  onClick={() => abrir(p)}
                >
                  <Package size={16} />
                  <span>
                    <b>{p.sku}</b> {p.descricao}
                    {p.fornecedor_nome && <small>{p.fornecedor_nome}</small>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
