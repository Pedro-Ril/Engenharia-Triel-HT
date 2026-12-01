import { requireModuloAccess } from "@/lib/auth/autorizacao";
import { resolverEmpresaDoUsuario } from "@/lib/empresas/empresas";
import { ConsultaOrdemProducaoPage } from "@/modules/ordem-producao/components/ConsultaOrdemProducaoPage";

/*
 * Consulta Ordem de Produção (Utilitários): aberta a qualquer usuário
 * logado (publico_autenticado em portal_modulos). requireModuloAccess
 * exige login, confere o módulo e registra o acesso. A consulta é sempre
 * na empresa do cadastro do usuário (o servidor decide, ver
 * codEmpresaDoUsuario). ?op= ou ?item= na URL já abrem a consulta.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ op?: string; item?: string }> }) {
  const usuario = await requireModuloAccess("consulta-ordem-producao");
  const [{ op, item }, empresa] = await Promise.all([searchParams, resolverEmpresaDoUsuario(usuario)]);

  return (
    <ConsultaOrdemProducaoPage
      opInicial={op?.trim() ?? ""}
      itemInicial={item?.trim() ?? ""}
      codigoEmpresa={usuario.codigoEmpresa?.trim() || null}
      nomeEmpresa={empresa?.nome ?? null}
    />
  );
}
