import { useId } from "react";

interface LogoIconProps {
  size?: number;
}

/** Selo da marca: uma rota pontilhada (origem → destino) terminando num check —
 * a transferência chegou completa e confirmada. */
export function LogoIcon({ size = 32 }: LogoIconProps) {
  const gradId = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#8A6AE0" />
          <stop offset="1" stopColor="#5A3BA8" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill={`url(#${gradId})`} />
      <circle cx="8" cy="23" r="2.4" fill="#fff" fillOpacity="0.55" />
      <path d="M8 23 22 10" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" strokeDasharray="0.4 4.2" />
      <circle cx="22.5" cy="9.5" r="5.6" fill="#fff" />
      <path
        d="M19.9 9.6 21.7 11.4 25.2 7.6"
        fill="none"
        stroke="#5A3BA8"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Ícone + nome, para a tela de login e outros lugares de destaque. */
export function Logo({ size = 40, tamanhoTexto = 22 }: LogoIconProps & { tamanhoTexto?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <LogoIcon size={size} />
      <strong style={{ fontSize: tamanhoTexto, color: "var(--text-h)" }}>TransferLog</strong>
    </div>
  );
}
