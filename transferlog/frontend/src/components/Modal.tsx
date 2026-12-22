import { useEffect, type ReactNode } from "react";

interface ModalProps {
  titulo?: string;
  onFechar: () => void;
  children: ReactNode;
  largura?: number;
}

export function Modal({ titulo, onFechar, children, largura = 420 }: ModalProps) {
  useEffect(() => {
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === "Escape") onFechar();
    }
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [onFechar]);

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onFechar();
      }}
    >
      <div className="modal-card" style={{ maxWidth: largura }} role="dialog" aria-modal="true">
        {titulo && <h3 className="modal-card__titulo">{titulo}</h3>}
        {children}
      </div>
    </div>
  );
}
