-- Armazenado não exposto: classificação só até departamento.
-- Remove código de fábrica, categoria e subcategoria (instalações que já aplicaram a 004).
ALTER TABLE produtos DROP COLUMN IF EXISTS codigo_fabrica;
ALTER TABLE produtos DROP COLUMN IF EXISTS categoria;
ALTER TABLE produtos DROP COLUMN IF EXISTS subcategoria;

-- Políticas com condições nesses campos: retira a condição (e o grupo, se ficar vazio).
UPDATE exposicao_politicas p
SET regras = jsonb_build_object('grupos', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('condicoes', g.conds))
        FROM (SELECT (SELECT jsonb_agg(c) FROM jsonb_array_elements(grp->'condicoes') c
                      WHERE c->>'campo' NOT IN ('categoria', 'subcategoria')) AS conds
              FROM jsonb_array_elements(p.regras->'grupos') grp) g
        WHERE g.conds IS NOT NULL), '[]'::jsonb))
WHERE regras::text ~ '"campo": ?"(sub)?categoria"';
