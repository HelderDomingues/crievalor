import React, { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Check,
  FolderCog,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { PortfolioProject } from "@/types/portfolio";
import {
  createCategory,
  deleteCategory,
  renameCategory,
} from "@/services/portfolioService";

interface CategoriesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Lista atual de nomes (fonte única: public.portfolio_categories). */
  categories: string[];
  /** Projetos carregados — a contagem de uso sai daqui, sem query extra. */
  projects: PortfolioProject[];
  /** Notifica o pai para recarregar a lista de categorias. */
  onChanged: () => void;
}

const CategoriesDialog = ({
  open,
  onOpenChange,
  categories,
  projects,
  onChanged,
}: CategoriesDialogProps) => {
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [reassignTo, setReassignTo] = useState("");
  const [busy, setBusy] = useState(false);

  const usage = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of projects) {
      if (p.category) map.set(p.category, (map.get(p.category) ?? 0) + 1);
    }
    return map;
  }, [projects]);

  const reset = () => {
    setNewName("");
    setRenaming(null);
    setRenameValue("");
    setDeleting(null);
    setReassignTo("");
  };

  const handleAdd = async () => {
    const clean = newName.trim();
    if (!clean) return;
    if (categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      toast({
        title: "Categoria já existe",
        description: `Já existe uma categoria chamada "${clean}".`,
        variant: "destructive",
      });
      return;
    }
    setBusy(true);
    try {
      await createCategory(clean);
      setNewName("");
      onChanged();
      toast({ title: "Categoria criada", description: `"${clean}" foi adicionada.` });
    } catch (error) {
      toast({
        title: "Erro ao criar categoria",
        description: error instanceof Error ? error.message : "Erro desconhecido.",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRename = async (oldName: string) => {
    const clean = renameValue.trim();
    if (!clean) return;
    if (clean === oldName) {
      setRenaming(null);
      return;
    }
    if (categories.some((c) => c !== oldName && c.toLowerCase() === clean.toLowerCase())) {
      toast({
        title: "Nome já usado",
        description: `Já existe uma categoria chamada "${clean}".`,
        variant: "destructive",
      });
      return;
    }
    setBusy(true);
    try {
      const afetados = await renameCategory(oldName, clean);
      setRenaming(null);
      onChanged();
      toast({
        title: "Categoria renomeada",
        description:
          afetados > 0
            ? `"${oldName}" virou "${clean}" em ${afetados} projeto(s).`
            : `"${oldName}" virou "${clean}".`,
      });
    } catch (error) {
      toast({
        title: "Erro ao renomear",
        description: error instanceof Error ? error.message : "Erro desconhecido.",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    const emUso = usage.get(deleting) ?? 0;
    if (emUso > 0 && !reassignTo) return;

    setBusy(true);
    try {
      await deleteCategory(deleting, emUso > 0 ? reassignTo : null);
      const nome = deleting;
      const destino = reassignTo;
      reset();
      onChanged();
      toast({
        title: "Categoria excluída",
        description:
          emUso > 0
            ? `"${nome}" foi excluída e ${emUso} projeto(s) passaram para "${destino}".`
            : `"${nome}" foi excluída.`,
      });
    } catch (error) {
      toast({
        title: "Erro ao excluir",
        description: error instanceof Error ? error.message : "Erro desconhecido.",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  const outrasCategorias = categories.filter((c) => c !== deleting);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Categorias dos projetos</DialogTitle>
          <DialogDescription>
            Crie, renomeie ou exclua as categorias usadas no portfólio.
            Renomear atualiza todos os projetos da categoria.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex gap-2">
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleAdd();
                }
              }}
              placeholder="Nome da nova categoria"
              aria-label="Nome da nova categoria"
              disabled={busy}
            />
            <Button type="button" onClick={() => void handleAdd()} disabled={busy || !newName.trim()}>
              <Plus className="mr-2 h-4 w-4" />
              Adicionar
            </Button>
          </div>

          {categories.length === 0 ? (
            <div className="rounded-md border border-dashed border-border p-6 text-center">
              <FolderCog className="mx-auto h-8 w-8 text-muted-foreground" />
              <p className="mt-2 text-sm text-muted-foreground">
                Nenhuma categoria cadastrada ainda.
              </p>
            </div>
          ) : (
            <ul className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
              {categories.map((cat) => {
                const emUso = usage.get(cat) ?? 0;
                const isRenaming = renaming === cat;
                const isDeleting = deleting === cat;

                return (
                  <li key={cat} className="rounded-md border border-border bg-card p-3">
                    {isRenaming ? (
                      <div className="flex items-center gap-2">
                        <Input
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleRename(cat);
                            }
                            if (e.key === "Escape") setRenaming(null);
                          }}
                          aria-label={`Novo nome para ${cat}`}
                          autoFocus
                          disabled={busy}
                        />
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleRename(cat)}
                          disabled={busy || !renameValue.trim()}
                          aria-label="Confirmar renomeação"
                        >
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setRenaming(null)}
                          aria-label="Cancelar renomeação"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{cat}</p>
                          <p className="text-xs text-muted-foreground">
                            {emUso === 0
                              ? "Sem projetos"
                              : `${emUso} projeto${emUso === 1 ? "" : "s"}`}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Renomear ${cat}`}
                            onClick={() => {
                              setRenaming(cat);
                              setRenameValue(cat);
                              setDeleting(null);
                            }}
                            disabled={busy}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Excluir ${cat}`}
                            onClick={() => {
                              setDeleting(isDeleting ? null : cat);
                              setReassignTo("");
                              setRenaming(null);
                            }}
                            disabled={busy}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    )}

                    {isDeleting && (
                      <div className="mt-3 space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-3">
                        {emUso === 0 ? (
                          <>
                            <p className="text-sm">
                              Excluir <strong>{cat}</strong>? Nenhum projeto usa esta categoria.
                            </p>
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                onClick={() => void handleDelete()}
                                disabled={busy}
                              >
                                {busy ? "Excluindo…" : "Excluir"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setDeleting(null)}
                                disabled={busy}
                              >
                                Cancelar
                              </Button>
                            </div>
                          </>
                        ) : (
                          <>
                            <p className="text-sm">
                              <strong>{emUso}</strong> projeto{emUso === 1 ? "" : "s"} usa
                              {emUso === 1 ? "" : "m"} esta categoria. Escolha para onde movê-los.
                            </p>
                            <select
                              value={reassignTo}
                              onChange={(e) => setReassignTo(e.target.value)}
                              aria-label="Mover projetos para"
                              disabled={busy}
                              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <option value="">
                                {outrasCategorias.length === 0
                                  ? "Nenhuma outra categoria disponível"
                                  : "Selecione a nova categoria…"}
                              </option>
                              {outrasCategorias.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                onClick={() => void handleDelete()}
                                disabled={busy || !reassignTo}
                              >
                                {busy ? "Excluindo…" : "Mover e excluir"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setDeleting(null)}
                                disabled={busy}
                              >
                                Cancelar
                              </Button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default CategoriesDialog;
