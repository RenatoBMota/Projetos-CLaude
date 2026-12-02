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
