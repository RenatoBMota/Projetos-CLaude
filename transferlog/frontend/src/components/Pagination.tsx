interface PaginationProps {
  pagina: number;
  totalPaginas: number;
  total: number;
  pageSize: number;
  onPaginaChange: (pagina: number) => void;
}

export function Pagination({ pagina, totalPaginas, total, pageSize, onPaginaChange }: PaginationProps) {
  if (total === 0) return null;

  const inicio = (pagina - 1) * pageSize + 1;
  const fim = Math.min(pagina * pageSize, total);

  return (
    <div className="pagination">
      <span>
        Mostrando {inicio}–{fim} de {total}
      </span>
      <div className="pagination__botoes">
        <button disabled={pagina <= 1} onClick={() => onPaginaChange(pagina - 1)}>
          Anterior
        </button>
        <span style={{ alignSelf: "center" }}>
          Página {pagina} de {totalPaginas}
        </span>
        <button disabled={pagina >= totalPaginas} onClick={() => onPaginaChange(pagina + 1)}>
          Próxima
        </button>
      </div>
    </div>
  );
}
