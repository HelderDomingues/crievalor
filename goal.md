# Goal — Portfólio: ordenação + CRUD de categorias + fixes + redesign público

## Objetivo
1. Admin do portfólio ganha ordenação **manual** (drag-and-drop + setas) e **automática** (mais recentes primeiro), alternável e persistente.
2. Categorias de projeto ganham **CRUD completo** (criar, renomear, excluir) em vez da lista hardcoded.
3. Corrigir 4 pontos da persistência da **data** no modal de edição.
4. Corrigir **overflow e controles do lightbox**.
5. Nova rota **`/portfolio`** com redesign da galeria pública (filtro por categoria, busca, estados).

## Escopo

### Inclui
- `supabase/migrations/20261127160002_portfolio_sorting.sql`
- `supabase/migrations/20261127160012_portfolio_categories.sql`
- `src/types/portfolio.ts`, `src/services/portfolioService.ts`
- `src/components/PortfolioAdminPanel.tsx` (fixes de data, toolbar, select de categorias)
- `src/components/portfolio/PortfolioSorter.tsx` (novo)
- `src/components/portfolio/CategoriesDialog.tsx` (novo)
- `src/components/ui/dialog.tsx` (prop `hideCloseButton`, default `false`)
- `src/components/PortfolioGallery.tsx` (redesign + lightbox)
- `src/pages/PortfolioPage.tsx` (renome de `IdentidadeVisualOriginal.tsx`)
- `src/routes/index.tsx` (rota `/portfolio` + redirects)
- `src/components/Header.tsx`, `src/components/Footer.tsx`, `src/components/ServicesSection.tsx` (links)
- Deletar `src/pages/ComingSoon.tsx`
- Deps: `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`

### NÃO inclui
- `src/pages/Projetos.tsx` (página de projetos sob medida, estática)
- Blog, LUMIA, Netlify
- Corrigir os 9 erros TS pré-existentes
- Consertar a config ESLint quebrada (crasha no baseline)
- `sort_order` de categorias / UI de reordenar categorias
- Modal de detalhes do projeto (verificado, sem o problema)

## Comportamentos que não podem quebrar
- RLS `check_is_admin()` — escrita só de admin
- Ordem de integridade **banco → storage** ao salvar/excluir (imagens só depois do banco confirmar)
- Lightbox com navegação entre projetos e entre imagens
- Rota `/admin-portfolio` + `ProtectedRoute requiredRole="admin"`
- `DialogContent` nos ~30 outros diálogos do app (prop nova com default `false`)
- Layout mobile

## Critérios de aceite (verificáveis)
1. `/portfolio` abre com os 88 projetos, filtra por categoria, busca, e respeita a ordem do admin.
2. Alternar Automática ↔ Manual persiste após reload.
3. Reordenar (arrastar ou setas) persiste e reflete em `/portfolio`.
4. Projeto novo em modo manual entra **no fim**, não no topo.
5. `/identidade-visual` e `/identidade-visual-preview` não dão 404 (redirect).
6. Data digitada no modal persiste no banco e reaparece ao reabrir.
7. Lightbox: imagem de qualquer tamanho não gera overflow; todos os controles (fechar, prev/next imagem, prev/next projeto) visíveis sobre qualquer imagem.
8. Criar/renomear/excluir categoria funciona; renomear atualiza os projetos; excluir em uso exige reatribuição.

## Evidências de sucesso / falha
```
npx tsc --noEmit -p tsconfig.app.json   → exit != 0 esperado: MESMOS 9 erros pré-existentes, 0 novos
npm run build                           → exit 0
```
Baseline capturado antes de começar:
- `tsc --noEmit` → exit 2, 9 erros em 8 arquivos (GoogleTagManager, ComboCard, ProductCard,
  SubscriptionOverview, SubscriptionDetails, useProductAccess, routes/index ×2, checkoutRecoveryService)
- `npm run build` → exit 0
- `npm run lint` → exit 2, crasha em qualquer arquivo (dívida pré-existente, fora do gate)

Pós-migração (rodar no Supabase `nmxfknwkhnengqqjtwru`):
```sql
SELECT sort_mode FROM portfolio_settings;                              -- 'auto'
SELECT count(*) FROM portfolio_projects WHERE sort_order > 0;          -- 88 após 1ª ativação do manual
SELECT name FROM portfolio_categories ORDER BY name;                    -- 6 categorias
```

## Rollback
- 2× `DROP TABLE` + `DROP FUNCTION` — nenhum dado de projeto é alterado
- `git revert` dos arquivos
