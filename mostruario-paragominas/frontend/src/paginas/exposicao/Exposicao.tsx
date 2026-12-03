import {
  BarChart3,
  Boxes,
  ClipboardCheck,
  PackageSearch,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { Cabecalho } from "../../componentes/ui";
import { temPerfil, useSessao } from "../../sessao";
import { filtrosIniciais, PERFIS_CONFERIR, type Filtros } from "./comum";
import { Conferencia } from "./Conferencia";
import { Grupo } from "./Grupo";
import { PainelExposicao } from "./PainelExposicao";
import { Produtos } from "./Produtos";
import { Solicitacoes } from "./Solicitacoes";

export function Exposicao() {
  const { usuario } = useSessao();
  const [f, setF] = useState<Filtros>(filtrosIniciais);
  const conferir = temPerfil(usuario, ...PERFIS_CONFERIR);

  const abas: [string, string, typeof BarChart3][] = [
    ["painel", "Painel", BarChart3],
    ...(conferir
      ? [
          ["conferencia", "Conferência", ClipboardCheck] as [
            string,
            string,
            typeof BarChart3,
          ],
        ]
      : []),
    ["solicitacoes", "Solicitações", Wrench],
    ["produtos", "Produtos", PackageSearch],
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
        <Route
          path="produtos"
          element={<ProdutosEscopo f={f} setF={setF} grupo={false} />}
        />
        <Route
          path="produtos/grupo"
          element={<ProdutosEscopo f={f} setF={setF} grupo />}
        />
        {/* endereços antigos */}
        <Route
          path="grupo"
          element={<Navigate to="../produtos/grupo" replace />}
        />
        <Route
          path="relatorios"
          element={<Navigate to="/relatorios/armazenado" replace />}
        />
        <Route
          path="configuracao/*"
          element={<Navigate to="/configuracao/exposicao" replace />}
        />
        <Route path="*" element={<Navigate to="painel" replace />} />
      </Routes>
    </>
  );
}

function ProdutosEscopo({
  f,
  setF,
  grupo,
}: {
  f: Filtros;
  setF: (f: Filtros) => void;
  grupo: boolean;
}) {
  return (
    <>
      <nav className="segmentos">
        <NavLink
          to="/exposicao/produtos"
          end
          className={() => (grupo ? "" : "ativa")}
        >
          <PackageSearch size={15} /> Elegíveis pela política
        </NavLink>
        <NavLink
          to="/exposicao/produtos/grupo"
          className={() => (grupo ? "ativa" : "")}
        >
          <Boxes size={15} /> Estoque do grupo sem exposição
        </NavLink>
      </nav>
      {grupo ? <Grupo /> : <Produtos f={f} setF={setF} />}
    </>
  );
}
