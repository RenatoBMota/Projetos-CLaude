/**
 * Gráficos do painel gerencial (Recharts).
 * Cores vêm dos tokens CSS (--serie-*, --seq-*), validados para daltonismo
 * e redefinidos no tema escuro.
 */
import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from "recharts";
import { moeda, qtd } from "../formato";

const VARS = ["--serie-1", "--serie-2", "--serie-3", "--seq-1", "--seq-2", "--seq-3", "--seq-4", "--seq-5", "--superficie", "--sutil", "--grade", "--superficie-3"];

/** Lê as cores do tema atual e acompanha a troca claro/escuro. */
export function useCores() {
  const ler = () => {
    const css = getComputedStyle(document.documentElement);
    return Object.fromEntries(VARS.map((v) => [v.slice(2), css.getPropertyValue(v).trim()])) as Record<string, string>;
  };
  const [cores, setCores] = useState(ler);
  useEffect(() => {
    const atualizar = () => setCores(ler());
    const obs = new MutationObserver(atualizar);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", atualizar);
    return () => {
      obs.disconnect();
      mq.removeEventListener("change", atualizar);
    };
  }, []);
  return cores;
}

export const moedaCurta = (v: number) => {
  const n = Number(v);
  if (Math.abs(n) >= 1_000_000) return `R$ ${(n / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (Math.abs(n) >= 1_000) return `R$ ${(n / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return `R$ ${n.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
};

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const rotuloMes = (m: string) => {
  const [a, mes] = m.split("-");
  return `${MESES[Number(mes) - 1]}/${a.slice(2)}`;
};

function Dica({
  active,
  payload,
  label,
  formato,
  titulo,
}: TooltipProps<number, string> & { formato: (v: number) => string; titulo?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="dica-grafico">
      <strong>{titulo ? titulo(String(label)) : label}</strong>
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="linha-dica">
          <span>
            <i style={{ background: p.color }} />
            {p.name}
          </span>
          <b>{formato(Number(p.value))}</b>
        </div>
      ))}
    </div>
  );
}

const eixo = { tickLine: false, axisLine: false } as const;

/** Largura da coluna de nomes: menor no celular para sobrar espaço às barras. */
const larguraNomes = (desktop: number) => (typeof window !== "undefined" && window.innerWidth < 600 ? Math.round(desktop * 0.62) : desktop);

/** Com um item só, um gráfico não compara nada: mostra o número direto. */
function ValorUnico({ nome, valor, nota }: { nome: string; valor: string; nota?: string }) {
  return (
    <div className="grafico-numeros">
      <div>
        <small>{nome}</small>
        <b>{valor}</b>
      </div>
      {nota && <p className="sutil">{nota}</p>}
    </div>
  );
}

/** Rótulo do eixo em até duas linhas, sem cortar o nome no meio. */
function RotuloEixo({ x, y, payload, largura }: { x?: number; y?: number; payload?: { value: string }; largura: number }) {
  const texto = String(payload?.value ?? "");
  const max = Math.floor(largura / 6.6);
  const linhas: string[] = [];
  let atual = "";
  for (const p of texto.split(" ")) {
    if ((atual + " " + p).trim().length > max && atual) {
      linhas.push(atual);
      atual = p;
    } else atual = (atual + " " + p).trim();
  }
  if (atual) linhas.push(atual);
  const mostradas = linhas.slice(0, 2);
  if (linhas.length > 2) mostradas[1] = mostradas[1].slice(0, max - 1) + "…";
  return (
    <text x={x} y={y} textAnchor="end" fontSize={12} fill="currentColor" className="rotulo-eixo">
      <title>{texto}</title>
      {mostradas.map((l, i) => (
        <tspan key={i} x={x} dx={-6} dy={i === 0 ? (mostradas.length > 1 ? -3 : 4) : 13}>
          {l}
        </tspan>
      ))}
    </text>
  );
}

// ---------------------------------------------------------------------------

export interface Mes {
  mes: string;
  requisicoes: number;
  expedido: number;
  estoque: number;
  descarte: number;
  perda: number;
}

/** Valor expedido x valor que retornou/foi baixado, por mês (barras agrupadas, um eixo). */
export function GraficoMensal({ dados }: { dados: Mes[] }) {
  const c = useCores();
  const linhas = dados.map((m) => ({
    mes: m.mes,
    Expedido: Number(m.expedido),
    Retornado: Number(m.estoque) + Number(m.descarte) + Number(m.perda),
  }));
  // Um mês só: um gráfico de uma barra não diz nada; mostra os números.
  const comMovimento = linhas.filter((l) => l.Expedido || l.Retornado);
  if (comMovimento.length < 2)
    return comMovimento.length === 0 ? (
      <p className="sutil grafico-vazio">Sem movimentação no período.</p>
    ) : (
      <div className="grafico-numeros">
        <div>
          <small>Expedido em {rotuloMes(comMovimento[0].mes)}</small>
          <b>{moeda(comMovimento[0].Expedido)}</b>
        </div>
        <div>
          <small>Retornado (estoque + descarte + perda)</small>
          <b>{moeda(comMovimento[0].Retornado)}</b>
        </div>
        <p className="sutil">Único mês com movimento no período — o gráfico de evolução aparece a partir do segundo.</p>
      </div>
    );
  return (
    <div className="grafico">
      <ResponsiveContainer>
        <BarChart data={linhas} barGap={2} barCategoryGap="28%" margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={c.grade} />
          <XAxis dataKey="mes" tickFormatter={rotuloMes} {...eixo} />
          <YAxis tickFormatter={moedaCurta} width={78} {...eixo} />
          <Tooltip cursor={{ fill: c["superficie-3"], opacity: 0.6 }} content={<Dica formato={moeda} titulo={rotuloMes} />} />
          <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12.5 }} />
          <Bar dataKey="Expedido" fill={c["serie-1"]} radius={[4, 4, 0, 0]} maxBarSize={34} />
          <Bar dataKey="Retornado" name="Retornado (estoque + descarte + perda)" fill={c["serie-2"]} radius={[4, 4, 0, 0]} maxBarSize={34} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface DestinoFilial {
  filial: string;
  estoque: number;
  descarte: number;
  perda: number;
}

/** Destino das devoluções por filial, em % (barras 100% empilhadas). */
export function GraficoDestino({ dados }: { dados: DestinoFilial[] }) {
  const c = useCores();
  const linhas = dados.map((d) => {
    const total = Number(d.estoque) + Number(d.descarte) + Number(d.perda) || 1;
    return {
      filial: d.filial,
      Estoque: (Number(d.estoque) / total) * 100,
      Descarte: (Number(d.descarte) / total) * 100,
      Perda: (Number(d.perda) / total) * 100,
    };
  });
  const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  return (
    <div className="grafico" style={{ height: Math.max(160, 70 + linhas.length * 44) }}>
      <ResponsiveContainer>
        <BarChart data={linhas} layout="vertical" barCategoryGap="30%" margin={{ top: 4, right: 12, left: 4, bottom: 0 }}>
          <CartesianGrid horizontal={false} stroke={c.grade} />
          <XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} {...eixo} />
          <YAxis type="category" dataKey="filial" width={larguraNomes(130)} interval={0} {...eixo} tick={<RotuloEixo largura={larguraNomes(130) - 6} />} />
          <Tooltip cursor={{ fill: c["superficie-3"], opacity: 0.6 }} content={<Dica formato={pct} />} />
          <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12.5 }} />
          <Bar dataKey="Estoque" stackId="d" fill={c["serie-3"]} stroke={c.superficie} strokeWidth={2} />
          <Bar dataKey="Descarte" stackId="d" fill={c["serie-2"]} stroke={c.superficie} strokeWidth={2} />
          <Bar dataKey="Perda" stackId="d" fill={c["serie-1"]} stroke={c.superficie} strokeWidth={2} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface Faixa {
  faixa: string;
  itens: number;
  valor: number;
}

/** Valor em exposição por idade (faixas ordenadas; mais antigo = mais escuro). */
export function GraficoIdade({ dados }: { dados: Faixa[] }) {
  const c = useCores();
  const tons = [c["seq-1"], c["seq-2"], c["seq-3"], c["seq-4"], c["seq-5"]];
  const linhas = dados.map((d) => ({ faixa: d.faixa, Valor: Number(d.valor), itens: d.itens }));
  const comValor = linhas.filter((l) => l.Valor > 0);
  if (comValor.length === 1)
    return (
      <ValorUnico
        nome={`Todas as amostras estão na faixa ${comValor[0].faixa}`}
        valor={moeda(comValor[0].Valor)}
        nota={`${comValor[0].itens} item(ns). A distribuição por idade aparece quando houver amostras em mais de uma faixa.`}
      />
    );
  return (
    <div className="grafico">
      <ResponsiveContainer>
        <BarChart data={linhas} barCategoryGap="22%" margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={c.grade} />
          <XAxis dataKey="faixa" {...eixo} interval={0} tick={{ fontSize: 11.5 }} />
          <YAxis tickFormatter={moedaCurta} width={78} {...eixo} />
          <Tooltip
            cursor={{ fill: c["superficie-3"], opacity: 0.6 }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <div className="dica-grafico">
                  <strong>{label}</strong>
                  <div className="linha-dica">
                    <span>Valor</span>
                    <b>{moeda(Number(payload[0].value))}</b>
                  </div>
                  <div className="linha-dica">
                    <span>Itens</span>
                    <b>{payload[0].payload.itens}</b>
                  </div>
                </div>
              ) : null
            }
          />
          <Bar dataKey="Valor" radius={[4, 4, 0, 0]} maxBarSize={56}>
            {linhas.map((_, i) => (
              <Cell key={i} fill={tons[i]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Ranking em barras horizontais (um tom). */
export function GraficoRanking({
  dados,
  rotulo,
  valor,
  formato = moeda,
  nomeValor = "Valor",
}: {
  dados: Record<string, unknown>[];
  rotulo: string;
  valor: string;
  formato?: (v: number) => string;
  nomeValor?: string;
}) {
  const c = useCores();
  const linhas = dados.map((d) => ({ nome: String(d[rotulo]), [nomeValor]: Number(d[valor]) }));
  if (linhas.length === 1)
    return <ValorUnico nome={linhas[0].nome} valor={formato(linhas[0][nomeValor] as number)} nota="Único item no período — o ranking aparece a partir de dois." />;
  const contagem = formato !== moeda;
  return (
    <div className="grafico" style={{ height: Math.max(140, 40 + linhas.length * 40) }}>
      <ResponsiveContainer>
        <BarChart data={linhas} layout="vertical" barCategoryGap="24%" margin={{ top: 0, right: 12, left: 4, bottom: 0 }}>
          <CartesianGrid horizontal={false} stroke={c.grade} />
          <XAxis type="number" allowDecimals={!contagem} tickFormatter={contagem ? (v) => qtd(v) : moedaCurta} {...eixo} />
          <YAxis type="category" dataKey="nome" width={larguraNomes(190)} {...eixo} tick={<RotuloEixo largura={larguraNomes(190) - 6} />} interval={0} />
          <Tooltip cursor={{ fill: c["superficie-3"], opacity: 0.6 }} content={<Dica formato={formato} />} />
          <Bar dataKey={nomeValor} fill={c["serie-1"]} radius={[0, 4, 4, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Armazenado não exposto
// ---------------------------------------------------------------------------

export type GrupoSituacao = {
  grupo: string;
  expostos: number;
  nao_expostos: number;
  pendentes: number;
  outros: number;
  m2_potencial: number;
  m2_exposto: number;
};

/** Produtos elegíveis por grupo, empilhados por situação (contagem). */
export function GraficoSituacao({ dados, rotulo = (g: string) => g }: { dados: GrupoSituacao[]; rotulo?: (g: string) => string }) {
  const c = useCores();
  const linhas = dados.map((d) => ({
    grupo: rotulo(d.grupo),
    Expostos: Number(d.expostos),
    "Não expostos": Number(d.nao_expostos),
    Pendentes: Number(d.pendentes),
    Outros: Number(d.outros),
  }));
  return (
    <div className="grafico" style={{ height: Math.max(170, 80 + linhas.length * 40) }}>
      <ResponsiveContainer>
        <BarChart data={linhas} layout="vertical" barCategoryGap="28%" margin={{ top: 4, right: 12, left: 4, bottom: 0 }}>
          <CartesianGrid horizontal={false} stroke={c.grade} />
          <XAxis type="number" allowDecimals={false} {...eixo} />
          <YAxis type="category" dataKey="grupo" width={larguraNomes(150)} interval={0} {...eixo} tick={<RotuloEixo largura={larguraNomes(150) - 6} />} />
          <Tooltip cursor={{ fill: c["superficie-3"], opacity: 0.6 }} content={<Dica formato={(v) => String(v)} />} />
          <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12.5 }} />
          <Bar dataKey="Expostos" stackId="s" fill={c["serie-3"]} stroke={c.superficie} strokeWidth={2} />
          <Bar dataKey="Não expostos" stackId="s" fill={c["serie-2"]} stroke={c.superficie} strokeWidth={2} />
          <Bar dataKey="Pendentes" stackId="s" fill={c["serie-1"]} stroke={c.superficie} strokeWidth={2} />
          <Bar dataKey="Outros" stackId="s" fill={c.sutil} fillOpacity={0.45} stroke={c.superficie} strokeWidth={2} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Metragem potencial x metragem exposta por grupo (barras agrupadas, m²). */
export function GraficoMetragem({ dados }: { dados: GrupoSituacao[] }) {
  const c = useCores();
  const linhas = dados.map((d) => ({ grupo: d.grupo, Potencial: Number(d.m2_potencial), Exposta: Number(d.m2_exposto) }));
  const m2 = (v: number) => `${qtd(v)} m²`;
  return (
    <div className="grafico" style={{ height: Math.max(170, 80 + linhas.length * 46) }}>
      <ResponsiveContainer>
        <BarChart data={linhas} layout="vertical" barGap={2} barCategoryGap="26%" margin={{ top: 4, right: 12, left: 4, bottom: 0 }}>
          <CartesianGrid horizontal={false} stroke={c.grade} />
          <XAxis type="number" tickFormatter={(v) => qtd(v)} {...eixo} />
          <YAxis type="category" dataKey="grupo" width={larguraNomes(150)} interval={0} {...eixo} tick={<RotuloEixo largura={larguraNomes(150) - 6} />} />
          <Tooltip cursor={{ fill: c["superficie-3"], opacity: 0.6 }} content={<Dica formato={m2} />} />
          <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12.5 }} />
          <Bar dataKey="Potencial" name="m² potencial" fill={c["serie-1"]} radius={[0, 4, 4, 0]} maxBarSize={16} />
          <Bar dataKey="Exposta" name="m² exposto" fill={c["serie-3"]} radius={[0, 4, 4, 0]} maxBarSize={16} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
