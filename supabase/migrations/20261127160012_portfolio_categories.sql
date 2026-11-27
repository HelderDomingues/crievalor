-- Portfólio Crie Valor: CRUD de categorias de projeto.
-- Projeto: nmxfknwkhnengqqjtwru
--
-- Contexto: as categorias eram uma lista hardcoded no frontend
-- (PortfolioAdminPanel.tsx, array categoryOptions). Impossível adicionar,
-- renomear ou excluir sem editar código. Além disso, uma categoria fora da
-- lista fazia o <select> render "Selecione uma categoria" mesmo com valor salvo.
--
-- Este arquivo adiciona:
--   1) public.portfolio_categories
--   2) backfill das categorias em uso
--   3) public.portfolio_rename_category(old, new)   transacional
--   4) public.portfolio_delete_category(name, to)    transacional
--
-- Por que NÃO há FK de public.portfolio_projects.category -> portfolio_categories:
--   category é text NOT NULL DEFAULT ''. Uma FK quebraria qualquer INSERT que
--   não trouxesse categoria e exigiria tornar a coluna nullable — risco alto no
--   fluxo de salvar que já existe. As RPCs abaixo dão a atomicidade que a FK
--   daria (renomear altera categoria e projetos na mesma transação).
--
-- Rollback: DROP FUNCTION e DROP TABLE abaixo. Dados de projeto intactos.

BEGIN;

-- 0) PRÉ-REQUISITO: public.check_is_admin().
DO $$
BEGIN
  IF to_regclass('public.user_roles') IS NULL THEN
    RAISE EXCEPTION 'Pre-requisito ausente: public.user_roles. Aplique antes 20261108120000_portfolio_projects.sql.';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.check_is_admin()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $fn$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
    AND role IN ('admin', 'owner')
  );
END;
$fn$;
GRANT EXECUTE ON FUNCTION public.check_is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_is_admin() TO service_role;

-- 1) Categorias. name UNIQUE funciona como identificador estável:
--    renomear é um UPDATE de uma linha aqui + UPDATE nas linhas afetadas lá.
CREATE TABLE IF NOT EXISTS public.portfolio_categories (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL UNIQUE
             CHECK (btrim(name) <> '' AND length(name) <= 80),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.portfolio_categories ENABLE ROW LEVEL SECURITY;

-- Leitura pública: a galeria monta os chips de filtro a partir daqui e é anônima.
DROP POLICY IF EXISTS "Portfolio categories: leitura publica" ON public.portfolio_categories;
CREATE POLICY "Portfolio categories: leitura publica"
  ON public.portfolio_categories FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Portfolio categories: admin insere" ON public.portfolio_categories;
CREATE POLICY "Portfolio categories: admin insere"
  ON public.portfolio_categories FOR INSERT
  TO authenticated
  WITH CHECK (public.check_is_admin());

DROP POLICY IF EXISTS "Portfolio categories: admin altera" ON public.portfolio_categories;
CREATE POLICY "Portfolio categories: admin altera"
  ON public.portfolio_categories FOR UPDATE
  TO authenticated
  USING (public.check_is_admin())
  WITH CHECK (public.check_is_admin());

DROP POLICY IF EXISTS "Portfolio categories: admin exclui" ON public.portfolio_categories;
CREATE POLICY "Portfolio categories: admin exclui"
  ON public.portfolio_categories FOR DELETE
  TO authenticated
  USING (public.check_is_admin());

GRANT SELECT ON public.portfolio_categories TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.portfolio_categories TO authenticated;

-- 2) Backfill: toda categoria distinta que está em uso vira uma linha.
--    Idempotente. Ignora '' (categoria vazia = projeto sem categoria) porque
--    o CHECK do nome proíbe valor em branco.
INSERT INTO public.portfolio_categories (name)
SELECT DISTINCT category
FROM public.portfolio_projects
WHERE category IS NOT NULL AND btrim(category) <> ''
ON CONFLICT (name) DO NOTHING;

-- 3) Renomear: altera a categoria e todos os projetos numa única transação.
--    Chamando do cliente seriam 2 updates não atômicos — se o segundo falhasse,
--    os dados ficariam divergentes e o filtro público mostraria nome fantasma.
CREATE OR REPLACE FUNCTION public.portfolio_rename_category(p_old text, p_new text)
RETURNS integer
LANGUAGE plpgsql
SET search_path = 'public'
AS $fn$
DECLARE
  v_old text;
  v_new text;
  v_afetados integer;
BEGIN
  IF NOT public.check_is_admin() THEN
    RAISE EXCEPTION 'portfolio_rename_category: apenas administradores podem renomear categorias.';
  END IF;

  v_old := btrim(COALESCE(p_old, ''));
  v_new := btrim(COALESCE(p_new, ''));

  IF v_old = '' THEN
    RAISE EXCEPTION 'portfolio_rename_category: categoria de origem vazia.';
  END IF;
  IF v_new = '' THEN
    RAISE EXCEPTION 'portfolio_rename_category: o novo nome não pode ficar em branco.';
  END IF;
  IF length(v_new) > 80 THEN
    RAISE EXCEPTION 'portfolio_rename_category: o nome pode ter no máximo 80 caracteres.';
  END IF;
  IF v_old = v_new THEN
    RETURN 0;
  END IF;
  IF EXISTS (SELECT 1 FROM public.portfolio_categories WHERE name = v_new) THEN
    RAISE EXCEPTION 'portfolio_rename_category: já existe uma categoria chamada "%".', v_new;
  END IF;

  UPDATE public.portfolio_projects
    SET category = v_new
    WHERE category = v_old;
  GET DIAGNOSTICS v_afetados = ROW_COUNT;

  -- Garante que a categoria exista mesmo se o backfill nunca a viu
  -- (categoria usada mas ainda não cadastrada).
  INSERT INTO public.portfolio_categories (name)
  VALUES (v_new)
  ON CONFLICT (name) DO NOTHING;

  DELETE FROM public.portfolio_categories WHERE name = v_old;

  RETURN v_afetados;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.portfolio_rename_category(text, text) TO authenticated;

-- 4) Excluir.
--    a) sem projetos usando  -> remove.
--    b) em uso e p_reassign_to NULL -> falha com a contagem, para o client
--       oferecer "mover N projetos para..." antes de confirmar.
--    c) em uso e p_reassign_to fornecido -> move os projetos e remove, juntos.
CREATE OR REPLACE FUNCTION public.portfolio_delete_category(p_name text, p_reassign_to text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SET search_path = 'public'
AS $fn$
DECLARE
  v_nome    text;
  v_destino text;
  v_uso     integer;
  v_removidas integer;
BEGIN
  IF NOT public.check_is_admin() THEN
    RAISE EXCEPTION 'portfolio_delete_category: apenas administradores podem excluir categorias.';
  END IF;

  v_nome := btrim(COALESCE(p_name, ''));
  IF v_nome = '' THEN
    RAISE EXCEPTION 'portfolio_delete_category: categoria vazia.';
  END IF;

  SELECT count(*) INTO v_uso
  FROM public.portfolio_projects
  WHERE category = v_nome;

  v_destino := btrim(COALESCE(p_reassign_to, ''));

  IF v_uso > 0 AND v_destino = '' THEN
    RAISE EXCEPTION 'Não é possível excluir "%": % projeto(s) usam esta categoria. Informe outra categoria para onde movê-los.', v_nome, v_uso;
  END IF;

  IF v_uso > 0 THEN
    IF v_destino = v_nome THEN
      RAISE EXCEPTION 'portfolio_delete_category: destino igual à origem.';
    END IF;
    IF length(v_destino) > 80 THEN
      RAISE EXCEPTION 'portfolio_delete_category: o destino pode ter no máximo 80 caracteres.';
    END IF;

    -- Cria a destino se não existir: o backfill pode nunca tê-la visto.
    INSERT INTO public.portfolio_categories (name)
    VALUES (v_destino)
    ON CONFLICT (name) DO NOTHING;

    UPDATE public.portfolio_projects
      SET category = v_destino
      WHERE category = v_nome;
  END IF;

  DELETE FROM public.portfolio_categories WHERE name = v_nome;
  GET DIAGNOSTICS v_removidas = ROW_COUNT;

  RETURN v_removidas;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.portfolio_delete_category(text, text) TO authenticated;

COMMIT;

-- Verificação (rodar depois):
-- SELECT name FROM public.portfolio_categories ORDER BY name;   -- 6 categorias
-- SELECT category, count(*) FROM public.portfolio_projects GROUP BY 1 ORDER BY 2 DESC;
