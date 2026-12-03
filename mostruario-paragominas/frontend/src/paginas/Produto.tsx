import { Boxes, PackagePlus, Ruler, Store, Wallet, Warehouse } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { Cabecalho, Carregando, Indicador, SeloStatus, Vazio } from "../componentes/ui";
import { data, moeda, qtd } from "../formato";
import { PERFIS_MOSTRUARIO, PERFIS_REQUISITANTE, temPerfil, useSessao } from "../sessao";
import { PRIORIDADES, RESULTADOS, SITUACOES, Selo } from "./exposicao/comum";

interface Ficha {
  produto: {
    id: number;
    sku: string;
    descricao: string;
    unidade: string;
    ativo: boolean;
    departamento: string | null;
    custo_referencia: number | null;
    area_exposicao_m2: number | null;
    fornecedor: string | null;
    tamanho: string | null;
    tipo_peca: string | null;
  };
  exposicao: { filial_id: number; filial: string; quantidade: number; desde: string | null; requisicoes: number }[];
  estoque: {
    filial_id: number;
    filial: string;
    quantidade: number;
    unidade: string | null;
    curva_abc: string | null;
    ultima_entrada: string | null;
    data_referencia: string | null;
  }[];
  armazenado: {
    filial_id: number;
    filial: string;
    situacao: string;
    prioridade: string | null;
    motivo: string | null;
    ultima_conferencia: string | null;
    conferido_em: string | null;
    solicitacao_id: number | null;
    solicitacao_numero: string | null;
  }[];
  requisicoes: {
    id: number;
    protocolo: string;
    status: string;
    criado_em: string;
    filial: string;
    solicitante: string;
    quantidade_solicitada: number;
    em_loja: number;
  }[];
}

const somar = (l: { quantidade: number }[]) => l.reduce((t, x) => t + Number(x.quantidade), 0);

/** Ficha do produto: onde está exposto, onde tem estoque e o histórico de pedidos, numa tela só. */
export function Produto() {
  const { id } = useParams();
  const { usuario } = useSessao();
  const navegar = useNavigate();
  const [f, setF] = useState<Ficha | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    setF(null);
    setErro("");
    api<Ficha>(`/api/produtos/${id}/ficha`)
      .then(setF)
      .catch((e) => setErro(e.message));
  }, [id]);

  if (erro) return <Vazio titulo="Produto não encontrado" texto={erro} acao={<Link to="/">Voltar ao início</Link>} />;
  if (!f) return <Carregando linhas={6} />;

  const p = f.produto;
  const pedir = temPerfil(usuario, ...PERFIS_REQUISITANTE) && p.ativo;
  const verReq = temPerfil(usuario, ...PERFIS_MOSTRUARIO);
  const comSolicitacao = f.armazenado.some((a) => a.solicitacao_numero);
  const medida = [p.tamanho, p.tipo_peca].filter(Boolean).join(" · ");
  const totalExposto = somar(f.exposicao);
  const totalEstoque = somar(f.estoque);
  const semExposicao = f.exposicao.length === 0;

  return (
    <>
      <Cabecalho
        titulo={p.descricao}
        subtitulo={
          <>
            <b>{p.sku}</b>
            {p.fornecedor && <> · {p.fornecedor}</>}
            {p.departamento && <> · {p.departamento}</>}
            {!p.ativo && <span className="selo ruim" style={{ marginLeft: 8 }}>Inativo</span>}
          </>
        }
        acoes={
          pedir && (
            <button className="primario" onClick={() => navegar(`/requisicoes/nova?produto=${p.id}`)}>
              <PackagePlus size={16} /> Pedir amostra
            </button>
          )
        }
      />

      {semExposicao && totalEstoque > 0 && (
        <div className="aviso-escopo">
          <span>
            Tem <b>{qtd(totalEstoque)}</b> em estoque no grupo e <b>nenhuma loja expõe</b> este produto.
            {pedir && " Peça uma amostra para colocar no mostruário."}
          </span>
        </div>
      )}

      <div className="indicadores">
        <Indicador
          icone={Store}
          rotulo="Em exposição"
          valor={semExposicao ? "Não exposto" : qtd(totalExposto)}
          detalhe={semExposicao ? "nenhuma loja" : `${f.exposicao.length} loja(s)`}
        />
        <Indicador
          icone={Boxes}
          rotulo="Estoque no grupo"
          valor={f.estoque.length ? qtd(totalEstoque) : "Sem estoque"}
          detalhe={f.estoque.length ? `${f.estoque.length} filial(is) · ${f.estoque[0].unidade ?? p.unidade}` : "nenhuma filial"}
        />
        <Indicador icone={Wallet} rotulo="Custo de referência" valor={p.custo_referencia ? moeda(p.custo_referencia) : "Não informado"} detalhe={`por ${p.unidade}`} />
        <Indicador
          icone={Ruler}
          rotulo="Peça"
          valor={medida || "Sem medida"}
          detalhe={p.area_exposicao_m2 ? `${qtd(p.area_exposicao_m2)} m² de exposição` : undefined}
        />
      </div>

      <div className="grade-2">
        <section className="cartao">
          <h2 className="titulo-cartao">
            <Store size={16} /> Exposição por loja
          </h2>
          {semExposicao ? (
            <p className="sutil texto-vazio">Nenhuma loja tem este produto no mostruário.</p>
          ) : (
            <table className="tabela-ficha">
              <thead>
                <tr>
                  <th>Loja</th>
                  <th className="num">Em loja</th>
                  <th>Desde</th>
                </tr>
              </thead>
              <tbody>
                {f.exposicao.map((e) => (
                  <tr key={e.filial_id}>
                    <td data-r="Loja">{e.filial}</td>
                    <td className="num" data-r="Em loja">{qtd(e.quantidade)}</td>
                    <td data-r="Desde">{data(e.desde)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="cartao">
          <h2 className="titulo-cartao">
            <Boxes size={16} /> Estoque por filial
          </h2>
          {f.estoque.length === 0 ? (
            <p className="sutil texto-vazio">Sem saldo na última importação de estoque de nenhuma filial.</p>
          ) : (
            <table className="tabela-ficha">
              <thead>
                <tr>
                  <th>Filial</th>
                  <th className="num">Saldo</th>
                  <th>Curva</th>
                  <th>Última entrada</th>
                </tr>
              </thead>
              <tbody>
                {f.estoque.map((e) => (
                  <tr key={e.filial_id}>
                    <td data-r="Filial">
                      {e.filial}
                      <small className="sutil bloco">posição de {data(e.data_referencia)}</small>
                    </td>
                    <td className="num" data-r="Saldo">
                      {qtd(e.quantidade)} {e.unidade}
                    </td>
                    <td data-r="Curva" className={e.curva_abc ? "" : "sem-valor"}>{e.curva_abc ?? "—"}</td>
                    <td data-r="Última entrada" className={e.ultima_entrada ? "" : "sem-valor"}>{data(e.ultima_entrada)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      {f.armazenado.length > 0 && (
        <section className="cartao">
          <h2 className="titulo-cartao">
            <Warehouse size={16} /> Armazenado não exposto
          </h2>
          <div className="tabela-rolagem">
            <table className="tabela-ficha">
              <thead>
                <tr>
                  <th>Filial</th>
                  <th>Situação</th>
                  <th>Prioridade</th>
                  <th>Motivo</th>
                  <th>Última conferência</th>
                  {comSolicitacao && <th>Solicitação</th>}
                </tr>
              </thead>
              <tbody>
                {f.armazenado.map((a) => (
                  <tr key={a.filial_id}>
                    <td data-r="Filial">{a.filial}</td>
                    <td data-r="Situação">
                      <Selo mapa={SITUACOES} valor={a.situacao} />
                    </td>
                    <td data-r="Prioridade" className={a.prioridade ? "" : "sem-valor"}>{a.prioridade ? <Selo mapa={PRIORIDADES} valor={a.prioridade} /> : "—"}</td>
                    <td className={a.motivo ? "quebra" : "sem-valor"} data-r="Motivo">{a.motivo ?? "—"}</td>
                    <td data-r="Última conferência">
                      {a.ultima_conferencia ? (
                        <>
                          {RESULTADOS[a.ultima_conferencia] ?? a.ultima_conferencia}
                          <small className="sutil bloco">{data(a.conferido_em)}</small>
                        </>
                      ) : (
                        <span className="sutil">Nunca</span>
                      )}
                    </td>
                    {comSolicitacao && (
                      <td data-r="Solicitação" className={a.solicitacao_numero ? "" : "sem-valor"}>
                        {a.solicitacao_numero ?? "—"}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="cartao">
        <h2 className="titulo-cartao">Requisições recentes</h2>
        {f.requisicoes.length === 0 ? (
          <p className="sutil texto-vazio">Nenhuma requisição deste produto{pedir ? " ainda." : " nas suas filiais."}</p>
        ) : (
          <div className="tabela-rolagem">
            <table className={`tabela-ficha ${verReq ? "clicavel" : ""}`}>
              <thead>
                <tr>
                  <th>Protocolo</th>
                  <th>Status</th>
                  <th>Loja</th>
                  <th>Solicitante</th>
                  <th className="num">Pedido</th>
                  <th className="num">Em loja</th>
                  <th>Data</th>
                </tr>
              </thead>
              <tbody>
                {f.requisicoes.map((r) => (
                  <tr key={r.id} onClick={() => verReq && navegar(`/requisicoes/${r.id}`)}>
                    <td data-r="Protocolo">
                      {verReq ? (
                        <Link to={`/requisicoes/${r.id}`} onClick={(e) => e.stopPropagation()}>
                          {r.protocolo}
                        </Link>
                      ) : (
                        r.protocolo
                      )}
                    </td>
                    <td data-r="Status">
                      <SeloStatus status={r.status} />
                    </td>
                    <td data-r="Loja">{r.filial}</td>
                    <td data-r="Solicitante">{r.solicitante}</td>
                    <td className="num" data-r="Pedido">{qtd(r.quantidade_solicitada)}</td>
                    <td className="num" data-r="Em loja">{qtd(r.em_loja)}</td>
                    <td data-r="Data">{data(r.criado_em)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
