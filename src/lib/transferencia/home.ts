import "server-only";

import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";

import { getConfiguracaoAd } from "@/lib/auth/configuracao-ad";
import { ValidationError } from "@/lib/auth/errors";
import { buscarNomesPessoaisNoDiretorio } from "@/lib/auth/ldap";
import type { NomesPessoaisAd } from "@/lib/auth/ldap";
import { getSqlServerPool, sql } from "@/lib/database/sql-server";

import {
  SUBPASTA_TRANSFERENCIAS,
  candidatosNomePasta,
  escolherPastaAutomatica,
  nomeComSufixo,
  nomePastaDoEnvio,
  nomePastaValido,
} from "./home-nomes";
import { buscarConfigTransferencia } from "./transferencia-config";

/*
 * Envio para a pasta pessoal (home) do usuário, em vez de gerar link.
 *
 * As homes ficam no NAS (\\SERVIDORGERAL\homes, configurável em
 * Administração → Configurações → Transferência de Arquivos), uma pasta
 * por pessoa com o nome da conta do NAS ("Pedro Ril"), não o login do
 * AD. O portal acha a pasta pelo nome do AD (ver home-nomes.ts); quando
 * não acha, o administrador vincula à mão. O caminho nunca vem do
 * navegador -- é sempre resolvido aqui a partir do usuário logado.
 *
 * Quem grava é a conta com que o portal roda: ela precisa de permissão
 * de escrita nas homes de todos.
 */

export type OrigemPastaHome = "manual" | "automatico";

export interface PastaHome {
  nome: string;
  /* Caminho da subpasta onde os envios caem (home + "Transferências Portal"). */
  caminhoDestino: string;
  origem: OrigemPastaHome;
}

export type SituacaoHome =
  | { configurado: false }
  | {
      configurado: true;
      salvarNaHome: boolean;
      pasta: PastaHome | null;
      /* Por que não há pasta: não achou pelo nome, vínculo aponta pra pasta que sumiu, ou falha ao ler o NAS. */
      aviso: string | null;
    };

const CACHE_PASTAS_MS = 5 * 60_000;
const CACHE_NOMES_AD_MS = 30 * 60_000;

let cachePastas: { base: string; pastas: string[]; lidoEm: number } | null = null;
const cacheNomesAd = new Map<string, { nomes: NomesPessoaisAd | null; lidoEm: number }>();

export async function listarPastasHome(base: string, ignorarCache = false): Promise<string[]> {
  if (!ignorarCache && cachePastas && cachePastas.base === base && Date.now() - cachePastas.lidoEm < CACHE_PASTAS_MS) {
    return cachePastas.pastas;
  }

  const entradas = await readdir(base, { withFileTypes: true });
  const pastas = entradas
    .filter((entrada) => entrada.isDirectory() && nomePastaValido(entrada.name))
    .map((entrada) => entrada.name)
    .sort((a, b) => a.localeCompare(b, "pt-BR"));

  cachePastas = { base, pastas, lidoEm: Date.now() };
  return pastas;
}

/* Nomes do AD de vários usuários; quem não for achado vem como null. Em lotes, pra não montar um filtro LDAP gigante. */
async function nomesAdDe(samAccountNames: string[]): Promise<Map<string, NomesPessoaisAd | null>> {
  const resultado = new Map<string, NomesPessoaisAd | null>();
  const faltando: string[] = [];

  for (const sam of samAccountNames) {
    const chave = sam.toLowerCase();
    const emCache = cacheNomesAd.get(chave);
    if (emCache && Date.now() - emCache.lidoEm < CACHE_NOMES_AD_MS) {
      resultado.set(chave, emCache.nomes);
    } else {
      faltando.push(sam);
    }
  }

  if (faltando.length === 0) return resultado;

  const config = await getConfiguracaoAd();
  if (!config) {
    for (const sam of faltando) resultado.set(sam.toLowerCase(), null);
    return resultado;
  }

  for (let inicio = 0; inicio < faltando.length; inicio += 100) {
    const lote = faltando.slice(inicio, inicio + 100);
    const achados = await buscarNomesPessoaisNoDiretorio(config, lote);
    for (const sam of lote) {
      const chave = sam.toLowerCase();
      const nomes = achados.get(chave) ?? null;
      cacheNomesAd.set(chave, { nomes, lidoEm: Date.now() });
      resultado.set(chave, nomes);
    }
  }

  return resultado;
}

function pastaAutomatica(nomes: NomesPessoaisAd | null, nomeExibicaoPortal: string, pastas: string[]): string | null {
  const candidatos = candidatosNomePasta(
    nomes ?? { nome: null, sobrenome: null, nomeExibicao: nomeExibicaoPortal }
  );
  return escolherPastaAutomatica(candidatos, pastas);
}

interface PreferenciaRow {
  salvar_na_home: boolean;
  pasta_vinculada: string | null;
}

async function buscarPreferencia(usuarioId: string): Promise<PreferenciaRow | null> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("usuarioId", sql.UniqueIdentifier, usuarioId)
    .query<PreferenciaRow>(`
      SELECT CAST([salvar_na_home] AS BIT) AS [salvar_na_home], [pasta_vinculada]
      FROM dbo.portal_transferencia_home_usuarios
      WHERE [usuario_id] = @usuarioId;
    `);
  return result.recordset[0] ?? null;
}

function caminhoDestino(base: string, nomePasta: string): string {
  return path.join(base, nomePasta, SUBPASTA_TRANSFERENCIAS);
}

export async function situacaoHomeDoUsuario(usuario: {
  id: string;
  samAccountName: string;
  nomeExibicao: string;
}): Promise<SituacaoHome> {
  const config = await buscarConfigTransferencia();
  const base = config.pastaHomes;
  if (!base) return { configurado: false };

  const preferencia = await buscarPreferencia(usuario.id);
  const salvarNaHome = preferencia?.salvar_na_home ?? false;

  let pastas: string[];
  try {
    pastas = await listarPastasHome(base);
  } catch (error) {
    console.error("Erro ao listar as pastas pessoais:", error);
    return {
      configurado: true,
      salvarNaHome,
      pasta: null,
      aviso: "Não foi possível acessar as pastas pessoais no servidor agora. Tente de novo em instantes.",
    };
  }

  if (preferencia?.pasta_vinculada) {
    const vinculada = preferencia.pasta_vinculada;
    if (pastas.includes(vinculada)) {
      return {
        configurado: true,
        salvarNaHome,
        pasta: { nome: vinculada, caminhoDestino: caminhoDestino(base, vinculada), origem: "manual" },
        aviso: null,
      };
    }
    return {
      configurado: true,
      salvarNaHome,
      pasta: null,
      aviso: `A pasta vinculada a você ("${vinculada}") não existe mais no servidor. Peça ao TI para revisar o vínculo.`,
    };
  }

  let nomes: NomesPessoaisAd | null = null;
  try {
    nomes = (await nomesAdDe([usuario.samAccountName])).get(usuario.samAccountName.toLowerCase()) ?? null;
  } catch (error) {
    /* Sem AD, ainda dá pra tentar pelo nome de exibição gravado no portal. */
    console.error("Erro ao buscar o nome do usuário no AD:", error);
  }

  const automatica = pastaAutomatica(nomes, usuario.nomeExibicao, pastas);
  if (!automatica) {
    return {
      configurado: true,
      salvarNaHome,
      pasta: null,
      aviso: "Não encontramos a sua pasta pessoal no servidor. Peça ao TI para vincular a sua pasta.",
    };
  }

  return {
    configurado: true,
    salvarNaHome,
    pasta: { nome: automatica, caminhoDestino: caminhoDestino(base, automatica), origem: "automatico" },
    aviso: null,
  };
}

export async function salvarPreferenciaHome(usuarioId: string, salvarNaHome: boolean): Promise<void> {
  const pool = await getSqlServerPool();
  await pool
    .request()
    .input("usuarioId", sql.UniqueIdentifier, usuarioId)
    .input("salvar", sql.Bit, salvarNaHome)
    .query(`
      MERGE dbo.portal_transferencia_home_usuarios WITH (HOLDLOCK) AS destino
      USING (SELECT @usuarioId AS [usuario_id]) AS origem
        ON destino.[usuario_id] = origem.[usuario_id]
      WHEN MATCHED THEN
        UPDATE SET [salvar_na_home] = @salvar, [atualizado_em] = SYSDATETIME()
      WHEN NOT MATCHED THEN
        INSERT ([usuario_id], [salvar_na_home]) VALUES (@usuarioId, @salvar);
    `);
}

/*
 * Cria a pasta deste envio: <home>\Transferências Portal\2026-12-03 14-35-12.
 * Dois envios no mesmo segundo ganham " (2)", " (3)"... -- mkdir sem
 * `recursive` falha com EEXIST, então nunca reaproveita uma pasta.
 */
export async function criarPastaDoEnvio(caminhoDestinoHome: string): Promise<string> {
  await mkdir(caminhoDestinoHome, { recursive: true });

  const nomeBase = nomePastaDoEnvio(new Date());
  for (let numero = 1; numero <= 50; numero += 1) {
    const caminho = path.join(caminhoDestinoHome, nomeComSufixo(nomeBase, numero));
    try {
      await mkdir(caminho);
      return caminho;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }

  throw new Error("Não foi possível criar uma pasta nova para o envio.");
}

/* ---------- Administração: vínculo manual das pastas ---------- */

export interface VinculoHomeUsuario {
  usuarioId: string;
  samAccountName: string;
  nomeExibicao: string;
  departamento: string | null;
  pastaAutomatica: string | null;
  pastaVinculada: string | null;
  /* Vínculo manual que aponta para uma pasta que não existe mais. */
  vinculoQuebrado: boolean;
  salvarNaHome: boolean;
}

export interface VinculosHome {
  pastaHomes: string;
  pastas: string[];
  usuarios: VinculoHomeUsuario[];
}

export async function listarVinculosHome(): Promise<VinculosHome | null> {
  const config = await buscarConfigTransferencia();
  const base = config.pastaHomes;
  if (!base) return null;

  let pastas: string[];
  try {
    pastas = await listarPastasHome(base, true);
  } catch (error) {
    console.error("Erro ao listar as pastas pessoais:", error);
    throw new ValidationError(`Não foi possível ler a pasta "${base}". Confira o caminho e a permissão do servidor do portal.`);
  }

  const pool = await getSqlServerPool();
  const result = await pool.request().query<{
    id: string;
    sam_account_name: string;
    nome_exibicao: string;
    departamento: string | null;
    salvar_na_home: boolean | null;
    pasta_vinculada: string | null;
  }>(`
    SELECT
      CONVERT(VARCHAR(36), u.[id]) AS [id],
      u.[sam_account_name],
      u.[nome_exibicao],
      u.[departamento],
      CAST(h.[salvar_na_home] AS BIT) AS [salvar_na_home],
      h.[pasta_vinculada]
    FROM dbo.portal_usuarios u
    LEFT JOIN dbo.portal_transferencia_home_usuarios h ON h.[usuario_id] = u.[id]
    WHERE u.[ativo] = 1
    ORDER BY u.[nome_exibicao];
  `);

  let nomes = new Map<string, NomesPessoaisAd | null>();
  try {
    nomes = await nomesAdDe(result.recordset.map((row) => row.sam_account_name));
  } catch (error) {
    console.error("Erro ao buscar nomes no AD para o vínculo de pastas pessoais:", error);
  }

  return {
    pastaHomes: base,
    pastas,
    usuarios: result.recordset.map((row) => ({
      usuarioId: row.id,
      samAccountName: row.sam_account_name,
      nomeExibicao: row.nome_exibicao,
      departamento: row.departamento,
      pastaAutomatica: pastaAutomatica(nomes.get(row.sam_account_name.toLowerCase()) ?? null, row.nome_exibicao, pastas),
      pastaVinculada: row.pasta_vinculada,
      vinculoQuebrado: Boolean(row.pasta_vinculada && !pastas.includes(row.pasta_vinculada)),
      salvarNaHome: Boolean(row.salvar_na_home),
    })),
  };
}

/* `pasta` null = volta ao automático. */
export async function vincularPastaHome(usuarioId: string, pasta: string | null, vinculadaPor: string): Promise<void> {
  if (pasta !== null) {
    const config = await buscarConfigTransferencia();
    if (!config.pastaHomes) throw new ValidationError("Configure a pasta das homes antes de vincular.");
    if (!nomePastaValido(pasta)) throw new ValidationError("Nome de pasta inválido.");
    const pastas = await listarPastasHome(config.pastaHomes, true);
    if (!pastas.includes(pasta)) throw new ValidationError(`A pasta "${pasta}" não existe em ${config.pastaHomes}.`);
  }

  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("usuarioId", sql.UniqueIdentifier, usuarioId)
    .input("pasta", sql.NVarChar(260), pasta)
    .input("por", sql.NVarChar(150), pasta ? vinculadaPor : null)
    .query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.portal_usuarios WHERE [id] = @usuarioId)
      BEGIN
        SELECT 0 AS [ok];
        RETURN;
      END;

      MERGE dbo.portal_transferencia_home_usuarios WITH (HOLDLOCK) AS destino
      USING (SELECT @usuarioId AS [usuario_id]) AS origem
        ON destino.[usuario_id] = origem.[usuario_id]
      WHEN MATCHED THEN
        UPDATE SET [pasta_vinculada] = @pasta, [vinculada_por] = @por, [atualizado_em] = SYSDATETIME()
      WHEN NOT MATCHED THEN
        INSERT ([usuario_id], [pasta_vinculada], [vinculada_por]) VALUES (@usuarioId, @pasta, @por);

      SELECT 1 AS [ok];
    `);

  if (!result.recordset[0]?.ok) throw new ValidationError("Usuário não encontrado.");
}
