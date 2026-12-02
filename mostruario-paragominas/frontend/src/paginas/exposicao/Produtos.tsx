import { Download, PackageSearch } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, baixar, Pagina } from "../../api";
import { useVersao } from "../../componentes/atualizacao";
import { Modal } from "../../componentes/Modal";
import { Carregando, LinkProduto, Vazio } from "../../componentes/ui";
import { data, dataHora, moeda, qtd } from "../../formato";
import {
  BarraFiltros,
  consultaFiltros,
  Foto,
  PRIORIDADES,
  RESULTADOS,
  Selo,
  SITUACOES,
  STATUS_SOLICITACAO,
  useAtrasado,
  type Filtros,
  type Item,
} from "./comum";

const POR_PAGINA = 50;

export function Produtos({ f, setF }: { f: Filtros; setF: (f: Filtros) => void }) {
  const [pagina, setPagina] = useState(1);
  const [dados, setDados] = useState<Pagina<Item> | null>(null);
  const [aberto, setAberto] = useState<Item | null>(null);
  const [erro, setErro] = useState("");
  const versao = useVersao();
  const filtros = useAtrasado(f);
  const consulta = consultaFiltros(filtros);

  useEffect(() => {
    setPagina(1);
    setDados(null);
  }, [consulta]);
  useEffect(() => {
    api<Pagina<Item>>(`/api/exposicao/itens?${consulta}&pagina=${pagina}&limite=${POR_PAGINA}`)
      .then(setDados)
      .catch((e) => setErro(e.message));
  }, [consulta, pagina, versao]);

  const exportar = (formato: string) =>
    baixar(`/api/exposicao/relatorios/itens?${consultaFiltros(filtros, { formato })}`, `armazenado_nao_exposto.${formato}`).catch((e) =>
      setErro(e.message),
    );
  const paginas = dados ? Math.max(1, Math.ceil(dados.total / POR_PAGINA)) : 1;

  return (
    <>
      <BarraFiltros f={f} setF={setF} />
      {erro && <div className="erro">{erro}</div>}
      {!dados ? (
        <div className="cartao">
          <Carregando />
        </div>
      ) : dados.itens.length === 0 ? (
        <div className="cartao">
          <Vazio icone={PackageSearch} titulo="Nenhum produto" texto="Ajuste os filtros." />
        </div>
      ) : (
        <section className="cartao" style={{ padding: "0 18px 14px" }}>
          <div className="cartao-cabecalho" style={{ paddingTop: 14 }}>
            <div>
              <h2>{dados.total} produtos elegíveis</h2>
            </div>
            <div className="botoes">
              <button className="pequeno" onClick={() => exportar("xlsx")}>
                <Download size={14} /> Excel
              </button>
              <button className="pequeno" onClick={() => exportar("csv")}>
                <Download size={14} /> CSV
              </button>
            </div>
          </div>
          <div className="tabela-rolagem">
            <table className="clicavel">
              <thead>
                <tr>
                  <th>Produto</th>
                  <th>Filial</th>
                  <th>Curva</th>
                  <th>Prioridade</th>
                  <th className="num">Estoque</th>
                  <th className="num">Valor</th>
                  <th className="num">m² expor</th>
                  <th>Situação</th>
                </tr>
              </thead>
              <tbody>
                {dados.itens.map((i) => (
                  <tr key={`${i.filial_id}-${i.produto_id}`} onClick={() => setAberto(i)}>
                    <td className="texto-longo" title={i.descricao}>
                      <LinkProduto id={i.produto_id}>
                        <b>{i.sku}</b> · {i.descricao}
                      </LinkProduto>
                    </td>
                    <td>{i.filial_codigo}</td>
                    <td>{i.curva_abc ?? "—"}</td>
                    <td>
                      <Selo mapa={PRIORIDADES} valor={i.prioridade} /> <small className="sutil">{i.pontuacao}</small>
                    </td>
                    <td className="num">
                      {qtd(i.quantidade)} {i.unidade ?? ""}
                    </td>
                    <td className="num">{i.valor_estoque != null ? moeda(i.valor_estoque) : "—"}</td>
                    <td className="num">{i.area_exposicao_m2 != null ? qtd(i.area_exposicao_m2) : <span className="texto-aviso">sem</span>}</td>
                    <td>
                      <Selo mapa={SITUACOES} valor={i.situacao} />
                      {i.revalidacao && <small className="sutil"> revalidar</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {paginas > 1 && (
            <div className="paginacao">
              <button className="pequeno" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>
                Anterior
              </button>
              Página {pagina} de {paginas}
              <button className="pequeno" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>
                Próxima
              </button>
            </div>
          )}
        </section>
      )}
      {aberto && <ModalItem item={aberto} aoFechar={() => setAberto(null)} />}
    </>
  );
}

interface DetalheItem extends Item {
  conferencias: {
    id: number;
    resultado: string;
    local: string | null;
    observacao: string | null;
    divergencia: boolean;
    aprovado: boolean | null;
    criado_em: string;
    usuario: string;
    aprovado_por: string | null;
    evidencias: { id: number; nome: string }[] | null;
  }[];
  solicitacoes: { id: number; numero: string; status: string; prazo: string; aberta_em: string; concluida_em: string | null }[];
  mostruario: { protocolo: string; solicitacao_id: number; qtd_em_loja: number; dias_em_exposicao: number }[];
}

function ModalItem({ item, aoFechar }: { item: Item; aoFechar: () => void }) {
  const [d, setD] = useState<DetalheItem | null>(null);
  const versao = useVersao();
  useEffect(() => {
    api<DetalheItem>(`/api/exposicao/itens/${item.filial_id}/${item.produto_id}`).then(setD);
  }, [item, versao]);
  return (
    <Modal titulo={item.descricao} aoFechar={aoFechar} largo>
      {!d ? (
        <div className="formulario">
          <Carregando />
        </div>
      ) : (
        <div className="formulario">
          <div className="botoes" style={{ gap: 6 }}>
            <Selo mapa={SITUACOES} valor={d.situacao} />
            <Selo mapa={PRIORIDADES} valor={d.prioridade} />
            <span className="selo">{d.pontuacao} pontos</span>
          </div>
          <div className="dados">
            <div>
              <span>SKU</span>
              {d.sku}
            </div>
            <div>
              <span>Filial</span>
              {d.filial}
            </div>
            <div>
              <span>Estoque</span>
              {qtd(d.quantidade)} {d.unidade ?? ""}
            </div>
            <div>
              <span>Valor do estoque</span>
              {d.valor_estoque != null ? moeda(d.valor_estoque) : "—"}
            </div>
            <div>
              <span>Curva ABC</span>
              {d.curva_abc ?? "—"}
            </div>
            <div>
              <span>Última entrada</span>
              {d.ultima_entrada ? data(d.ultima_entrada + "T12:00") : "—"}
            </div>
            <div>
              <span>Área de exposição</span>
              {d.area_exposicao_m2 != null ? `${qtd(d.area_exposicao_m2)} m²` : "não cadastrada"}
            </div>
            <div>
              <span>Fornecedor</span>
              {d.fornecedor ?? "—"}
            </div>
            <div className="largo">
              <span>Por que foi selecionado</span>
              <small>{d.motivo}</small>
            </div>
          </div>

          {d.mostruario.length > 0 && (
            <div>
              <h3 className="titulo-secao">No Mostruário</h3>
              <ul className="lista-simples">
                {d.mostruario.map((m) => (
                  <li key={m.solicitacao_id}>
                    <Link to={`/requisicoes/${m.solicitacao_id}`}>{m.protocolo}</Link> — {qtd(m.qtd_em_loja)} em loja há {m.dias_em_exposicao} dias
                  </li>
                ))}
              </ul>
            </div>
          )}

          {d.solicitacoes.length > 0 && (
            <div>
              <h3 className="titulo-secao">Solicitações de exposição</h3>
              <ul className="lista-simples">
                {d.solicitacoes.map((s) => (
                  <li key={s.id}>
                    <b>{s.numero}</b> <Selo mapa={STATUS_SOLICITACAO} valor={s.status} /> aberta {data(s.aberta_em)} · prazo{" "}
                    {data(s.prazo + "T12:00")}
                    {s.concluida_em && ` · encerrada ${data(s.concluida_em)}`}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3 className="titulo-secao">Conferências</h3>
            {d.conferencias.length === 0 ? (
              <p className="sutil">Ainda não conferido.</p>
            ) : (
              <ul className="lista-simples">
                {d.conferencias.map((c) => (
                  <li key={c.id}>
                    <b>{RESULTADOS[c.resultado]}</b>
                    {c.divergencia && <span className="selo ruim" style={{ marginLeft: 6 }}>divergência</span>}
                    {c.resultado === "nao_aplicavel" && (
                      <span className="selo" style={{ marginLeft: 6 }}>
                        {c.aprovado == null ? "aguardando aprovação" : c.aprovado ? `aprovado por ${c.aprovado_por}` : "recusado"}
                      </span>
                    )}
                    <div className="sutil" style={{ fontSize: 12.5 }}>
                      {c.usuario} · {dataHora(c.criado_em)}
                      {c.local && ` · ${c.local}`}
                    </div>
                    {c.observacao && <div style={{ fontSize: 13 }}>“{c.observacao}”</div>}
                    {c.evidencias && (
                      <div className="fotos">
                        {c.evidencias.map((e) => (
                          <Foto key={e.id} id={e.id} nome={e.nome} />
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
