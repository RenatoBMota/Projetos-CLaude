import type { ReactNode } from "react";

export function SectionHeader({ titulo, subtitulo, icone }: { titulo: string; subtitulo?: string; icone?: ReactNode }) {
  return (
    <div className="section-header">
      {icone && <div className="section-header__icon">{icone}</div>}
      <div>
        <h2 className="section-header__titulo">{titulo}</h2>
        {subtitulo && <p className="section-header__subtitulo">{subtitulo}</p>}
      </div>
    </div>
  );
}
