"use client";

import { createElement, useMemo, useState } from "react";
import Link from "next/link";
import { ChartPie, Clock, Home, Search } from "lucide-react";

import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { PageContainer } from "@/components/ui/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { resolverIcone } from "@/lib/icons/icon-registry";

import type { AreaPainel, PainelResumo } from "../types/paineis-bi.types";
import { CartaoPainelBi } from "./CartaoPainelBi";
import styles from "./PainelBi.module.css";

interface PaineisVitrinePageProps {
  paineis: PainelResumo[];
  /* Chaves dos últimos painéis abertos pelo usuário (mais recente primeiro). */
  recentes: string[];
  ehAdministrador: boolean;
}

const AREAS: { area: AreaPainel; icone: string }[] = [
  { area: "Comercial", icone: "TrendingUp" },
  { area: "Financeiro", icone: "Landmark" },
  { area: "Suprimentos", icone: "Package" },
  { area: "Produção", icone: "Factory" },
  { area: "Controladoria", icone: "Calculator" },
];

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/*
 * Vitrine: só os painéis que a pessoa pode ver, agrupados por área, cada um
 * com o seu número principal. Atalhos para os abertos recentemente e busca.
 */
export function PaineisVitrinePage({ paineis, recentes, ehAdministrador }: PaineisVitrinePageProps) {
  const [busca, setBusca] = useState("");

  const filtrados = useMemo(() => {
    const termo = normalizar(busca.trim());
    if (!termo) return paineis;
    return paineis.filter((painel) => normalizar(`${painel.titulo} ${painel.descricao} ${painel.area}`).includes(termo));
  }, [busca, paineis]);

  const grupos = AREAS.map(({ area, icone }) => ({
    area,
    icone,
    paineis: filtrados.filter((painel) => painel.area === area),
  })).filter((grupo) => grupo.paineis.length > 0);

  const atalhos = busca.trim()
    ? []
    : recentes
        .map((chave) => paineis.find((painel) => painel.chave === chave))
        .filter((painel): painel is PainelResumo => Boolean(painel));

  return (
    <PageContainer>
      <PageHeader
        title="Painéis BI"
        description="Indicadores e gráficos interativos com os dados do Focco ERP. Clique nos gráficos para filtrar, abra a lista de documentos e exporte em PDF ou Excel."
      />

      <Breadcrumb
        items={[
          { label: "Início", href: "/", icon: <Home size={14} /> },
          { label: "Painéis BI", current: true },
        ]}
      />

      {paineis.length === 0 ? (
        <EmptyState
          icon={<ChartPie size={28} />}
          title="Nenhum painel liberado"
          description="Peça acesso ao painel que você precisa à TI."
        />
      ) : (
        <>
          <div className={styles.vitrineFerramentas}>
            <div className={styles.vitrineBusca}>
              <Search size={16} className={styles.vitrineBuscaIcone} aria-hidden />
              <Input
                value={busca}
                placeholder="Buscar painel"
                aria-label="Buscar painel"
                onChange={(evento) => setBusca(evento.target.value)}
              />
            </div>
            <span className={styles.vitrineNota}>Dados do ERP com até 10 minutos de atraso</span>
          </div>

          {atalhos.length > 0 && (
            <section className={styles.recentes} aria-label="Abertos recentemente">
              <span className={styles.recentesTitulo}>
                <Clock size={14} aria-hidden />
                Abertos recentemente
              </span>
              {atalhos.map((painel) => {
                return (
                  <Link key={painel.chave} href={`/paineis/${painel.chave}`} className={styles.recenteLink}>
                    {createElement(resolverIcone(painel.icone), { size: 15, "aria-hidden": true })}
                    {painel.titulo}
                  </Link>
                );
              })}
            </section>
          )}

          {grupos.length === 0 ? (
            <EmptyState icon={<Search size={26} />} title="Nenhum painel com esse nome" description="Tente outra palavra." />
          ) : (
            grupos.map((grupo) => {
              return (
                <section key={grupo.area} className={styles.area}>
                  <div className={styles.areaCabecalho}>
                    <span className={styles.areaIcone}>
                      {createElement(resolverIcone(grupo.icone), { size: 16 })}
                    </span>
                    <h2 className={styles.areaTitulo}>{grupo.area}</h2>
                    <span className={styles.areaContagem}>
                      {grupo.paineis.length} {grupo.paineis.length === 1 ? "painel" : "painéis"}
                    </span>
                  </div>
                  <div className={styles.cartoes}>
                    {grupo.paineis.map((painel) => (
                      <CartaoPainelBi key={painel.chave} painel={painel} ehAdministrador={ehAdministrador} />
                    ))}
                  </div>
                </section>
              );
            })
          )}
        </>
      )}
    </PageContainer>
  );
}
