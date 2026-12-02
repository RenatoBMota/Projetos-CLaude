import {
  AlarmClock,
  CheckCheck,
  ChevronRight,
  ClipboardCheck,
  FileEdit,
  PackageOpen,
  Plus,
  ShieldCheck,
  Store,
  Truck,
  Undo2,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, Pagina } from "../api";
import { useVersao } from "../componentes/atualizacao";
import {
  Carregando,
  Cabecalho,
  Indicador,
  SeloStatus,
  Vazio,
} from "../componentes/ui";
import { data, moeda, qtd } from "../formato";
import {
  PERFIS_EXPOSICAO,
  PERFIS_MOSTRUARIO,
  PERFIS_REQUISITANTE,
  temPerfil,
  useSessao,
} from "../sessao";
import { FILAS, type LinhaRequisicao } from "./Requisicoes";

interface Resumo {
  filas: Record<string, number>;
  em_exposicao: { quantidade: number; valor: number };
}

const ICONES_FILA: Record<string, LucideIcon> = {
  rascunhos: FileEdit,
  comercial: ClipboardCheck,
  logistica: ClipboardCheck,
  expedicao: Truck,
  devolucao: Undo2,
};

interface ResumoExposicao {
  filas: Record<string, number>;
  abertas: number;
  atrasadas: number;
}

const FILAS_EXPOSICAO: Record<
  string,
  { rotulo: string; detalhe: string; icone: LucideIcon; para: string }
> = {
  conferir: {
    rotulo: "Conferir na loja",
    detalhe: "produtos",
    icone: ClipboardCheck,
    para: "/exposicao/conferencia",
  },
  aprovar: {
    rotulo: "Aprovar “não aplicável”",
    detalhe: "justificativas",
    icone: ShieldCheck,
    para: "/exposicao/conferencia?fila=aprovacoes",
  },
  executar: {
    rotulo: "Expor produtos",
    detalhe: "solicitações",
    icone: Wrench,
    para: "/exposicao/solicitacoes?aba=minhas",
  },
};

const saudacao = () => {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
};

export function Inicio() {
  const { usuario } = useSessao();
  const mostruario = temPerfil(usuario, ...PERFIS_MOSTRUARIO);
  const exposicao = temPerfil(usuario, ...PERFIS_EXPOSICAO);
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [resumoExp, setResumoExp] = useState<ResumoExposicao | null>(null);
  const [recentes, setRecentes] = useState<LinhaRequisicao[] | null>(null);
  const requisitante = temPerfil(usuario, ...PERFIS_REQUISITANTE);
  const versao = useVersao();

  useEffect(() => {
    if (exposicao)
      api<ResumoExposicao>("/api/exposicao/resumo").then(setResumoExp);
    if (!mostruario) return;
    api<Resumo>("/api/solicitacoes/resumo").then(setResumo);
    api<Pagina<LinhaRequisicao>>(
      `/api/solicitacoes?limite=6${requisitante ? "&minhas=true" : ""}`,
    ).then((r) => setRecentes(r.itens));
  }, [requisitante, mostruario, exposicao, versao]);

  const filas = resumo ? Object.entries(resumo.filas) : [];
  const filasExp = resumoExp ? Object.entries(resumoExp.filas) : [];
  const pendentes =
    filas
      .filter(([f]) => f !== "rascunhos" && f !== "devolucao")
      .reduce((t, [, n]) => t + n, 0) + filasExp.reduce((t, [, n]) => t + n, 0);
  const carregado = (!mostruario || resumo) && (!exposicao || resumoExp);
  const hoje = new Date().toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <>
      <Cabecalho
        titulo={`${saudacao()}, ${usuario?.nome.split(" ")[0]}`}
        subtitulo={
          carregado
            ? pendentes > 0
              ? `${hoje} · você tem ${pendentes} ${pendentes === 1 ? "tarefa esperando" : "tarefas esperando"} por você.`
              : `${hoje} · nada pendente com você agora.`
            : hoje
        }
        acoes={
          requisitante &&
          mostruario && (
            <Link className="botao primario" to="/requisicoes/nova">
              <Plus size={18} /> Nova requisição
            </Link>
          )
        }
      />

      {exposicao && (
        <>
          {mostruario && (
            <h2 className="titulo-grupo">Armazenado não exposto</h2>
          )}
          {!resumoExp ? (
            <Carregando linhas={2} />
          ) : (
            <div className="indicadores">
              {filasExp.map(([fila, n]) => {
                const d = FILAS_EXPOSICAO[fila];
                return (
                  <Indicador
                    key={fila}
                    icone={d.icone}
                    rotulo={d.rotulo}
                    valor={n}
                    detalhe={d.detalhe}
                    para={d.para}
                    destaque={n > 0}
                  />
                );
              })}
              <Indicador
                icone={AlarmClock}
                rotulo="Solicitações abertas"
                valor={resumoExp.abertas}
                detalhe={
                  resumoExp.atrasadas
                    ? `${resumoExp.atrasadas} atrasada(s)`
                    : "nenhuma atrasada"
                }
                para={
                  resumoExp.atrasadas
                    ? "/exposicao/solicitacoes?aba=atrasadas"
                    : "/exposicao/solicitacoes"
                }
              />
              <Indicador
                icone={Store}
                rotulo="Painel do módulo"
                valor="Abrir"
                detalhe="indicadores e relatórios"
                para="/exposicao/painel"
              />
            </div>
          )}
          {mostruario && <h2 className="titulo-grupo">Mostruário</h2>}
        </>
      )}
      {!mostruario ? null : !resumo ? (
        <Carregando linhas={2} />
      ) : (
        <div className="indicadores">
          {filas.map(([fila, n]) => (
            <Indicador
              key={fila}
              icone={ICONES_FILA[fila]}
              rotulo={FILAS[fila]?.rotulo ?? fila}
              valor={n}
              detalhe={n === 1 ? "requisição" : "requisições"}
              para={`/requisicoes?fila=${fila}`}
              destaque={n > 0 && fila !== "devolucao"}
            />
          ))}
          <Indicador
            icone={Store}
            rotulo="Em exposição nas lojas"
            valor={moeda(resumo.em_exposicao.valor)}
            detalhe={`${qtd(resumo.em_exposicao.quantidade)} unidades`}
            para="/amostras"
          />
        </div>
      )}

      {mostruario && (
        <section className="cartao">
          <div className="cartao-cabecalho">
            <div>
              <h2>
                {requisitante
                  ? "Minhas requisições recentes"
                  : "Requisições recentes"}
              </h2>
            </div>
            <Link
              to={requisitante ? "/requisicoes?minhas=1" : "/requisicoes"}
              className="botao pequeno"
            >
              Ver todas <ChevronRight size={16} />
            </Link>
          </div>
          {!recentes ? (
            <Carregando linhas={3} />
          ) : recentes.length === 0 ? (
            <Vazio
              icone={requisitante ? PackageOpen : CheckCheck}
              titulo={
                requisitante
                  ? "Nenhuma requisição ainda"
                  : "Nenhuma requisição por aqui"
              }
              texto={
                requisitante
                  ? "Peça as amostras para o mostruário da sua loja."
                  : "Quando houver requisições, elas aparecem aqui."
              }
              acao={
                requisitante && (
                  <Link className="botao primario" to="/requisicoes/nova">
                    <Plus size={16} /> Criar a primeira
                  </Link>
                )
              }
            />
          ) : (
            <div className="lista-cartoes">
              {recentes.map((r) => (
                <Link
                  key={r.id}
                  to={`/requisicoes/${r.id}`}
                  className="item-cartao"
                  style={{ boxShadow: "none" }}
                >
                  <div className="topo-item">
                    <span className="protocolo">{r.protocolo}</span>
                    <SeloStatus status={r.status} />
                  </div>
                  <div className="meta">
                    <span>{r.filial_nome}</span>
                    <span>{r.requisitante_nome}</span>
                    <span>{data(r.criado_em)}</span>
                    <span>
                      {r.itens} {r.itens === 1 ? "item" : "itens"} ·{" "}
                      {moeda(r.valor_solicitado)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
