import { Database, SlidersHorizontal, Users } from "lucide-react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { Cabecalho } from "../componentes/ui";
import { temPerfil, useSessao } from "../sessao";
import { Cadastros } from "./Cadastros";
import { ConfiguracaoExposicao } from "./exposicao/ConfiguracaoExposicao";
import { Usuarios } from "./Usuarios";

export function Configuracao() {
  const { usuario } = useSessao();
  const admin = temPerfil(usuario, "admin");
  return (
    <>
      <Cabecalho
        titulo="Configuração"
        subtitulo="Cadastros, usuários, estoque e regras de exposição."
      />
      <nav className="abas">
        {admin && (
          <NavLink to="cadastros">
            <Database size={16} /> Cadastros
          </NavLink>
        )}
        {admin && (
          <NavLink to="usuarios">
            <Users size={16} /> Usuários
          </NavLink>
        )}
        <NavLink to="exposicao">
          <SlidersHorizontal size={16} /> Estoque e políticas
        </NavLink>
      </nav>
      <Routes>
        {admin && <Route path="cadastros/*" element={<Cadastros />} />}
        {admin && <Route path="usuarios" element={<Usuarios />} />}
        <Route path="exposicao/*" element={<ConfiguracaoExposicao />} />
        <Route
          path="*"
          element={<Navigate to={admin ? "cadastros" : "exposicao"} replace />}
        />
      </Routes>
    </>
  );
}
