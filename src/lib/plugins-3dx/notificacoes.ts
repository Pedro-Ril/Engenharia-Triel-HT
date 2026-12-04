import "server-only";

import { getSqlServerPool, sql } from "@/lib/database/sql-server";
import { enviarEmail } from "@/lib/smtp/enviar-email";
import { montarEmailHtml } from "@/lib/smtp/template-email";

/*
 * Avisos dos Plugins 3DX e limpeza dos registros antigos -- agendador em processo, no padrão dos outros do portal.
 *
 * A cada 2 minutos olha as execuções que terminaram e ainda não foram "tratadas" (notificado_em nulo):
 *  - revisao_trocada: plugin replace-revision em ATIVO que trocou instância, obsoletou revisão ou adiou um conjunto
 *    reservado -> e-mail-resumo para a lista do evento (a nova tentativa depois da reserva manda outro);
 *  - duplicidade: vigia do replace-revision achou componente duplicado num conjunto atualizado -> e-mail próprio,
 *    para a lista do evento "falha" (uma vez por duplicidade: o plugin não repete as já avisadas);
 *  - falha: qualquer plugin que terminou em falha/parcial -> e-mail para a lista do evento "falha";
 *  - salvamento_conector: execuções do ief-checkin com gatilho "salvamento" (timer órfão derrubou a sessão de um
 *    usuário, ou salvamento com erro no servidor). Não são falha do plugin: vão num único e-mail-resumo por
 *    ambiente a cada rodada, para a lista do evento "salvamento_conector" (nunca para "falha").
 * Toda execução terminada recebe notificado_em (com ou sem e-mail): é o que impede aviso repetido.
 * Uma vez por dia apaga o que passou do prazo (eventos e execuções ignoradas: 90 dias; o resto: 1 ano).
 */

const INTERVALO_MS = 2 * 60 * 1000;
const LOTE = 50;

declare global {
  var plugins3dxAgendadorIniciado: boolean | undefined;
  var plugins3dxUltimaLimpezaMs: number | undefined;
}

interface ExecucaoParaAviso {
  id: string;
  plugin_chave: string;
  ambiente: string;
  plugin_nome: string;
  modo: string;
  status: string;
  gatilho: string;
  objeto_nome: string | null;
  objeto_revisao: string | null;
  objeto_titulo: string | null;
  ator_login: string | null;
  ator_nome: string | null;
  resumo: string | null;
  erro: string | null;
  finalizado_em: string | null;
}

interface ItemAviso {
  acao: string;
  sucesso: boolean;
  alvo_nome: string | null;
  alvo_revisao: string | null;
  alvo_titulo: string | null;
  alvo_owner: string | null;
  valor_antes: string | null;
  valor_depois: string | null;
  mensagem: string | null;
}

function escaparHtml(texto: string | null | undefined): string {
  return (texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const CELULA = "padding: 6px 10px; border-bottom: 1px solid #e5e7eb; vertical-align: top;";
const CABECALHO = "text-align: left; padding: 6px 10px; border-bottom: 2px solid #d1d5db;";

function tabela(cabecalhos: string[], linhas: string[][]): string {
  if (linhas.length === 0) return "";
  return `
    <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin: 0 0 14px;">
      <thead><tr>${cabecalhos.map((c) => `<th style="${CABECALHO}">${escaparHtml(c)}</th>`).join("")}</tr></thead>
      <tbody>${linhas
        .map((l) => `<tr>${l.map((c) => `<td style="${CELULA}">${c}</td>`).join("")}</tr>`)
        .join("")}</tbody>
    </table>`;
}

function peca(execucao: ExecucaoParaAviso): string {
  return [execucao.objeto_nome, execucao.objeto_revisao ? `rev ${execucao.objeto_revisao}` : null]
    .filter(Boolean)
    .join(" ");
}

async function destinatarios(plugin: string, evento: string, ambiente: string): Promise<string[]> {
  const pool = await getSqlServerPool();
  const resultado = await pool
    .request()
    .input("plugin", sql.VarChar(40), plugin)
    .input("evento", sql.VarChar(40), evento)
    .input("ambiente", sql.VarChar(10), ambiente)
    .query<{ email: string | null }>(`
      SELECT COALESCE(u.[email], d.[email]) AS [email]
      FROM dbo.portal_3dx_plugins_destinatarios d
      LEFT JOIN dbo.portal_usuarios u ON u.[id] = d.[usuario_id]
      WHERE d.[plugin_chave] = @plugin AND d.[evento] = @evento AND d.[ativo] = 1
        AND (d.[ambiente] IS NULL OR d.[ambiente] = @ambiente)
        AND (d.[usuario_id] IS NULL OR u.[ativo] = 1);
    `);
  const emails = resultado.recordset
    .map((r) => r.email?.trim().toLowerCase())
    .filter((e): e is string => Boolean(e));
  return [...new Set(emails)];
}

async function registrarEnvio(
  execucaoId: string,
  evento: string,
  emails: string[],
  assunto: string,
  erro: string | null
): Promise<void> {
  const pool = await getSqlServerPool();
  for (const email of emails) {
    await pool
      .request()
      .input("execucao", sql.UniqueIdentifier, execucaoId)
      .input("evento", sql.VarChar(40), evento)
      .input("email", sql.NVarChar(320), email)
      .input("assunto", sql.NVarChar(300), assunto.slice(0, 300))
      .input("sucesso", sql.Bit, erro === null)
      .input("erro", sql.NVarChar(500), erro ? erro.slice(0, 500) : null)
      .query(`
        IF NOT EXISTS (SELECT 1 FROM dbo.portal_3dx_plugins_notificacoes
                       WHERE [execucao_id] = @execucao AND [evento] = @evento AND [destinatario_email] = @email)
          INSERT INTO dbo.portal_3dx_plugins_notificacoes ([execucao_id], [evento], [destinatario_email], [assunto], [sucesso], [erro])
          VALUES (@execucao, @evento, @email, @assunto, @sucesso, @erro);
      `);
  }
}

async function enviar(
  execucao: ExecucaoParaAviso,
  evento: string,
  assuntoBase: string,
  conteudoHtml: string
): Promise<void> {
  const emails = await destinatarios(execucao.plugin_chave, evento, execucao.ambiente);
  if (emails.length === 0) return;
  /* Aviso do dev-plm não pode ser confundido com produção. */
  const assunto = execucao.ambiente === "TESTE" ? `[TESTE] ${assuntoBase}` : assuntoBase;
  let erro: string | null = null;
  try {
    await enviarEmail({ destinatario: emails, assunto, corpoHtml: montarEmailHtml(conteudoHtml) });
  } catch (e) {
    erro = e instanceof Error ? e.message : "Erro desconhecido";
    console.error(`Erro ao enviar aviso de Plugins 3DX (${evento}):`, e);
  }
  await registrarEnvio(execucao.id, evento, emails, assunto, erro);
}

async function avisoRevisaoTrocada(execucao: ExecucaoParaAviso, itens: ItemAviso[]): Promise<void> {
  const trocas = itens.filter((i) => i.acao === "instancia_substituida");
  const obsoletas = itens.filter((i) => i.acao === "revisao_obsoleta");
  const naoLiberados = itens.filter((i) => i.acao === "pai_nao_liberado");
  /* conjuntos reservados na hora: a troca fica para depois da reserva (nova tentativa automática) */
  const reservados = itens.filter((i) => i.acao === "pai_reservado");
  if (trocas.length === 0 && obsoletas.length === 0 && reservados.length === 0) return;

  const novaTentativa = execucao.gatilho === "reagendado";
  const assunto = novaTentativa
    ? `3DEXPERIENCE: ${peca(execucao)} — ${trocas.length} conjunto(s) atualizado(s) após a reserva`
    : `3DEXPERIENCE: ${peca(execucao)} liberada — ${trocas.length} conjunto(s) atualizado(s)`;
  const quem = execucao.ator_nome ?? execucao.ator_login ?? "—";
  const html = `
    <p style="margin: 0 0 12px;">${
      novaTentativa
        ? `Nova tentativa nos conjuntos que estavam <strong>reservados</strong> na liberação de
           <strong>${escaparHtml(peca(execucao))}</strong> por <strong>${escaparHtml(quem)}</strong>.`
        : `A liberação de <strong>${escaparHtml(peca(execucao))}</strong>
           ${execucao.objeto_titulo ? `(${escaparHtml(execucao.objeto_titulo)})` : ""}
           por <strong>${escaparHtml(quem)}</strong> atualizou automaticamente a revisão nos conjuntos liberados.`
    }</p>
    ${trocas.length ? `<p style="margin: 0 0 6px;"><strong>Conjuntos atualizados</strong></p>` : ""}
    ${tabela(
      ["Conjunto", "Título", "Responsável", "De", "Para", "Situação"],
      trocas.map((i) => [
        `${escaparHtml(i.alvo_nome)} ${escaparHtml(i.alvo_revisao)}`,
        escaparHtml(i.alvo_titulo),
        escaparHtml(i.alvo_owner),
        escaparHtml(i.valor_antes),
        escaparHtml(i.valor_depois),
        i.sucesso ? "OK" : `<span style="color: #b91c1c;">${escaparHtml(i.mensagem ?? "falha")}</span>`,
      ])
    )}
    ${obsoletas.length ? `<p style="margin: 0 0 6px;"><strong>Revisões que viraram obsoletas</strong></p>` : ""}
    ${tabela(
      ["Peça", "Revisão", "Situação"],
      obsoletas.map((i) => [
        escaparHtml(i.alvo_nome),
        escaparHtml(i.alvo_revisao),
        i.sucesso ? "OBSOLETA" : `<span style="color: #b91c1c;">${escaparHtml(i.mensagem ?? "falha")}</span>`,
      ])
    )}
    ${
      reservados.length
        ? `<p style="margin: 0 0 6px;"><strong>Conjuntos reservados — troca adiada</strong></p>
           <p style="margin: 0 0 6px; color: #6b7280; font-size: 12px;">Quem reservou pode estar com o conjunto aberto
             no SOLIDWORKS: trocar agora duplicaria o componente quando ele salvar. O plugin tenta de novo depois que a
             reserva sair.</p>`
        : ""
    }
    ${tabela(
      ["Conjunto", "Título", "Situação"],
      reservados.map((i) => [
        `${escaparHtml(i.alvo_nome)} ${escaparHtml(i.alvo_revisao)}`,
        escaparHtml(i.alvo_titulo),
        escaparHtml(i.mensagem),
      ])
    )}
    ${
      naoLiberados.length
        ? `<p style="margin: 0 0 12px;">${naoLiberados.length} uso(s) da revisão anterior em conjuntos <strong>não liberados</strong>
             ficaram como estavam (o plugin só altera conjuntos liberados).</p>`
        : ""
    }
    <p style="margin: 0; color: #6b7280; font-size: 12px;">Detalhes em Administração → Plugins 3DX → Execuções.</p>`;
  await enviar(execucao, "revisao_trocada", assunto, html);
}

async function avisoFalha(execucao: ExecucaoParaAviso, itens: ItemAviso[]): Promise<void> {
  const falhas = itens.filter((i) => !i.sucesso);
  const assunto = `3DEXPERIENCE: ${execucao.plugin_nome} — ${execucao.status === "falha" ? "falha" : "execução parcial"} em ${
    peca(execucao) || "trabalho"
  }`;
  const html = `
    <p style="margin: 0 0 12px;">O plugin <strong>${escaparHtml(execucao.plugin_nome)}</strong> terminou
      ${execucao.status === "falha" ? "com <strong>falha</strong>" : "<strong>parcialmente</strong>"}
      ${peca(execucao) ? `em <strong>${escaparHtml(peca(execucao))}</strong>` : ""}.</p>
    ${execucao.erro ? `<p style="margin: 0 0 12px;">Erro: ${escaparHtml(execucao.erro)}</p>` : ""}
    ${execucao.resumo ? `<p style="margin: 0 0 12px;">${escaparHtml(execucao.resumo)}</p>` : ""}
    ${tabela(
      ["Objeto", "Ação", "Mensagem"],
      falhas
        .slice(0, 50)
        .map((i) => [
          `${escaparHtml(i.alvo_nome)} ${escaparHtml(i.alvo_revisao)}`,
          escaparHtml(i.acao),
          escaparHtml(i.mensagem),
        ])
    )}
    <p style="margin: 0; color: #6b7280; font-size: 12px;">Detalhes em Administração → Plugins 3DX → Execuções.</p>`;
  await enviar(execucao, "falha", assunto, html);
}

/* Execução da vigia de duplicidade (automática ou pela ação manual): tem itens de duplicidade. */
function ehVigiaDuplicidade(execucao: ExecucaoParaAviso, itens: ItemAviso[]): boolean {
  return (
    execucao.plugin_chave === "replace-revision" &&
    itens.some((i) => i.acao === "duplicidade_encontrada" || i.acao === "duplicidade_ja_avisada")
  );
}

/*
 * Vigia do replace-revision: conjunto atualizado pelo plugin ficou com o componente trocado mais de uma vez na mesma
 * posição. Não é falha do plugin em si, mas é o mesmo público: vai para a lista do evento "falha".
 */
async function avisoDuplicidade(execucao: ExecucaoParaAviso, itens: ItemAviso[]): Promise<void> {
  const novas = itens.filter((i) => i.acao === "duplicidade_encontrada" && !i.sucesso);
  if (novas.length === 0) return;
  const assunto = `3DEXPERIENCE: ${novas.length} conjunto(s) com componente duplicado após a troca de revisão`;
  const html = `
    <p style="margin: 0 0 12px;">A vigia do plugin <strong>${escaparHtml(execucao.plugin_nome)}</strong> encontrou
      conjunto(s) com o componente trocado <strong>mais de uma vez na mesma posição</strong>. Acontece quando alguém
      estava com o conjunto aberto no SOLIDWORKS antes da troca automática e salvou depois: o conector cria outra
      instância do componente.</p>
    ${tabela(
      ["Conjunto", "Título", "Responsável", "Componente", "Instâncias"],
      novas.map((i) => [
        `${escaparHtml(i.alvo_nome)} ${escaparHtml(i.alvo_revisao)}`,
        escaparHtml(i.alvo_titulo),
        escaparHtml(i.alvo_owner),
        escaparHtml(i.valor_antes),
        escaparHtml(i.valor_depois),
      ])
    )}
    <p style="margin: 0 0 12px;">Para corrigir: abra o conjunto atualizado pelo 3DEXPERIENCE, apague as instâncias a
      mais desse componente, salve e confira a estrutura.</p>
    <p style="margin: 0; color: #6b7280; font-size: 12px;">Detalhes em Administração → Plugins 3DX → Execuções.</p>`;
  await enviar(execucao, "falha", assunto, html);
}

function ehSalvamentoConector(execucao: ExecucaoParaAviso): boolean {
  return execucao.plugin_chave === "ief-checkin" && execucao.gatilho === "salvamento";
}

/* Um e-mail por ambiente com todos os salvamentos derrubados/com erro da rodada (não um por ocorrência). */
async function avisoSalvamentosConector(execucoes: ExecucaoParaAviso[]): Promise<void> {
  const porAmbiente = new Map<string, ExecucaoParaAviso[]>();
  for (const e of execucoes) porAmbiente.set(e.ambiente, [...(porAmbiente.get(e.ambiente) ?? []), e]);

  for (const [ambiente, lista] of porAmbiente) {
    const emails = await destinatarios("ief-checkin", "salvamento_conector", ambiente);
    if (emails.length === 0) continue;
    const usuarios = [...new Set(lista.map((e) => e.ator_nome ?? e.ator_login ?? "—"))];
    const assuntoBase = `3DEXPERIENCE: ${lista.length} salvamento(s) derrubado(s) ou com erro pelo conector — ${usuarios.join(", ")}`;
    const assunto = ambiente === "TESTE" ? `[TESTE] ${assuntoBase}` : assuntoBase;
    const html = `
      <p style="margin: 0 0 12px;">O plugin <strong>Correção do salvamento pelo conector CAD</strong> registrou
        ${lista.length} ocorrência(s). Depois de um salvamento cancelado, a Dassault deixa vivos um <strong>timer</strong>
        e uma <strong>verificação de cliente</strong> daquele salvamento: eles podem abortar o salvamento seguinte do mesmo
        usuário (caixa de erro em branco ou "Map.get … null") até ele fechar o SOLIDWORKS. Em <strong>Ativo</strong> a
        correção encerra os dois.</p>
      ${tabela(
        ["Quando", "Usuário", "Modo", "O que aconteceu"],
        lista.map((e) => [
          escaparHtml(
            e.finalizado_em ? new Date(e.finalizado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—"
          ),
          escaparHtml(e.ator_nome ?? e.ator_login ?? "—"),
          escaparHtml(e.modo),
          escaparHtml(e.resumo),
        ])
      )}
      <p style="margin: 0; color: #6b7280; font-size: 12px;">Detalhes em Administração → Plugins 3DX → Execuções.</p>`;
    let erro: string | null = null;
    try {
      await enviarEmail({ destinatario: emails, assunto, corpoHtml: montarEmailHtml(html) });
    } catch (e) {
      erro = e instanceof Error ? e.message : "Erro desconhecido";
      console.error("Erro ao enviar aviso de Plugins 3DX (salvamento_conector):", e);
    }
    for (const e of lista) await registrarEnvio(e.id, "salvamento_conector", emails, assunto, erro);
  }
}

export async function processarAvisos(): Promise<number> {
  const pool = await getSqlServerPool();
  const pendentes = await pool.request().input("lote", sql.Int, LOTE).query<ExecucaoParaAviso>(`
    SELECT TOP (@lote) CONVERT(VARCHAR(36), e.[id]) AS [id], e.[plugin_chave], e.[ambiente], p.[nome] AS [plugin_nome], e.[modo], e.[status], e.[gatilho],
      e.[objeto_nome], e.[objeto_revisao], e.[objeto_titulo], e.[ator_login], u.[nome_exibicao] AS [ator_nome],
      e.[resumo], e.[erro], CONVERT(VARCHAR(33), e.[finalizado_em], 126) AS [finalizado_em]
    FROM dbo.portal_3dx_plugins_execucoes e
    JOIN dbo.portal_3dx_plugins p ON p.[chave] = e.[plugin_chave]
    LEFT JOIN dbo.portal_usuarios u ON u.[id] = e.[ator_usuario_id]
    WHERE e.[notificado_em] IS NULL AND e.[status] NOT IN ('pendente', 'processando')
    ORDER BY e.[finalizado_em];
  `);

  const salvamentosConector: ExecucaoParaAviso[] = [];
  for (const execucao of pendentes.recordset) {
    if (ehSalvamentoConector(execucao)) {
      /* notificado_em vai junto com as demais; o e-mail-resumo sai depois do laço */
      salvamentosConector.push(execucao);
    }
    try {
      const precisaItens =
        execucao.status === "falha" ||
        execucao.status === "parcial" ||
        (execucao.plugin_chave === "replace-revision" && execucao.modo === "ATIVO");
      const itens = precisaItens
        ? (
            await pool
              .request()
              .input("id", sql.UniqueIdentifier, execucao.id)
              .query<ItemAviso>(`
                SELECT [acao], [sucesso], [alvo_nome], [alvo_revisao], [alvo_titulo], [alvo_owner], [valor_antes],
                  [valor_depois], [mensagem]
                FROM dbo.portal_3dx_plugins_itens WHERE [execucao_id] = @id ORDER BY [ordem];
              `)
          ).recordset
        : [];

      if (
        execucao.plugin_chave === "replace-revision" &&
        execucao.modo === "ATIVO" &&
        (execucao.status === "concluida" || execucao.status === "parcial")
      ) {
        await avisoRevisaoTrocada(execucao, itens);
      }
      if (ehVigiaDuplicidade(execucao, itens)) {
        /* duplicidade nova = item com falha; o e-mail é próprio (com o que fazer), não o genérico de falha */
        await avisoDuplicidade(execucao, itens);
      } else if ((execucao.status === "falha" || execucao.status === "parcial") && !ehSalvamentoConector(execucao)) {
        await avisoFalha(execucao, itens);
      }
    } catch (erro) {
      console.error("Erro ao preparar aviso de Plugins 3DX:", erro);
    }
    await pool
      .request()
      .input("id", sql.UniqueIdentifier, execucao.id)
      .query("UPDATE dbo.portal_3dx_plugins_execucoes SET [notificado_em] = SYSDATETIME() WHERE [id] = @id;");
  }
  if (salvamentosConector.length > 0) {
    try {
      await avisoSalvamentosConector(salvamentosConector);
    } catch (erro) {
      console.error("Erro ao preparar aviso de salvamentos do conector:", erro);
    }
  }
  return pendentes.recordset.length;
}

/* Prazo: eventos e execuções ignoradas 90 dias; demais execuções 1 ano. Em lotes, para não travar a tabela. */
export async function limparRegistrosAntigos(): Promise<void> {
  const pool = await getSqlServerPool();
  const comandos = [
    "DELETE TOP (5000) FROM dbo.portal_3dx_plugins_eventos WHERE [criado_em] < DATEADD(DAY, -90, SYSDATETIME());",
    `DELETE TOP (1000) FROM dbo.portal_3dx_plugins_execucoes
       WHERE [status] = 'ignorada' AND [enfileirado_em] < DATEADD(DAY, -90, SYSDATETIME());`,
    `DELETE TOP (1000) FROM dbo.portal_3dx_plugins_execucoes
       WHERE [status] NOT IN ('pendente', 'processando') AND [enfileirado_em] < DATEADD(DAY, -365, SYSDATETIME());`,
  ];
  for (const comando of comandos) {
    for (let rodada = 0; rodada < 50; rodada++) {
      const resultado = await pool.request().query(comando);
      if ((resultado.rowsAffected[0] ?? 0) === 0) break;
    }
  }
}

export function iniciarAgendadorPlugins3dx() {
  if (global.plugins3dxAgendadorIniciado) return;
  global.plugins3dxAgendadorIniciado = true;

  setInterval(() => {
    (async () => {
      await processarAvisos();
      const ultima = global.plugins3dxUltimaLimpezaMs ?? 0;
      if (Date.now() - ultima > 24 * 60 * 60 * 1000) {
        global.plugins3dxUltimaLimpezaMs = Date.now();
        await limparRegistrosAntigos();
      }
    })().catch((erro) => {
      /* Sem a migração 0172 aplicada as tabelas não existem: só registra, não derruba o servidor. */
      console.error("Erro no agendador de Plugins 3DX:", erro);
    });
  }, INTERVALO_MS);
}
