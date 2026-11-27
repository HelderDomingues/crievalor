import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { PortfolioProject, PortfolioSortMode } from "@/types/portfolio";
import { toast } from "@/components/ui/use-toast";

// Persistência real do portfólio nas tabelas public.portfolio_* (Supabase).
// portfolio_projects, portfolio_settings e portfolio_categories não estão nos
// tipos gerados (src/integrations/supabase/types.ts), então usamos o cliente
// sem tipagem de tabela — mesmo cliente/instância, sem criar outro GoTrueClient.
const db = () => supabase as unknown as SupabaseClient;
const table = () => db().from("portfolio_projects");

type Row = {
  id: string;
  title: string;
  category: string | null;
  description: string | null;
  cover_image: string;
  gallery: string[] | null;
  project_date: string | null;
  project_url: string | null;
  client: string | null;
  tags: string[] | null;
  sort_order: number | null;
  created_at: string;
  updated_at: string;
};

/**
 * Normaliza para AAAA-MM-DD (o formato que a coluna `date` aceita).
 * Levanta erro em vez de descartar em silêncio: descartar é exatamente o defeito
 * de "a data não persiste" — aqui a falha fica visível no toast de erro.
 */
const toDateOnly = (value?: string | null): string | null => {
  const v = (value ?? "").trim();
  if (!v) return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(v);
  if (!m) {
    throw new Error(`Data em formato inválido ("${value}"). Use AAAA-MM-DD.`);
  }
  return m[1];
};

const fromRow = (r: Row): PortfolioProject => ({
  id: r.id,
  title: r.title,
  category: r.category ?? "",
  description: r.description ?? "",
  coverImage: r.cover_image,
  gallery: r.gallery ?? [],
  date: r.project_date ?? "",            // vazio quando o projeto não tem data
  projectUrl: r.project_url ?? null,
  client: r.client ?? undefined,
  tags: r.tags ?? [],
  sortOrder: r.sort_order ?? 0,
});

const toRow = (p: Partial<PortfolioProject>) => ({
  title: p.title ?? "",
  category: p.category ?? "",
  description: p.description ?? "",
  cover_image: p.coverImage ?? "",
  gallery: p.gallery ?? [],
  project_date: toDateOnly(p.date),      // "" e undefined viram NULL
  project_url: p.projectUrl ? p.projectUrl : null,
  client: p.client ? p.client : null,
  tags: p.tags ?? [],
  sort_order: p.sortOrder ?? 0,          // sem isso, todo projeto gravava 0
});

// ---------------------------------------------------------------------------
// Ordenação
// ---------------------------------------------------------------------------

/**
 * Ordena em memória. Fazemos aqui em vez de depender de .order() do PostgREST
 * porque a regra muda conforme o modo, e queremos uma única query por carga.
 *
 *  auto   -> created_at DESC (mais recentes primeiro), que era o comportamento
 *            de fato antes: as 88 linhas tinham sort_order = 0.
 *  manual -> sort_order ASC, com created_at DESC como desempate.
 */
const orderRows = (rows: Row[], mode: PortfolioSortMode): Row[] => {
  const list = [...rows];
  const byCreatedAt = (a: Row, b: Row) => b.created_at.localeCompare(a.created_at);
  if (mode === "manual") {
    list.sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || byCreatedAt(a, b)
    );
  } else {
    list.sort(byCreatedAt);
  }
  return list;
};

export const getPortfolioSortMode = async (): Promise<PortfolioSortMode> => {
  try {
    const { data, error } = await db()
      .from("portfolio_settings")
      .select("sort_mode")
      .eq("id", 1)
      .maybeSingle();
    if (error) throw error;
    return data?.sort_mode === "manual" ? "manual" : "auto";
  } catch (error) {
    // Tabela ainda não existe (deploy antes da migration): não pode derrubar a
    // página pública. Cai para o comportamento antigo.
    console.warn("portfolio_settings indisponível, usando modo 'auto':", error);
    return "auto";
  }
};

export const setPortfolioSortMode = async (mode: PortfolioSortMode): Promise<PortfolioSortMode> => {
  const { error } = await db().rpc("portfolio_set_sort_mode", { p_mode: mode });
  if (error) throw error;
  return mode;
};

/**
 * Grava a ordem manual de uma vez só (RPC transacional) em vez de N updates
 * — são 88 linhas. Também liga o modo 'manual'.
 */
export const applyPortfolioOrder = async (ids: string[]): Promise<void> => {
  const { error } = await db().rpc("portfolio_apply_order", { p_ids: ids });
  if (error) throw error;
};

// ---------------------------------------------------------------------------
// Categorias
// ---------------------------------------------------------------------------

export const getPortfolioCategories = async (): Promise<string[]> => {
  try {
    const { data, error } = await db()
      .from("portfolio_categories")
      .select("name")
      .order("name", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((r) => (r as { name: string }).name);
  } catch (error) {
    // Tabela ainda não existe: o <select> do projeto continua funcionando com
    // as categorias que já vêm dos próprios projetos.
    console.warn("portfolio_categories indisponível:", error);
    return [];
  }
};

/** Mensagem amigável para violação de unique (23505) ou erro vindo da RPC. */
const friendlyCategoryError = (error: { code?: string; message: string }, name: string) => {
  if (error.code === "23505") {
    return new Error(`Já existe uma categoria chamada "${name}".`);
  }
  return new Error(error.message);
};

export const createCategory = async (name: string): Promise<string> => {
  const clean = name.trim();
  if (!clean) throw new Error("O nome da categoria não pode ficar em branco.");
  const { data, error } = await db()
    .from("portfolio_categories")
    .insert({ name: clean })
    .select("name")
    .single();
  if (error) throw friendlyCategoryError(error, clean);
  return (data as { name: string }).name;
};

/** Atualiza a categoria e todos os projetos numa única transação (RPC). */
export const renameCategory = async (oldName: string, newName: string): Promise<number> => {
  const clean = newName.trim();
  if (!clean) throw new Error("O novo nome não pode ficar em branco.");
  if (clean === oldName) return 0;
  const { data, error } = await db().rpc("portfolio_rename_category", {
    p_old: oldName,
    p_new: clean,
  });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
};

/**
 * Exclui. Sem `reassignTo`, a RPC recusa se a categoria estiver em uso e
 * devolve a contagem na mensagem — é o sinal para a UI oferecer reatribuição.
 */
export const deleteCategory = async (
  name: string,
  reassignTo?: string | null
): Promise<number> => {
  const { data, error } = await db().rpc("portfolio_delete_category", {
    p_name: name,
    p_reassign_to: reassignTo ?? null,
  });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
};

// ---------------------------------------------------------------------------
// Projetos
// ---------------------------------------------------------------------------

export const getPortfolioProjects = async (): Promise<PortfolioProject[]> => {
  try {
    const [mode, result] = await Promise.all([
      getPortfolioSortMode(),
      table().select("*"),
    ]);
    const { error } = result;
    if (error) throw error;
    return orderRows((result.data ?? []) as Row[], mode).map(fromRow);
  } catch (error) {
    console.error("Erro ao buscar projetos:", error);
    toast({
      title: "Erro ao carregar projetos",
      description: "Não foi possível obter a lista de projetos.",
      variant: "destructive",
    });
    return [];
  }
};

export const getProjectById = async (id: string): Promise<PortfolioProject | undefined> => {
  try {
    const { data, error } = await table().select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data ? fromRow(data as Row) : undefined;
  } catch (error) {
    console.error("Erro ao buscar projeto:", error);
    toast({
      title: "Erro ao carregar projeto",
      description: "Não foi possível obter os dados do projeto.",
      variant: "destructive",
    });
    return undefined;
  }
};

export const addProject = async (project: Omit<PortfolioProject, "id">): Promise<PortfolioProject> => {
  // Sem toast aqui: o PortfolioAdminPanel já mostra "Erro ao salvar" quando esta função lança.
  const { data, error } = await table().insert(toRow(project)).select("*").single();
  if (error) {
    console.error("Erro ao adicionar projeto:", error);
    throw error;
  }
  return fromRow(data as Row);
};

export const updateProject = async (project: PortfolioProject): Promise<PortfolioProject> => {
  const { data, error } = await table()
    .update(toRow(project))
    .eq("id", project.id)
    .select("*")
    .single();
  if (error) {
    console.error("Erro ao atualizar projeto:", error);
    throw error;
  }
  return fromRow(data as Row);
};

export const deleteProject = async (id: string): Promise<boolean> => {
  // .select() devolve as linhas apagadas: se a RLS bloquear, vem vazio e tratamos como erro
  // (sem isso o admin diria "excluído" sem ter excluído nada, o mesmo defeito do mock).
  const { data, error } = await table().delete().eq("id", id).select("id");
  if (error) {
    console.error("Erro ao excluir projeto:", error);
    throw error;
  }
  if (!data || data.length === 0) {
    throw new Error("Nenhuma linha excluída (verifique permissão de admin)");
  }
  return true;
};
