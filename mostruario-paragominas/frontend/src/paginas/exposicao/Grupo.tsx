import { Boxes, Download } from "lucide-react";
import { useEffect, useState } from "react";
import { api, baixar } from "../../api";
import { useVersao } from "../../componentes/atualizacao";
import { Carregando, LinkProduto, Vazio } from "../../componentes/ui";
import { data, moeda, qtd, useFiliais } from "../../formato";
import {
  BarraFiltros,
  consultaFiltros,
  filtrosIniciais,
  useAtrasado,
  type Filtros,
} from "./comum";

interface Estoque {
  filial_id: number;
  filial_codigo: string;
  filial: string;
  quantidade: string;
}

interface ItemGrupo {
  produto_id: number;
  sku: string;
  descricao: string;
  fornecedor: string | null;
  departamento: string | null;
  tamanho: string | null;
  tipo_peca: string | null;
  curva_abc: string | null;
  estoque: string;
  unidade: string | null;
  valor: string;
  ultima_entrada: string | null;
  estoques: Estoque[];
  exposto_em: string | null;
  so_fora_da_loja: boolean;
}

interface Resposta {
  total: number;
  valor_total: string;
  itens: ItemGrupo[];
  filiais_estoque: { id: number; codigo: string; nome: string }[];
}

const POR_PAGINA = 50;

export function Grupo() {
  const filiais = useFiliais();
  const [f, setF] = useState<Filtros>(filtrosIniciais);
  const [loja, setLoja] = useState("");
  const [estoqueEm, setEstoqueEm] = useState("");
  const [tamanho, setTamanho] = useState("");
  const [tipo, setTipo] = useState("");
  const [pagina, setPagina] = useState(1);
  const [dados, setDados] = useState<Resposta | null>(null);
  const [lojasEstoque, setLojasEstoque] = useState<Resposta["filiais_estoque"]>(
    [],
  );
  const [erro, setErro] = useState("");
  const versao = useVersao();
  const atrasado = useAtrasado({ ...f, tamanho });
  const consulta = consultaFiltros(
    {
      busca: atrasado.busca,
      curva: atrasado.curva,
      fornecedor: atrasado.fornecedor,
      departamento: atrasado.departamento,
    },
    Object.fromEntries(
      Object.entries({
        loja_id: loja,
        estoque_filial_id: estoqueEm,
        tamanho: atrasado.tamanho,
        tipo,
      }).filter(([, v]) => v),
    ),
  );

  useEffect(() => {
    setPagina(1);
    setDados(null);
  }, [consulta]);
  useEffect(() => {
    api<Resposta>(
      `/api/exposicao/grupo?${consulta}&pagina=${pagina}&limite=${POR_PAGINA}`,
    )
      .then((r) => {
        setDados(r);
        if (r.filiais_estoque.length) setLojasEstoque(r.filiais_estoque);
      })
      .catch((e) => setErro(e.message));
  }, [consulta, pagina, versao]);

  const exportar = (formato: string) =>
    baixar(
      `/api/exposicao/grupo?${consulta}&formato=${formato}`,
      `estoque_grupo_sem_exposicao.${formato}`,
    ).catch((e) => setErro(e.message));
  const paginas = dados ? Math.max(1, Math.ceil(dados.total / POR_PAGINA)) : 1;
  const nomeLoja = filiais.find((x) => String(x.id) === loja)?.nome;

  return (
    <>
      <div className="aviso-escopo" style={{ marginBottom: 12 }}>
        <span>
          Produtos com estoque em <b>qualquer filial do grupo</b> (inclusive o
          atacado que abastece as lojas)
          {loja ? (
            <>
              {" "}
              que <b>não estão expostos em {nomeLoja}</b>.
            </>
          ) : (
            <>
              {" "}
              e que <b>não estão expostos em nenhuma loja</b>.
            </>
          )}{" "}
          Usa a última importação de estoque de cada filial.
        </span>
      </div>
      <div className="barra">
        <select
          className="filtro largo"
          value={loja}
          onChange={(e) => setLoja(e.target.value)}
          aria-label="Sem exposição em"
        >
          <option value="">Sem exposição em nenhuma loja</option>
          {filiais.map((x) => (
            <option key={x.id} value={x.id}>
              Não exposto em {x.nome}
            </option>
          ))}
        </select>
        <select
          className="filtro largo"
          value={estoqueEm}
          onChange={(e) => setEstoqueEm(e.target.value)}
          aria-label="Estoque em"
        >
          <option value="">Estoque em qualquer filial</option>
          {lojasEstoque.map((x) => (
            <option key={x.id} value={x.id}>
              Estoque em {x.nome}
            </option>
          ))}
        </select>
        <input
          className="filtro"
          style={{ width: 110 }}
          placeholder="Tamanho"
          value={tamanho}
          onChange={(e) => setTamanho(e.target.value)}
          aria-label="Tamanho da peça, ex.: 60X60"
          title="Tamanho da peça, ex.: 60X60"
        />
        <select
          className="filtro"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
          aria-label="Tipo"
        >
          <option value="">Tipo</option>
          {["A", "B", "C"].map((t) => (
            <option key={t} value={t}>
              Tipo {t}
            </option>
          ))}
        </select>
      </div>
      <BarraFiltros
        f={f}
        setF={setF}
        campos={["busca", "curva", "departamento", "fornecedor"]}
      />
      {erro && <div className="erro">{erro}</div>}
      {!dados ? (
        <div className="cartao">
          <Carregando />
        </div>
      ) : dados.itens.length === 0 ? (
        <div className="cartao">
          <Vazio
            icone={Boxes}
            titulo="Nenhum produto"
            texto="Nenhum produto com estoque no grupo está fora da exposição com esses filtros. Confira se o estoque de todas as filiais (inclusive o atacado) foi importado."
          />
        </div>
      ) : (
        <section className="cartao" style={{ padding: "0 18px 14px" }}>
          <div className="cartao-cabecalho" style={{ paddingTop: 14 }}>
            <div>
              <h2>{dados.total} produtos sem exposição</h2>
              <small className="sutil">
                {moeda(dados.valor_total)} em estoque
              </small>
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
          <div className="lista-cartoes so-celular">
            {dados.itens.map((i) => (
              <div key={i.produto_id} className="item-cartao">
                <div style={{ fontWeight: 600 }}>
                  <LinkProduto id={i.produto_id}>
                    {i.sku} · {i.descricao}
                  </LinkProduto>
                </div>
                <div className="meta" style={{ marginTop: 4 }}>
                  {i.fornecedor && <span>{i.fornecedor}</span>}
                  {i.curva_abc && <span>Curva {i.curva_abc}</span>}
                  <b>
                    {qtd(i.estoque)} {i.unidade ?? ""} · {moeda(i.valor)}
                  </b>
                </div>
                <Onde item={i} />
              </div>
            ))}
          </div>
          <div className="tabela-rolagem so-desktop">
            <table>
              <thead>
                <tr>
                  <th>Produto</th>
                  <th>Fornecedor</th>
                  <th>Curva</th>
                  <th className="num">Estoque no grupo</th>
                  <th className="num">Valor</th>
                  <th>Onde tem estoque</th>
                  {loja && <th>Exposto em</th>}
                  <th>Última entrada</th>
                </tr>
              </thead>
              <tbody>
                {dados.itens.map((i) => (
                  <tr key={i.produto_id}>
                    <td className="texto-longo" title={i.descricao}>
                      <LinkProduto id={i.produto_id}>
                        <b>{i.sku}</b> · {i.descricao}
                      </LinkProduto>
                    </td>
                    <td>{i.fornecedor ?? "—"}</td>
                    <td>{i.curva_abc ?? "—"}</td>
                    <td className="num">
                      {qtd(i.estoque)} {i.unidade ?? ""}
                    </td>
                    <td className="num">{moeda(i.valor)}</td>
                    <td>
                      <Onde item={i} />
                    </td>
                    {loja && (
                      <td>
                        {i.exposto_em ?? (
                          <span className="sutil">nenhuma loja</span>
                        )}
                      </td>
                    )}
                    <td>{i.ultima_entrada ? data(i.ultima_entrada) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {paginas > 1 && (
            <div className="paginacao">
              <button
                className="pequeno"
                disabled={pagina <= 1}
                onClick={() => setPagina(pagina - 1)}
              >
                Anterior
              </button>
              Página {pagina} de {paginas}
              <button
                className="pequeno"
                disabled={pagina >= paginas}
                onClick={() => setPagina(pagina + 1)}
              >
                Próxima
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}

function Onde({ item }: { item: ItemGrupo }) {
  return (
    <div className="chips" style={{ marginTop: 6 }}>
      {item.estoques.map((x) => (
        <span key={x.filial_id} className="selo" title={x.filial}>
          {x.filial_codigo}: {qtd(x.quantidade)}
        </span>
      ))}
      {item.so_fora_da_loja && (
        <small className="texto-aviso">sem estoque na loja</small>
      )}
    </div>
  );
}
