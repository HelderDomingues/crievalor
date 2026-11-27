
import React, { useState } from "react";
import { 
  Card, 
  CardContent, 
  CardDescription, 
  CardFooter, 
  CardHeader, 
  CardTitle 
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Eye, ExternalLink, ChevronLeft, ChevronRight, X } from "lucide-react";
import { PortfolioProject } from "@/types/portfolio";

interface PortfolioGalleryProps {
  projects: PortfolioProject[];
}

const PortfolioGallery = ({ projects }: PortfolioGalleryProps) => {
  const [selectedProject, setSelectedProject] = useState<PortfolioProject | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxImageIndex, setLightboxImageIndex] = useState(0);
  const [lightboxImages, setLightboxImages] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  // Chips vêm dos próprios projetos: evita uma query extra no servidor e não
  // mostra categoria vazia (que não levaria a nenhum resultado).
  const categoryChips = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of projects) {
      const name = (p.category || "").trim();
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"))
      .map(([name, count]) => ({ name, count }));
  }, [projects]);

  // A ordem vem do serviço (sort_mode): o filtro só recorta, nunca reordena.
  const visible = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (categoryFilter && p.category !== categoryFilter) return false;
      if (!q) return true;
      return [p.title, p.client ?? "", p.description, ...(p.tags ?? [])]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [projects, categoryFilter, query]);

  const hasFilters = categoryFilter !== null || query.trim() !== "";

  const handleSelectProject = (project: PortfolioProject) => {
    setSelectedProject(project);
    setDialogOpen(true);
  };

  const handleOpenProjectUrl = (url: string | null) => {
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  // A navegação anterior/próxima percorre a lista JÁ filtrada: hoje ela usava
  // a lista completa e ignorava o filtro ativo.
  const getCurrentProjectIndex = () => {
    if (!selectedProject) return -1;
    return visible.findIndex(p => p.id === selectedProject.id);
  };

  const handlePreviousProject = () => {
    const currentIndex = getCurrentProjectIndex();
    if (currentIndex > 0) {
      setSelectedProject(visible[currentIndex - 1]);
    }
  };

  const handleNextProject = () => {
    const currentIndex = getCurrentProjectIndex();
    if (currentIndex < visible.length - 1) {
      setSelectedProject(visible[currentIndex + 1]);
    }
  };

  const openLightbox = (images: string[], startIndex: number) => {
    setLightboxImages(images);
    setLightboxImageIndex(startIndex);
    setLightboxOpen(true);
  };

  const handleLightboxPrevious = () => {
    if (lightboxImageIndex > 0) {
      setLightboxImageIndex(lightboxImageIndex - 1);
    }
  };

  const handleLightboxNext = () => {
    if (lightboxImageIndex < lightboxImages.length - 1) {
      setLightboxImageIndex(lightboxImageIndex + 1);
    }
  };

  const handleLightboxPreviousProject = () => {
    const currentIndex = getCurrentProjectIndex();
    if (currentIndex > 0) {
      const prevProject = visible[currentIndex - 1];
      const allImages = [prevProject.coverImage, ...(prevProject.gallery || [])];
      setSelectedProject(prevProject);
      setLightboxImages(allImages);
      setLightboxImageIndex(0);
    }
  };

  const handleLightboxNextProject = () => {
    const currentIndex = getCurrentProjectIndex();
    if (currentIndex < visible.length - 1) {
      const nextProject = visible[currentIndex + 1];
      const allImages = [nextProject.coverImage, ...(nextProject.gallery || [])];
      setSelectedProject(nextProject);
      setLightboxImages(allImages);
      setLightboxImageIndex(0);
    }
  };

  return (
    <div>
      {/* Filtro por categoria */}
      <div className="mb-6 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setCategoryFilter(null)}
          aria-pressed={categoryFilter === null}
          className={`rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            categoryFilter === null
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border text-muted-foreground hover:text-foreground"
          }`}
        >
          Todas <span className="opacity-70">{projects.length}</span>
        </button>
        {categoryChips.map(({ name, count }) => (
          <button
            key={name}
            type="button"
            onClick={() => setCategoryFilter(name)}
            aria-pressed={categoryFilter === name}
            className={`rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              categoryFilter === name
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {name} <span className="opacity-70">{count}</span>
          </button>
        ))}
      </div>

      {/* Busca + contador */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por título, cliente ou tag"
          aria-label="Buscar projetos"
          className="h-10 w-full sm:w-72"
        />
        <p className="text-sm text-muted-foreground">
          {hasFilters
            ? `${visible.length} de ${projects.length} projeto${projects.length === 1 ? "" : "s"}`
            : `${projects.length} projeto${projects.length === 1 ? "" : "s"}`}
        </p>
        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setCategoryFilter(null);
              setQuery("");
            }}
          >
            <X className="mr-2 h-4 w-4" />
            Limpar filtros
          </Button>
        )}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-12 text-center">
          <p className="text-lg font-medium">Nenhum projeto encontrado</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Nada corresponde a {categoryFilter ? `"${categoryFilter}"` : "estes filtros"}
            {query.trim() ? ` e "${query.trim()}"` : ""}.
          </p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => {
              setCategoryFilter(null);
              setQuery("");
            }}
          >
            Ver todos os projetos
          </Button>
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {visible.map((project) => (
          <Card key={project.id} className="group overflow-hidden border border-border transition-all duration-300 hover:border-primary/40 hover:shadow-lg">
            <div className="relative overflow-hidden aspect-square">
              <img
                src={project.coverImage}
                alt={project.title}
                loading="lazy"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
              {/* Overlay só aparece no hover/foco, com fundo próprio: sem ele os
                  botões sumiam sobre imagens claras. */}
              <div className="absolute inset-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-3 opacity-0 transition-opacity duration-300 group-hover:opacity-100 focus-within:opacity-100">
                <Button
                  size="sm"
                  className="bg-background/90 text-foreground hover:bg-background"
                  onClick={() => handleSelectProject(project)}
                >
                  <Eye className="mr-2 h-4 w-4" />
                  Ver projeto
                </Button>
                {project.projectUrl && (
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={`Abrir o site de ${project.title} em nova aba`}
                    className="border-white/20 bg-black/40 text-white hover:bg-black/70 hover:text-white"
                    onClick={() => handleOpenProjectUrl(project.projectUrl)}
                  >
                    <ExternalLink className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-base leading-snug">{project.title}</CardTitle>
              <CardDescription>{project.category || "Portfólio"}</CardDescription>
            </CardHeader>
            <CardFooter className="flex items-center justify-between p-4 pt-0">
              <span className="text-xs text-muted-foreground">
                {project.date
                  ? new Date(project.date + "T00:00:00").toLocaleDateString('pt-BR', { year: 'numeric', month: 'short' })
                  : ""}
              </span>
              <Button variant="ghost" size="sm" onClick={() => handleSelectProject(project)}>
                Detalhes
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-4xl max-h-[90vh]">
          {selectedProject && (
            <>
              <DialogHeader className="flex flex-row items-center justify-between">
                <div>
                  <DialogTitle>{selectedProject.title}</DialogTitle>
                  <DialogDescription>{selectedProject.category}</DialogDescription>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handlePreviousProject}
                    disabled={getCurrentProjectIndex() === 0}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleNextProject}
                    disabled={getCurrentProjectIndex() === visible.length - 1}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </DialogHeader>
              
              <ScrollArea className="max-h-[70vh] pr-4">
                <div className="space-y-4">
                  <img 
                    src={selectedProject.coverImage} 
                    alt={selectedProject.title}
                    className="w-full h-auto rounded-md cursor-pointer" 
                    onClick={() => openLightbox([selectedProject.coverImage, ...(selectedProject.gallery || [])], 0)}
                  />
                  
                  <p>{selectedProject.description}</p>
                  
                  {selectedProject.tags && selectedProject.tags.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {selectedProject.tags.map((tag, idx) => (
                        <span key={idx} className="bg-secondary text-secondary-foreground text-xs px-2 py-1 rounded-full">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  
                  {selectedProject.gallery && selectedProject.gallery.length > 0 && (
                    <div className="grid grid-cols-2 gap-2">
                      {selectedProject.gallery.map((image, index) => (
                        <img 
                          key={index} 
                          src={image} 
                          alt={`${selectedProject.title} - imagem ${index + 1}`}
                          className="w-full h-auto rounded-md cursor-pointer hover:opacity-80 transition-opacity" 
                          onClick={() => openLightbox([selectedProject.coverImage, ...(selectedProject.gallery || [])], index + 1)}
                        />
                      ))}
                    </div>
                  )}
                  
                  {selectedProject.projectUrl && (
                    <Button 
                      variant="link" 
                      className="px-0"
                      onClick={() => handleOpenProjectUrl(selectedProject.projectUrl)}
                    >
                      Visitar projeto <ExternalLink className="ml-2 h-4 w-4" />
                    </Button>
                  )}
                </div>
              </ScrollArea>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Lightbox Modal */}
      <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
        <DialogContent
          hideCloseButton
          className="h-[95vh] w-[95vw] max-h-[95vh] max-w-[95vw] overflow-hidden border-0 bg-black/95 p-0 sm:rounded-none"
        >
          <DialogTitle className="sr-only">
            {selectedProject ? selectedProject.title : "Galeria de imagens"}
          </DialogTitle>
          <div className="relative flex h-full w-full items-center justify-center">
            {/* Fechar — fundo próprio para ficar legível sobre qualquer imagem */}
            <Button
              variant="outline"
              size="icon"
              className="absolute right-4 top-4 z-50 h-10 w-10 border-white/10 bg-black/60 text-white hover:bg-black/80 hover:text-white"
              aria-label="Fechar imagem"
              onClick={() => setLightboxOpen(false)}
            >
              <X className="h-5 w-5" />
            </Button>

            {/* Project Navigation */}
            <div className="absolute left-4 top-4 z-50 flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="border-white/10 bg-black/60 text-white hover:bg-black/80 hover:text-white"
                onClick={handleLightboxPreviousProject}
                disabled={getCurrentProjectIndex() === 0}
              >
                <ChevronLeft className="h-4 w-4 mr-2" />
                Projeto Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="border-white/10 bg-black/60 text-white hover:bg-black/80 hover:text-white"
                onClick={handleLightboxNextProject}
                disabled={getCurrentProjectIndex() === visible.length - 1}
              >
                Próximo Projeto
                <ChevronRight className="h-4 w-4 ml-2" />
              </Button>
            </div>

            {/* Image Navigation */}
            {lightboxImageIndex > 0 && (
              <Button
                variant="outline"
                size="icon"
                className="absolute left-4 top-1/2 z-50 h-11 w-11 -translate-y-1/2 border-white/10 bg-black/60 text-white hover:bg-black/80 hover:text-white"
                aria-label="Imagem anterior"
                onClick={handleLightboxPrevious}
              >
                <ChevronLeft className="h-6 w-6" />
              </Button>
            )}

            {lightboxImageIndex < lightboxImages.length - 1 && (
              <Button
                variant="outline"
                size="icon"
                className="absolute right-4 top-1/2 z-50 h-11 w-11 -translate-y-1/2 border-white/10 bg-black/60 text-white hover:bg-black/80 hover:text-white"
                aria-label="Próxima imagem"
                onClick={handleLightboxNext}
              >
                <ChevronRight className="h-6 w-6" />
              </Button>
            )}

            {/* Main Image — altura travada: max-h-full só resolve porque o
                DialogContent ganhou h-[95vh]; senão a imagem estourava a caixa
                e empurrava os controles para fora da tela. */}
            {lightboxImages[lightboxImageIndex] && (
              <img
                src={lightboxImages[lightboxImageIndex]}
                alt={`Imagem ${lightboxImageIndex + 1}`}
                className="max-h-full max-w-full object-contain"
              />
            )}

            {/* Image Counter */}
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-50 bg-black/60 text-white px-3 py-1 rounded-full text-sm">
              {lightboxImageIndex + 1} / {lightboxImages.length}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default PortfolioGallery;
