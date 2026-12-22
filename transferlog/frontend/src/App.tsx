import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { Layout } from "./components/Layout";
import { Login } from "./pages/Login";
import { DashboardOperacional } from "./pages/DashboardOperacional";
import { DashboardGerencial } from "./pages/DashboardGerencial";
import { UploadNota } from "./pages/UploadNota";
import { FilaTransferencias } from "./pages/FilaTransferencias";
import { TransferenciaDetalhe } from "./pages/TransferenciaDetalhe";
import { Cadastros } from "./pages/Cadastros";
import { Relatorio } from "./pages/Relatorio";
import { PainelAtencao } from "./pages/PainelAtencao";
import { RelatoriosGerenciais } from "./pages/RelatoriosGerenciais";
import { ImportacaoProtocolo } from "./pages/ImportacaoProtocolo";
import { FilaProtocolos } from "./pages/FilaProtocolos";
import { ProtocoloDetalhe } from "./pages/ProtocoloDetalhe";
import { BacklogProtocolos } from "./pages/BacklogProtocolos";

function Rotas() {
  const { usuario } = useAuth();

  if (!usuario) {
    return (
      <Routes>
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<DashboardOperacional />} />
        <Route path="/atencao" element={<PainelAtencao />} />
        <Route path="/transferencias" element={<FilaTransferencias />} />
        <Route path="/transferencias/:id" element={<TransferenciaDetalhe />} />
        <Route path="/upload" element={<UploadNota />} />
        <Route path="/protocolos/backlog" element={<BacklogProtocolos />} />
        <Route path="/protocolos" element={<FilaProtocolos />} />
        <Route path="/protocolos/importar" element={<ImportacaoProtocolo />} />
        <Route path="/protocolos/:id" element={<ProtocoloDetalhe />} />
        <Route path="/relatorio" element={<Relatorio />} />
        <Route path="/dashboard-gerencial" element={<DashboardGerencial />} />
        <Route path="/relatorios-gerenciais" element={<RelatoriosGerenciais />} />
        <Route path="/cadastros" element={<Cadastros />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

function App() {
  return (
    <AuthProvider>
      <Rotas />
    </AuthProvider>
  );
}

export default App;
