-- Mostruário Paragominas — modelo de dados (PostgreSQL 16)
--
-- Controle das amostras da requisição até a devolução. O estoque do depósito
-- fica no ERP; aqui só existe o ciclo da amostra.
--
-- Fonte de verdade: tabela `movimentacoes` (imutável). Saldos e status de item
-- são derivados na view `vw_posicao_item`.

BEGIN;

-- Busca sem diferenciar acentos ("vinil" encontra "Vinílico").
CREATE EXTENSION IF NOT EXISTS unaccent;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------

CREATE TYPE perfil_usuario AS ENUM (
    'requisitante', 'aprovador_comercial', 'aprovador_logistica',
    'deposito', 'gestor', 'admin',
    'requisitante_geral',  -- conta compartilhada; o promotor informa o nome
    -- módulo Armazenado não exposto
    'gestor_filial', 'conferente', 'responsavel_exposicao', 'consulta'
);

CREATE TYPE status_solicitacao AS ENUM (
    'rascunho', 'aguardando_aprovacao_comercial', 'aguardando_aprovacao_logistica',
    'aguardando_expedicao', 'em_exposicao', 'devolucao_parcial',
    'encerrada', 'reprovada', 'cancelada'
);

CREATE TYPE etapa_aprovacao AS ENUM ('comercial', 'logistica');
CREATE TYPE decisao_aprovacao AS ENUM ('aprovada', 'reprovada');

CREATE TYPE tipo_motivo AS ENUM ('descarte', 'perda', 'reprovacao', 'cancelamento', 'estorno');

CREATE TYPE tipo_movimentacao AS ENUM (
    'expedicao',           -- saída para a loja
    'devolucao_estoque',   -- voltou e vai para o estoque (lançado no ERP)
    'devolucao_descarte',  -- voltou sem condição de uso
    'perda',               -- não voltou
    'estorno'              -- anula uma movimentação anterior
);

-- ---------------------------------------------------------------------------
-- Cadastros
-- ---------------------------------------------------------------------------

CREATE TABLE filiais (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo      text NOT NULL UNIQUE,
    nome        text NOT NULL,
    cnpj        text,
    ativo       boolean NOT NULL DEFAULT true,
    criado_em   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE usuarios (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome        text NOT NULL,
    matricula   text UNIQUE,
    email       text NOT NULL UNIQUE,
    senha_hash  text NOT NULL,
    -- Filial de lotação; nulo para usuários corporativos (ex.: administrador).
    filial_id   bigint REFERENCES filiais(id),
    -- Obriga a troca da senha no próximo login (senha criada pelo administrador).
    trocar_senha boolean NOT NULL DEFAULT true,
    ativo       boolean NOT NULL DEFAULT true,
    criado_em   timestamptz NOT NULL DEFAULT now()
);

-- Um usuário pode ter mais de um perfil.
CREATE TABLE usuario_perfis (
    usuario_id  bigint NOT NULL REFERENCES usuarios(id),
    perfil      perfil_usuario NOT NULL,
    PRIMARY KEY (usuario_id, perfil)
);

-- Abrangência: filiais em que o usuário pode ver/agir além da própria.
CREATE TABLE usuario_filiais (
    usuario_id  bigint NOT NULL REFERENCES usuarios(id),
    filial_id   bigint NOT NULL REFERENCES filiais(id),
    PRIMARY KEY (usuario_id, filial_id)
);

CREATE TABLE fornecedores (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo        text NOT NULL UNIQUE,
    razao_social  text NOT NULL,
    cnpj          text,
    contato       text,
    ativo         boolean NOT NULL DEFAULT true
);

CREATE TABLE produtos (
    id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sku               text NOT NULL UNIQUE,
    descricao         text NOT NULL,
    marca             text,
    linha             text,
    formato           text,
    unidade           text NOT NULL DEFAULT 'PC',
    fornecedor_id     bigint REFERENCES fornecedores(id),
    custo_referencia  numeric(14,4) NOT NULL DEFAULT 0 CHECK (custo_referencia >= 0),
    ativo             boolean NOT NULL DEFAULT true
);

CREATE TABLE motivos (
    id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo               tipo_motivo NOT NULL,
    descricao          text NOT NULL,
    exige_observacao   boolean NOT NULL DEFAULT false,
    ativo              boolean NOT NULL DEFAULT true,
    UNIQUE (tipo, descricao)
);

-- ---------------------------------------------------------------------------
-- Requisições
-- ---------------------------------------------------------------------------

CREATE SEQUENCE protocolo_seq;

CREATE TABLE solicitacoes (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    protocolo       text NOT NULL UNIQUE
                    DEFAULT to_char(now(), 'YYYY') || '-' || lpad(nextval('protocolo_seq')::text, 6, '0'),
    filial_id       bigint NOT NULL REFERENCES filiais(id),
    requisitante_id bigint NOT NULL REFERENCES usuarios(id),
    -- Preenchidos quando a requisição é feita pela conta "requisitante geral"
    solicitante_nome    text,
    solicitante_empresa text,
    finalidade      text,
    justificativa   text,
    prioridade      smallint NOT NULL DEFAULT 2 CHECK (prioridade BETWEEN 1 AND 3),
    status          status_solicitacao NOT NULL DEFAULT 'rascunho',
    motivo_id       bigint REFERENCES motivos(id),  -- cancelamento
    observacao      text,
    criado_em       timestamptz NOT NULL DEFAULT now(),
    enviado_em      timestamptz,
    encerrado_em    timestamptz
);

CREATE INDEX ON solicitacoes (filial_id, status);
CREATE INDEX ON solicitacoes (requisitante_id);
CREATE INDEX solicitacoes_solicitante_nome_idx ON solicitacoes (lower(solicitante_nome));

CREATE TABLE itens_solicitacao (
    id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    solicitacao_id        bigint NOT NULL REFERENCES solicitacoes(id),
    produto_id            bigint NOT NULL REFERENCES produtos(id),
    quantidade_solicitada numeric(12,3) NOT NULL CHECK (quantidade_solicitada > 0),
    -- A logística pode aprovar menos que o solicitado; nulo = igual ao solicitado.
    quantidade_aprovada   numeric(12,3) CHECK (quantidade_aprovada >= 0),
    custo_referencia      numeric(14,4) NOT NULL CHECK (custo_referencia >= 0),
    observacao            text,
    UNIQUE (solicitacao_id, produto_id),
    CHECK (quantidade_aprovada IS NULL OR quantidade_aprovada <= quantidade_solicitada)
);

CREATE TABLE aprovacoes (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    solicitacao_id  bigint NOT NULL REFERENCES solicitacoes(id),
    etapa           etapa_aprovacao NOT NULL,
    decisao         decisao_aprovacao NOT NULL,
    aprovador_id    bigint NOT NULL REFERENCES usuarios(id),
    motivo_id       bigint REFERENCES motivos(id),
    observacao      text,
    decidido_em     timestamptz NOT NULL DEFAULT now(),
    UNIQUE (solicitacao_id, etapa),
    CHECK (decisao = 'aprovada' OR motivo_id IS NOT NULL OR observacao IS NOT NULL)
);

-- ---------------------------------------------------------------------------
-- Ajustes de quantidade por item (com justificativa)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS ajustes_item (
    id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    item_id              bigint NOT NULL REFERENCES itens_solicitacao(id),
    tipo                 text NOT NULL CHECK (tipo IN ('aprovacao_comercial', 'aprovacao_logistica',
                                                       'expedicao_parcial', 'saldo_cancelado')),
    quantidade_anterior  numeric(12,3) NOT NULL,
    quantidade_nova      numeric(12,3) NOT NULL,
    justificativa        text NOT NULL CHECK (length(trim(justificativa)) >= 3),
    usuario_id           bigint NOT NULL REFERENCES usuarios(id),
    criado_em            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ajustes_item_item_id_idx ON ajustes_item (item_id);

-- ---------------------------------------------------------------------------
-- Movimentações (livro imutável)
-- ---------------------------------------------------------------------------

CREATE TABLE movimentacoes (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    item_id             bigint NOT NULL REFERENCES itens_solicitacao(id),
    tipo                tipo_movimentacao NOT NULL,
    quantidade          numeric(12,3) NOT NULL CHECK (quantidade > 0),
    -- Preenchido pelo trigger: expedição usa o custo do produto (se não
    -- informado); devolução/perda usam o custo médio expedido do item.
    custo_unitario      numeric(14,4) NOT NULL CHECK (custo_unitario >= 0),
    motivo_id           bigint REFERENCES motivos(id),
    observacao          text,
    estorno_de_id       bigint UNIQUE REFERENCES movimentacoes(id),
    usuario_id          bigint NOT NULL REFERENCES usuarios(id),
    ocorrido_em         timestamptz NOT NULL DEFAULT now(),
    registrado_em       timestamptz NOT NULL DEFAULT now(),
    chave_idempotencia  text NOT NULL UNIQUE,
    CHECK ((tipo = 'estorno') = (estorno_de_id IS NOT NULL))
);

CREATE INDEX ON movimentacoes (item_id);
CREATE INDEX ON movimentacoes (tipo, ocorrido_em);

-- ---------------------------------------------------------------------------
-- Anexos (fotos, comprovantes de coleta/recebimento)
-- O arquivo fica em disco (ANEXOS_DIR); aqui só os metadados.
-- ---------------------------------------------------------------------------

CREATE TABLE anexos (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    solicitacao_id  bigint NOT NULL REFERENCES solicitacoes(id),
    nome_arquivo    text NOT NULL,
    tipo_conteudo   text NOT NULL,
    tamanho         bigint NOT NULL,
    caminho         text NOT NULL UNIQUE,
    descricao       text,
    usuario_id      bigint NOT NULL REFERENCES usuarios(id),
    criado_em       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ON anexos (solicitacao_id);

-- ---------------------------------------------------------------------------
-- Auditoria
-- ---------------------------------------------------------------------------

CREATE TABLE auditoria (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id    bigint REFERENCES usuarios(id),
    entidade      text NOT NULL,
    entidade_id   bigint NOT NULL,
    acao          text NOT NULL,
    dados_antes   jsonb,
    dados_depois  jsonb,
    motivo        text,
    ocorrido_em   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ON auditoria (entidade, entidade_id);

-- ---------------------------------------------------------------------------
-- Posição por item (derivada das movimentações não estornadas)
-- ---------------------------------------------------------------------------

CREATE VIEW vw_posicao_item AS
WITH validas AS (
    SELECT m.*
    FROM movimentacoes m
    WHERE m.tipo <> 'estorno'
      AND NOT EXISTS (SELECT 1 FROM movimentacoes e WHERE e.estorno_de_id = m.id)
),
totais AS (
    SELECT
        i.id AS item_id,
        COALESCE(sum(v.quantidade) FILTER (WHERE v.tipo = 'expedicao'), 0)          AS qtd_expedida,
        COALESCE(sum(v.quantidade) FILTER (WHERE v.tipo = 'devolucao_estoque'), 0)  AS qtd_estoque,
        COALESCE(sum(v.quantidade) FILTER (WHERE v.tipo = 'devolucao_descarte'), 0) AS qtd_descarte,
        COALESCE(sum(v.quantidade) FILTER (WHERE v.tipo = 'perda'), 0)              AS qtd_perda,
        COALESCE(sum(v.quantidade * v.custo_unitario) FILTER (WHERE v.tipo = 'expedicao'), 0)          AS valor_expedido,
        round(COALESCE(sum(v.quantidade * v.custo_unitario) FILTER (WHERE v.tipo = 'devolucao_descarte'), 0), 2) AS valor_descarte,
        round(COALESCE(sum(v.quantidade * v.custo_unitario) FILTER (WHERE v.tipo = 'perda'), 0), 2)              AS valor_perda,
        min(v.ocorrido_em) FILTER (WHERE v.tipo = 'expedicao') AS primeira_expedicao_em,
        max(v.ocorrido_em) FILTER (WHERE v.tipo <> 'expedicao') AS ultimo_retorno_em
    FROM itens_solicitacao i
    LEFT JOIN validas v ON v.item_id = i.id
    GROUP BY i.id
)
SELECT
    i.id AS item_id,
    s.id AS solicitacao_id,
    s.protocolo,
    s.filial_id,
    s.requisitante_id,
    i.produto_id,
    p.fornecedor_id,
    COALESCE(i.quantidade_aprovada, i.quantidade_solicitada) AS qtd_aprovada,
    t.qtd_expedida,
    t.qtd_estoque,
    t.qtd_descarte,
    t.qtd_perda,
    t.qtd_expedida - t.qtd_estoque - t.qtd_descarte - t.qtd_perda AS qtd_em_loja,
    COALESCE(i.quantidade_aprovada, i.quantidade_solicitada) - t.qtd_expedida AS qtd_pendente_expedicao,
    -- valor em loja pelo custo médio das expedições do item
    CASE WHEN t.qtd_expedida > 0
         THEN round((t.qtd_expedida - t.qtd_estoque - t.qtd_descarte - t.qtd_perda)
                    * t.valor_expedido / t.qtd_expedida, 2)
         ELSE 0 END AS valor_em_loja,
    t.valor_descarte,
    t.valor_perda,
    t.primeira_expedicao_em,
    CASE WHEN t.qtd_expedida > 0
         THEN (CASE WHEN t.qtd_expedida - t.qtd_estoque - t.qtd_descarte - t.qtd_perda > 0
                    THEN current_date ELSE t.ultimo_retorno_em::date END)
              - t.primeira_expedicao_em::date
    END AS dias_em_exposicao,
    CASE
        WHEN COALESCE(i.quantidade_aprovada, i.quantidade_solicitada) = 0 THEN 'sem_atendimento'
        WHEN t.qtd_expedida = 0 THEN 'aguardando_expedicao'
        WHEN t.qtd_expedida = t.qtd_estoque + t.qtd_descarte + t.qtd_perda
             AND t.qtd_expedida >= COALESCE(i.quantidade_aprovada, i.quantidade_solicitada)
             THEN 'encerrado'
        WHEN t.qtd_expedida < COALESCE(i.quantidade_aprovada, i.quantidade_solicitada)
             THEN 'expedido_parcialmente'
        WHEN t.qtd_estoque + t.qtd_descarte + t.qtd_perda > 0 THEN 'devolucao_parcial'
        ELSE 'em_exposicao'
    END AS status_item
FROM itens_solicitacao i
JOIN solicitacoes s ON s.id = i.solicitacao_id
JOIN produtos p     ON p.id = i.produto_id
JOIN totais t       ON t.item_id = i.id;

-- ---------------------------------------------------------------------------
-- Integridade das movimentações (validada também no backend)
-- ---------------------------------------------------------------------------

CREATE FUNCTION fn_validar_movimentacao() RETURNS trigger AS $$
DECLARE
    v_status      status_solicitacao;
    v_aprovada    numeric;
    v_pos         vw_posicao_item%ROWTYPE;
    v_orig        movimentacoes%ROWTYPE;
    v_motivo_tipo tipo_motivo;
    v_motivo_obs  boolean;
BEGIN
    -- Serializa operações concorrentes no mesmo item.
    PERFORM 1 FROM itens_solicitacao WHERE id = NEW.item_id FOR UPDATE;

    SELECT s.status INTO v_status
    FROM itens_solicitacao i JOIN solicitacoes s ON s.id = i.solicitacao_id
    WHERE i.id = NEW.item_id;

    SELECT * INTO v_pos FROM vw_posicao_item WHERE item_id = NEW.item_id;

    IF NEW.motivo_id IS NOT NULL THEN
        SELECT tipo, exige_observacao INTO v_motivo_tipo, v_motivo_obs
        FROM motivos WHERE id = NEW.motivo_id;
        IF v_motivo_obs AND coalesce(trim(NEW.observacao), '') = '' THEN
            RAISE EXCEPTION 'Motivo exige observação';
        END IF;
    END IF;

    IF NEW.tipo = 'expedicao' THEN
        IF v_status NOT IN ('aguardando_expedicao', 'em_exposicao', 'devolucao_parcial') THEN
            RAISE EXCEPTION 'Requisição % não está liberada para expedição', v_status;
        END IF;
        IF NEW.custo_unitario IS NULL THEN
            SELECT p.custo_referencia INTO NEW.custo_unitario
            FROM itens_solicitacao i JOIN produtos p ON p.id = i.produto_id
            WHERE i.id = NEW.item_id;
        END IF;
        IF NEW.quantidade > v_pos.qtd_pendente_expedicao THEN
            RAISE EXCEPTION 'Expedição (%) maior que o saldo aprovado pendente (%)',
                NEW.quantidade, v_pos.qtd_pendente_expedicao;
        END IF;

    ELSIF NEW.tipo IN ('devolucao_estoque', 'devolucao_descarte', 'perda') THEN
        IF NEW.quantidade > v_pos.qtd_em_loja THEN
            RAISE EXCEPTION 'Quantidade (%) maior que o saldo em loja (%)',
                NEW.quantidade, v_pos.qtd_em_loja;
        END IF;
        NEW.custo_unitario := round(v_pos.valor_em_loja / v_pos.qtd_em_loja, 4);
        IF NEW.tipo = 'devolucao_descarte' AND v_motivo_tipo IS DISTINCT FROM 'descarte' THEN
            RAISE EXCEPTION 'Descarte exige motivo do tipo descarte';
        END IF;
        IF NEW.tipo = 'perda' AND v_motivo_tipo IS DISTINCT FROM 'perda' THEN
            RAISE EXCEPTION 'Perda exige motivo do tipo perda';
        END IF;

    ELSIF NEW.tipo = 'estorno' THEN
        SELECT * INTO v_orig FROM movimentacoes WHERE id = NEW.estorno_de_id;
        IF v_orig.tipo = 'estorno' THEN
            RAISE EXCEPTION 'Não é possível estornar um estorno';
        END IF;
        NEW.custo_unitario := v_orig.custo_unitario;
        IF v_orig.item_id <> NEW.item_id OR v_orig.quantidade <> NEW.quantidade THEN
            RAISE EXCEPTION 'Estorno deve ter o mesmo item e quantidade da movimentação original';
        END IF;
        IF v_orig.tipo = 'expedicao' AND v_orig.quantidade > v_pos.qtd_em_loja THEN
            RAISE EXCEPTION 'Estorne antes as devoluções/perdas desta expedição';
        END IF;
        IF v_motivo_tipo IS DISTINCT FROM 'estorno' THEN
            RAISE EXCEPTION 'Estorno exige motivo do tipo estorno';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_validar_movimentacao
    BEFORE INSERT ON movimentacoes
    FOR EACH ROW EXECUTE FUNCTION fn_validar_movimentacao();

CREATE FUNCTION fn_bloquear_alteracao() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Movimentações não podem ser alteradas nem apagadas; use estorno';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_movimentacao_imutavel
    BEFORE UPDATE OR DELETE ON movimentacoes
    FOR EACH ROW EXECUTE FUNCTION fn_bloquear_alteracao();

-- ---------------------------------------------------------------------------
-- Medidas da peça e quantidade em peças (mesmo conteúdo da migração 003)
-- ---------------------------------------------------------------------------

-- Medidas da peça (lidas da descrição ou informadas no cadastro) para a
-- requisição por peça. pecas_caixa e area_peca_m2 são calculadas:
-- área por peça = m² da caixa ÷ peças da caixa (bate com o m² do ERP);
-- sem os m² da caixa, usa a medida nominal (largura × comprimento).
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS peca_largura_cm numeric(8,2) CHECK (peca_largura_cm > 0);
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS peca_comprimento_cm numeric(8,2) CHECK (peca_comprimento_cm > 0);
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS m2_caixa numeric(10,3) CHECK (m2_caixa > 0);
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS pecas_caixa integer GENERATED ALWAYS AS (
    NULLIF(round(m2_caixa / (peca_largura_cm * peca_comprimento_cm / 10000)), 0)::integer
) STORED;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS area_peca_m2 numeric GENERATED ALWAYS AS (
    COALESCE(
        m2_caixa / NULLIF(round(m2_caixa / (peca_largura_cm * peca_comprimento_cm / 10000)), 0),
        peca_largura_cm * peca_comprimento_cm / 10000
    )
) STORED;

-- Quantidade pedida em peças (a quantidade do item continua em m²)
ALTER TABLE itens_solicitacao ADD COLUMN IF NOT EXISTS quantidade_pecas numeric(12,3) CHECK (quantidade_pecas > 0);

-- ---------------------------------------------------------------------------
-- Armazenado não exposto (mesmo conteúdo da migração 004)
-- ---------------------------------------------------------------------------

-- Módulo "Armazenado não exposto": produtos com estoque que deveriam estar no
-- mostruário da loja. Estoque e curva ABC vêm de planilha (Winthor); o motor de
-- regras marca os elegíveis; a conferência física confirma; o que não está
-- exposto vira solicitação de exposição com prazo.


-- Classificação comercial e área necessária para expor (≠ área da peça)
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS departamento text;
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

-- ---------------------------------------------------------------------------
-- Motivos iniciais
-- ---------------------------------------------------------------------------

INSERT INTO motivos (tipo, descricao, exige_observacao) VALUES
    ('descarte', 'Quebrada / trincada', false),
    ('descarte', 'Riscada / manchada', false),
    ('descarte', 'Lascada nas bordas', false),
    ('descarte', 'Embalagem danificada', false),
    ('descarte', 'Produto fora de linha', false),
    ('descarte', 'Outro', true),
    ('perda', 'Extraviada na loja', false),
    ('perda', 'Danificada na loja sem retorno', false),
    ('perda', 'Extraviada no transporte', false),
    ('perda', 'Outro', true),
    ('reprovacao', 'Sem necessidade comercial', false),
    ('reprovacao', 'Produto sem disponibilidade', false),
    ('reprovacao', 'Quantidade excessiva', false),
    ('reprovacao', 'Outro', true),
    ('cancelamento', 'Desistência da loja', false),
    ('cancelamento', 'Requisição criada por engano', false),
    ('cancelamento', 'Outro', true),
    ('estorno', 'Lançamento em duplicidade', false),
    ('estorno', 'Quantidade informada errada', false),
    ('estorno', 'Outro', true);

COMMIT;

-- Conferência "está exposto" lança no Mostruário (mesmo conteúdo da migração 006)
ALTER TABLE exposicao_conferencias ADD COLUMN IF NOT EXISTS requisicao_id bigint REFERENCES solicitacoes(id);

-- Inventário do Mostruário (mesmo conteúdo da migração 007)
-- Inventário do Mostruário: contagem por escopo (fornecedor, tamanho, produto...) que
-- substitui o saldo em loja. Sobra entra como requisição já aprovada; falta é baixada
-- com o motivo "Ajuste de inventário".
CREATE SEQUENCE IF NOT EXISTS inventario_numero_seq;

CREATE TABLE IF NOT EXISTS inventarios (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    numero        text NOT NULL UNIQUE
                  DEFAULT 'INV-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('inventario_numero_seq')::text, 4, '0'),
    filial_id     bigint NOT NULL REFERENCES filiais(id),
    descricao     text,
    -- {"fornecedor_ids": [], "departamentos": [], "tamanhos": [], "tipos": [], "produto_ids": []}; vazio = tudo
    escopo        jsonb NOT NULL DEFAULT '{}',
    status        text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'fechado', 'cancelado')),
    aberto_por    bigint NOT NULL REFERENCES usuarios(id),
    aberto_em     timestamptz NOT NULL DEFAULT now(),
    encerrado_por bigint REFERENCES usuarios(id),
    encerrado_em  timestamptz,
    observacao    text,
    requisicao_id bigint REFERENCES solicitacoes(id),   -- sobras lançadas no fechamento
    resumo        jsonb
);
CREATE INDEX IF NOT EXISTS inventarios_filial_idx ON inventarios (filial_id, status);

CREATE TABLE IF NOT EXISTS inventario_contagens (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    inventario_id bigint NOT NULL REFERENCES inventarios(id),
    produto_id    bigint NOT NULL REFERENCES produtos(id),
    quantidade    numeric(12,3) NOT NULL CHECK (quantidade >= 0),
    pecas         numeric(12,3) CHECK (pecas >= 0),
    local         text,
    usuario_id    bigint NOT NULL REFERENCES usuarios(id),
    criado_em     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inventario_contagens_idx ON inventario_contagens (inventario_id, produto_id);

CREATE TABLE IF NOT EXISTS inventario_resultados (
    inventario_id bigint NOT NULL REFERENCES inventarios(id),
    produto_id    bigint NOT NULL REFERENCES produtos(id),
    qtd_sistema   numeric(12,3) NOT NULL,
    qtd_contada   numeric(12,3) NOT NULL,
    diferenca     numeric(12,3) NOT NULL,
    custo         numeric(14,4),
    locais        text,
    PRIMARY KEY (inventario_id, produto_id)
);

INSERT INTO motivos (tipo, descricao) VALUES ('perda', 'Ajuste de inventário') ON CONFLICT DO NOTHING;
