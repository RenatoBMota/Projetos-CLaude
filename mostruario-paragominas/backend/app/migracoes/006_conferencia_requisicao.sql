-- Conferência "está exposto" lança o produto no Mostruário (requisição já aprovada e expedida).
ALTER TABLE exposicao_conferencias ADD COLUMN IF NOT EXISTS requisicao_id bigint REFERENCES solicitacoes(id);
