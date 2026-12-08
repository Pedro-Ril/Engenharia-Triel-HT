import { NextResponse } from "next/server";

import { getUsuarioAutenticado, requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { extrairIpOrigem } from "@/lib/auth/login-historico";
import { isObject, optionalText, requiredText } from "@/lib/auth/validation";
import { verificarAcessoChamado } from "@/lib/chamados/autorizacao-chamados";
import {
  consultarBemErp,
  descricaoBemParaChamado,
  descricaoParaGravar,
  ErroErpBens,
} from "@/lib/chamados/bens-erp";
import { origemPublicaEfetivaChamados } from "@/lib/chamados/chamados-config";
import { notificarTrocaSolicitante } from "@/lib/chamados/notificacoes-email";
import {
  atribuirAtendente,
  atualizarDataPrevistaConclusao,
  atualizarDescricaoPatrimonioChamado,
  atualizarPatrimonioChamado,
  atualizarPrioridade,
  atualizarPublico,
  atualizarUnidadeChamado,
  buscarChamadoPorNumero,
  excluirChamado,
  preencherDadosSolicitanteSemLogin,
  registrarVisualizacaoChamadoSemFalhar,
  trocarSolicitanteChamado,
} from "@/lib/chamados/chamados";
import { buscarEmpresaPorCodigo } from "@/lib/empresas/empresas";
import { optionalUuid, requiredPrioridade } from "@/lib/chamados/validacao";
import { buscarUsuarioPorId } from "@/lib/auth/usuarios";
import {
  listarUnidadesAtivasDaEmpresa,
  opcoesUnidadeParaChamado,
  resolverUnidadeParaChamado,
} from "@/lib/empresas/unidades";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { registrarLog } from "@/lib/monitoramento/logs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ numero: string }>;
}

function parseNumero(valor: string): number | null {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero > 0 ? numero : null;
}

async function handleGET(request: Request, context: RouteContext) {
  const { numero: numeroParam } = await context.params;
  const numero = parseNumero(numeroParam);

  if (!numero) {
    return NextResponse.json(
      { ok: false, message: "Número de chamado inválido." },
      { status: 400 }
    );
  }

  const usuario = await getUsuarioAutenticado();
  const nomeConfirmado = new URL(request.url).searchParams.get("nome");

  try {
    const chamado = await buscarChamadoPorNumero(numero);

    if (!chamado) {
      return NextResponse.json(
        { ok: false, message: "Chamado não encontrado." },
        { status: 404 }
      );
    }

    const { podeVer, ehAtendente, ehDono, ehEmCopia } = await verificarAcessoChamado(
      chamado,
      usuario,
      nomeConfirmado
    );

    if (!podeVer && !chamado.publico) {
      return NextResponse.json(
        { ok: false, message: "Você não tem acesso a este chamado." },
        { status: 403 }
      );
    }

    const mensagensVisiveis = ehAtendente
      ? chamado.mensagens
      : chamado.mensagens.filter((mensagem) => !mensagem.interno);

    if (usuario) {
      await registrarVisualizacaoChamadoSemFalhar(chamado.id, usuario.id);
    }

    return NextResponse.json({
      ok: true,
      data: { ...chamado, mensagens: mensagensVisiveis, ehAtendente, ehDono, ehEmCopia },
    });
  } catch (error) {
    console.error("Erro ao buscar chamado:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível carregar o chamado." },
      { status: 500 }
    );
  }
}

export const GET = comMetricasApi("chamados/[numero]", handleGET);

async function handlePATCH(request: Request, context: RouteContext) {
  const { numero: numeroParam } = await context.params;
  const numero = parseNumero(numeroParam);

  if (!numero) {
    return NextResponse.json(
      { ok: false, message: "Número de chamado inválido." },
      { status: 400 }
    );
  }

  const usuario = await getUsuarioAutenticado();

  try {
    const chamado = await buscarChamadoPorNumero(numero);

    if (!chamado) {
      return NextResponse.json(
        { ok: false, message: "Chamado não encontrado." },
        { status: 404 }
      );
    }

    const { ehAtendente } = await verificarAcessoChamado(chamado, usuario);

    if (!ehAtendente) {
      return NextResponse.json(
        { ok: false, message: "Apenas atendentes deste setor podem alterar o chamado." },
        { status: 403 }
      );
    }

    const parsedBody: unknown = await request.json();
    if (!isObject(parsedBody)) {
      throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");
    }

    const alterandoPrioridadeOuAtendente =
      parsedBody.prioridade !== undefined || parsedBody.atendenteUsuarioId !== undefined;

    if (alterandoPrioridadeOuAtendente && chamado.status === "fechado") {
      return NextResponse.json(
        { ok: false, message: "Este chamado está fechado — reabra-o antes de alterar prioridade ou atendente." },
        { status: 409 }
      );
    }

    if (parsedBody.prioridade !== undefined) {
      await atualizarPrioridade(chamado.id, requiredPrioridade(parsedBody.prioridade));
    }

    if (parsedBody.atendenteUsuarioId !== undefined) {
      await atribuirAtendente(
        chamado.id,
        optionalUuid(parsedBody.atendenteUsuarioId, "atendente")
      );
    }

    if (parsedBody.publico !== undefined) {
      if (typeof parsedBody.publico !== "boolean") {
        throw new ValidationError("O campo publico deve ser verdadeiro ou falso.");
      }
      await atualizarPublico(chamado.id, parsedBody.publico);
    }

    /* Correção de unidade: vale até em chamado fechado (é classificação, usada nos relatórios). */
    if (parsedBody.unidadeId !== undefined) {
      const unidadeId = optionalUuid(parsedBody.unidadeId, "unidade");
      if (!unidadeId) {
        throw new ValidationError("Selecione a unidade.");
      }

      const disponiveis = await listarUnidadesAtivasDaEmpresa(chamado.empresa);
      const unidade = disponiveis.find((item) => item.id.toLowerCase() === unidadeId.toLowerCase());

      if (!unidade) {
        throw new ValidationError("Essa unidade não é da empresa do chamado ou está desativada.");
      }

      await atualizarUnidadeChamado(chamado.id, unidade);
    }

    /* Nº de patrimônio: o atendente preenche/corrige (vale até fechado); vazio remove. Fica no histórico.
       Letras sempre maiúsculas. */
    if (parsedBody.patrimonio !== undefined) {
      const patrimonio =
        typeof parsedBody.patrimonio === "string" && !parsedBody.patrimonio.trim()
          ? null
          : (optionalText(parsedBody.patrimonio, "nº de patrimônio", 50)?.toUpperCase() ?? null);

      await atualizarPatrimonioChamado({
        chamadoId: chamado.id,
        patrimonio,
        patrimonioAnterior: chamado.patrimonio,
        /* Descrição do bem no ERP pela empresa do chamado (ERP fora ou não achou: fica sem). */
        patrimonioDescricao:
          patrimonio && patrimonio !== chamado.patrimonio
            ? await descricaoBemParaChamado(chamado.empresa, patrimonio, usuario?.id ?? null)
            : null,
        autorNome: usuario?.nomeExibicao ?? "Atendente",
      });
    }

    /*
     * Busca de novo a descrição do patrimônio atual no ERP -- para chamado
     * aberto antes da integração ou quando o ERP estava fora na hora.
     */
    if (parsedBody.atualizarDescricaoPatrimonio === true) {
      if (!chamado.patrimonio) {
        throw new ValidationError("O chamado não tem nº de patrimônio.");
      }

      let bem;
      try {
        bem = await consultarBemErp(chamado.empresa, chamado.patrimonio, usuario?.id ?? null);
      } catch (erroErp) {
        if (erroErp instanceof ErroErpBens) {
          throw new ValidationError("Não foi possível consultar o ERP agora. Tente novamente em instantes.");
        }
        throw erroErp;
      }

      const descricao = bem ? descricaoParaGravar(bem) : null;

      if (!descricao) {
        throw new ValidationError(
          `Patrimônio ${chamado.patrimonio} não encontrado entre os bens ativos do ERP — confira a etiqueta.`
        );
      }

      await atualizarDescricaoPatrimonioChamado(chamado.id, descricao);
    }

    /*
     * Troca do solicitante (chamado aberto em nome da pessoa errada). Vale
     * até em fechado, como a unidade -- é correção de cadastro, usada nos
     * relatórios. A unidade passa a ser a da pessoa nova: a única
     * vinculada a ela; se ela puder ter mais de uma, a escolhida na tela
     * ou, sem escolha, a atual do chamado quando também servir para ela.
     */
    if (parsedBody.solicitanteUsuarioId !== undefined) {
      const novoId = optionalUuid(parsedBody.solicitanteUsuarioId, "solicitante");
      if (!novoId) {
        throw new ValidationError("Selecione o novo solicitante.");
      }

      if (novoId.toLowerCase() !== (chamado.solicitanteUsuarioId ?? "").toLowerCase()) {
        const novo = await buscarUsuarioPorId(novoId);
        if (!novo || !novo.ativo) {
          throw new ValidationError("Usuário selecionado não encontrado ou inativo.");
        }

        const unidadeEscolhida = optionalUuid(parsedBody.solicitanteUnidadeId, "unidade");
        const opcoes = await opcoesUnidadeParaChamado({ id: novo.id, codigoEmpresa: novo.codigoEmpresa });
        const unidadeAtual = opcoes.unidades.find(
          (item) => item.id.toLowerCase() === (chamado.unidadeId ?? "").toLowerCase()
        );
        const unidade =
          opcoes.modo === "escolher" && !unidadeEscolhida && unidadeAtual
            ? unidadeAtual
            : await resolverUnidadeParaChamado(
                { id: novo.id, codigoEmpresa: novo.codigoEmpresa },
                unidadeEscolhida
              );

        const trocou = await trocarSolicitanteChamado({
          chamadoId: chamado.id,
          solicitanteAnteriorNome: chamado.solicitanteNome,
          anteriorSemLogin: !chamado.solicitanteUsuarioId,
          novo,
          unidade,
          autorNome: usuario?.nomeExibicao ?? "Atendente",
        });

        /* Depois de gravado: e-mail não derruba a troca (notificarTrocaSolicitante nunca lança). */
        if (trocou) {
          await notificarTrocaSolicitante({
            chamado: { numero: chamado.numero, titulo: chamado.titulo },
            anterior: {
              usuarioId: chamado.solicitanteUsuarioId,
              nome: chamado.solicitanteNome,
              contato: chamado.solicitanteContato,
            },
            novo: { id: novo.id, nome: novo.nomeExibicao, email: novo.email },
            autorUsuarioId: usuario?.id ?? null,
            autorNome: usuario?.nomeExibicao ?? "Atendente",
            origem: await origemPublicaEfetivaChamados(request),
          });
        }
      }
    }

    /*
     * Chamado aberto sem login: em vez de vincular a um usuário, o
     * atendente só preenche empresa/unidade/departamento (relatórios).
     * Com usuário vinculado não vale -- esses dados vêm do cadastro dele.
     */
    if (parsedBody.dadosSolicitante !== undefined) {
      if (chamado.solicitanteUsuarioId) {
        throw new ValidationError(
          "Este chamado está vinculado a um usuário — empresa, unidade e departamento vêm do cadastro dele. Use \"Trocar\" se for outra pessoa."
        );
      }

      const dados = parsedBody.dadosSolicitante;
      if (!isObject(dados)) {
        throw new ValidationError("Dados do solicitante inválidos.");
      }

      const codigoEmpresa = requiredText(dados.empresa, "empresa", 30);
      const empresa = await buscarEmpresaPorCodigo(codigoEmpresa);
      if (!empresa?.codigo) {
        throw new ValidationError("Empresa não encontrada ou inativa.");
      }

      const unidades = await listarUnidadesAtivasDaEmpresa(empresa.codigo);
      const unidadeId = optionalUuid(dados.unidadeId, "unidade");
      const unidade = unidadeId
        ? unidades.find((item) => item.id.toLowerCase() === unidadeId.toLowerCase())
        : undefined;

      if (unidadeId && !unidade) {
        throw new ValidationError("Essa unidade não é da empresa escolhida ou está desativada.");
      }
      if (!unidade && unidades.length > 0) {
        throw new ValidationError("Selecione a unidade.");
      }

      const departamento = optionalText(dados.departamento, "departamento", 200)?.trim() || null;

      await preencherDadosSolicitanteSemLogin({
        chamadoId: chamado.id,
        empresa: { codigo: empresa.codigo, nome: empresa.nome },
        unidade: unidade ?? null,
        departamento,
        autorNome: usuario?.nomeExibicao ?? "Atendente",
      });
    }

    if (parsedBody.dataPrevistaConclusao !== undefined) {
      await atualizarDataPrevistaConclusao(
        chamado.id,
        optionalText(parsedBody.dataPrevistaConclusao, "data prevista de conclusão", 10)
      );
    }

    const atualizado = await buscarChamadoPorNumero(numero);

    return NextResponse.json({ ok: true, message: "Chamado atualizado.", data: atualizado });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao atualizar chamado:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível atualizar o chamado." },
      { status: 500 }
    );
  }
}

export const PATCH = comMetricasApi("chamados/[numero]", handlePATCH);

async function handleDELETE(request: Request, context: RouteContext) {
  const { numero: numeroParam } = await context.params;
  const numero = parseNumero(numeroParam);

  if (!numero) {
    return NextResponse.json(
      { ok: false, message: "Número de chamado inválido." },
      { status: 400 }
    );
  }

  const acesso = await requireAdminApi();
  if (acesso.negado) {
    return acesso.negado;
  }
  const { usuario } = acesso;

  try {
    const chamado = await buscarChamadoPorNumero(numero);

    if (!chamado) {
      return NextResponse.json(
        { ok: false, message: "Chamado não encontrado." },
        { status: 404 }
      );
    }

    const excluido = await excluirChamado(chamado.id);

    if (!excluido) {
      return NextResponse.json(
        { ok: false, message: "Não foi possível excluir o chamado." },
        { status: 500 }
      );
    }

    await registrarLog({
      nivel: "info",
      origem: "chamados/admin",
      mensagem: `Chamado #${chamado.numero} excluído por ${usuario.nomeExibicao}.`,
      detalhes: `Título: ${chamado.titulo}`,
      metodo: "DELETE",
      caminho: `/api/chamados/${numero}`,
      ipOrigem: extrairIpOrigem(request),
    });

    return NextResponse.json({ ok: true, message: "Chamado excluído." });
  } catch (error) {
    console.error("Erro ao excluir chamado:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível excluir o chamado." },
      { status: 500 }
    );
  }
}

export const DELETE = comMetricasApi("chamados/[numero]", handleDELETE);
