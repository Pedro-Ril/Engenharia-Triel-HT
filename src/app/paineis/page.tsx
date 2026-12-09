import type { Metadata } from "next";

import { requirePaineisBi } from "@/lib/paineis-bi/autorizacao-paineis";
import { listarPaineisDoUsuario, listarRecentesDoUsuario } from "@/lib/paineis-bi/paineis";
import { PaineisVitrinePage } from "@/modules/paineis-bi/components/PaineisVitrinePage";

export const metadata: Metadata = { title: "Painéis BI" };
export const dynamic = "force-dynamic";

export default async function PaineisPage() {
  const usuario = await requirePaineisBi();
  const [paineis, recentes] = await Promise.all([
    listarPaineisDoUsuario(usuario),
    listarRecentesDoUsuario(usuario.id),
  ]);

  /* Recentes só entre os que ele ainda pode ver (pode ter perdido o acesso). */
  const visiveis = new Set(paineis.map((painel) => painel.chave));

  return (
    <PaineisVitrinePage
      paineis={paineis}
      recentes={recentes.filter((chave) => visiveis.has(chave))}
      ehAdministrador={usuario.ehAdministrador}
    />
  );
}
