import {
  CheckCircle2,
  ClipboardCheck,
  Hourglass,
  Wallet,
  Warehouse,
  Wrench,
} from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../../api";
import { useVersao } from "../../componentes/atualizacao";
import { Grafico, pct } from "../../componentes/TabelaDados";
import { Carregando, Indicador, Vazio } from "../../componentes/ui";
import { dataHora, moeda, qtd } from "../../formato";
import { GraficoMetragem, GraficoSituacao, type GrupoSituacao } from "../Graficos";
import { BarraFiltros, consultaFiltros, useAtrasado, type Filtros } from "./comum";

interface Painel {
  indicadores: {
    elegiveis: number;
    expostos_mostruario: number;
    expostos_confirmados: number;
    nao_expostos: number;
    pendentes: number;
    revalidacao: number;
    nao_localizados: number;
    nao_aplicaveis: number;
    sem_metragem: number;
    m2_potencial: number;
    m2_exposto: number;
    m2_nao_exposto: number;
    valor_nao_exposto: number;
    valor_pendente: number;
    valor_elegivel: number;
    pct_exposto: number | null;
    indice_validacao: number | null;
    avaliado_em: string | null;
  };
  solicitacoes: {
    abertas: number;
    atrasadas: number;
    concluidas: number;
    canceladas: number;
    dias_medios: number | null;
    taxa_conclusao: number | null;
    taxa_no_prazo: number | null;
  };
  divergencias: number;
  por_filial: GrupoSituacao[];
  por_curva: GrupoSituacao[];
  por_prioridade: GrupoSituacao[];
  por_departamento: GrupoSituacao[];
  por_fornecedor: (GrupoSituacao & { valor_nao_exposto: number })[];
}

export function PainelExposicao({ f, setF }: { f: Filtros; setF: (f: Filtros) => void }) {
  const [p, setP] = useState<Painel | null>(null);
  const [erro, setErro] = useState("");
  const versao = useVersao();
  const filtros = useAtrasado(f);
  const consulta = consultaFiltros(filtros);

  useEffect(() => setP(null), [consulta]);
  useEffect(() => {
    api<Painel>(`/api/exposicao/painel?${consulta}`)
      .then(setP)
      .catch((e) => setErro(e.message));
  }, [consulta, versao]);

  return (
    <>
      <BarraFiltros f={f} setF={setF} campos={["filial", "prioridade", "curva", "departamento", "fornecedor"]} />
      {erro && <div className="erro">{erro}</div>}
      {!p ? (
        <div className="cartao">
          <Carregando linhas={6} />
        </div>
      ) : p.indicadores.elegiveis === 0 && !consulta ? (
        <div className="cartao">
          <Vazio
            icone={Warehouse}
            titulo="Nenhum produto elegível ainda"
            texto="Importe a planilha de estoque e cadastre uma política em Configuração. O sistema cruza o estoque com o Mostruário e monta a fila de conferência."
          />
        </div>
      ) : (
        <Conteudo p={p} />
      )}
    </>
  );
}

function Conteudo({ p }: { p: Painel }) {
  const i = p.indicadores;
  const s = p.solicitacoes;
  const expostos = i.expostos_mostruario + i.expostos_confirmados;
  const validados = i.elegiveis - i.pendentes;
  return (
    <>
      <div className="indicadores">
        <Indicador
          icone={CheckCircle2}
          rotulo="Produtos expostos"
          valor={pct(i.pct_exposto)}
          detalhe={`${expostos} de ${validados} validados · ${i.elegiveis} elegíveis · ${qtd(i.m2_exposto)} de ${qtd(i.m2_potencial)} m²`}
          destaque
        />
        <Indicador
          icone={Wallet}
          rotulo="Valor armazenado não exposto"
          valor={moeda(i.valor_nao_exposto)}
          detalhe={`${i.nao_expostos} ${i.nao_expostos === 1 ? "produto" : "produtos"} em solicitação · ${moeda(i.valor_pendente)} a conferir`}
          para="/exposicao/produtos"
        />
        <Indicador
          icone={ClipboardCheck}
          rotulo="Pendentes de conferência"
          valor={i.pendentes}
          detalhe={
            [i.revalidacao ? `${i.revalidacao} para revalidar` : "", i.nao_localizados ? `${i.nao_localizados} não localizado(s)` : ""]
              .filter(Boolean)
              .join(" · ") || "nenhum para revalidar"
          }
          para="/exposicao/conferencia"
        />
        <Indicador
          icone={Wrench}
          rotulo="Solicitações abertas"
          valor={s.abertas}
          detalhe={`${s.atrasadas ? `${s.atrasadas} atrasada(s)` : "nenhuma atrasada"}${s.dias_medios == null ? "" : Number(s.dias_medios) < 1 ? " · expor leva menos de 1 dia" : ` · expor leva ${qtd(s.dias_medios)} ${Number(s.dias_medios) < 2 ? "dia" : "dias"}`}`}
          para="/exposicao/solicitacoes"
        />
      </div>
      {i.avaliado_em && (
        <p className="sutil" style={{ margin: "-6px 0 14px", fontSize: 12.5 }}>
          <Hourglass size={12} /> Estoque avaliado em {dataHora(i.avaliado_em)}
        </p>
      )}

      <div className="grade-2">
        <Grafico titulo="Situação por filial" subtitulo="Produtos elegíveis." vazio={!p.por_filial.length} textoVazio="Sem dados">
          <GraficoSituacao dados={p.por_filial} />
        </Grafico>
        <Grafico titulo="Situação por curva ABC" vazio={!p.por_curva.length} textoVazio="Sem dados">
          <GraficoSituacao dados={p.por_curva} rotulo={(g) => (g === "—" ? "Sem curva" : `Curva ${g}`)} />
        </Grafico>
      </div>
      <div className="grade-2" style={{ marginTop: 16 }}>
        <Grafico titulo="Elegíveis por fornecedor" vazio={!p.por_fornecedor.length} textoVazio="Sem dados">
          <GraficoSituacao dados={p.por_fornecedor} />
        </Grafico>
        <Grafico
          titulo="Metragem por departamento"
          subtitulo="Área de exposição cadastrada: potencial x exposta."
          vazio={!p.por_departamento.some((c) => Number(c.m2_potencial))}
          textoVazio="Cadastre a área de exposição (m²) dos produtos"
        >
          <GraficoMetragem dados={p.por_departamento.filter((c) => Number(c.m2_potencial))} />
        </Grafico>
      </div>
    </>
  );
}
