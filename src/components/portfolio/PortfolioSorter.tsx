import React, { useEffect, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronUp, GripVertical, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PortfolioProject } from "@/types/portfolio";

interface PortfolioSorterProps {
  /** Lista na ordem atual de exibição. */
  projects: PortfolioProject[];
  /** Grava a nova ordem no banco (RPC). Lança erro para o pai reverter. */
  onReorder: (ids: string[]) => Promise<void>;
  /** Sai do modo de ordenação. */
  onExit: () => void;
  isSaving: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");

const SortableRow = ({
  project,
  index,
  total,
  onMove,
  disabled,
}: {
  project: PortfolioProject;
  index: number;
  total: number;
  onMove: (from: number, to: number) => void;
  disabled: boolean;
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: project.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    position: "relative",
    zIndex: isDragging ? 10 : undefined,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-3 rounded-md border border-border bg-card px-3 py-2 ${
        isDragging ? "opacity-90 shadow-lg" : ""
      }`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        disabled={disabled}
        aria-label={`Reordenar ${project.title}. Use as setas acima e abaixo para mover.`}
        className="cursor-grab touch-none rounded p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed active:cursor-grabbing"
      >
        <GripVertical className="h-4 w-4" />
      </button>

      <span className="w-8 shrink-0 font-mono text-xs text-muted-foreground">
        {pad(index + 1)}
      </span>

      <img
        src={project.coverImage}
        alt=""
        loading="lazy"
        className="hidden h-10 w-14 shrink-0 rounded object-cover sm:block"
      />

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{project.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {project.category || "Sem categoria"}
          {project.client ? ` · ${project.client}` : ""}
        </p>
      </div>

      <div className="flex shrink-0 flex-col">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-6 w-7"
          disabled={disabled || index === 0}
          aria-label={`Mover "${project.title}" para cima`}
          onClick={() => onMove(index, index - 1)}
        >
          <ChevronUp className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-6 w-7"
          disabled={disabled || index === total - 1}
          aria-label={`Mover "${project.title}" para baixo`}
          onClick={() => onMove(index, index + 1)}
        >
          <ChevronDown className="h-4 w-4" />
        </Button>
      </div>
    </li>
  );
};

const PortfolioSorter = ({ projects, onReorder, onExit, isSaving }: PortfolioSorterProps) => {
  const [items, setItems] = useState<PortfolioProject[]>(projects);
  const [lastGood, setLastGood] = useState<PortfolioProject[]>(projects);

  // Se o pai recarregar a lista (ex.: após salvar um projeto), respeitar.
  useEffect(() => {
    setItems(projects);
    setLastGood(projects);
  }, [projects]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  /**
   * Persistência imediata (sem debounce): é uma única RPC transacional, e
   * gravar na hora evita perder a ordem se a tela fechar no meio. Otimista:
   * atualiza a UI antes e só reverte se o banco recusar.
   */
  const persist = async (next: PortfolioProject[]) => {
    setItems(next);
    try {
      await onReorder(next.map((p) => p.id));
      setLastGood(next);
    } catch {
      // Rollback silencioso: o pai já mostrou o toast com a causa do erro.
      setItems(lastGood);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = items.findIndex((p) => p.id === active.id);
    const to = items.findIndex((p) => p.id === over.id);
    if (from < 0 || to < 0) return;
    void persist(arrayMove(items, from, to));
  };

  const handleMove = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    void persist(arrayMove(items, from, to));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
        <p className="text-sm text-muted-foreground">
          Arraste pelo <span aria-hidden="true">⠿</span> use as setas. A ordem é salva sozinha.
        </p>
        <div className="flex items-center gap-3">
          {isSaving && <span className="text-xs text-muted-foreground">Salvando…</span>}
          <Button type="button" variant="outline" size="sm" onClick={onExit}>
            <X className="mr-2 h-4 w-4" />
            Concluir
          </Button>
        </div>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext
          items={items.map((p) => p.id)}
          strategy={verticalListSortingStrategy}
        >
          <ul className="space-y-2">
            {items.map((project, index) => (
              <SortableRow
                key={project.id}
                project={project}
                index={index}
                total={items.length}
                onMove={handleMove}
                disabled={isSaving}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>

      <p className="text-xs text-muted-foreground">
        {items.length} projeto{items.length === 1 ? "" : "s"} na lista.
      </p>
    </div>
  );
};

export default PortfolioSorter;
