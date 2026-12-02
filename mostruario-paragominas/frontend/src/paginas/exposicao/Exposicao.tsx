import {
  BarChart3,
  Boxes,
  ClipboardCheck,
  FileSpreadsheet,
  PackageSearch,
  Settings2,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { Cabecalho } from "../../componentes/ui";
import { temPerfil, useSessao } from "../../sessao";
import {
  FILTROS_VAZIOS,
  PERFIS_CONFERIR,
  PERFIS_CONFIGURAR,
  type Filtros,
} from "./comum";
import { Conferencia } from "./Conferencia";
import { ConfiguracaoExposicao } from "./ConfiguracaoExposicao";
import { PainelExposicao } from "./PainelExposicao";
import { Grupo } from "./Grupo";
import { Produtos } from "./Produtos";
import { RelatoriosExposicao } from "./RelatoriosExposicao";
import { Solicitacoes } from "./Solicitacoes";

export function Exposicao() {
  const { usuario } = useSessao();
  const [f, setF] = useState<Filtros>(FILTROS_VAZIOS);
  const conferir = temPerfil(usuario, ...PERFIS_CONFERIR);
  const configurar = temPerfil(usuario, ...PERFIS_CONFIGURAR);

  const abas: [string, string, typeof BarChart3][] = [
    ["painel", "Painel", BarChart3],
    ...(conferir
      ? ([["conferencia", "Conferência", ClipboardCheck]] as [
          string,
          string,
          typeof BarChart3,
        ][])
      : []),
    ["solicitacoes", "Solicitações", Wrench],
    ["produtos", "Produtos", PackageSearch],
    ["grupo", "Estoque do grupo", Boxes],
    ["relatorios", "Relatórios", FileSpreadsheet],
    ...(configurar
      ? ([["configuracao", "Configuração", Settings2]] as [
          string,
          string,
          typeof BarChart3,
        ][])
      : []),
  ];

  return (
    <>
      <Cabecalho
        titulo="Armazenado não exposto"
        subtitulo="Produtos com estoque que deveriam estar no mostruário da loja."
      />
      <nav className="abas sem-impressao">
        {abas.map(([to, rotulo, Icone]) => (
          <NavLink key={to} to={to}>
            <Icone size={16} /> {rotulo}
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route path="painel" element={<PainelExposicao f={f} setF={setF} />} />
        {conferir && <Route path="conferencia" element={<Conferencia />} />}
        <Route path="solicitacoes" element={<Solicitacoes />} />
        <Route path="produtos" element={<Produtos f={f} setF={setF} />} />
        <Route path="grupo" element={<Grupo />} />
        <Route
          path="relatorios"
          element={<RelatoriosExposicao f={f} setF={setF} />}
        />
        {configurar && (
          <Route path="configuracao/*" element={<ConfiguracaoExposicao />} />
        )}
        <Route path="*" element={<Navigate to="painel" replace />} />
      </Routes>
    </>
  );
}
