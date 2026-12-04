import { requireModuloAccess } from "@/lib/auth/autorizacao";
import { aquecerListas } from "@/lib/consulta-ordem-fabricacao/arquivos";
import { listarPastasDosTiposAtivos } from "@/lib/consulta-ordem-fabricacao/tipos";
import { ConsultaOrdemFabricacaoPage } from "@/modules/consulta-ordem-fabricacao/components/ConsultaOrdemFabricacaoPage";

/*
 * Consulta Ordem de Fabricação (setor Qualidade, não pública):
 * requireModuloAccess exige login, confere a permissão do módulo e
 * registra o acesso. As pastas dos tipos ficam só no servidor; ao abrir a
 * tela já começa a ler os nomes das planilhas (ver aquecerListas), para a
 * primeira busca não esperar a varredura.
 */
export default async function Page() {
  await requireModuloAccess("consulta-ordem-fabricacao");
  const tipos = await listarPastasDosTiposAtivos();
  aquecerListas(tipos.map((t) => t.pasta));

  return <ConsultaOrdemFabricacaoPage totalTipos={tipos.length} />;
}
