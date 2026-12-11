import "server-only";

import { ValidationError } from "@/lib/auth/errors";

import {
  buscarCatraca,
  buscarSenhaCatraca,
  encerrarExecucoesOrfas,
  finalizarExecucao,
  gravarPassagens,
  gravarPessoaCatraca,
  iniciarExecucao,
  listarPessoasCatraca,
  registrarColetaPassagens,
  registrarEstadoCatraca,
  removerPessoaCatraca,
  type Catraca,
  type ResumoExecucao,
} from "./catracas";
import { lerColaboradoresSia, type PessoaSia } from "./sia";
import { ClienteCatracaTopdata, ErroCatraca } from "./topdata-cliente";
import { hashDigitais, montarRegistroBiometria } from "./topdata-protocolo";

/*
 * Uma execução = sincronizar cadastro (SIA -> catraca) + coletar
 * passagens (catraca -> portal). Regras:
 *
 *  - Entra: colaborador ativo das empresas da catraca com cartão
 *    vigente no SIA; com as digitais LC dele, se houver (até 2).
 *  - Sai: só cartões que a PRÓPRIA integração colocou
 *    (portal_catracas_pessoas). Cartão cadastrado à mão na catraca
 *    (visitante, teste) nunca é removido nem alterado.
 *  - Digital só é reenviada quando muda no SIA (hash) ou sumiu da catraca;
 *    cada envio é lido de volta e comparado byte a byte.
 *  - Pessoas escolhidas (tela, período de testes): mesmas regras, mas só
 *    para essas pessoas -- entra/atualiza quem está ativo com crachá,
 *    sai quem o portal tinha colocado e não está mais. O resto da
 *    catraca não é tocado, e não conta como sincronização completa
 *    para o agendador.
 *  - Freio: se a leitura do SIA mandaria remover mais da metade de quem
 *    está na catraca (ex.: SIA fora do ar devolvendo pouca gente), não
 *    remove ninguém nessa execução e avisa.
 */

const MAX_FALHAS_SEGUIDAS = 5;

/* Limite da sincronização de pessoas escolhidas (a tela espera o resultado). */
export const MAX_PESSOAS_ESCOLHIDAS = 20;

export interface PessoaEscolhida extends PessoaSia {
  /* Só para as mensagens. */
  nome: string;
}

function chavePessoa(pessoa: PessoaSia): string {
  return `${pessoa.codEmpresa}-${pessoa.codFuncionario}`;
}

const emAndamento = new Set<string>();
/* Último erro da coleta automática de passagens, por catraca: catraca fora do ar não enche o histórico. */
const ultimoErroColeta = new Map<string, string>();
const cancelamentos = new Set<string>();

class ExecucaoCanceladaError extends Error {
  constructor() {
    super("Sincronização cancelada.");
  }
}

function verificarCancelamento(catracaId: string) {
  if (cancelamentos.has(catracaId)) throw new ExecucaoCanceladaError();
}

function mensagem(error: unknown): string {
  return error instanceof Error ? error.message : "Erro desconhecido.";
}

export function catracaEmAndamento(catracaId: string): boolean {
  return emAndamento.has(catracaId);
}

export async function cancelarExecucao(catracaId: string): Promise<void> {
  if (emAndamento.has(catracaId)) {
    cancelamentos.add(catracaId);
    return;
  }
  /* Nada rodando neste processo: só encerra uma linha órfã, se houver. */
  await encerrarExecucoesOrfas(catracaId);
}

async function abrirCliente(catraca: Catraca): Promise<ClienteCatracaTopdata> {
  const senha = await buscarSenhaCatraca(catraca.id);
  if (!senha) throw new ErroCatraca("Senha da catraca não encontrada.");
  return new ClienteCatracaTopdata(catraca.host, catraca.usuario, senha);
}

async function sincronizarCadastro(
  catraca: Catraca,
  cliente: ClienteCatracaTopdata,
  resumo: ResumoExecucao,
  escolhidas?: PessoaEscolhida[]
): Promise<number> {
  let falhas = 0;
  let falhasSeguidas = 0;

  const info = await cliente.info();
  await registrarEstadoCatraca(catraca.id, {
    numeroSerie: info.numeroSerial,
    versaoFirmware: info.versaoFirmware,
    digitosCartao: info.digitosCartao,
  });

  const sia = await lerColaboradoresSia(catraca.empresas, escolhidas);
  resumo.avisos.push(...sia.avisos);

  const desejados = sia.colaboradores.filter((colaborador) => {
    if (info.digitosCartao > 0 && colaborador.cartao.length > info.digitosCartao) {
      resumo.avisos.push(
        `${colaborador.nome}: cartão ${colaborador.cartao} tem mais de ${info.digitosCartao} dígitos (limite da catraca), não enviado.`
      );
      return false;
    }
    return true;
  });

  const naCatraca = new Set((await cliente.listarAcesso()).map((registro) => registro.cartao));
  const comBiometria = await cliente.listarCartoesComBiometria();
  const chavesEscolhidas = escolhidas && new Set(escolhidas.map((pessoa) => chavePessoa(pessoa)));
  const gerenciadas = new Map(
    (await listarPessoasCatraca(catraca.id))
      .filter((pessoa) => !chavesEscolhidas || chavesEscolhidas.has(chavePessoa(pessoa)))
      .map((pessoa) => [pessoa.cartao, pessoa])
  );

  for (const colaborador of desejados) {
    verificarCancelamento(catraca.id);

    try {
      const anterior = gerenciadas.get(colaborador.cartao);
      const hash = hashDigitais(colaborador.digitais);
      let mudou = !anterior;

      if (!naCatraca.has(colaborador.cartao)) {
        await cliente.incluirAcesso(colaborador.cartao);
        mudou = true;
      }

      if (colaborador.digitais.length > 0) {
        const precisaEnviar = !comBiometria.has(colaborador.cartao) || anterior?.hashDigitais !== hash;

        if (precisaEnviar) {
          const registro = montarRegistroBiometria(colaborador.cartao, colaborador.digitais);
          if (comBiometria.has(colaborador.cartao)) await cliente.excluirBiometria(colaborador.cartao);
          await cliente.enviarBiometria(registro);

          let lido = await cliente.lerBiometria(colaborador.cartao);
          if (!lido || !lido.equals(registro)) {
            /* Já vimos a leitura logo após gravar vir errada e a seguinte vir certa: confere mais uma vez. */
            await new Promise((resolve) => setTimeout(resolve, 1_000));
            lido = await cliente.lerBiometria(colaborador.cartao);
          }
          if (!lido || !lido.equals(registro)) {
            throw new ErroCatraca("a digital gravada na catraca não confere com a enviada");
          }
          resumo.digitaisEnviadas += 1;
          mudou = true;
        }
      } else if (anterior && anterior.qtdDigitais > 0 && comBiometria.has(colaborador.cartao)) {
        /* As digitais foram apagadas no SIA: apaga as que a integração tinha enviado. */
        await cliente.excluirBiometria(colaborador.cartao);
        mudou = true;
      }

      if (
        mudou ||
        anterior?.nome !== colaborador.nome ||
        anterior?.codFuncionario !== colaborador.codFuncionario ||
        anterior?.codEmpresa !== colaborador.codEmpresa
      ) {
        await gravarPessoaCatraca(catraca.id, {
          cartao: colaborador.cartao,
          codEmpresa: colaborador.codEmpresa,
          codFuncionario: colaborador.codFuncionario,
          nome: colaborador.nome,
          qtdDigitais: colaborador.digitais.length,
          hashDigitais: hash,
        });
        if (anterior) resumo.atualizados += 1;
        else resumo.incluidos += 1;
      }
      falhasSeguidas = 0;
    } catch (error) {
      if (error instanceof ExecucaoCanceladaError) throw error;
      falhas += 1;
      falhasSeguidas += 1;
      resumo.avisos.push(`${colaborador.nome} (cartão ${colaborador.cartao}): ${mensagem(error)}.`);
      /* Catraca caiu no meio: para aqui em vez de esperar o tempo limite de cada pessoa restante. */
      if (falhasSeguidas >= MAX_FALHAS_SEGUIDAS) {
        throw new ErroCatraca(`${MAX_FALHAS_SEGUIDAS} falhas seguidas; sincronização interrompida (${mensagem(error)}).`);
      }
    }
  }

  const cartoesDesejados = new Set(desejados.map((colaborador) => colaborador.cartao));
  const remover = [...gerenciadas.values()].filter((pessoa) => !cartoesDesejados.has(pessoa.cartao));

  if (escolhidas) {
    /* Escolhida que não vai entrar nem sair: avisa por quê, senão parece que nada aconteceu. */
    const tocadas = new Set([...desejados, ...remover].map((pessoa) => chavePessoa(pessoa)));
    for (const pessoa of escolhidas) {
      if (!tocadas.has(chavePessoa(pessoa))) {
        resumo.avisos.push(
          `${pessoa.nome}: não está ativo com crachá vigente no SIA (ou o crachá passa do limite da catraca) e não tinha sido colocado pelo portal; nada a fazer.`
        );
      }
    }
  } else if (remover.length > 0 && gerenciadas.size >= 10 && remover.length > gerenciadas.size / 2) {
    resumo.avisos.push(
      `Freio de segurança: o SIA mandaria remover ${remover.length} de ${gerenciadas.size} pessoas. Ninguém foi removido nesta execução; confira o SIA e sincronize de novo.`
    );
    return falhas + 1;
  }

  for (const pessoa of remover) {
    verificarCancelamento(catraca.id);
    try {
      if (comBiometria.has(pessoa.cartao)) await cliente.excluirBiometria(pessoa.cartao);
      if (naCatraca.has(pessoa.cartao)) await cliente.excluirAcesso(pessoa.cartao);
      await removerPessoaCatraca(catraca.id, pessoa.cartao);
      resumo.removidos += 1;
    } catch (error) {
      falhas += 1;
      resumo.avisos.push(`${pessoa.nome} (cartão ${pessoa.cartao}): não foi possível remover: ${mensagem(error)}.`);
    }
  }

  return falhas;
}

/*
 * A catraca só devolve bilhetes a partir da posição 0 (posições
 * intermediárias voltam vazias, mesmo existindo bilhetes depois), então
 * a coleta lê tudo desde o começo, como a própria página da catraca faz,
 * e grava só o que passou do último bilhete coletado. Se o maior número
 * lido for menor que o último coletado, a memória foi zerada: grava tudo
 * (os repetidos são ignorados na gravação).
 */
async function coletarPassagens(catraca: Catraca, cliente: ClienteCatracaTopdata): Promise<number> {
  const bilhetes = await cliente.listarBilhetes();
  if (bilhetes.length === 0) {
    await registrarEstadoCatraca(catraca.id, { coletadaAgora: true });
    return 0;
  }

  const maiorId = bilhetes.reduce((maior, bilhete) => Math.max(maior, bilhete.id), 0);
  const ultimo = catraca.ultimoBilheteId;
  const memoriaZerada = ultimo !== null && maiorId < ultimo;
  const novos = ultimo === null || memoriaZerada ? bilhetes : bilhetes.filter((bilhete) => bilhete.id > ultimo);

  const inseridas = await gravarPassagens(catraca.id, novos);
  await registrarEstadoCatraca(catraca.id, { coletadaAgora: true, ultimoBilheteId: maiorId });
  return inseridas;
}

/*
 * Roda a execução completa. `disparadoPor` null = agendador. Lança
 * ValidationError se já houver uma em andamento para a catraca.
 */
export async function executarSincronizacao(
  catracaId: string,
  disparadoPor: string | null,
  escolhidas?: PessoaEscolhida[]
): Promise<ResumoExecucao> {
  if (escolhidas && (escolhidas.length === 0 || escolhidas.length > MAX_PESSOAS_ESCOLHIDAS)) {
    throw new ValidationError(`Escolha de 1 a ${MAX_PESSOAS_ESCOLHIDAS} pessoas.`);
  }
  if (emAndamento.has(catracaId)) {
    throw new ValidationError("Já existe uma sincronização em andamento para esta catraca.");
  }

  const catraca = await buscarCatraca(catracaId);
  if (!catraca) throw new ValidationError("Catraca não encontrada.");
  if (catraca.empresas.length === 0) throw new ValidationError("A catraca não tem empresa configurada.");

  emAndamento.add(catracaId);
  cancelamentos.delete(catracaId);
  await encerrarExecucoesOrfas(catracaId);

  const resumo: ResumoExecucao = {
    incluidos: 0,
    atualizados: 0,
    removidos: 0,
    digitaisEnviadas: 0,
    passagensColetadas: 0,
    avisos: [],
  };
  let execucaoId: string | null = null;

  try {
    execucaoId = await iniciarExecucao(
      catracaId,
      disparadoPor,
      escolhidas ? "pessoas" : "completa",
      escolhidas ? escolhidas.length : null
    );
    const cliente = await abrirCliente(catraca);

    const falhas = await sincronizarCadastro(catraca, cliente, resumo, escolhidas);
    verificarCancelamento(catracaId);
    resumo.passagensColetadas = await coletarPassagens(catraca, cliente);

    /* Só a completa conta como "última sincronização" (é por ela que o agendador decide a próxima). */
    await registrarEstadoCatraca(catracaId, escolhidas ? { ultimoErro: null } : { sincronizadaAgora: true, ultimoErro: null });
    await finalizarExecucao(execucaoId, falhas > 0 ? "parcial" : "sucesso", resumo);
    return resumo;
  } catch (error) {
    const cancelada = error instanceof ExecucaoCanceladaError;
    if (!cancelada) {
      console.error(`Erro na sincronização da catraca ${catraca.nome}:`, error);
      await registrarEstadoCatraca(catracaId, { ultimoErro: mensagem(error) });
    }
    if (execucaoId) {
      await finalizarExecucao(execucaoId, cancelada ? "cancelado" : "erro", resumo, cancelada ? null : mensagem(error));
    }
    throw error;
  } finally {
    emAndamento.delete(catracaId);
    cancelamentos.delete(catracaId);
  }
}

/*
 * Só a coleta de passagens (eventos), sem mexer em cadastro nem digitais.
 * Pelo botão (disparadoPor) sempre vai para o histórico; a automática
 * só quando trouxe passagem nova ou quando o erro muda, para não gerar
 * uma linha por minuto. Não mexe no "último erro" da catraca, que é o da
 * sincronização de pessoas.
 */
export async function coletarSomentePassagens(catracaId: string, disparadoPor: string | null): Promise<number> {
  if (emAndamento.has(catracaId)) {
    throw new ValidationError("Já existe uma sincronização em andamento para esta catraca.");
  }

  const catraca = await buscarCatraca(catracaId);
  if (!catraca) throw new ValidationError("Catraca não encontrada.");

  emAndamento.add(catracaId);
  try {
    const cliente = await abrirCliente(catraca);
    const inseridas = await coletarPassagens(catraca, cliente);
    ultimoErroColeta.delete(catracaId);

    if (disparadoPor || inseridas > 0) {
      await registrarColetaPassagens({
        catracaId,
        disparadoPor,
        status: "sucesso",
        passagensColetadas: inseridas,
        mensagemErro: null,
      });
    }
    return inseridas;
  } catch (error) {
    const texto = mensagem(error);
    if (disparadoPor || ultimoErroColeta.get(catracaId) !== texto) {
      if (!(error instanceof ErroCatraca)) console.error(`Erro na coleta de passagens da catraca ${catraca.nome}:`, error);
      await registrarColetaPassagens({
        catracaId,
        disparadoPor,
        status: "erro",
        passagensColetadas: 0,
        mensagemErro: texto,
      });
    }
    if (!disparadoPor) ultimoErroColeta.set(catracaId, texto);
    throw error;
  } finally {
    emAndamento.delete(catracaId);
  }
}

/* Testa host/usuário/senha antes de salvar: login + leitura de informações. */
export async function testarConexaoCatraca(host: string, usuario: string, senha: string) {
  const cliente = new ClienteCatracaTopdata(host, usuario, senha);
  return cliente.info();
}
