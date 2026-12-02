-- Módulo "Armazenado não exposto": produtos com estoque que deveriam estar no
-- mostruário da loja. Estoque e curva ABC vêm de planilha (Winthor); o motor de
-- regras marca os elegíveis; a conferência física confirma; o que não está
-- exposto vira solicitação de exposição com prazo.

ALTER TYPE perfil_usuario ADD VALUE IF NOT EXISTS 'gestor_filial';
ALTER TYPE perfil_usuario ADD VALUE IF NOT EXISTS 'conferente';
ALTER TYPE perfil_usuario ADD VALUE IF NOT EXISTS 'responsavel_exposicao';
ALTER TYPE perfil_usuario ADD VALUE IF NOT EXISTS 'consulta';

-- Classificação comercial e área necessária para expor (≠ área da peça)
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS codigo_fabrica text;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS departamento text;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS categoria text;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS subcategoria text;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS area_exposicao_m2 numeric(10,3) CHECK (area_exposicao_m2 > 0);

-- Parâmetros gerais do módulo (uma linha): pesos, faixas, prazos, validade, fotos
CREATE TABLE IF NOT EXISTS exposicao_config (
    id          smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    parametros  jsonb NOT NULL,
    usuario_id  bigint REFERENCES usuarios(id),
    alterado_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO exposicao_config (parametros) VALUES ('{
  "pesos": {"curva": {"A": 40, "B": 25, "C": 10},
            "estoque_acima": {"limite": 10, "pontos": 20},
            "entrada_recente": {"dias": 60, "pontos": 15},
            "fornecedores_estrategicos": {"ids": [], "pontos": 10},
            "valor_alto": {"limite": 5000, "pontos": 15}},
  "faixas": {"critica": 80, "alta": 60, "media": 40},
  "prazos": {"critica": 2, "alta": 5, "media": 10, "baixa": 15},
  "validade_confirmacao_dias": 90,
  "foto_conferencia": "opcional",
  "foto_conclusao": "obrigatoria"
}') ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS feriados (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    data        date NOT NULL,
    descricao   text NOT NULL,
    filial_id   bigint REFERENCES filiais(id),  -- nulo = todas as filiais
    UNIQUE NULLS NOT DISTINCT (data, filial_id)
);

-- Importações da planilha de estoque (o mesmo arquivo não entra duas vezes)
CREATE TABLE IF NOT EXISTS estoque_importacoes (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    arquivo         text NOT NULL,
    hash            text NOT NULL UNIQUE,
    data_referencia date NOT NULL,
    linhas          integer NOT NULL,
    ignoradas       integer NOT NULL DEFAULT 0,
    filiais         bigint[] NOT NULL,
    usuario_id      bigint NOT NULL REFERENCES usuarios(id),
    criado_em       timestamptz NOT NULL DEFAULT now()
);

-- Fotografia do estoque por filial na data da importação
CREATE TABLE IF NOT EXISTS estoque_posicoes (
    importacao_id   bigint NOT NULL REFERENCES estoque_importacoes(id),
    filial_id       bigint NOT NULL REFERENCES filiais(id),
    produto_id      bigint NOT NULL REFERENCES produtos(id),
    quantidade      numeric(14,3) NOT NULL,
    unidade         text,
    curva_abc       text,
    custo_unitario  numeric(14,4),
    ultima_entrada  date,
    PRIMARY KEY (importacao_id, filial_id, produto_id)
);
CREATE INDEX IF NOT EXISTS estoque_posicoes_filial_idx ON estoque_posicoes (filial_id, importacao_id);

-- Políticas de elegibilidade. regras = {"grupos": [{"condicoes": [...]}]}:
-- grupos ligados por OU, condições do grupo por E. Política da filial prevalece
-- sobre as globais (filial_id nulo).
CREATE TABLE IF NOT EXISTS exposicao_politicas (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome        text NOT NULL,
    filial_id   bigint REFERENCES filiais(id),
    regras      jsonb NOT NULL,
    incluir_skus text[] NOT NULL DEFAULT '{}',  -- sempre elegíveis (se ativos e com estoque)
    excluir_skus text[] NOT NULL DEFAULT '{}',  -- nunca elegíveis
    versao      integer NOT NULL DEFAULT 1,
    ativo       boolean NOT NULL DEFAULT true,
    criado_em   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS exposicao_politica_versoes (
    politica_id bigint NOT NULL REFERENCES exposicao_politicas(id),
    versao      integer NOT NULL,
    dados       jsonb NOT NULL,
    usuario_id  bigint NOT NULL REFERENCES usuarios(id),
    criado_em   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (politica_id, versao)
);

-- Cada execução do motor por filial; a última define os elegíveis atuais
CREATE TABLE IF NOT EXISTS exposicao_avaliacoes (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    filial_id       bigint NOT NULL REFERENCES filiais(id),
    importacao_id   bigint REFERENCES estoque_importacoes(id),
    analisados      integer NOT NULL,
    elegiveis       integer NOT NULL,
    politicas       jsonb NOT NULL,  -- [{id, nome, versao}] usadas
    usuario_id      bigint REFERENCES usuarios(id),
    criado_em       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exposicao_avaliacoes_filial_idx ON exposicao_avaliacoes (filial_id, id DESC);

CREATE TABLE IF NOT EXISTS exposicao_elegiveis (
    avaliacao_id    bigint NOT NULL REFERENCES exposicao_avaliacoes(id),
    filial_id       bigint NOT NULL REFERENCES filiais(id),
    produto_id      bigint NOT NULL REFERENCES produtos(id),
    politica_id     bigint REFERENCES exposicao_politicas(id),
    politica_versao integer,
    pontuacao       integer NOT NULL,
    prioridade      text NOT NULL CHECK (prioridade IN ('critica', 'alta', 'media', 'baixa')),
    motivo          text NOT NULL,
    quantidade      numeric(14,3) NOT NULL,
    unidade         text,
    curva_abc       text,
    custo_unitario  numeric(14,4),
    valor_estoque   numeric(16,2),
    ultima_entrada  date,
    PRIMARY KEY (avaliacao_id, produto_id)
);
CREATE INDEX IF NOT EXISTS exposicao_elegiveis_produto_idx ON exposicao_elegiveis (filial_id, produto_id);

-- Conferência física na loja
CREATE TABLE IF NOT EXISTS exposicao_conferencias (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    filial_id       bigint NOT NULL REFERENCES filiais(id),
    produto_id      bigint NOT NULL REFERENCES produtos(id),
    avaliacao_id    bigint REFERENCES exposicao_avaliacoes(id),
    resultado       text NOT NULL CHECK (resultado IN ('exposto', 'nao_exposto', 'nao_localizado', 'nao_aplicavel')),
    local           text,
    observacao      text,
    divergencia     boolean NOT NULL DEFAULT false,  -- estava exposto e não está mais
    -- "Não aplicável" depende de aprovação (nulo = aguardando)
    aprovado        boolean,
    aprovado_por    bigint REFERENCES usuarios(id),
    aprovado_em     timestamptz,
    usuario_id      bigint NOT NULL REFERENCES usuarios(id),
    criado_em       timestamptz NOT NULL DEFAULT now(),
    CHECK (resultado <> 'nao_aplicavel' OR length(trim(coalesce(observacao, ''))) >= 3)
);
CREATE INDEX IF NOT EXISTS exposicao_conferencias_produto_idx ON exposicao_conferencias (filial_id, produto_id, id DESC);

CREATE SEQUENCE IF NOT EXISTS exposicao_numero_seq;

CREATE TABLE IF NOT EXISTS exposicao_solicitacoes (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    numero          text NOT NULL UNIQUE
                    DEFAULT 'EXP-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('exposicao_numero_seq')::text, 5, '0'),
    filial_id       bigint NOT NULL REFERENCES filiais(id),
    produto_id      bigint NOT NULL REFERENCES produtos(id),
    conferencia_id  bigint NOT NULL REFERENCES exposicao_conferencias(id),
    avaliacao_id    bigint REFERENCES exposicao_avaliacoes(id),
    prioridade      text NOT NULL CHECK (prioridade IN ('critica', 'alta', 'media', 'baixa')),
    motivo          text NOT NULL,
    quantidade      numeric(14,3),
    unidade         text,
    area_exposicao_m2 numeric(10,3),
    responsavel_id  bigint REFERENCES usuarios(id),
    status          text NOT NULL DEFAULT 'aguardando_exposicao'
                    CHECK (status IN ('aguardando_exposicao', 'em_execucao', 'exposto', 'cancelado')),
    prazo           date NOT NULL,
    aberta_em       timestamptz NOT NULL DEFAULT now(),
    concluida_em    timestamptz,
    concluida_por   bigint REFERENCES usuarios(id),
    observacao      text
);
-- Uma solicitação ativa por filial + produto
CREATE UNIQUE INDEX IF NOT EXISTS exposicao_solicitacoes_ativa_idx ON exposicao_solicitacoes (filial_id, produto_id)
    WHERE status IN ('aguardando_exposicao', 'em_execucao');

CREATE TABLE IF NOT EXISTS exposicao_eventos (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    solicitacao_id  bigint NOT NULL REFERENCES exposicao_solicitacoes(id),
    tipo            text NOT NULL CHECK (tipo IN ('abertura', 'atribuicao', 'inicio', 'prorrogacao',
                                                  'conclusao', 'cancelamento')),
    descricao       text,
    justificativa   text,
    usuario_id      bigint NOT NULL REFERENCES usuarios(id),
    criado_em       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exposicao_eventos_sol_idx ON exposicao_eventos (solicitacao_id);

-- Fotos da conferência e da conclusão (arquivo em ANEXOS_DIR)
CREATE TABLE IF NOT EXISTS exposicao_evidencias (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    conferencia_id  bigint REFERENCES exposicao_conferencias(id),
    solicitacao_id  bigint REFERENCES exposicao_solicitacoes(id),
    nome_arquivo    text NOT NULL,
    tipo_conteudo   text NOT NULL,
    tamanho         bigint NOT NULL,
    caminho         text NOT NULL UNIQUE,
    usuario_id      bigint NOT NULL REFERENCES usuarios(id),
    criado_em       timestamptz NOT NULL DEFAULT now(),
    CHECK (conferencia_id IS NOT NULL OR solicitacao_id IS NOT NULL)
);

-- Situação atual de cada produto elegível (sempre calculada na hora):
-- solicitação ativa > amostra em exposição no Mostruário > última conferência válida.
CREATE OR REPLACE VIEW vw_exposicao_situacao AS
WITH ultima AS (
    SELECT DISTINCT ON (filial_id) id, filial_id, criado_em
    FROM exposicao_avaliacoes ORDER BY filial_id, id DESC
),
mostruario AS (
    SELECT filial_id, produto_id, sum(qtd_em_loja) AS qtd_em_loja, min(primeira_expedicao_em) AS desde
    FROM vw_posicao_item WHERE qtd_em_loja > 0 GROUP BY filial_id, produto_id
),
conferencia AS (
    SELECT DISTINCT ON (filial_id, produto_id) *
    FROM exposicao_conferencias
    WHERE NOT (resultado = 'nao_aplicavel' AND aprovado IS FALSE)
    ORDER BY filial_id, produto_id, id DESC
),
validade AS (
    SELECT COALESCE((parametros->>'validade_confirmacao_dias')::int, 90) AS dias FROM exposicao_config WHERE id = 1
)
SELECT
    e.filial_id, e.produto_id, e.avaliacao_id, u.criado_em AS avaliado_em,
    e.pontuacao, e.prioridade, e.motivo, e.quantidade, e.unidade, e.curva_abc, e.custo_unitario,
    e.valor_estoque, e.ultima_entrada, p.area_exposicao_m2,
    m.qtd_em_loja AS qtd_mostruario, m.desde AS mostruario_desde,
    c.id AS conferencia_id, c.resultado AS ultima_conferencia, c.criado_em AS conferido_em,
    s.id AS solicitacao_id, s.numero AS solicitacao_numero, s.prazo AS solicitacao_prazo,
    CASE
        WHEN s.id IS NOT NULL THEN s.status
        WHEN m.produto_id IS NOT NULL THEN 'exposto_mostruario'
        WHEN c.resultado = 'exposto' AND c.criado_em >= now() - make_interval(days => v.dias) THEN 'exposto_confirmado'
        WHEN c.resultado = 'nao_aplicavel' AND c.aprovado THEN 'nao_aplicavel'
        WHEN c.resultado = 'nao_aplicavel' THEN 'aguardando_aprovacao'
        WHEN c.resultado = 'nao_localizado' THEN 'nao_localizado'
        ELSE 'pendente_conferencia'
    END AS situacao,
    (c.resultado = 'exposto' AND c.criado_em < now() - make_interval(days => v.dias)) AS revalidacao
FROM exposicao_elegiveis e
JOIN ultima u ON u.id = e.avaliacao_id
JOIN produtos p ON p.id = e.produto_id
CROSS JOIN validade v
LEFT JOIN mostruario m ON m.filial_id = e.filial_id AND m.produto_id = e.produto_id
LEFT JOIN conferencia c ON c.filial_id = e.filial_id AND c.produto_id = e.produto_id
LEFT JOIN exposicao_solicitacoes s ON s.filial_id = e.filial_id AND s.produto_id = e.produto_id
     AND s.status IN ('aguardando_exposicao', 'em_execucao');
