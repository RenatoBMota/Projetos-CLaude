import { useSearchParams } from "react-router-dom";
import {
  Ban,
  Camera,
  Check,
  CheckCircle2,
  HelpCircle,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { api, Pagina } from "../../api";
import { useVersao } from "../../componentes/atualizacao";
import { Modal } from "../../componentes/Modal";
import { Carregando, useToast, Vazio } from "../../componentes/ui";
import { data, dataHora, moeda, qtd } from "../../formato";
import { temPerfil, useSessao } from "../../sessao";
import {
  BarraFiltros,
  consultaFiltros,
  FILTROS_VAZIOS,
  PERFIS_APROVAR,
  PRIORIDADES,
  useAtrasado,
  type Filtros,
  type Item,
  anexarMostruario,
  CamposMostruario,
  type DadosMostruario,
} from "./comum";

type Fila = "conferir" | "revalidar" | "nao_localizado" | "aprovacoes";

const RESPOSTAS = [
  { valor: "exposto", rotulo: "Está exposto", icone: ThumbsUp, classe: "ok" },
  {
    valor: "nao_exposto",
    rotulo: "Não está exposto",
    icone: ThumbsDown,
    classe: "ruim",
  },
  {
    valor: "nao_localizado",
    rotulo: "Não localizado",
    icone: HelpCircle,
    classe: "aviso",
  },
  { valor: "nao_aplicavel", rotulo: "Não aplicável", icone: Ban, classe: "" },
] as const;

export function Conferencia() {
  const { usuario } = useSessao();
  const aprovador = temPerfil(usuario, ...PERFIS_APROVAR);
  const [busca] = useSearchParams();
  const [fila, setFila] = useState<Fila>(
    (busca.get("fila") as Fila) || "conferir",
  );
  const [f, setF] = useState<Filtros>(FILTROS_VAZIOS);
  const [limite, setLimite] = useState(30);
  const [dados, setDados] = useState<Pagina<Item> | null>(null);
  const [aprovacoes, setAprovacoes] = useState<Aprovacao[] | null>(null);
  const [conferindo, setConferindo] = useState<{
    item: Item;
    resultado: string;
  } | null>(null);
  const versao = useVersao();
  const filtros = useAtrasado(f);

  const consulta = consultaFiltros(filtros, {
    limite: String(limite),
    situacao:
      fila === "nao_localizado" ? "nao_localizado" : "pendente_conferencia",
    ...(fila === "revalidar"
      ? { revalidacao: "true" }
      : fila === "conferir"
        ? { revalidacao: "false" }
        : {}),
  });
  const carregar = useCallback(() => {
    if (fila === "aprovacoes")
      api<Aprovacao[]>("/api/exposicao/aprovacoes").then(setAprovacoes);
    else api<Pagina<Item>>(`/api/exposicao/itens?${consulta}`).then(setDados);
  }, [consulta, fila]);
  useEffect(() => setDados(null), [fila, filtros]);
  useEffect(carregar, [carregar, versao]);

  const trocar = (x: Fila) => {
    setFila(x);
    setLimite(30);
  };

  return (
    <>
      <nav className="subabas">
        <button
          className={fila === "conferir" ? "ativa" : ""}
          onClick={() => trocar("conferir")}
        >
          A conferir
        </button>
        <button
          className={fila === "revalidar" ? "ativa" : ""}
          onClick={() => trocar("revalidar")}
        >
          Revalidar
        </button>
        <button
          className={fila === "nao_localizado" ? "ativa" : ""}
          onClick={() => trocar("nao_localizado")}
        >
          Não localizados
        </button>
        {aprovador && (
          <button
            className={fila === "aprovacoes" ? "ativa" : ""}
            onClick={() => trocar("aprovacoes")}
          >
            Aprovar "não aplicável"
          </button>
        )}
      </nav>

      {fila === "aprovacoes" ? (
        <Aprovacoes lista={aprovacoes} aoMudar={carregar} />
      ) : (
        <>
          <BarraFiltros
            f={f}
            setF={setF}
            campos={[
              "busca",
              "filial",
              "prioridade",
              "curva",
              "departamento",
              "fornecedor",
            ]}
          />
          {!dados ? (
            <div className="cartao">
              <Carregando />
            </div>
          ) : dados.itens.length === 0 ? (
            <div className="cartao">
              <Vazio
                icone={CheckCircle2}
                titulo={
                  fila === "conferir"
                    ? "Nada para conferir"
                    : fila === "revalidar"
                      ? "Nada para revalidar"
                      : "Nenhum produto não localizado"
                }
                texto={
                  fila === "conferir"
                    ? "Todos os elegíveis desta seleção já foram conferidos."
                    : undefined
                }
              />
            </div>
          ) : (
            <>
              <div className="legenda-fila sutil">
                <span>
                  {dados.total} {dados.total === 1 ? "produto" : "produtos"} ·
                  ordenados por prioridade
                </span>
                {(["critica", "alta", "media", "baixa"] as const).map((p) => (
                  <span key={p}>
                    <i className={`ponto-prioridade ${p}`} />{" "}
                    {PRIORIDADES[p]?.rotulo}
                  </span>
                ))}
              </div>
              <ul className="cartao lista-conferencia">
                {dados.itens.map((i) => (
                  <LinhaItem
                    key={`${i.filial_id}-${i.produto_id}`}
                    i={i}
                    aoResponder={(resultado) =>
                      setConferindo({ item: i, resultado })
                    }
                  />
                ))}
              </ul>
              {dados.total > dados.itens.length && (
                <button
                  style={{ marginTop: 14, width: "100%" }}
                  onClick={() => setLimite((n) => n + 30)}
                >
                  Mostrar mais ({dados.total - dados.itens.length} restantes)
                </button>
              )}
            </>
          )}
        </>
      )}

      {conferindo && (
        <ModalConferir
          item={conferindo.item}
          resultadoInicial={conferindo.resultado}
          aoFechar={() => setConferindo(null)}
          aoConcluir={() => {
            setConferindo(null);
            carregar();
          }}
        />
      )}
    </>
  );
}

const CURTO: Record<string, string> = {
  exposto: "Exposto",
  nao_exposto: "Não exposto",
  nao_localizado: "Não achei",
  nao_aplicavel: "Não se aplica",
};

function LinhaItem({
  i,
  aoResponder,
}: {
  i: Item;
  aoResponder: (r: string) => void;
}) {
  return (
    <li className="linha-conferencia">
      <span
        className={`ponto-prioridade ${i.prioridade}`}
        title={`Prioridade ${PRIORIDADES[i.prioridade]?.rotulo ?? ""}`}
      />
      <div className="lc-produto">
        <strong>{i.descricao}</strong>
        <small className="sutil">
          {i.sku} · {i.filial}
          {i.fornecedor ? ` · ${i.fornecedor}` : ""}
          {i.curva_abc ? ` · Curva ${i.curva_abc}` : ""}
        </small>
        {i.revalidacao && i.conferido_em && (
          <small className="texto-aviso">
            Revalidar: confirmado em {data(i.conferido_em)}
          </small>
        )}
      </div>
      <div className="lc-estoque" title={i.motivo ?? undefined}>
        <b>
          {qtd(i.quantidade)} {i.unidade ?? ""}
        </b>
        <small className="sutil">
          {i.valor_estoque != null ? moeda(i.valor_estoque) : "em estoque"}
        </small>
      </div>
      <div className="lc-acoes">
        {RESPOSTAS.map((r) => (
          <button
            key={r.valor}
            type="button"
            className={`resposta ${r.classe} ${r.valor === "exposto" || r.valor === "nao_exposto" ? "principal" : "secundaria"}`}
            title={r.rotulo}
            aria-label={r.rotulo}
            onClick={() => aoResponder(r.valor)}
          >
            <r.icone size={16} /> <span>{CURTO[r.valor]}</span>
          </button>
        ))}
      </div>
    </li>
  );
}

function ModalConferir({
  item,
  resultadoInicial,
  aoFechar,
  aoConcluir,
}: {
  item: Item;
  resultadoInicial: string;
  aoFechar: () => void;
  aoConcluir: () => void;
}) {
  const toast = useToast();
  const [resultado, setResultado] = useState(resultadoInicial);
  const [local, setLocal] = useState("");
  const [observacao, setObservacao] = useState("");
  const [fotos, setFotos] = useState<File[]>([]);
  const [mostruario, setMostruario] = useState<DadosMostruario>({
    nome: "",
    quantidade: "",
  });
  const [modoFoto, setModoFoto] = useState("opcional");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api<{ parametros: { foto_conferencia: string } }>(
      "/api/exposicao/config",
    ).then((c) => setModoFoto(c.parametros.foto_conferencia));
  }, []);
  const fotoObrigatoria = resultado === "exposto" && modoFoto === "obrigatoria";
  const pedeFoto = modoFoto !== "dispensada" || resultado !== "exposto";

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    if (resultado === "nao_aplicavel" && observacao.trim().length < 3)
      return setErro("Informe a justificativa");
    if (fotoObrigatoria && !fotos.length)
      return setErro("Tire ou anexe a foto da exposição");
    const form = new FormData();
    form.append("filial_id", String(item.filial_id));
    form.append("produto_id", String(item.produto_id));
    form.append("resultado", resultado);
    form.append("local", local);
    form.append("observacao", observacao);
    if (resultado === "exposto") {
      const problema = anexarMostruario(form, mostruario, !!item.area_peca_m2);
      if (problema) return setErro(problema);
    }
    fotos.forEach((f) => form.append("fotos", f));
    setEnviando(true);
    try {
      const r = await api<{
        solicitacao: { numero: string; prazo: string } | null;
        requisicao: { protocolo: string } | null;
      }>("/api/exposicao/conferencias", {
        method: "POST",
        body: form,
      });
      toast({
        tipo: "ok",
        texto: r.solicitacao
          ? `Solicitação ${r.solicitacao.numero} aberta — prazo ${data(r.solicitacao.prazo + "T12:00")}.`
          : r.requisicao
            ? `Lançado no Mostruário: requisição ${r.requisicao.protocolo}.`
            : resultado === "nao_aplicavel"
              ? "Enviado para aprovação."
              : "Conferência registrada.",
      });
      aoConcluir();
    } catch (err) {
      setErro((err as Error).message);
      setEnviando(false);
    }
  };

  return (
    <Modal titulo="Conferência física" aoFechar={aoFechar}>
      <form className="formulario" onSubmit={salvar}>
        <div>
          <strong>{item.descricao}</strong>
          <div className="sutil" style={{ fontSize: 13 }}>
            {item.sku} · {item.filial} · estoque {qtd(item.quantidade)}{" "}
            {item.unidade ?? ""}
          </div>
        </div>
        <div className="respostas grade">
          {RESPOSTAS.map((r) => (
            <button
              key={r.valor}
              type="button"
              className={`resposta ${r.classe} ${resultado === r.valor ? "escolhida" : ""}`}
              aria-pressed={resultado === r.valor}
              onClick={() => setResultado(r.valor)}
            >
              <r.icone size={16} /> {r.rotulo}
            </button>
          ))}
        </div>
        {resultado === "nao_exposto" && (
          <p className="nota">
            Será aberta uma solicitação de exposição com prazo pela prioridade (
            {PRIORIDADES[item.prioridade]?.rotulo}).
          </p>
        )}
        {resultado === "exposto" && (
          <CamposMostruario
            d={mostruario}
            setD={setMostruario}
            areaPeca={item.area_peca_m2}
            unidade={item.unidade_produto}
          />
        )}
        {resultado === "nao_localizado" && (
          <p className="nota">
            Registra uma ocorrência; o produto não é tratado como "não exposto".
          </p>
        )}
        <label>
          Local / setor
          <input
            value={local}
            onChange={(e) => setLocal(e.target.value)}
            placeholder="Ex.: corredor 4, painel de porcelanatos"
          />
        </label>
        <label>
          {resultado === "nao_aplicavel" ? "Justificativa *" : "Observação"}
          <textarea
            rows={2}
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
          />
        </label>
        {pedeFoto && (
          <label>
            Foto{fotoObrigatoria ? " *" : " (opcional)"}
            <span className="campo-foto">
              <Camera size={16} />
              <input
                type="file"
                accept="image/*,application/pdf"
                capture="environment"
                multiple
                onChange={(e) => setFotos(Array.from(e.target.files ?? []))}
              />
            </span>
            {fotos.length > 0 && (
              <small className="sutil">
                {fotos.length} arquivo(s) selecionado(s)
              </small>
            )}
          </label>
        )}
        {erro && <div className="erro">{erro}</div>}
        <footer>
          <button type="button" onClick={aoFechar}>
            Voltar
          </button>
          <button className="primario" disabled={enviando}>
            <Check size={16} /> {enviando ? "Salvando…" : "Registrar"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

interface Aprovacao {
  id: number;
  sku: string;
  descricao: string;
  filial: string;
  usuario: string;
  observacao: string;
  local: string | null;
  criado_em: string;
}

function Aprovacoes({
  lista,
  aoMudar,
}: {
  lista: Aprovacao[] | null;
  aoMudar: () => void;
}) {
  const toast = useToast();
  const [recusando, setRecusando] = useState<Aprovacao | null>(null);
  const [motivo, setMotivo] = useState("");
  const decidir = async (a: Aprovacao, aprovado: boolean, observacao = "") => {
    try {
      await api(`/api/exposicao/conferencias/${a.id}/aprovacao`, {
        method: "POST",
        body: JSON.stringify({ aprovado, observacao }),
      });
      toast({
        tipo: "ok",
        texto: aprovado
          ? "Marcado como não aplicável."
          : "Recusado — o produto volta para a conferência.",
      });
      setRecusando(null);
      setMotivo("");
      aoMudar();
    } catch (e) {
      toast({ tipo: "erro", texto: (e as Error).message });
    }
  };
  if (!lista)
    return (
      <div className="cartao">
        <Carregando />
      </div>
    );
  if (!lista.length)
    return (
      <div className="cartao">
        <Vazio icone={CheckCircle2} titulo="Nada aguardando aprovação" />
      </div>
    );
  return (
    <div className="lista-cartoes">
      {lista.map((a) => (
        <article key={a.id} className="cartao">
          <div className="topo-item">
            <div>
              <strong>{a.descricao}</strong>
              <small className="sutil" style={{ display: "block" }}>
                {a.sku} · {a.filial} · {a.usuario} em {dataHora(a.criado_em)}
              </small>
            </div>
          </div>
          <p style={{ margin: "8px 0" }}>“{a.observacao}”</p>
          <div className="botoes">
            <button className="primario" onClick={() => decidir(a, true)}>
              <Check size={16} /> Aprovar
            </button>
            <button onClick={() => setRecusando(a)}>
              <X size={16} /> Recusar
            </button>
          </div>
        </article>
      ))}
      {recusando && (
        <Modal
          titulo="Recusar 'não aplicável'"
          aoFechar={() => setRecusando(null)}
        >
          <form
            className="formulario"
            onSubmit={(e) => {
              e.preventDefault();
              decidir(recusando, false, motivo);
            }}
          >
            <label>
              Motivo da recusa *
              <input
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                required
                minLength={3}
              />
            </label>
            <footer>
              <button type="button" onClick={() => setRecusando(null)}>
                Voltar
              </button>
              <button className="perigo-cheio">Recusar</button>
            </footer>
          </form>
        </Modal>
      )}
    </div>
  );
}
