-- Portfólio Crie Valor: ordenação manual/automática dos projetos.
-- Projeto: nmxfknwkhnengqqjtwru
--
-- Contexto: public.portfolio_projects.sort_order já existe (DEFAULT 0) e o
-- getPortfolioProjects() já ordena por ele, mas nunca foi escrito — as 88 linhas
-- estão com sort_order = 0 e não havia UI para definir a ordem.
--
-- Este arquivo adiciona:
--   1) public.portfolio_settings  (linha única, guarda o modo de ordenação)
--   2) public.portfolio_apply_order(uuid[])   aplica uma ordem manual
--   3) public.portfolio_set_sort_mode(text)   alterna auto/manual
--
-- Rollback: DROP FUNCTION e DROP TABLE abaixo. Nenhum dado de projeto é tocado.

BEGIN;

-- 0) PRÉ-REQUISITO: public.check_is_admin() (mesma premissa de
--    20261108120000_portfolio_projects.sql). Falha com erro claro se ausente.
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

-- 1) Configuração global de ordenação. Linha única (id = 1) para não precisar de
--    lookup por id: SELECT ... WHERE id = 1.
CREATE TABLE IF NOT EXISTS public.portfolio_settings (
  id         integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  sort_mode  text NOT NULL DEFAULT 'auto' CHECK (sort_mode IN ('auto', 'manual')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.portfolio_settings_set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = 'public' AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS portfolio_settings_updated_at ON public.portfolio_settings;
CREATE TRIGGER portfolio_settings_updated_at
  BEFORE UPDATE ON public.portfolio_settings
  FOR EACH ROW EXECUTE FUNCTION public.portfolio_settings_set_updated_at();

ALTER TABLE public.portfolio_settings ENABLE ROW LEVEL SECURITY;

-- Leitura pública: a página de portfólio precisa saber se ordena por sort_order
-- ou por created_at, e ela é anônima.
DROP POLICY IF EXISTS "Portfolio settings: leitura publica" ON public.portfolio_settings;
CREATE POLICY "Portfolio settings: leitura publica"
  ON public.portfolio_settings FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Portfolio settings: admin altera" ON public.portfolio_settings;
CREATE POLICY "Portfolio settings: admin altera"
  ON public.portfolio_settings FOR UPDATE
  TO authenticated
  USING (public.check_is_admin())
  WITH CHECK (public.check_is_admin());

DROP POLICY IF EXISTS "Portfolio settings: admin insere" ON public.portfolio_settings;
CREATE POLICY "Portfolio settings: admin insere"
  ON public.portfolio_settings FOR INSERT
  TO authenticated
  WITH CHECK (public.check_is_admin());

DROP POLICY IF EXISTS "Portfolio settings: admin exclui" ON public.portfolio_settings;
CREATE POLICY "Portfolio settings: admin exclui"
  ON public.portfolio_settings FOR DELETE
  TO authenticated
  USING (public.check_is_admin());

GRANT SELECT ON public.portfolio_settings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.portfolio_settings TO authenticated;

-- Seed idempotente: se a linha 1 já existe, nada muda.
INSERT INTO public.portfolio_settings (id, sort_mode)
VALUES (1, 'auto')
ON CONFLICT (id) DO NOTHING;

-- 2) Aplica uma ordem manual a partir de um array ordenado de ids.
--
-- Por que RPC e não N updates no cliente: são 88 linhas. Uma chamada transacional
-- evita 88 requests paralelos e evita estado intermediário semitransacionado.
--
-- Comportamento com ids faltando (ex.: projeto criado enquanto o admin reordenava):
-- eles são anexados no fim por created_at DESC, para nunca sumirem da listagem.
--
-- Segurança: SECURITY INVOKER (o padrão) — as writes passam pela RLS de
-- portfolio_projects, que já exige check_is_admin(). A guarda explícita abaixo é
-- redundante mas deixa a intenção registrada e falha com mensagem clara.
CREATE OR REPLACE FUNCTION public.portfolio_apply_order(p_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SET search_path = 'public'
AS $fn$
DECLARE
  v_total integer;
  i       integer;
BEGIN
  IF NOT public.check_is_admin() THEN
    RAISE EXCEPTION 'portfolio_apply_order: apenas administradores podem reordenar o portfólio.';
  END IF;

  IF p_ids IS NULL THEN
    RAISE EXCEPTION 'portfolio_apply_order: p_ids não pode ser NULL.';
  END IF;

  -- Escreve a ordem pedida. row_number() dá 1..N na posição do array.
  FOR i IN 1 .. COALESCE(array_length(p_ids, 1), 0) LOOP
    UPDATE public.portfolio_projects
      SET sort_order = i - 1
      WHERE id = p_ids[i];
  END LOOP;

  -- Anexa quem ficou de fora, no fim, por mais recente primeiro.
  UPDATE public.portfolio_projects
    SET sort_order = 1000000 + ordem
    FROM (
      SELECT id, row_number() OVER (ORDER BY created_at DESC) - 1 AS ordem
      FROM public.portfolio_projects
      WHERE NOT (id = ANY (p_ids))
    ) faltando
    WHERE public.portfolio_projects.id = faltando.id;

  -- Esvazia as lacunas para manter sort_order denso (0..N-1).
  WITH ordenado AS (
    SELECT id, row_number() OVER (ORDER BY sort_order ASC, created_at DESC) - 1 AS novo
    FROM public.portfolio_projects
  )
  UPDATE public.portfolio_projects p
    SET sort_order = o.novo
    FROM ordenado o
    WHERE p.id = o.id AND p.sort_order IS DISTINCT FROM o.novo;

  UPDATE public.portfolio_settings
    SET sort_mode = 'manual'
    WHERE id = 1;

  SELECT count(*) INTO v_total FROM public.portfolio_projects;
  RETURN v_total;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.portfolio_apply_order(uuid[]) TO authenticated;

-- 3) Alterna o modo de ordenação sem tocar em sort_order.
--    Desligar o modo manual preserva a ordem gravada para reativar depois.
CREATE OR REPLACE FUNCTION public.portfolio_set_sort_mode(p_mode text)
RETURNS void
LANGUAGE plpgsql
SET search_path = 'public'
AS $fn$
BEGIN
  IF NOT public.check_is_admin() THEN
    RAISE EXCEPTION 'portfolio_set_sort_mode: apenas administradores podem alterar a ordenação.';
  END IF;

  IF p_mode IS NULL OR p_mode NOT IN ('auto', 'manual') THEN
    RAISE EXCEPTION 'portfolio_set_sort_mode: modo inválido "%". Use ''auto'' ou ''manual''.', p_mode;
  END IF;

  INSERT INTO public.portfolio_settings (id, sort_mode)
  VALUES (1, p_mode)
  ON CONFLICT (id) DO UPDATE SET sort_mode = EXCLUDED.sort_mode;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.portfolio_set_sort_mode(text) TO authenticated;

COMMIT;

-- Verificação (rodar depois):
-- SELECT sort_mode FROM public.portfolio_settings;
-- SELECT count(*) FROM public.portfolio_projects WHERE sort_order > 0;
