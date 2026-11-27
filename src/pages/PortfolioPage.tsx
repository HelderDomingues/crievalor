import React, { useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import HeroSection from "@/components/HeroSection";
import PortfolioGallery from "@/components/PortfolioGallery";
import ContactSection from "@/components/ContactSection";
import { getPortfolioProjects } from "@/services/portfolioService";
import { PortfolioProject } from "@/types/portfolio";
import { useScrollToTop } from "@/hooks/useScrollToTop";

const PortfolioPage = () => {
  useScrollToTop();
  const [projects, setProjects] = useState<PortfolioProject[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void getPortfolioProjects().then((data) => {
      if (active) {
        setProjects(data);
        setIsLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col">
      <Helmet>
        <title>Portfólio | Crie Valor Estratégia</title>
        <meta
          name="description"
          content="Conheça os projetos de identidade visual, design gráfico, UI/UX e web design da Crie Valor."
        />
        <link rel="canonical" href="https://crievalor.com.br/portfolio" />
      </Helmet>

      <Header />
      <main className="flex-grow">
        <HeroSection
          title="Projetos que criam valor"
          subtitle="Portfólio Crie Valor"
          description="Identidades, campanhas e experiências digitais construídas para marcas que querem ser lembradas."
          ctaText="Explorar projetos"
          ctaUrl="#portfolio"
          secondaryCtaText="Fale conosco"
          secondaryCtaUrl="#contato"
        />

        <section id="portfolio" className="bg-secondary/10 py-16 md:py-24">
          <div className="container mx-auto px-4">
            <div className="mb-12 max-w-3xl">
              <h2 className="mb-4 text-3xl font-bold md:text-4xl">Trabalhos selecionados</h2>
              <p className="text-lg text-muted-foreground">
                Explore os projetos por categoria ou encontre um trabalho específico.
              </p>
            </div>
            {isLoading ? (
              <div className="py-12 text-center text-muted-foreground" aria-live="polite">
                Carregando projetos…
              </div>
            ) : (
              <PortfolioGallery projects={projects} />
            )}
          </div>
        </section>

        <ContactSection />
      </main>
      <Footer />
    </div>
  );
};

export default PortfolioPage;
