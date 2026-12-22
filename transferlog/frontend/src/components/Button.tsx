import type { ButtonHTMLAttributes } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
}

/** Botão padrão do app com estado de carregamento (spinner + desabilitado) — evita cliques duplos e dá feedback de que a ação está em andamento. */
export function Button({ loading = false, disabled, children, ...rest }: ButtonProps) {
  return (
    <button disabled={disabled || loading} aria-busy={loading} {...rest}>
      {loading ? (
        <span className="btn-spinner-wrap">
          <span className="spinner" aria-hidden="true" />
          <span>{children}</span>
        </span>
      ) : (
        children
      )}
    </button>
  );
}
