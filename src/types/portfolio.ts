
export interface PortfolioProject {
  id: string;
  title: string;
  category: string;
  description: string;
  coverImage: string;
  gallery?: string[];
  date: string;
  projectUrl: string | null;
  client?: string;
  tags?: string[];
  /** Ordem manual (coluna portfolio_projects.sort_order). Ignorado no modo "auto". */
  sortOrder: number;
}

/** Como a lista é ordenada para exibição. */
export type PortfolioSortMode = "auto" | "manual";
