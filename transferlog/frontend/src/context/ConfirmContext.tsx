import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Modal } from "../components/Modal";

interface ConfirmOptions {
  titulo?: string;
  mensagem: ReactNode;
  tom?: "danger" | "default";
  textoConfirmar?: string;
  textoCancelar?: string;
}

interface PromptOptions {
  titulo?: string;
  mensagem?: ReactNode;
  label?: string;
  placeholder?: string;
  textoConfirmar?: string;
  textoCancelar?: string;
}

type Pedido =
  | { tipo: "confirm"; opts: ConfirmOptions; resolve: (v: boolean) => void }
  | { tipo: "prompt"; opts: PromptOptions; resolve: (v: string | null) => void };

interface ConfirmContextValue {
  /** Substitui window.confirm: resolve true/false conforme a escolha do usuário. */
  confirm: (opts: ConfirmOptions | string) => Promise<boolean>;
  /** Substitui window.prompt: resolve o texto digitado, ou null se cancelado. Exige texto não vazio para confirmar. */
  promptText: (opts: PromptOptions | string) => Promise<string | null>;
}

const ConfirmContext = createContext<ConfirmContextValue | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [valor, setValor] = useState("");

  const confirm = useCallback((opts: ConfirmOptions | string) => {
    const options = typeof opts === "string" ? { mensagem: opts } : opts;
    return new Promise<boolean>((resolve) => {
      setPedido({ tipo: "confirm", opts: options, resolve });
    });
  }, []);

  const promptText = useCallback((opts: PromptOptions | string) => {
    const options = typeof opts === "string" ? { mensagem: opts } : opts;
    setValor("");
    return new Promise<string | null>((resolve) => {
      setPedido({ tipo: "prompt", opts: options, resolve });
    });
  }, []);

  function fechar(resultado: boolean | string | null) {
    if (!pedido) return;
    if (pedido.tipo === "confirm") pedido.resolve(Boolean(resultado));
    else pedido.resolve(resultado as string | null);
    setPedido(null);
  }

  return (
    <ConfirmContext.Provider value={{ confirm, promptText }}>
      {children}
      {pedido && pedido.tipo === "confirm" && (
        <Modal titulo={pedido.opts.titulo ?? "Confirmar ação"} onFechar={() => fechar(false)}>
          <p className="modal-card__mensagem">{pedido.opts.mensagem}</p>
          <div className="modal-card__acoes">
            <button type="button" onClick={() => fechar(false)}>
              {pedido.opts.textoCancelar ?? "Cancelar"}
            </button>
            <button
              type="button"
              autoFocus
              className={pedido.opts.tom === "danger" ? "danger" : "primary"}
              onClick={() => fechar(true)}
            >
              {pedido.opts.textoConfirmar ?? "Confirmar"}
            </button>
          </div>
        </Modal>
      )}
      {pedido && pedido.tipo === "prompt" && (
        <Modal titulo={pedido.opts.titulo ?? "Informe uma justificativa"} onFechar={() => fechar(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!valor.trim()) return;
              fechar(valor.trim());
            }}
          >
            {pedido.opts.mensagem && <p className="modal-card__mensagem">{pedido.opts.mensagem}</p>}
            <div className="field">
              {pedido.opts.label && <label>{pedido.opts.label}</label>}
              <textarea
                autoFocus
                rows={3}
                style={{ width: "100%", resize: "vertical" }}
                value={valor}
                placeholder={pedido.opts.placeholder}
                onChange={(e) => setValor(e.target.value)}
              />
            </div>
            <div className="modal-card__acoes">
              <button type="button" onClick={() => fechar(null)}>
                {pedido.opts.textoCancelar ?? "Cancelar"}
              </button>
              <button type="submit" className="primary" disabled={!valor.trim()}>
                {pedido.opts.textoConfirmar ?? "Confirmar"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmContextValue {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error("useConfirm deve ser usado dentro de ConfirmProvider");
  return ctx;
}
