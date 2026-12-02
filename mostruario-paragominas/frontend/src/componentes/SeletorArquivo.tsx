import { Camera, FileUp, X } from "lucide-react";
import { DragEvent, useRef, useState } from "react";

/** Área de arquivo com arrastar e soltar, no lugar do "Escolher arquivo" nativo. */
export function SeletorArquivo({
  arquivos,
  aoEscolher,
  accept,
  multiple,
  foto,
  dica,
}: {
  arquivos: File[];
  aoEscolher: (f: File[]) => void;
  accept?: string;
  multiple?: boolean;
  /** Abre a câmera no celular */
  foto?: boolean;
  dica?: string;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [arrastando, setArrastando] = useState(false);
  const Icone = foto ? Camera : FileUp;

  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setArrastando(false);
    const lista = Array.from(e.dataTransfer.files);
    if (lista.length) aoEscolher(multiple ? lista : lista.slice(0, 1));
  };

  return (
    <div
      className={`seletor-arquivo ${arrastando ? "arrastando" : ""} ${arquivos.length ? "com-arquivo" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setArrastando(true);
      }}
      onDragLeave={() => setArrastando(false)}
      onDrop={soltar}
      onClick={(e) => {
        e.preventDefault(); // dentro de <label>, evita abrir a janela duas vezes
        entrada.current?.click();
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), entrada.current?.click())}
    >
      <input
        ref={entrada}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        capture={foto ? "environment" : undefined}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          aoEscolher(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <Icone size={20} />
      {arquivos.length ? (
        <span className="nomes">
          <b>{arquivos.length === 1 ? arquivos[0].name : `${arquivos.length} arquivos selecionados`}</b>
          <small>Toque para trocar</small>
        </span>
      ) : (
        <span className="nomes">
          <b>{foto ? "Tirar foto ou escolher arquivo" : "Escolher arquivo"}</b>
          <small>{dica ?? "ou arraste e solte aqui"}</small>
        </span>
      )}
      {arquivos.length > 0 && (
        <button
          type="button"
          className="icone"
          aria-label="Remover arquivo"
          onClick={(e) => {
            e.stopPropagation();
            aoEscolher([]);
          }}
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}
