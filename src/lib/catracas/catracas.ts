import "server-only";

import { ValidationError } from "@/lib/auth/errors";
import { criptografarSegredo, descriptografarSegredo } from "@/lib/crypto/segredo";
import { getSqlServerPool, sql } from "@/lib/database/sql-server";

import type { Bilhete } from "./topdata-protocolo";

/* ==================== Catracas ==================== */

/* Nunca inclui a senha (nem cifrada) -- ela só sai de buscarSenhaCatraca, para uso interno. */
export interface Catraca {
  id: string;
  nome: string;
  host: string;
  usuario: string;
  ativo: boolean;
  intervaloMinutos: number | null;
  /* Coleta automática só de passagens; null = só junto com a sincronização ou pelo botão. */
  intervaloPassagensMinutos: number | null;
  empresas: string[];
  numeroSerie: string | null;
  versaoFirmware: string | null;
  digitosCartao: number | null;
  ultimaSincronizacaoEm: string | null;
  ultimaColetaEm: string | null;
  ultimoBilheteId: number | null;
  ultimoErro: string | null;
  totalPessoas: number;
  totalComDigital: number;
  emAndamento: boolean;
  criadoEm: string;
  atualizadoEm: string;
  atualizadoPor: string | null;
}

interface CatracaRow {
  id: string;
  nome: string;
  host: string;
  usuario: string;
  ativo: boolean;
  intervalo_minutos: number | null;
  intervalo_passagens_minutos: number | null;
  empresas: string | null;
  numero_serie: string | null;
  versao_firmware: string | null;
  digitos_cartao: number | null;
  ultima_sincronizacao_em: string | null;
  ultima_coleta_em: string | null;
  ultimo_bilhete_id: number | null;
  ultimo_erro: string | null;
  total_pessoas: number;
  total_com_digital: number;
  em_andamento: number;
  criado_em: string;
  atualizado_em: string;
  atualizado_por: string | null;
}

const selectCatraca = `
  SELECT
    CONVERT(VARCHAR(36), c.[id]) AS [id],
    c.[nome], c.[host], c.[usuario], c.[ativo], c.[intervalo_minutos], c.[intervalo_passagens_minutos],
    (SELECT STRING_AGG(e.[cod_empresa], ',') WITHIN GROUP (ORDER BY e.[cod_empresa])
       FROM dbo.portal_catracas_empresas e WHERE e.[catraca_id] = c.[id]) AS [empresas],
    c.[numero_serie], c.[versao_firmware], c.[digitos_cartao],
    CONVERT(VARCHAR(33), c.[ultima_sincronizacao_em], 126) AS [ultima_sincronizacao_em],
    CONVERT(VARCHAR(33), c.[ultima_coleta_em], 126) AS [ultima_coleta_em],
    c.[ultimo_bilhete_id], c.[ultimo_erro],
    (SELECT COUNT(*) FROM dbo.portal_catracas_pessoas p WHERE p.[catraca_id] = c.[id]) AS [total_pessoas],
    (SELECT COUNT(*) FROM dbo.portal_catracas_pessoas p WHERE p.[catraca_id] = c.[id] AND p.[qtd_digitais] > 0) AS [total_com_digital],
    (SELECT COUNT(*) FROM dbo.portal_catracas_execucoes x WHERE x.[catraca_id] = c.[id] AND x.[status] = 'em_andamento') AS [em_andamento],
    CONVERT(VARCHAR(33), c.[criado_em], 126) AS [criado_em],
    CONVERT(VARCHAR(33), c.[atualizado_em], 126) AS [atualizado_em],
    c.[atualizado_por]
  FROM dbo.portal_catracas c
`;

function mapCatraca(row: CatracaRow): Catraca {
  return {
    id: row.id,
    nome: row.nome,
    host: row.host,
    usuario: row.usuario,
    ativo: row.ativo,
    intervaloMinutos: row.intervalo_minutos,
    intervaloPassagensMinutos: row.intervalo_passagens_minutos,
    empresas: row.empresas ? row.empresas.split(",") : [],
    numeroSerie: row.numero_serie,
    versaoFirmware: row.versao_firmware,
    digitosCartao: row.digitos_cartao,
    ultimaSincronizacaoEm: row.ultima_sincronizacao_em,
    ultimaColetaEm: row.ultima_coleta_em,
    ultimoBilheteId: row.ultimo_bilhete_id,
    ultimoErro: row.ultimo_erro,
    totalPessoas: row.total_pessoas,
    totalComDigital: row.total_com_digital,
    emAndamento: row.em_andamento > 0,
    criadoEm: row.criado_em,
    atualizadoEm: row.atualizado_em,
    atualizadoPor: row.atualizado_por,
  };
}

export async function listarCatracas(somenteAtivas = false): Promise<Catraca[]> {
  const pool = await getSqlServerPool();
  const result = await pool.request().query<CatracaRow>(`
    ${selectCatraca}
    ${somenteAtivas ? "WHERE c.[ativo] = 1" : ""}
    ORDER BY c.[nome];
  `);
  return result.recordset.map(mapCatraca);
}

export async function buscarCatraca(id: string): Promise<Catraca | null> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("id", sql.UniqueIdentifier, id)
    .query<CatracaRow>(`${selectCatraca} WHERE c.[id] = @id;`);
  const row = result.recordset[0];
  return row ? mapCatraca(row) : null;
}

export async function buscarSenhaCatraca(id: string): Promise<string | null> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("id", sql.UniqueIdentifier, id)
    .query<{ senha_cifrada: Buffer }>(`SELECT [senha_cifrada] FROM dbo.portal_catracas WHERE [id] = @id;`);
  const row = result.recordset[0];
  return row ? descriptografarSegredo(row.senha_cifrada) : null;
}

function validarEmpresas(empresas: string[]): string[] {
  const limpas = [...new Set(empresas.map((codigo) => codigo.trim()).filter(Boolean))];
  if (limpas.length === 0) {
    throw new ValidationError("Escolha pelo menos uma empresa.");
  }
  if (limpas.some((codigo) => !/^\d{1,5}$/.test(codigo))) {
    throw new ValidationError("Código de empresa inválido.");
  }
  return limpas;
}

function validarIntervalo(intervalo: number | null): number | null {
  if (intervalo === null) return null;
  if (!Number.isInteger(intervalo) || intervalo < 5 || intervalo > 1440) {
    throw new ValidationError("O intervalo automático deve ser de 5 a 1440 minutos (ou vazio para só manual).");
  }
  return intervalo;
}

function validarIntervaloPassagens(intervalo: number | null): number | null {
  if (intervalo === null) return null;
  if (!Number.isInteger(intervalo) || intervalo < 1 || intervalo > 1440) {
    throw new ValidationError("A coleta automática de passagens deve ser de 1 a 1440 minutos (ou vazio).");
  }
  return intervalo;
}

async function gravarEmpresas(
  transaction: sql.Transaction,
  catracaId: string,
  empresas: string[]
) {
  await new sql.Request(transaction)
    .input("id", sql.UniqueIdentifier, catracaId)
    .query(`DELETE FROM dbo.portal_catracas_empresas WHERE [catraca_id] = @id;`);

  for (const codigo of empresas) {
    await new sql.Request(transaction)
      .input("id", sql.UniqueIdentifier, catracaId)
      .input("codigo", sql.NVarChar(30), codigo)
      .query(`INSERT INTO dbo.portal_catracas_empresas ([catraca_id], [cod_empresa]) VALUES (@id, @codigo);`);
  }
}

export async function criarCatraca(params: {
  nome: string;
  host: string;
  usuario: string;
  senha: string;
  intervaloMinutos: number | null;
  intervaloPassagensMinutos: number | null;
  empresas: string[];
  atualizadoPor: string;
}): Promise<Catraca> {
  const empresas = validarEmpresas(params.empresas);
  const intervalo = validarIntervalo(params.intervaloMinutos);
  const intervaloPassagens = validarIntervaloPassagens(params.intervaloPassagensMinutos);

  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  let id: string;
  try {
    const result = await new sql.Request(transaction)
      .input("nome", sql.NVarChar(100), params.nome)
      .input("host", sql.NVarChar(255), params.host)
      .input("usuario", sql.NVarChar(150), params.usuario)
      .input("senha", sql.VarBinary(512), criptografarSegredo(params.senha))
      .input("intervalo", sql.Int, intervalo)
      .input("intervaloPassagens", sql.Int, intervaloPassagens)
      .input("atualizadoPor", sql.NVarChar(150), params.atualizadoPor)
      .query<{ id: string }>(`
        INSERT INTO dbo.portal_catracas ([nome], [host], [usuario], [senha_cifrada], [intervalo_minutos], [intervalo_passagens_minutos], [atualizado_por])
        OUTPUT CONVERT(VARCHAR(36), INSERTED.[id]) AS [id]
        VALUES (@nome, @host, @usuario, @senha, @intervalo, @intervaloPassagens, @atualizadoPor);
      `);
    id = result.recordset[0].id;
    await gravarEmpresas(transaction, id, empresas);
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  const criada = await buscarCatraca(id);
  if (!criada) throw new Error("Falha ao criar a catraca.");
  return criada;
}

export async function atualizarCatraca(
  id: string,
  params: {
    nome?: string;
    host?: string;
    usuario?: string;
    senha?: string | null;
    ativo?: boolean;
    intervaloMinutos?: number | null;
    intervaloPassagensMinutos?: number | null;
    empresas?: string[];
    atualizadoPor: string;
  }
): Promise<Catraca> {
  const empresas = params.empresas !== undefined ? validarEmpresas(params.empresas) : undefined;

  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  try {
    const request = new sql.Request(transaction);
    request.input("id", sql.UniqueIdentifier, id);
    request.input("atualizadoPor", sql.NVarChar(150), params.atualizadoPor);
    const sets = ["[atualizado_em] = SYSDATETIME()", "[atualizado_por] = @atualizadoPor"];

    if (params.nome !== undefined) {
      request.input("nome", sql.NVarChar(100), params.nome);
      sets.push("[nome] = @nome");
    }
    if (params.host !== undefined) {
      request.input("host", sql.NVarChar(255), params.host);
      sets.push("[host] = @host");
    }
    if (params.usuario !== undefined) {
      request.input("usuario", sql.NVarChar(150), params.usuario);
      sets.push("[usuario] = @usuario");
    }
    if (params.senha) {
      request.input("senha", sql.VarBinary(512), criptografarSegredo(params.senha));
      sets.push("[senha_cifrada] = @senha");
    }
    if (params.ativo !== undefined) {
      request.input("ativo", sql.Bit, params.ativo);
      sets.push("[ativo] = @ativo");
    }
    if (params.intervaloMinutos !== undefined) {
      request.input("intervalo", sql.Int, validarIntervalo(params.intervaloMinutos));
      sets.push("[intervalo_minutos] = @intervalo");
    }
    if (params.intervaloPassagensMinutos !== undefined) {
      request.input("intervaloPassagens", sql.Int, validarIntervaloPassagens(params.intervaloPassagensMinutos));
      sets.push("[intervalo_passagens_minutos] = @intervaloPassagens");
    }

    const result = await request.query(`UPDATE dbo.portal_catracas SET ${sets.join(", ")} WHERE [id] = @id;`);
    if ((result.rowsAffected[0] ?? 0) === 0) throw new ValidationError("Catraca não encontrada.");

    if (empresas) await gravarEmpresas(transaction, id, empresas);
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  const atualizada = await buscarCatraca(id);
  if (!atualizada) throw new ValidationError("Catraca não encontrada.");
  return atualizada;
}

/* Apaga também pessoas, execuções e passagens dela (ON DELETE CASCADE). Não mexe no equipamento. */
export async function excluirCatraca(id: string): Promise<void> {
  const pool = await getSqlServerPool();
  await pool.request().input("id", sql.UniqueIdentifier, id).query(`DELETE FROM dbo.portal_catracas WHERE [id] = @id;`);
}

export async function registrarEstadoCatraca(
  id: string,
  params: {
    numeroSerie?: string;
    versaoFirmware?: string;
    digitosCartao?: number;
    sincronizadaAgora?: boolean;
    coletadaAgora?: boolean;
    ultimoBilheteId?: number | null;
    ultimoErro?: string | null;
  }
): Promise<void> {
  const pool = await getSqlServerPool();
  const request = pool.request();
  request.input("id", sql.UniqueIdentifier, id);
  const sets: string[] = [];

  if (params.numeroSerie !== undefined) {
    request.input("serie", sql.NVarChar(40), params.numeroSerie);
    sets.push("[numero_serie] = @serie");
  }
  if (params.versaoFirmware !== undefined) {
    request.input("firmware", sql.NVarChar(20), params.versaoFirmware);
    sets.push("[versao_firmware] = @firmware");
  }
  if (params.digitosCartao !== undefined) {
    request.input("digitos", sql.TinyInt, params.digitosCartao);
    sets.push("[digitos_cartao] = @digitos");
  }
  if (params.sincronizadaAgora) sets.push("[ultima_sincronizacao_em] = SYSDATETIME()");
  if (params.coletadaAgora) sets.push("[ultima_coleta_em] = SYSDATETIME()");
  if (params.ultimoBilheteId !== undefined) {
    request.input("bilhete", sql.Int, params.ultimoBilheteId);
    sets.push("[ultimo_bilhete_id] = @bilhete");
  }
  if (params.ultimoErro !== undefined) {
    request.input("erro", sql.NVarChar(1000), params.ultimoErro?.slice(0, 1000) ?? null);
    sets.push("[ultimo_erro] = @erro");
  }

  if (sets.length === 0) return;
  await request.query(`UPDATE dbo.portal_catracas SET ${sets.join(", ")} WHERE [id] = @id;`);
}

/* ==================== Pessoas enviadas pela integração ==================== */

export interface PessoaCatraca {
  cartao: string;
  codEmpresa: string;
  codFuncionario: number;
  nome: string;
  qtdDigitais: number;
  hashDigitais: string | null;
  sincronizadoEm: string;
}

interface PessoaRow {
  cartao: string;
  cod_empresa: string;
  cod_funcionario: number;
  nome: string;
  qtd_digitais: number;
  hash_digitais: string | null;
  sincronizado_em: string;
}

export async function listarPessoasCatraca(catracaId: string): Promise<PessoaCatraca[]> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("id", sql.UniqueIdentifier, catracaId)
    .query<PessoaRow>(`
      SELECT [cartao], [cod_empresa], [cod_funcionario], [nome], [qtd_digitais], [hash_digitais],
        CONVERT(VARCHAR(33), [sincronizado_em], 126) AS [sincronizado_em]
      FROM dbo.portal_catracas_pessoas
      WHERE [catraca_id] = @id
      ORDER BY [nome];
    `);

  return result.recordset.map((row) => ({
    cartao: row.cartao,
    codEmpresa: row.cod_empresa,
    codFuncionario: row.cod_funcionario,
    nome: row.nome,
    qtdDigitais: row.qtd_digitais,
    hashDigitais: row.hash_digitais,
    sincronizadoEm: row.sincronizado_em,
  }));
}

export async function gravarPessoaCatraca(
  catracaId: string,
  pessoa: Omit<PessoaCatraca, "sincronizadoEm">
): Promise<void> {
  const pool = await getSqlServerPool();
  await pool
    .request()
    .input("id", sql.UniqueIdentifier, catracaId)
    .input("cartao", sql.VarChar(16), pessoa.cartao)
    .input("empresa", sql.NVarChar(30), pessoa.codEmpresa)
    .input("funcionario", sql.Int, pessoa.codFuncionario)
    .input("nome", sql.NVarChar(150), pessoa.nome.slice(0, 150))
    .input("qtd", sql.TinyInt, pessoa.qtdDigitais)
    .input("hash", sql.Char(64), pessoa.hashDigitais)
    .query(`
      MERGE INTO dbo.portal_catracas_pessoas AS destino
      USING (SELECT @id AS [catraca_id], @cartao AS [cartao]) AS origem
        ON destino.[catraca_id] = origem.[catraca_id] AND destino.[cartao] = origem.[cartao]
      WHEN MATCHED THEN UPDATE SET
        [cod_empresa] = @empresa, [cod_funcionario] = @funcionario, [nome] = @nome,
        [qtd_digitais] = @qtd, [hash_digitais] = @hash, [sincronizado_em] = SYSDATETIME()
      WHEN NOT MATCHED THEN
        INSERT ([catraca_id], [cartao], [cod_empresa], [cod_funcionario], [nome], [qtd_digitais], [hash_digitais])
        VALUES (@id, @cartao, @empresa, @funcionario, @nome, @qtd, @hash);
    `);
}

export async function removerPessoaCatraca(catracaId: string, cartao: string): Promise<void> {
  const pool = await getSqlServerPool();
  await pool
    .request()
    .input("id", sql.UniqueIdentifier, catracaId)
    .input("cartao", sql.VarChar(16), cartao)
    .query(`DELETE FROM dbo.portal_catracas_pessoas WHERE [catraca_id] = @id AND [cartao] = @cartao;`);
}

/* ==================== Execuções (log) ==================== */

export type StatusExecucao = "em_andamento" | "sucesso" | "parcial" | "erro" | "cancelado";

/* completa = cadastro de todo mundo + passagens; pessoas = só as escolhidas + passagens; passagens = só a coleta. */
export type TipoExecucao = "completa" | "pessoas" | "passagens";

export interface ExecucaoCatraca {
  id: string;
  catracaId: string;
  catracaNome: string;
  iniciadoEm: string;
  finalizadoEm: string | null;
  status: StatusExecucao;
  disparadoPor: string | null;
  incluidos: number;
  atualizados: number;
  removidos: number;
  digitaisEnviadas: number;
  passagensColetadas: number;
  avisos: string[];
  mensagemErro: string | null;
  pessoasEscolhidas: number | null;
  tipo: TipoExecucao;
}

export interface ResumoExecucao {
  incluidos: number;
  atualizados: number;
  removidos: number;
  digitaisEnviadas: number;
  passagensColetadas: number;
  avisos: string[];
}

/* `pessoasEscolhidas`: quantas pessoas, quando a execução é só de pessoas escolhidas; null = completa. */
export async function iniciarExecucao(
  catracaId: string,
  disparadoPor: string | null,
  tipo: TipoExecucao,
  pessoasEscolhidas: number | null = null
): Promise<string> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("catracaId", sql.UniqueIdentifier, catracaId)
    .input("disparadoPor", sql.NVarChar(150), disparadoPor)
    .input("pessoasEscolhidas", sql.Int, pessoasEscolhidas)
    .input("tipo", sql.NVarChar(20), tipo)
    .query<{ id: string }>(`
      INSERT INTO dbo.portal_catracas_execucoes ([catraca_id], [status], [disparado_por], [pessoas_escolhidas], [tipo])
      OUTPUT CONVERT(VARCHAR(36), INSERTED.[id]) AS [id]
      VALUES (@catracaId, 'em_andamento', @disparadoPor, @pessoasEscolhidas, @tipo);
    `);
  return result.recordset[0].id;
}

export async function finalizarExecucao(
  execucaoId: string,
  status: Exclude<StatusExecucao, "em_andamento">,
  resumo: ResumoExecucao,
  mensagemErro: string | null = null
): Promise<void> {
  const pool = await getSqlServerPool();
  await pool
    .request()
    .input("id", sql.UniqueIdentifier, execucaoId)
    .input("status", sql.NVarChar(20), status)
    .input("incluidos", sql.Int, resumo.incluidos)
    .input("atualizados", sql.Int, resumo.atualizados)
    .input("removidos", sql.Int, resumo.removidos)
    .input("digitais", sql.Int, resumo.digitaisEnviadas)
    .input("passagens", sql.Int, resumo.passagensColetadas)
    .input("avisos", sql.NVarChar(sql.MAX), resumo.avisos.length ? resumo.avisos.join("\n") : null)
    .input("erro", sql.NVarChar(1000), mensagemErro?.slice(0, 1000) ?? null)
    .query(`
      UPDATE dbo.portal_catracas_execucoes SET
        [finalizado_em] = SYSDATETIME(), [status] = @status,
        [incluidos] = @incluidos, [atualizados] = @atualizados, [removidos] = @removidos,
        [digitais_enviadas] = @digitais, [passagens_coletadas] = @passagens,
        [avisos] = @avisos, [mensagem_erro] = @erro
      WHERE [id] = @id AND [status] = 'em_andamento';
    `);
}

/*
 * Coleta só de passagens: rápida, então grava a execução já concluída
 * (sem passar por "em andamento").
 */
export async function registrarColetaPassagens(params: {
  catracaId: string;
  disparadoPor: string | null;
  status: "sucesso" | "erro";
  passagensColetadas: number;
  mensagemErro: string | null;
}): Promise<void> {
  const pool = await getSqlServerPool();
  await pool
    .request()
    .input("catracaId", sql.UniqueIdentifier, params.catracaId)
    .input("disparadoPor", sql.NVarChar(150), params.disparadoPor)
    .input("status", sql.NVarChar(20), params.status)
    .input("passagens", sql.Int, params.passagensColetadas)
    .input("erro", sql.NVarChar(1000), params.mensagemErro?.slice(0, 1000) ?? null)
    .query(`
      INSERT INTO dbo.portal_catracas_execucoes
        ([catraca_id], [finalizado_em], [status], [disparado_por], [tipo], [passagens_coletadas], [mensagem_erro])
      VALUES (@catracaId, SYSDATETIME(), @status, @disparadoPor, N'passagens', @passagens, @erro);
    `);
}

/*
 * Execução que ficou "em andamento" sem ninguém rodando (servidor
 * reiniciado no meio) -- encerra para não travar o botão nem o agendador.
 */
export async function encerrarExecucoesOrfas(catracaId?: string): Promise<number> {
  const pool = await getSqlServerPool();
  const request = pool.request();
  if (catracaId) request.input("catracaId", sql.UniqueIdentifier, catracaId);
  const result = await request.query(`
    UPDATE dbo.portal_catracas_execucoes
    SET [finalizado_em] = SYSDATETIME(), [status] = 'cancelado',
        [mensagem_erro] = N'Interrompida (servidor reiniciado ou cancelada).'
    WHERE [status] = 'em_andamento' ${catracaId ? "AND [catraca_id] = @catracaId" : ""};
  `);
  return result.rowsAffected[0] ?? 0;
}

interface ExecucaoRow {
  id: string;
  catraca_id: string;
  catraca_nome: string;
  iniciado_em: string;
  finalizado_em: string | null;
  status: StatusExecucao;
  disparado_por: string | null;
  incluidos: number;
  atualizados: number;
  removidos: number;
  digitais_enviadas: number;
  passagens_coletadas: number;
  avisos: string | null;
  mensagem_erro: string | null;
  pessoas_escolhidas: number | null;
  tipo: TipoExecucao;
}

export async function listarExecucoes(catracaId: string | null, limite = 50): Promise<ExecucaoCatraca[]> {
  const pool = await getSqlServerPool();
  const request = pool.request();
  request.input("limite", sql.Int, Math.min(Math.max(limite, 1), 200));
  if (catracaId) request.input("catracaId", sql.UniqueIdentifier, catracaId);

  const result = await request.query<ExecucaoRow>(`
    SELECT TOP (@limite)
      CONVERT(VARCHAR(36), x.[id]) AS [id],
      CONVERT(VARCHAR(36), x.[catraca_id]) AS [catraca_id],
      c.[nome] AS [catraca_nome],
      CONVERT(VARCHAR(33), x.[iniciado_em], 126) AS [iniciado_em],
      CONVERT(VARCHAR(33), x.[finalizado_em], 126) AS [finalizado_em],
      x.[status], x.[disparado_por], x.[incluidos], x.[atualizados], x.[removidos],
      x.[digitais_enviadas], x.[passagens_coletadas], x.[avisos], x.[mensagem_erro],
      x.[pessoas_escolhidas], x.[tipo]
    FROM dbo.portal_catracas_execucoes x
    JOIN dbo.portal_catracas c ON c.[id] = x.[catraca_id]
    ${catracaId ? "WHERE x.[catraca_id] = @catracaId" : ""}
    ORDER BY x.[iniciado_em] DESC;
  `);

  return result.recordset.map((row) => ({
    id: row.id,
    catracaId: row.catraca_id,
    catracaNome: row.catraca_nome,
    iniciadoEm: row.iniciado_em,
    finalizadoEm: row.finalizado_em,
    status: row.status,
    disparadoPor: row.disparado_por,
    incluidos: row.incluidos,
    atualizados: row.atualizados,
    removidos: row.removidos,
    digitaisEnviadas: row.digitais_enviadas,
    passagensColetadas: row.passagens_coletadas,
    avisos: row.avisos ? row.avisos.split("\n") : [],
    mensagemErro: row.mensagem_erro,
    pessoasEscolhidas: row.pessoas_escolhidas,
    tipo: row.tipo,
  }));
}

/* ==================== Passagens ==================== */

/*
 * Grava os bilhetes lidos da catraca, ignorando os que já existem
 * (mesmo bilhete, data e cartão). Nome/empresa/código vêm da pessoa que a
 * integração enviou com aquele cartão, como foto do momento da coleta.
 */
export async function gravarPassagens(catracaId: string, bilhetes: Bilhete[]): Promise<number> {
  if (bilhetes.length === 0) return 0;

  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  let inseridas = 0;
  try {
    for (const bilhete of bilhetes) {
      const result = await new sql.Request(transaction)
        .input("catracaId", sql.UniqueIdentifier, catracaId)
        .input("bilheteId", sql.Int, bilhete.id)
        .input("tipo", sql.SmallInt, bilhete.tipo)
        .input("dataHora", sql.VarChar(19), bilhete.dataHora)
        .input("cartao", sql.VarChar(16), bilhete.cartao)
        .query(`
          INSERT INTO dbo.portal_catracas_passagens
            ([catraca_id], [bilhete_id], [tipo], [data_hora], [cartao], [cod_empresa], [cod_funcionario], [nome])
          SELECT @catracaId, @bilheteId, @tipo, CONVERT(DATETIME2(0), @dataHora, 126), @cartao,
                 p.[cod_empresa], p.[cod_funcionario], p.[nome]
          FROM (SELECT 1 AS [x]) AS um
          LEFT JOIN dbo.portal_catracas_pessoas p ON p.[catraca_id] = @catracaId AND p.[cartao] = @cartao
          WHERE NOT EXISTS (
            SELECT 1 FROM dbo.portal_catracas_passagens e
            WHERE e.[catraca_id] = @catracaId AND e.[bilhete_id] = @bilheteId
              AND e.[data_hora] = CONVERT(DATETIME2(0), @dataHora, 126) AND e.[cartao] = @cartao
          );
        `);
      inseridas += result.rowsAffected[0] ?? 0;
    }
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  return inseridas;
}

export interface Passagem {
  id: number;
  catracaId: string;
  catracaNome: string;
  tipo: number;
  dataHora: string;
  cartao: string;
  codEmpresa: string | null;
  codFuncionario: number | null;
  nome: string | null;
  /* Do mapa de eventos; null = código ainda sem descrição. */
  eventoDescricao: string | null;
  eventoCategoria: CategoriaEvento | null;
}

export interface PassagensPaginadas {
  itens: Passagem[];
  totalRegistros: number;
  totalPaginas: number;
  pagina: number;
}

const PASSAGENS_POR_PAGINA = 50;

export interface FiltrosPassagens {
  catracaId?: string | null;
  busca?: string;
  de?: string | null;
  ate?: string | null;
  /* Categoria do evento, ou "sem_descricao" para códigos fora do mapa. */
  evento?: CategoriaEvento | "sem_descricao" | null;
}

/* WHERE e parâmetros comuns à lista paginada e à exportação. */
function filtroPassagens(filtros: FiltrosPassagens) {
  const busca = filtros.busca?.trim() ?? "";
  const condicoes: string[] = [];

  if (filtros.catracaId) condicoes.push("p.[catraca_id] = @catracaId");
  if (busca) condicoes.push("(p.[nome] LIKE @busca OR p.[cartao] LIKE @busca)");
  if (filtros.de) condicoes.push("p.[data_hora] >= @de");
  if (filtros.ate) condicoes.push("p.[data_hora] < DATEADD(DAY, 1, CAST(@ate AS DATETIME2))");
  if (filtros.evento === "sem_descricao") condicoes.push("ev.[codigo] IS NULL");
  else if (filtros.evento) condicoes.push("ev.[categoria] = @evento");

  return {
    where: condicoes.length ? `WHERE ${condicoes.join(" AND ")}` : "",
    aplicar: (request: sql.Request): sql.Request => {
      if (filtros.catracaId) request.input("catracaId", sql.UniqueIdentifier, filtros.catracaId);
      if (busca) request.input("busca", sql.NVarChar(160), `%${busca}%`);
      if (filtros.de) request.input("de", sql.Date, filtros.de);
      if (filtros.ate) request.input("ate", sql.Date, filtros.ate);
      if (filtros.evento && filtros.evento !== "sem_descricao") request.input("evento", sql.NVarChar(20), filtros.evento);
      return request;
    },
  };
}

interface PassagemRow {
  id: number;
  catraca_id: string;
  catraca_nome: string;
  tipo: number;
  data_hora: string;
  cartao: string;
  cod_empresa: string | null;
  cod_funcionario: number | null;
  nome: string | null;
  evento_descricao: string | null;
  evento_categoria: CategoriaEvento | null;
}

const SELECT_PASSAGEM = `
  SELECT p.[id], CONVERT(VARCHAR(36), p.[catraca_id]) AS [catraca_id], c.[nome] AS [catraca_nome],
    p.[tipo], CONVERT(VARCHAR(19), p.[data_hora], 126) AS [data_hora], p.[cartao],
    p.[cod_empresa], p.[cod_funcionario], p.[nome],
    ev.[descricao] AS [evento_descricao], ev.[categoria] AS [evento_categoria]
  FROM dbo.portal_catracas_passagens p
  JOIN dbo.portal_catracas c ON c.[id] = p.[catraca_id]
  LEFT JOIN dbo.portal_catracas_eventos ev ON ev.[codigo] = p.[tipo]
`;

function mapPassagem(row: PassagemRow): Passagem {
  return {
    id: Number(row.id),
    catracaId: row.catraca_id,
    catracaNome: row.catraca_nome,
    tipo: row.tipo,
    dataHora: row.data_hora,
    cartao: row.cartao,
    codEmpresa: row.cod_empresa,
    codFuncionario: row.cod_funcionario,
    nome: row.nome,
    eventoDescricao: row.evento_descricao,
    eventoCategoria: row.evento_categoria,
  };
}

export async function listarPassagens(filtros: FiltrosPassagens & { pagina?: number }): Promise<PassagensPaginadas> {
  const { where, aplicar } = filtroPassagens(filtros);

  const pool = await getSqlServerPool();
  const total =
    (
      await aplicar(pool.request()).query<{ total: number }>(
        `SELECT COUNT(*) AS [total] FROM dbo.portal_catracas_passagens p
         LEFT JOIN dbo.portal_catracas_eventos ev ON ev.[codigo] = p.[tipo] ${where};`
      )
    ).recordset[0]?.total ?? 0;

  const totalPaginas = Math.max(1, Math.ceil(total / PASSAGENS_POR_PAGINA));
  const pagina = Math.min(Math.max(1, filtros.pagina ?? 1), totalPaginas);

  const result = await aplicar(pool.request())
    .input("offset", sql.Int, (pagina - 1) * PASSAGENS_POR_PAGINA)
    .input("porPagina", sql.Int, PASSAGENS_POR_PAGINA)
    .query<PassagemRow>(`
      ${SELECT_PASSAGEM}
      ${where}
      ORDER BY p.[data_hora] DESC, p.[id] DESC
      OFFSET @offset ROWS FETCH NEXT @porPagina ROWS ONLY;
    `);

  return {
    itens: result.recordset.map(mapPassagem),
    totalRegistros: total,
    totalPaginas,
    pagina,
  };
}

/* Teto da exportação (PDF/Excel gerados no navegador). */
export const LIMITE_EXPORTACAO_PASSAGENS = 20000;

/* Todas as passagens do filtro (até o teto), para o relatório. `truncado` = havia mais que o teto. */
export async function listarPassagensExportacao(
  filtros: FiltrosPassagens
): Promise<{ itens: Passagem[]; total: number; truncado: boolean }> {
  const { where, aplicar } = filtroPassagens(filtros);
  const pool = await getSqlServerPool();

  const total =
    (
      await aplicar(pool.request()).query<{ total: number }>(
        `SELECT COUNT(*) AS [total] FROM dbo.portal_catracas_passagens p
         LEFT JOIN dbo.portal_catracas_eventos ev ON ev.[codigo] = p.[tipo] ${where};`
      )
    ).recordset[0]?.total ?? 0;

  const result = await aplicar(pool.request())
    .input("limite", sql.Int, LIMITE_EXPORTACAO_PASSAGENS)
    .query<PassagemRow>(`
      ${SELECT_PASSAGEM.replace("SELECT p.[id]", "SELECT TOP (@limite) p.[id]")}
      ${where}
      ORDER BY p.[data_hora] DESC, p.[id] DESC;
    `);

  return { itens: result.recordset.map(mapPassagem), total, truncado: total > LIMITE_EXPORTACAO_PASSAGENS };
}

/* ==================== Eventos (significado do tipo do bilhete) ==================== */

export type CategoriaEvento = "entrada" | "saida" | "bloqueado" | "funcao" | "outro";

export const CATEGORIAS_EVENTO: CategoriaEvento[] = ["entrada", "saida", "bloqueado", "funcao", "outro"];

export interface EventoCatraca {
  codigo: number;
  descricao: string;
  categoria: CategoriaEvento;
  totalPassagens: number;
  atualizadoEm: string;
  atualizadoPor: string | null;
}

/* Código que já apareceu nas passagens e ainda não tem descrição. */
export interface CodigoSemDescricao {
  codigo: number;
  totalPassagens: number;
  ultimaEm: string;
}

export async function listarEventos(): Promise<{ eventos: EventoCatraca[]; semDescricao: CodigoSemDescricao[] }> {
  const pool = await getSqlServerPool();
  const result = await pool.request().query(`
    SELECT ev.[codigo], ev.[descricao], ev.[categoria],
      (SELECT COUNT(*) FROM dbo.portal_catracas_passagens p WHERE p.[tipo] = ev.[codigo]) AS [total_passagens],
      CONVERT(VARCHAR(33), ev.[atualizado_em], 126) AS [atualizado_em], ev.[atualizado_por]
    FROM dbo.portal_catracas_eventos ev
    ORDER BY ev.[codigo];

    SELECT p.[tipo] AS [codigo], COUNT(*) AS [total_passagens],
      CONVERT(VARCHAR(19), MAX(p.[data_hora]), 126) AS [ultima_em]
    FROM dbo.portal_catracas_passagens p
    WHERE NOT EXISTS (SELECT 1 FROM dbo.portal_catracas_eventos ev WHERE ev.[codigo] = p.[tipo])
    GROUP BY p.[tipo]
    ORDER BY p.[tipo];
  `);

  const [eventos, semDescricao] = result.recordsets as unknown as [
    {
      codigo: number;
      descricao: string;
      categoria: CategoriaEvento;
      total_passagens: number;
      atualizado_em: string;
      atualizado_por: string | null;
    }[],
    { codigo: number; total_passagens: number; ultima_em: string }[],
  ];

  return {
    eventos: eventos.map((row) => ({
      codigo: row.codigo,
      descricao: row.descricao,
      categoria: row.categoria,
      totalPassagens: row.total_passagens,
      atualizadoEm: row.atualizado_em,
      atualizadoPor: row.atualizado_por,
    })),
    semDescricao: semDescricao.map((row) => ({
      codigo: row.codigo,
      totalPassagens: row.total_passagens,
      ultimaEm: row.ultima_em,
    })),
  };
}

function validarCodigoEvento(codigo: number): number {
  if (!Number.isInteger(codigo) || codigo < 0 || codigo > 255) {
    throw new ValidationError("O código do evento vai de 0 a 255.");
  }
  return codigo;
}

/* Cria ou altera a descrição de um código. */
export async function salvarEvento(params: {
  codigo: number;
  descricao: string;
  categoria: string;
  atualizadoPor: string;
}): Promise<void> {
  const codigo = validarCodigoEvento(params.codigo);
  if (!CATEGORIAS_EVENTO.includes(params.categoria as CategoriaEvento)) {
    throw new ValidationError("Categoria de evento inválida.");
  }

  const pool = await getSqlServerPool();
  await pool
    .request()
    .input("codigo", sql.SmallInt, codigo)
    .input("descricao", sql.NVarChar(100), params.descricao)
    .input("categoria", sql.NVarChar(20), params.categoria)
    .input("atualizadoPor", sql.NVarChar(150), params.atualizadoPor)
    .query(`
      MERGE INTO dbo.portal_catracas_eventos AS destino
      USING (SELECT @codigo AS [codigo]) AS origem ON destino.[codigo] = origem.[codigo]
      WHEN MATCHED THEN UPDATE SET
        [descricao] = @descricao, [categoria] = @categoria,
        [atualizado_em] = SYSDATETIME(), [atualizado_por] = @atualizadoPor
      WHEN NOT MATCHED THEN
        INSERT ([codigo], [descricao], [categoria], [atualizado_por])
        VALUES (@codigo, @descricao, @categoria, @atualizadoPor);
    `);
}

/* Só tira a descrição: as passagens com esse código continuam, e ele volta a aparecer como "sem descrição". */
export async function excluirEvento(codigo: number): Promise<void> {
  const pool = await getSqlServerPool();
  await pool
    .request()
    .input("codigo", sql.SmallInt, validarCodigoEvento(codigo))
    .query(`DELETE FROM dbo.portal_catracas_eventos WHERE [codigo] = @codigo;`);
}
