import "server-only";

import type { Request as SqlRequest } from "mssql";

import { buscarUsuarioPorId } from "@/lib/auth/usuarios";
import { getSqlServerPool, sql } from "@/lib/database/sql-server";
import { enviarEmail } from "@/lib/smtp/enviar-email";
import {
  montarBotaoEmailHtml,
  montarCartaoArquivosEmailHtml,
  montarCitacaoEmailHtml,
  montarEmailHtml,
  montarLinkEmailHtml,
} from "@/lib/smtp/template-email";

import { listarAtendentesParaNotificacao } from "./atendentes";
import { listarAtendentesAdicionais, listarCopiaDoChamado, type FormatoMensagem } from "./chamados";
import { htmlMensagemParaEmail, htmlParaTexto } from "./mensagem-html";

export type EventoNotificacaoChamado =
  | "aberto"
  | "aceito"
  | "nova_resposta"
  | "resolvido_pendente"
  | "resolvido_automatico"
  | "reaberto"
  | "fechado"
  /* Endereçado ao ATENDENTE (não ao solicitante) -- disparado quando quem escreve não é atendente (solicitante ou usuário em cópia). Ver notificarAtendenteChamado. */
  | "nova_mensagem_solicitante"
  /* Endereçado a UMA pessoa específica, no momento em que ela é colocada em cópia (na abertura ou depois). Ver notificarPessoaAdicionadaEmCopia. */
  | "adicionado_copia"
  /* Endereçado aos ATENDENTES do setor, na abertura do chamado. Ver notificarAtendentesDoSetor. */
  | "aberto_atendente"
  /* Troca/vínculo do solicitante: à pessoa que passou a ter o chamado e à que deixou de ter. Ver notificarTrocaSolicitante. */
  | "solicitante_atribuido"
  | "solicitante_removido"
  /* Pausa e retomada, ao solicitante -- com a observação digitada pelo atendente (ver pausarChamado/retomarChamado). */
  | "pausado"
  | "retomado"
  /* Endereçado a quem foi incluído como atendente adicional do chamado. Ver notificarAtendenteAdicionado. */
  | "atendente_adicionado";

export interface NotificacaoEmailChamado {
  id: string;
  chamadoNumero: number;
  chamadoTitulo: string;
  evento: EventoNotificacaoChamado;
  destinatarioEmail: string;
  destinatarioNome: string | null;
  assunto: string;
  sucesso: boolean;
  erroMensagem: string | null;
  enviadoEm: string;
}

export interface FiltrosNotificacoesEmailChamados {
  chamadoNumero?: number;
  evento?: EventoNotificacaoChamado;
  sucesso?: boolean;
  pagina: number;
  porPagina: number;
}

interface ChamadoParaNotificar {
  id: string;
  numero: number;
  titulo: string;
  solicitanteNome: string;
  solicitanteContato: string | null;
  solicitanteUsuarioId: string | null;
}

/* Mensagem que acabou de ser escrita, para citar no e-mail (texto puro ou HTML já limpo). */
export interface MensagemNotificacao {
  texto: string;
  formato: FormatoMensagem;
}

/* Anexo de uma mensagem de chamado, só com o que o e-mail precisa (ver ChamadoAnexo em chamados.ts). */
export interface AnexoNotificacao {
  id: string;
  nomeArquivo: string;
  tamanhoBytes: number;
}

interface NotificarSolicitanteParams {
  chamado: ChamadoParaNotificar;
  evento: EventoNotificacaoChamado;
  origem: string;
  autorNome?: string | null;
  /* "nova_resposta": a mensagem escrita; "pausado"/"retomado": a observação da pausa/retomada. */
  mensagem?: MensagemNotificacao;
  anexos?: AnexoNotificacao[];
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function construirLink(chamado: ChamadoParaNotificar, origem: string): string {
  const base = `${origem}/chamados/${chamado.numero}`;
  return chamado.solicitanteUsuarioId
    ? base
    : `${base}?nome=${encodeURIComponent(chamado.solicitanteNome)}`;
}

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatarTamanhoBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/*
 * Conteúdo completo da mensagem (não só "fulano respondeu") -- texto
 * na íntegra (escapado, já que é texto livre digitado por um usuário)
 * e um cartão com link direto pra cada anexo, reaproveitando a mesma
 * rota protegida que a tela do chamado já usa (GET /api/chamados/anexos/[id]).
 * "sufixoLinkAnexo" carrega o "?nome=..." quando o destinatário é o
 * solicitante anônimo (sem conta no portal) -- ver construirLink.
 */
function montarBlocoIteracaoHtml(
  mensagem: MensagemNotificacao | undefined,
  anexos: AnexoNotificacao[] | undefined,
  origem: string,
  sufixoLinkAnexo: string
): string {
  if (!mensagem?.texto) return "";

  /* Texto formatado já chega limpo (mensagem-html.ts); texto puro é escapado aqui. */
  const citacao = montarCitacaoEmailHtml(
    mensagem.formato === "html"
      ? htmlMensagemParaEmail(mensagem.texto)
      : escaparHtml(mensagem.texto).replace(/\n/g, "<br />")
  );
  const cartaoAnexos =
    anexos && anexos.length > 0
      ? montarCartaoArquivosEmailHtml(
          anexos.map((anexo) => ({
            nome: anexo.nomeArquivo,
            tamanho: formatarTamanhoBytes(anexo.tamanhoBytes),
            url: `${origem}/api/chamados/anexos/${anexo.id}${sufixoLinkAnexo}`,
          }))
        )
      : "";

  return citacao + cartaoAnexos;
}

function montarBlocoIteracaoTexto(mensagem: MensagemNotificacao | undefined, anexos: AnexoNotificacao[] | undefined): string {
  if (!mensagem?.texto) return "";

  const texto = mensagem.formato === "html" ? htmlParaTexto(mensagem.texto) : mensagem.texto;
  let bloco = `\n\n"${texto}"`;
  if (anexos && anexos.length > 0) {
    bloco += `\n\nAnexos: ${anexos.map((anexo) => anexo.nomeArquivo).join(", ")} (baixe pelo portal)`;
  }
  return bloco;
}

interface ConteudoEmail {
  assunto: string;
  corpoHtml: string;
  corpoTexto: string;
}

/* Só os eventos endereçados ao solicitante -- "nova_mensagem_solicitante" (ao atendente do chamado), "adicionado_copia" (a uma pessoa específica) e "aberto_atendente" (aos atendentes do setor) têm sua própria montagem de conteúdo. */
type EventoParaSolicitante = Exclude<
  EventoNotificacaoChamado,
  | "nova_mensagem_solicitante"
  | "adicionado_copia"
  | "aberto_atendente"
  | "solicitante_atribuido"
  | "solicitante_removido"
  | "atendente_adicionado"
>;

function montarConteudo(
  evento: EventoParaSolicitante,
  chamado: ChamadoParaNotificar,
  autorNome: string | null | undefined,
  link: string,
  origem: string,
  mensagem?: MensagemNotificacao,
  anexos?: AnexoNotificacao[]
): ConteudoEmail {
  const referencia = `#${chamado.numero} — ${chamado.titulo}`;
  const botaoTexto = "Ver chamado";

  switch (evento) {
    case "aberto":
      return {
        assunto: `Chamado #${chamado.numero} aberto — Portal Triel-HT`,
        corpoHtml: `
          <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${chamado.solicitanteNome}</strong>!</p>
          <p style="margin: 0 0 18px;">
            Recebemos seu chamado <strong>${referencia}</strong> e nossa equipe vai analisar em breve.
          </p>
          ${montarBotaoEmailHtml(botaoTexto, link)}
          ${montarLinkEmailHtml(link)}
          <p style="margin: 0; font-size: 13px; color: #6b7280;">
            Você será notificado por e-mail a cada atualização deste chamado.
          </p>
        `,
        corpoTexto: `Olá, ${chamado.solicitanteNome}!\n\nRecebemos seu chamado ${referencia} e nossa equipe vai analisar em breve.\n\n${link}\n\nVocê será notificado por e-mail a cada atualização deste chamado.`,
      };

    case "aceito":
      return {
        assunto: `Chamado #${chamado.numero} em atendimento — Portal Triel-HT`,
        corpoHtml: `
          <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${chamado.solicitanteNome}</strong>!</p>
          <p style="margin: 0 0 18px;">
            <strong>${autorNome}</strong> assumiu o atendimento do seu chamado <strong>${referencia}</strong>.
          </p>
          ${montarBotaoEmailHtml(botaoTexto, link)}
          ${montarLinkEmailHtml(link)}
        `,
        corpoTexto: `Olá, ${chamado.solicitanteNome}!\n\n${autorNome} assumiu o atendimento do seu chamado ${referencia}.\n\n${link}`,
      };

    case "nova_resposta": {
      const sufixoLinkAnexo = chamado.solicitanteUsuarioId
        ? ""
        : `?nome=${encodeURIComponent(chamado.solicitanteNome)}`;

      return {
        assunto: `Nova resposta no chamado #${chamado.numero} — Portal Triel-HT`,
        corpoHtml: `
          <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${chamado.solicitanteNome}</strong>!</p>
          <p style="margin: 0 0 18px;">
            <strong>${autorNome}</strong> respondeu ao seu chamado <strong>${referencia}</strong>.
          </p>
          ${montarBlocoIteracaoHtml(mensagem, anexos, origem, sufixoLinkAnexo)}
          ${montarBotaoEmailHtml("Ver resposta", link)}
          ${montarLinkEmailHtml(link)}
        `,
        corpoTexto: `Olá, ${chamado.solicitanteNome}!\n\n${autorNome} respondeu ao seu chamado ${referencia}.${montarBlocoIteracaoTexto(mensagem, anexos)}\n\n${link}`,
      };
    }

    case "resolvido_pendente":
      return {
        assunto: `Chamado #${chamado.numero} marcado como resolvido — confirme — Portal Triel-HT`,
        corpoHtml: `
          <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${chamado.solicitanteNome}</strong>!</p>
          <p style="margin: 0 0 18px;">
            <strong>${autorNome}</strong> marcou seu chamado <strong>${referencia}</strong> como resolvido.
          </p>
          <p style="margin: 0 0 18px;">
            Se o problema realmente foi resolvido, confirme no link abaixo. Caso contrário, você pode reabrir o chamado.
          </p>
          ${montarBotaoEmailHtml("Confirmar ou reabrir", link)}
          ${montarLinkEmailHtml(link)}
        `,
        corpoTexto: `Olá, ${chamado.solicitanteNome}!\n\n${autorNome} marcou seu chamado ${referencia} como resolvido.\n\nSe o problema realmente foi resolvido, confirme no link abaixo. Caso contrário, você pode reabrir o chamado.\n\n${link}`,
      };

    case "resolvido_automatico":
      return {
        assunto: `Chamado #${chamado.numero} encerrado automaticamente — Portal Triel-HT`,
        corpoHtml: `
          <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${chamado.solicitanteNome}</strong>!</p>
          <p style="margin: 0 0 18px;">
            Seu chamado <strong>${referencia}</strong> foi encerrado automaticamente por falta de retorno
            após ser marcado como resolvido.
          </p>
          <p style="margin: 0 0 18px; font-size: 13px; color: #6b7280;">
            Se o problema não foi realmente resolvido, você ainda pode reabri-lo a partir do link abaixo.
          </p>
          ${montarBotaoEmailHtml(botaoTexto, link)}
          ${montarLinkEmailHtml(link)}
        `,
        corpoTexto: `Olá, ${chamado.solicitanteNome}!\n\nSeu chamado ${referencia} foi encerrado automaticamente por falta de retorno após ser marcado como resolvido.\n\nSe o problema não foi realmente resolvido, você ainda pode reabri-lo a partir do link abaixo.\n\n${link}`,
      };

    case "reaberto":
      return {
        assunto: `Chamado #${chamado.numero} reaberto — Portal Triel-HT`,
        corpoHtml: `
          <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${chamado.solicitanteNome}</strong>!</p>
          <p style="margin: 0 0 18px;">
            <strong>${autorNome}</strong> reabriu seu chamado <strong>${referencia}</strong>. O atendimento continua.
          </p>
          ${montarBotaoEmailHtml(botaoTexto, link)}
          ${montarLinkEmailHtml(link)}
        `,
        corpoTexto: `Olá, ${chamado.solicitanteNome}!\n\n${autorNome} reabriu seu chamado ${referencia}. O atendimento continua.\n\n${link}`,
      };

    case "pausado":
      return {
        assunto: `Chamado #${chamado.numero} pausado — Portal Triel-HT`,
        corpoHtml: `
          <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${chamado.solicitanteNome}</strong>!</p>
          <p style="margin: 0 0 18px;">
            <strong>${autorNome}</strong> pausou o atendimento do seu chamado <strong>${referencia}</strong>.
            Observação:
          </p>
          ${montarBlocoIteracaoHtml(mensagem, undefined, origem, "")}
          <p style="margin: 0 0 18px; font-size: 13px; color: #6b7280;">
            Você será avisado por e-mail quando o atendimento for retomado.
          </p>
          ${montarBotaoEmailHtml(botaoTexto, link)}
          ${montarLinkEmailHtml(link)}
        `,
        corpoTexto: `Olá, ${chamado.solicitanteNome}!\n\n${autorNome} pausou o atendimento do seu chamado ${referencia}. Observação:${montarBlocoIteracaoTexto(mensagem, undefined)}\n\nVocê será avisado por e-mail quando o atendimento for retomado.\n\n${link}`,
      };

    case "retomado":
      return {
        assunto: `Chamado #${chamado.numero} retomado — Portal Triel-HT`,
        corpoHtml: `
          <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${chamado.solicitanteNome}</strong>!</p>
          <p style="margin: 0 0 18px;">
            <strong>${autorNome}</strong> retomou o atendimento do seu chamado <strong>${referencia}</strong>.${mensagem?.texto ? " Observação:" : ""}
          </p>
          ${montarBlocoIteracaoHtml(mensagem, undefined, origem, "")}
          ${montarBotaoEmailHtml(botaoTexto, link)}
          ${montarLinkEmailHtml(link)}
        `,
        corpoTexto: `Olá, ${chamado.solicitanteNome}!\n\n${autorNome} retomou o atendimento do seu chamado ${referencia}.${mensagem?.texto ? ` Observação:${montarBlocoIteracaoTexto(mensagem, undefined)}` : ""}

${link}`,
      };

    case "fechado":
      return {
        assunto: `Chamado #${chamado.numero} encerrado — Portal Triel-HT`,
        corpoHtml: `
          <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${chamado.solicitanteNome}</strong>!</p>
          <p style="margin: 0 0 18px;">
            Seu chamado <strong>${referencia}</strong> foi encerrado por <strong>${autorNome}</strong>.
          </p>
          <p style="margin: 0 0 18px; font-size: 13px; color: #6b7280;">
            Se precisar, você pode reabri-lo a partir do link abaixo.
          </p>
          ${montarBotaoEmailHtml(botaoTexto, link)}
          ${montarLinkEmailHtml(link)}
        `,
        corpoTexto: `Olá, ${chamado.solicitanteNome}!\n\nSeu chamado ${referencia} foi encerrado por ${autorNome}.\n\nSe precisar, você pode reabri-lo a partir do link abaixo.\n\n${link}`,
      };
  }
}

/* Mesma mensagem de "nova_resposta", mas endereçada a quem acompanha em cópia (não é "seu chamado", é o chamado que essa pessoa acompanha). Sempre um usuário real do portal (nunca anônimo), então o link do anexo nunca precisa de "?nome=". */
function montarConteudoParaCopia(
  destinatarioNome: string,
  chamado: Pick<ChamadoParaNotificar, "numero" | "titulo">,
  autorNome: string | null | undefined,
  link: string,
  origem: string,
  mensagem?: MensagemNotificacao,
  anexos?: AnexoNotificacao[]
): ConteudoEmail {
  const referencia = `#${chamado.numero} — ${chamado.titulo}`;

  return {
    assunto: `Nova resposta no chamado ${referencia} — Portal Triel-HT`,
    corpoHtml: `
      <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${destinatarioNome}</strong>!</p>
      <p style="margin: 0 0 18px;">
        <strong>${autorNome}</strong> respondeu ao chamado <strong>${referencia}</strong>, que você acompanha em cópia.
      </p>
      ${montarBlocoIteracaoHtml(mensagem, anexos, origem, "")}
      ${montarBotaoEmailHtml("Ver resposta", link)}
      ${montarLinkEmailHtml(link)}
    `,
    corpoTexto: `Olá, ${destinatarioNome}!\n\n${autorNome} respondeu ao chamado ${referencia}, que você acompanha em cópia.${montarBlocoIteracaoTexto(mensagem, anexos)}\n\n${link}`,
  };
}

async function registrarNotificacaoEmail(params: {
  chamadoNumero: number;
  chamadoTitulo: string;
  evento: EventoNotificacaoChamado;
  destinatarioEmail: string;
  destinatarioNome: string | null;
  assunto: string;
  sucesso: boolean;
  erroMensagem: string | null;
}): Promise<void> {
  try {
    const pool = await getSqlServerPool();
    const request = pool.request();

    request.input("chamadoNumero", sql.Int, params.chamadoNumero);
    request.input("chamadoTitulo", sql.NVarChar(200), params.chamadoTitulo);
    request.input("evento", sql.VarChar(30), params.evento);
    request.input("destinatarioEmail", sql.NVarChar(320), params.destinatarioEmail);
    request.input("destinatarioNome", sql.NVarChar(200), params.destinatarioNome);
    request.input("assunto", sql.NVarChar(300), params.assunto);
    request.input("sucesso", sql.Bit, params.sucesso);
    request.input("erroMensagem", sql.NVarChar(500), params.erroMensagem);

    await request.query(`
      INSERT INTO dbo.portal_chamados_notificacoes_email
        ([chamado_numero], [chamado_titulo], [evento], [destinatario_email], [destinatario_nome], [assunto], [sucesso], [erro_mensagem])
      VALUES
        (@chamadoNumero, @chamadoTitulo, @evento, @destinatarioEmail, @destinatarioNome, @assunto, @sucesso, @erroMensagem);
    `);
  } catch (error) {
    console.error("Erro ao registrar log de notificação por e-mail de chamado:", error);
  }
}

/*
 * Núcleo genérico de envio -- nunca lança (mutação no chamado já foi
 * commitada antes desta função ser chamada, uma falha de e-mail não
 * pode derrubar a resposta da rota) e sempre registra a tentativa,
 * sucesso ou falha, em portal_chamados_notificacoes_email.
 *
 * "corpoHtml" aqui é só o MIOLO do e-mail (o que cada evento monta) --
 * o envelope completo (cartão + rodapé, ver montarEmailHtml) é
 * montado uma vez só, aqui, pra garantir que TODO e-mail de chamado
 * (presente e futuro) sempre leve o link de login no rodapé, sem
 * depender de cada evento novo lembrar de incluir isso.
 */
async function enviarNotificacaoUnica(params: {
  chamadoNumero: number;
  chamadoTitulo: string;
  evento: EventoNotificacaoChamado;
  destinatarioEmail: string;
  destinatarioNome: string | null;
  assunto: string;
  corpoHtml: string;
  corpoTexto: string;
  origem: string;
}): Promise<void> {
  const corpoHtmlCompleto = montarEmailHtml(params.corpoHtml, { linkLogin: `${params.origem}/login` });
  const corpoTextoCompleto = `${params.corpoTexto}\n\n---\nPara acompanhar pelo portal, entre em ${params.origem}/login com seu usuário e senha de rede.`;

  try {
    await enviarEmail({
      destinatario: params.destinatarioEmail,
      assunto: params.assunto,
      corpoHtml: corpoHtmlCompleto,
      corpoTexto: corpoTextoCompleto,
    });
    await registrarNotificacaoEmail({
      chamadoNumero: params.chamadoNumero,
      chamadoTitulo: params.chamadoTitulo,
      evento: params.evento,
      destinatarioEmail: params.destinatarioEmail,
      destinatarioNome: params.destinatarioNome,
      assunto: params.assunto,
      sucesso: true,
      erroMensagem: null,
    });
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : "Erro desconhecido.";
    await registrarNotificacaoEmail({
      chamadoNumero: params.chamadoNumero,
      chamadoTitulo: params.chamadoTitulo,
      evento: params.evento,
      destinatarioEmail: params.destinatarioEmail,
      destinatarioNome: params.destinatarioNome,
      assunto: params.assunto,
      sucesso: false,
      erroMensagem: mensagem.slice(0, 500),
    });
  }
}

/*
 * Endereço de contato que não parece um e-mail (solicitante_contato é
 * texto livre, pode ser telefone) é pulado silenciosamente, sem gerar
 * linha de log — a tabela representa tentativas reais de envio, não
 * todo evento do ciclo de vida.
 */
export async function notificarSolicitanteChamado(params: NotificarSolicitanteParams): Promise<void> {
  const { chamado, evento, origem, autorNome, mensagem, anexos } = params;
  const destinatario = chamado.solicitanteContato?.trim() ?? "";
  const link = construirLink(chamado, origem);

  if (EMAIL_REGEX.test(destinatario)) {
    const conteudo = montarConteudo(
      evento as EventoParaSolicitante,
      chamado,
      autorNome,
      link,
      origem,
      mensagem,
      anexos
    );

    await enviarNotificacaoUnica({
      chamadoNumero: chamado.numero,
      chamadoTitulo: chamado.titulo,
      evento,
      destinatarioEmail: destinatario,
      destinatarioNome: chamado.solicitanteNome,
      origem,
      ...conteudo,
    });
  }
}

export interface NotificarCopiaParams {
  chamado: Pick<ChamadoParaNotificar, "id" | "numero" | "titulo">;
  origem: string;
  autorNome?: string | null;
  /* Quem acabou de escrever não recebe aviso da própria mensagem, mesmo estando em cópia. */
  autorUsuarioId?: string | null;
  mensagem?: MensagemNotificacao;
  anexos?: AnexoNotificacao[];
}

/*
 * Fan-out para quem está em cópia (ver adicionarUsuarioCopia) --
 * chamado SEMPRE que alguém escreve uma mensagem não-interna (ver
 * src/app/api/chamados/[numero]/mensagens/route.ts), incondicional em
 * relação a quem escreveu (atendente, solicitante, ou os dois ao
 * mesmo tempo quando a pessoa é dona do próprio chamado e também seu
 * atendente -- caso em que nem notificarSolicitanteChamado nem
 * notificarAtendenteChamado disparam sozinhos, e a cópia não podia
 * ficar de fora só por isso). CC só recebe nas iterações, não no
 * restante do ciclo de vida do chamado (aberto/aceito/resolvido/etc).
 */
export async function notificarCopiaChamado(params: NotificarCopiaParams): Promise<void> {
  const { chamado, origem, autorNome, autorUsuarioId, mensagem, anexos } = params;
  const copia = await listarCopiaDoChamado(chamado.id);
  const link = `${origem}/chamados/${chamado.numero}`;

  for (const pessoa of copia) {
    if (autorUsuarioId && pessoa.usuarioId === autorUsuarioId) continue;
    if (!pessoa.email || !EMAIL_REGEX.test(pessoa.email)) continue;

    const conteudo = montarConteudoParaCopia(pessoa.nome, chamado, autorNome, link, origem, mensagem, anexos);

    await enviarNotificacaoUnica({
      chamadoNumero: chamado.numero,
      chamadoTitulo: chamado.titulo,
      evento: "nova_resposta",
      destinatarioEmail: pessoa.email,
      destinatarioNome: pessoa.nome,
      origem,
      ...conteudo,
    });
  }
}

export interface NotificarPessoaAdicionadaEmCopiaParams {
  chamado: Pick<ChamadoParaNotificar, "numero" | "titulo">;
  destinatarioEmail: string;
  destinatarioNome: string;
  autorNome: string;
  origem: string;
}

/*
 * Disparado no exato momento em que alguém é colocado em cópia --
 * na abertura (chamado ainda sem nenhuma iteração) ou depois, direto
 * pela tela do chamado. Sem isso a pessoa só saberia que está em
 * cópia quando a próxima resposta chegasse; a partir daqui ela já
 * recebe esta e todas as próximas (ver notificarCopiaChamado).
 */
export async function notificarPessoaAdicionadaEmCopia(
  params: NotificarPessoaAdicionadaEmCopiaParams
): Promise<void> {
  const { chamado, destinatarioEmail, destinatarioNome, autorNome, origem } = params;

  if (!EMAIL_REGEX.test(destinatarioEmail)) return;

  const link = `${origem}/chamados/${chamado.numero}`;
  const referencia = `#${chamado.numero} — ${chamado.titulo}`;
  const assunto = `Você foi incluído em cópia no chamado ${referencia} — Portal Triel-HT`;

  const corpoHtml = `
    <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${destinatarioNome}</strong>!</p>
    <p style="margin: 0 0 18px;">
      <strong>${autorNome}</strong> incluiu você em cópia no chamado <strong>${referencia}</strong>.
      A partir de agora, você vai receber as respostas deste chamado por e-mail.
    </p>
    ${montarBotaoEmailHtml("Ver chamado", link)}
    ${montarLinkEmailHtml(link)}
  `;
  const corpoTexto = `Olá, ${destinatarioNome}!\n\n${autorNome} incluiu você em cópia no chamado ${referencia}. A partir de agora, você vai receber as respostas deste chamado por e-mail.\n\n${link}`;

  await enviarNotificacaoUnica({
    chamadoNumero: chamado.numero,
    chamadoTitulo: chamado.titulo,
    evento: "adicionado_copia",
    destinatarioEmail,
    destinatarioNome,
    assunto,
    corpoHtml,
    corpoTexto,
    origem,
  });
}

export interface NotificarTrocaSolicitanteParams {
  chamado: Pick<ChamadoParaNotificar, "numero" | "titulo">;
  anterior: {
    usuarioId: string | null;
    nome: string;
    /* solicitante_contato de antes da troca (pode ser telefone ou vazio). */
    contato: string | null;
  };
  novo: { id: string; nome: string; email: string | null };
  /* Quem fez a troca -- não recebe aviso de algo que ele mesmo fez. */
  autorUsuarioId: string | null;
  autorNome: string;
  origem: string;
}

/*
 * Troca do solicitante (chamado aberto em nome da pessoa errada) ou vínculo
 * de um chamado aberto sem login a um usuário. Na abertura a pessoa recebeu
 * e-mail; numa correção, as duas pontas precisam saber:
 *   - quem passou a ter o chamado recebe "registrado no seu nome" (com o
 *     link -- a partir daqui ela recebe todas as atualizações);
 *   - quem deixou de ter (só na troca entre usuários) recebe "não está mais
 *     no seu nome", sem link: ela já não tem acesso ao chamado.
 * No vínculo de chamado sem login, o contato anônimo NÃO é avisado: em
 * geral é a mesma pessoa, que abriu sem entrar com o login -- um "não está
 * mais no seu nome" seria só confusão.
 */
export async function notificarTrocaSolicitante(params: NotificarTrocaSolicitanteParams): Promise<void> {
  const { chamado, anterior, novo, autorUsuarioId, autorNome, origem } = params;
  const referencia = `#${chamado.numero} — ${chamado.titulo}`;
  const nomeAutor = escaparHtml(autorNome);
  const semLogin = !anterior.usuarioId;

  const emailNovo = novo.email?.trim() ?? "";
  if (novo.id !== autorUsuarioId && EMAIL_REGEX.test(emailNovo)) {
    const link = `${origem}/chamados/${chamado.numero}`;
    const contexto = semLogin
      ? `Ele tinha sido aberto sem login, como "${anterior.nome}", e agora está vinculado ao seu usuário.`
      : `Ele estava no nome de ${anterior.nome} por engano.`;

    await enviarNotificacaoUnica({
      chamadoNumero: chamado.numero,
      chamadoTitulo: chamado.titulo,
      evento: "solicitante_atribuido",
      destinatarioEmail: emailNovo,
      destinatarioNome: novo.nome,
      assunto: `Chamado #${chamado.numero} registrado no seu nome — Portal Triel-HT`,
      corpoHtml: `
        <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${escaparHtml(novo.nome)}</strong>!</p>
        <p style="margin: 0 0 18px;">
          <strong>${nomeAutor}</strong> registrou o chamado <strong>${escaparHtml(referencia)}</strong> no seu nome.
          ${escaparHtml(contexto)}
        </p>
        ${montarBotaoEmailHtml("Ver chamado", link)}
        ${montarLinkEmailHtml(link)}
        <p style="margin: 0; font-size: 13px; color: #6b7280;">
          Ele aparece em "Meus chamados" e você será notificado por e-mail a cada atualização.
        </p>
      `,
      corpoTexto: `Olá, ${novo.nome}!\n\n${autorNome} registrou o chamado ${referencia} no seu nome. ${contexto}\n\n${link}\n\nEle aparece em "Meus chamados" e você será notificado por e-mail a cada atualização.`,
      origem,
    });
  }

  const emailAnterior = anterior.contato?.trim() ?? "";
  const mesmaPessoa = emailAnterior.toLowerCase() === emailNovo.toLowerCase();
  if (!semLogin && anterior.usuarioId !== autorUsuarioId && !mesmaPessoa && EMAIL_REGEX.test(emailAnterior)) {
    await enviarNotificacaoUnica({
      chamadoNumero: chamado.numero,
      chamadoTitulo: chamado.titulo,
      evento: "solicitante_removido",
      destinatarioEmail: emailAnterior,
      destinatarioNome: anterior.nome,
      assunto: `Chamado #${chamado.numero} não está mais no seu nome — Portal Triel-HT`,
      corpoHtml: `
        <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${escaparHtml(anterior.nome)}</strong>!</p>
        <p style="margin: 0 0 18px;">
          O chamado <strong>${escaparHtml(referencia)}</strong> tinha sido aberto no seu nome por engano.
          <strong>${nomeAutor}</strong> corrigiu e ele agora está no nome de <strong>${escaparHtml(novo.nome)}</strong>.
        </p>
        <p style="margin: 0; font-size: 13px; color: #6b7280;">
          Você não vai mais receber as atualizações deste chamado. Se o chamado era mesmo seu, fale com
          ${nomeAutor}.
        </p>
      `,
      corpoTexto: `Olá, ${anterior.nome}!\n\nO chamado ${referencia} tinha sido aberto no seu nome por engano. ${autorNome} corrigiu e ele agora está no nome de ${novo.nome}.\n\nVocê não vai mais receber as atualizações deste chamado. Se o chamado era mesmo seu, fale com ${autorNome}.`,
      origem,
    });
  }
}

export interface NotificarAtendenteParams {
  chamado: { id: string; numero: number; titulo: string; atendenteUsuarioId: string | null };
  origem: string;
  autorNome: string;
  mensagem?: MensagemNotificacao;
  anexos?: AnexoNotificacao[];
}

/*
 * Espelho de notificarSolicitanteChamado, na direção contrária --
 * disparado quando quem escreve NÃO é atendente (solicitante ou
 * usuário em cópia), avisando o atendente responsável e os atendentes
 * adicionais (ver adicionarAtendenteAdicional). Sem atendente atribuído
 * ainda, não há para quem notificar (a fila de atendimento já mostra o
 * chamado normalmente). Quem está em cópia já recebe a mesma mensagem por
 * notificarCopiaChamado -- não recebe de novo aqui; e-mail repetido vai uma vez.
 */
export async function notificarAtendenteChamado(params: NotificarAtendenteParams): Promise<void> {
  const { chamado, origem, autorNome, mensagem, anexos } = params;

  const [responsavel, adicionais, copia] = await Promise.all([
    chamado.atendenteUsuarioId ? buscarUsuarioPorId(chamado.atendenteUsuarioId) : Promise.resolve(null),
    listarAtendentesAdicionais(chamado.id),
    listarCopiaDoChamado(chamado.id),
  ]);

  const destinatarios = [
    ...(responsavel ? [{ nome: responsavel.nomeExibicao, email: responsavel.email }] : []),
    ...adicionais.map((pessoa) => ({ nome: pessoa.nome, email: pessoa.email })),
  ];
  const jaAvisados = new Set(
    copia.map((pessoa) => pessoa.email?.trim().toLowerCase()).filter((email): email is string => Boolean(email))
  );

  const link = `${origem}/chamados/${chamado.numero}`;
  const referencia = `#${chamado.numero} — ${chamado.titulo}`;
  const assunto = `Nova mensagem no chamado ${referencia} — Portal Triel-HT`;

  for (const destinatario of destinatarios) {
    const email = destinatario.email?.trim() ?? "";
    if (!EMAIL_REGEX.test(email) || jaAvisados.has(email.toLowerCase())) continue;
    jaAvisados.add(email.toLowerCase());

    const corpoHtml = `
      <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${escaparHtml(destinatario.nome)}</strong>!</p>
      <p style="margin: 0 0 18px;">
        <strong>${autorNome}</strong> respondeu ao chamado <strong>${referencia}</strong>, que você atende.
      </p>
      ${montarBlocoIteracaoHtml(mensagem, anexos, origem, "")}
      ${montarBotaoEmailHtml("Ver chamado", link)}
      ${montarLinkEmailHtml(link)}
    `;
    const corpoTexto = `Olá, ${destinatario.nome}!\n\n${autorNome} respondeu ao chamado ${referencia}, que você atende.${montarBlocoIteracaoTexto(mensagem, anexos)}\n\n${link}`;

    await enviarNotificacaoUnica({
      chamadoNumero: chamado.numero,
      chamadoTitulo: chamado.titulo,
      evento: "nova_mensagem_solicitante",
      destinatarioEmail: email,
      destinatarioNome: destinatario.nome,
      assunto,
      corpoHtml,
      corpoTexto,
      origem,
    });
  }
}

export interface NotificarAtendenteAdicionadoParams {
  chamado: { numero: number; titulo: string; solicitanteNome: string };
  destinatarioEmail: string;
  destinatarioNome: string;
  autorNome: string;
  origem: string;
}

/* No momento em que o responsável inclui alguém como atendente adicional. */
export async function notificarAtendenteAdicionado(params: NotificarAtendenteAdicionadoParams): Promise<void> {
  const { chamado, destinatarioEmail, destinatarioNome, autorNome, origem } = params;
  if (!EMAIL_REGEX.test(destinatarioEmail.trim())) return;

  const link = `${origem}/chamados/${chamado.numero}`;
  const referencia = `#${chamado.numero} — ${chamado.titulo}`;

  await enviarNotificacaoUnica({
    chamadoNumero: chamado.numero,
    chamadoTitulo: chamado.titulo,
    evento: "atendente_adicionado",
    destinatarioEmail: destinatarioEmail.trim(),
    destinatarioNome,
    assunto: `Você foi incluído no atendimento do chamado #${chamado.numero} — Portal Triel-HT`,
    corpoHtml: `
      <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${escaparHtml(destinatarioNome)}</strong>!</p>
      <p style="margin: 0 0 18px;">
        <strong>${escaparHtml(autorNome)}</strong> incluiu você como atendente do chamado
        <strong>${escaparHtml(referencia)}</strong>, aberto por ${escaparHtml(chamado.solicitanteNome)}.
      </p>
      ${montarBotaoEmailHtml("Ver chamado", link)}
      ${montarLinkEmailHtml(link)}
      <p style="margin: 0; font-size: 13px; color: #6b7280;">
        Você vai receber por e-mail as mensagens do solicitante neste chamado.
      </p>
    `,
    corpoTexto: `Olá, ${destinatarioNome}!\n\n${autorNome} incluiu você como atendente do chamado ${referencia}, aberto por ${chamado.solicitanteNome}.\n\n${link}\n\nVocê vai receber por e-mail as mensagens do solicitante neste chamado.`,
    origem,
  });
}

export interface NotificarAtendentesParams {
  chamado: {
    numero: number;
    titulo: string;
    prioridade: string;
    solicitanteNome: string | null;
    solicitanteDepartamento?: string | null;
  };
  setorId: string;
  origem: string;
  /* Quem abriu não precisa ser avisado do próprio chamado. */
  excluirUsuarioId?: string | null;
}

/* Os quatro valores aceitos em requiredPrioridade (ver validacao.ts). */
const PRIORIDADE_TEXTO: Record<string, string> = {
  baixa: "Baixa",
  media: "Média",
  alta: "Alta",
  urgente: "Urgente",
};

/*
 * Avisa os atendentes do setor que um chamado NOVO chegou.
 *
 * Era o buraco do módulo: até aqui, abrir um chamado só mandava e-mail
 * para quem abriu -- do lado de quem atende, ninguém ficava sabendo até
 * alguém olhar a fila por conta própria. Vale só na abertura; o resto
 * do ciclo (resposta, resolução) já tem notificação própria e é
 * endereçado a quem aceitou o chamado.
 */
export async function notificarAtendentesDoSetor(
  params: NotificarAtendentesParams
): Promise<void> {
  const { chamado, setorId, origem, excluirUsuarioId } = params;

  const atendentes = (await listarAtendentesParaNotificacao(setorId)).filter(
    (atendente) => atendente.usuarioId !== excluirUsuarioId
  );

  if (atendentes.length === 0) return;

  const pool = await getSqlServerPool();
  const setor = await pool
    .request()
    .input("setorId", sql.UniqueIdentifier, setorId)
    .query<{ nome: string }>(`SELECT [nome] FROM dbo.portal_setores WHERE [id] = @setorId;`);

  const setorNome = setor.recordset[0]?.nome ?? "sem setor";

  const link = `${origem}/chamados/${chamado.numero}`;
  const referencia = `#${chamado.numero} — ${chamado.titulo}`;
  const assunto = `Novo chamado ${referencia} — ${setorNome} — Portal Triel-HT`;
  const prioridade = PRIORIDADE_TEXTO[chamado.prioridade] ?? chamado.prioridade;

  const solicitante = [chamado.solicitanteNome, chamado.solicitanteDepartamento]
    .filter(Boolean)
    .join(" — ");

  for (const atendente of atendentes) {
    if (!EMAIL_REGEX.test(atendente.email)) continue;

    const corpoHtml = `
      <p style="margin: 0 0 18px; font-size: 16px;">Olá, <strong>${atendente.nome}</strong>!</p>
      <p style="margin: 0 0 18px;">
        Um chamado novo entrou na fila de <strong>${setorNome}</strong>:
        <strong>${referencia}</strong>.
      </p>
      <p style="margin: 0 0 18px;">
        Solicitante: <strong>${solicitante || "não informado"}</strong><br />
        Prioridade: <strong>${prioridade}</strong>
      </p>
      ${montarBotaoEmailHtml("Ver chamado", link)}
      ${montarLinkEmailHtml(link)}
    `;

    const corpoTexto =
      `Olá, ${atendente.nome}!

` +
      `Um chamado novo entrou na fila de ${setorNome}: ${referencia}.
` +
      `Solicitante: ${solicitante || "não informado"}
` +
      `Prioridade: ${prioridade}

${link}`;

    await enviarNotificacaoUnica({
      chamadoNumero: chamado.numero,
      chamadoTitulo: chamado.titulo,
      evento: "aberto_atendente",
      destinatarioEmail: atendente.email,
      destinatarioNome: atendente.nome,
      assunto,
      corpoHtml,
      corpoTexto,
      origem,
    });
  }
}

interface NotificacaoEmailRow {
  id: string;
  chamado_numero: number;
  chamado_titulo: string;
  evento: EventoNotificacaoChamado;
  destinatario_email: string;
  destinatario_nome: string | null;
  assunto: string;
  sucesso: boolean;
  erro_mensagem: string | null;
  enviado_em: Date;
}

function mapearNotificacao(row: NotificacaoEmailRow): NotificacaoEmailChamado {
  return {
    id: row.id,
    chamadoNumero: row.chamado_numero,
    chamadoTitulo: row.chamado_titulo,
    evento: row.evento,
    destinatarioEmail: row.destinatario_email,
    destinatarioNome: row.destinatario_nome,
    assunto: row.assunto,
    sucesso: row.sucesso,
    erroMensagem: row.erro_mensagem,
    enviadoEm: row.enviado_em.toISOString(),
  };
}

/*
 * Duas requisições separadas (uma pra página de itens, outra pra
 * COUNT(*)) porque um único `Request` do `mssql` não roda duas queries
 * concorrentes via Promise.all — mas os MESMOS filtros precisam ser
 * ligados nas DUAS, senão a query de COUNT(*) referencia parâmetros
 * (@chamadoNumero/@evento/@sucesso) que nunca foram declarados nela.
 */
function aplicarFiltros(request: SqlRequest, filtros: FiltrosNotificacoesEmailChamados): string {
  const condicoes: string[] = [];

  if (filtros.chamadoNumero !== undefined) {
    request.input("chamadoNumero", sql.Int, filtros.chamadoNumero);
    condicoes.push("[chamado_numero] = @chamadoNumero");
  }

  if (filtros.evento) {
    request.input("evento", sql.VarChar(30), filtros.evento);
    condicoes.push("[evento] = @evento");
  }

  if (filtros.sucesso !== undefined) {
    request.input("sucesso", sql.Bit, filtros.sucesso);
    condicoes.push("[sucesso] = @sucesso");
  }

  return condicoes.length > 0 ? `WHERE ${condicoes.join(" AND ")}` : "";
}

export async function listarNotificacoesEmailChamados(
  filtros: FiltrosNotificacoesEmailChamados
): Promise<{ itens: NotificacaoEmailChamado[]; total: number }> {
  const pool = await getSqlServerPool();

  const requestItens = pool.request();
  const whereClause = aplicarFiltros(requestItens, filtros);

  const offset = (filtros.pagina - 1) * filtros.porPagina;
  requestItens.input("offset", sql.Int, offset);
  requestItens.input("porPagina", sql.Int, filtros.porPagina);

  const requestTotal = pool.request();
  aplicarFiltros(requestTotal, filtros);

  const [itensResult, totalResult] = await Promise.all([
    requestItens.query<NotificacaoEmailRow>(`
      SELECT [id], [chamado_numero], [chamado_titulo], [evento], [destinatario_email],
             [destinatario_nome], [assunto], [sucesso], [erro_mensagem], [enviado_em]
      FROM dbo.portal_chamados_notificacoes_email
      ${whereClause}
      ORDER BY [enviado_em] DESC
      OFFSET @offset ROWS FETCH NEXT @porPagina ROWS ONLY;
    `),
    requestTotal.query<{ total: number }>(
      `SELECT COUNT(*) AS [total] FROM dbo.portal_chamados_notificacoes_email ${whereClause};`
    ),
  ]);

  return {
    itens: itensResult.recordset.map(mapearNotificacao),
    total: totalResult.recordset[0]?.total ?? 0,
  };
}
