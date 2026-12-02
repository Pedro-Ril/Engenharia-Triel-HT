import { requireModuloAccess } from "@/lib/auth/autorizacao";
import { buscarModoAberturaArquivos } from "@/lib/cadastro-roteiro/preferencias";
import { resolverEmpresaDoUsuario } from "@/lib/empresas/empresas";
import { ModoAberturaProvider } from "@/modules/cadastro-roteiro/components/ModoAberturaArquivos";
import { ConsultaOrdemProducaoPage } from "@/modules/ordem-producao/components/ConsultaOrdemProducaoPage";

/*
 * Consulta Ordem de Produção (Utilitários): aberta a qualquer usuário
 * logado (publico_autenticado em portal_modulos). requireModuloAccess
 * exige login, confere o módulo e registra o acesso. A consulta é sempre
 * na empresa do cadastro do usuário (o servidor decide, ver
 * codEmpresaDoUsuario). ?op=, ?item= ou ?equip=&item= na URL já abrem a
 * consulta.
 *
 * Os botões 2D/3D da OP são os do Cadastro de Roteiro e abrem do jeito
 * escolhido em Minha conta (aba ou janela) -- daí o provider.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ op?: string; item?: string; equip?: string }>;
}) {
  const usuario = await requireModuloAccess("consulta-ordem-producao");
  const [{ op, item, equip }, empresa, modoAbertura] = await Promise.all([
    searchParams,
    resolverEmpresaDoUsuario(usuario),
    buscarModoAberturaArquivos(usuario.id),
  ]);

  return (
    <ModoAberturaProvider modo={modoAbertura}>
      <ConsultaOrdemProducaoPage
        opInicial={op?.trim() ?? ""}
        itemInicial={item?.trim() ?? ""}
        equipInicial={equip?.trim() ?? ""}
        codigoEmpresa={usuario.codigoEmpresa?.trim() || null}
        nomeEmpresa={empresa?.nome ?? null}
      />
    </ModoAberturaProvider>
  );
}
