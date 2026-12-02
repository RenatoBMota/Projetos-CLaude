import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Hourglass,
  PackageSearch,
  Ruler,
  Timer,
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
import { GraficoMetragem, GraficoRanking, GraficoSituacao, type GrupoSituacao } from "../Graficos";
import { BarraFiltros, consultaFiltros, PRIORIDADES, useAtrasado, type Filtros } from "./comum";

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
  por_categoria: GrupoSituacao[];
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
      <BarraFiltros f={f} setF={setF} campos={["filial", "prioridade", "curva", "departamento", "categoria", "fornecedor"]} />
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
          detalhe={`${expostos} de ${validados} validados · ${i.expostos_mostruario} pelo Mostruário`}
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
          detalhe={`${i.revalidacao} para revalidar · validação ${pct(i.indice_validacao)}`}
          para="/exposicao/conferencia"
        />
        <Indicador
          icone={Wrench}
          rotulo="Solicitações abertas"
          valor={s.abertas}
          detalhe={s.atrasadas ? `${s.atrasadas} atrasada(s)` : "nenhuma atrasada"}
          para="/exposicao/solicitacoes"
        />
        <Indicador icone={PackageSearch} rotulo="Produtos elegíveis" valor={i.elegiveis} detalhe={`${moeda(i.valor_elegivel)} em estoque`} />
        <Indicador
          icone={Ruler}
          rotulo="Metragem exposta"
          valor={`${qtd(i.m2_exposto)} m²`}
          detalhe={`de ${qtd(i.m2_potencial)} m² potenciais · ${i.sem_metragem} sem metragem`}
        />
        <Indicador
          icone={Timer}
          rotulo="Tempo médio até expor"
          valor={s.dias_medios == null ? "—" : `${qtd(s.dias_medios)} dias`}
          detalhe={`${s.concluidas} concluída(s) · ${pct(s.taxa_no_prazo)} no prazo`}
        />
        <Indicador
          icone={AlertTriangle}
          rotulo="Não localizados"
          valor={i.nao_localizados}
          detalhe={`${p.divergencias} divergência(s) em 90 dias · ${i.nao_aplicaveis} não aplicável(is)`}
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
        <Grafico titulo="Situação por prioridade" vazio={!p.por_prioridade.length} textoVazio="Sem dados">
          <GraficoSituacao dados={p.por_prioridade} rotulo={(g) => PRIORIDADES[g]?.rotulo ?? g} />
        </Grafico>
        <Grafico
          titulo="Metragem por categoria"
          subtitulo="Área de exposição cadastrada: potencial x exposta."
          vazio={!p.por_categoria.some((c) => Number(c.m2_potencial))}
          textoVazio="Cadastre a área de exposição (m²) dos produtos"
        >
          <GraficoMetragem dados={p.por_categoria.filter((c) => Number(c.m2_potencial))} />
        </Grafico>
      </div>
      <div className="grade-2" style={{ marginTop: 16 }}>
        <Grafico
          titulo="Valor não exposto por fornecedor"
          subtitulo="Estoque dos produtos confirmados como não expostos."
          vazio={!p.por_fornecedor.some((x) => Number(x.valor_nao_exposto))}
          textoVazio="Nenhum produto não exposto"
        >
          <GraficoRanking dados={p.por_fornecedor.filter((x) => Number(x.valor_nao_exposto))} rotulo="grupo" valor="valor_nao_exposto" />
        </Grafico>
        <Grafico titulo="Elegíveis por fornecedor" vazio={!p.por_fornecedor.length} textoVazio="Sem dados">
          <GraficoSituacao dados={p.por_fornecedor} />
        </Grafico>
      </div>
    </>
  );
}
