import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { requirePainelBi } from "@/lib/paineis-bi/autorizacao-paineis";
import { buscarDefinicaoPainel } from "@/lib/paineis-bi/definicoes";
import { buscarEmpresasPermitidas, buscarPainelResumo } from "@/lib/paineis-bi/paineis";
import { PainelBiPage } from "@/modules/paineis-bi/components/PainelBiPage";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ chave: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const definicao = buscarDefinicaoPainel((await params).chave);
  return { title: definicao ? `${definicao.titulo} · Painéis BI` : "Painéis BI" };
}

export default async function PainelPage({ params }: PageProps) {
  const { chave } = await params;
  const definicao = buscarDefinicaoPainel(chave);
  if (!definicao) notFound();

  const usuario = await requirePainelBi(chave);
  const [resumo, empresasPermitidas] = await Promise.all([buscarPainelResumo(chave), buscarEmpresasPermitidas(usuario)]);

  return <PainelBiPage definicao={definicao} ativo={resumo?.ativo ?? false} empresasPermitidas={empresasPermitidas} />;
}
