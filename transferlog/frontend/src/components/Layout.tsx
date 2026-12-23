import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api } from "../api/client";
import { IconMenu, IconX } from "./icons";
import { Logo, LogoIcon } from "./Logo";

interface DadosAtencao {
  atrasadas: unknown[];
  emRisco: unknown[];
  paradas: unknown[];
  divergenciasProtocolo: unknown[];
}

export function Layout({ children }: { children: ReactNode }) {
  const { usuario, logout } = useAuth();
  const location = useLocation();
  const isAdmin = usuario?.perfil === "ADMINISTRADOR";
  const [alertaCount, setAlertaCount] = useState(0);
  const [menuAberto, setMenuAberto] = useState(false);

  useEffect(() => {
    api
      .get<DadosAtencao>("/transferencias/atencao")
      .then((dados) => setAlertaCount(dados.atrasadas.length + dados.emRisco.length + dados.divergenciasProtocolo.length))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setMenuAberto(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuAberto) return;
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuAberto(false);
    }
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [menuAberto]);

  const navegacao = (
    <nav onClick={() => setMenuAberto(false)}>
      <NavLink to="/" end>Painel</NavLink>
      <NavLink to="/atencao" style={{ display: "flex", alignItems: "center", gap: 6 }}>
        Atenção
        {alertaCount > 0 && (
          <span
            style={{
              background: "var(--danger, #dc2626)",
              color: "#fff",
              borderRadius: 999,
              fontSize: 11,
              padding: "1px 7px",
              fontWeight: 600,
            }}
          >
            {alertaCount}
          </span>
        )}
      </NavLink>
      <NavLink to="/transferencias">Transferências</NavLink>
      <NavLink to="/upload">Upload de Nota</NavLink>
      <NavLink to="/protocolos">Protocolos</NavLink>
      <NavLink to="/relatorio">Relatório</NavLink>
      {isAdmin && <NavLink to="/cadastros">Cadastros</NavLink>}
    </nav>
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="topbar__menu-btn" aria-label="Abrir menu" onClick={() => setMenuAberto(true)}>
          <IconMenu />
        </button>
        <LogoIcon size={26} />
        <strong>TransferLog</strong>
        {alertaCount > 0 && <span className="topbar__badge">{alertaCount}</span>}
      </header>

      {menuAberto && <div className="sidebar-overlay" onClick={() => setMenuAberto(false)} />}

      <aside className={`sidebar${menuAberto ? " sidebar--aberta" : ""}`}>
        <div className="sidebar__header">
          <Logo size={28} tamanhoTexto={17} />
          <button className="sidebar__fechar" aria-label="Fechar menu" onClick={() => setMenuAberto(false)}>
            <IconX size={18} />
          </button>
        </div>
        {navegacao}
        <div style={{ marginTop: 24, fontSize: 13, color: "var(--text-muted)" }}>
          <div>{usuario?.nome}</div>
          <div>{usuario?.perfil}</div>
          <button style={{ marginTop: 8 }} onClick={logout}>Sair</button>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
