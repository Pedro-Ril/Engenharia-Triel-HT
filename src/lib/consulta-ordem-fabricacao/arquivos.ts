import "server-only";

import type { Dirent } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";

import { ValidationError } from "@/lib/auth/errors";
import type { ArquivoOrdemFabricacao } from "@/modules/consulta-ordem-fabricacao/types/ordemFabricacao.types";

import { ehPlanilhaDeOrdem, numerosNoNomeArquivo } from "./numero-arquivo";

/*
 * Busca da planilha da OF pelo número, nas pastas dos tipos de produto
 * (com subpastas).
 *
 * Varrer as pastas é a parte cara (~23 mil planilhas em pasta de rede,
 * ~5 s), então a lista de NOMES de cada pasta fica em memória -- nada é
 * convertido nem copiado. A busca responde com a lista guardada e, se ela
 * tiver mais de um minuto, manda reler em segundo plano para a próxima.
 * Quando o número não aparece em lugar nenhum e a lista não é de agora,
 * relê antes de dizer "não encontrado": a OF pode ter acabado de ser criada.
 */

const LISTA_VELHA_APOS_MS = 60 * 1000;
const RELER_SE_VAZIO_APOS_MS = 10 * 1000;
/* Pastas lidas ao mesmo tempo, somando todos os tipos (pasta de rede: poucas de cada vez). */
const LEITURAS_SIMULTANEAS = 12;

interface PlanilhaListada {
  relativo: string;
  nome: string;
  numeros: string[];
}

interface ListaPasta {
  lidaEm: number;
  planilhas: PlanilhaListada[];
}

const listas = new Map<string, ListaPasta>();
const varreduras = new Map<string, Promise<ListaPasta>>();

/* Limita os readdir simultâneos no servidor de arquivos, somando todas as varreduras. */
let leiturasAtivas = 0;
const esperando: (() => void)[] = [];

async function comVaga<T>(tarefa: () => Promise<T>): Promise<T> {
  if (leiturasAtivas >= LEITURAS_SIMULTANEAS) {
    await new Promise<void>((liberar) => esperando.push(liberar));
  }
  leiturasAtivas += 1;
  try {
    return await tarefa();
  } finally {
    leiturasAtivas -= 1;
    esperando.shift()?.();
  }
}

async function varrerPasta(raiz: string): Promise<PlanilhaListada[]> {
  const planilhas: PlanilhaListada[] = [];

  async function lerUma(relativo: string): Promise<void> {
    let entradas: Dirent[];
    try {
      entradas = await comVaga(() => readdir(path.join(raiz, relativo), { withFileTypes: true }));
    } catch (erro) {
      /* A raiz precisa existir; uma subpasta sem permissão só fica de fora. */
      if (relativo === "") throw erro;
      return;
    }

    const subpastas: string[] = [];
    for (const entrada of entradas) {
      const caminho = relativo ? `${relativo}\\${entrada.name}` : entrada.name;
      if (entrada.isDirectory()) {
        subpastas.push(caminho);
      } else if (entrada.isFile() && ehPlanilhaDeOrdem(entrada.name)) {
        planilhas.push({ relativo: caminho, nome: entrada.name, numeros: numerosNoNomeArquivo(entrada.name) });
      }
    }

    await Promise.all(subpastas.map(lerUma));
  }

  await lerUma("");
  return planilhas;
}

/* Relê a pasta; duas chamadas ao mesmo tempo esperam a mesma varredura. */
function reler(raiz: string): Promise<ListaPasta> {
  let varredura = varreduras.get(raiz);
  if (!varredura) {
    varredura = varrerPasta(raiz)
      .then((planilhas) => {
        const nova = { planilhas, lidaEm: Date.now() };
        listas.set(raiz, nova);
        return nova;
      })
      .finally(() => varreduras.delete(raiz));
    varreduras.set(raiz, varredura);
  }
  return varredura;
}

async function listaDaPasta(raiz: string): Promise<ListaPasta> {
  const guardada = listas.get(raiz);
  if (!guardada) return reler(raiz);

  if (Date.now() - guardada.lidaEm > LISTA_VELHA_APOS_MS) {
    reler(raiz).catch((erro) => console.error(`[consulta-ordem-fabricacao] Erro ao reler ${raiz}:`, erro));
  }
  return guardada;
}

async function detalhar(raiz: string, achadas: PlanilhaListada[]): Promise<ArquivoOrdemFabricacao[]> {
  const resultado = await Promise.all(
    achadas.map(async (p): Promise<ArquivoOrdemFabricacao | null> => {
      try {
        const info = await stat(path.join(raiz, p.relativo));
        return {
          arquivo: p.relativo,
          nome: p.nome,
          subpasta: path.dirname(p.relativo) === "." ? "" : path.dirname(p.relativo),
          modificadoEm: info.mtime.toISOString(),
          tamanho: info.size,
        };
      } catch {
        return null; /* apagada/movida depois da varredura */
      }
    })
  );

  return resultado
    .filter((a): a is ArquivoOrdemFabricacao => a !== null)
    .sort((a, b) => b.modificadoEm.localeCompare(a.modificadoEm));
}

/*
 * Chamado quando a tela abre: começa a ler as pastas que ainda não estão
 * em memória (ou estão velhas) enquanto a pessoa digita o número. Não
 * espera nem falha -- a busca de verdade cuida do resto.
 */
export function aquecerListas(pastas: string[]): void {
  for (const pasta of pastas) {
    listaDaPasta(pasta).catch((erro) => console.error(`[consulta-ordem-fabricacao] Erro ao ler ${pasta}:`, erro));
  }
}

export interface PastaDeTipo {
  id: string;
  nome: string;
  pasta: string;
}

export interface ResultadoPorTipo {
  tipoId: string;
  tipoNome: string;
  arquivos: ArquivoOrdemFabricacao[];
}

/*
 * As planilhas do número em todos os tipos, só os tipos onde ele aparece
 * (na ordem recebida). Um tipo cuja pasta não abre não derruba a busca nos
 * outros -- só fica de fora e vai para o log.
 */
export async function buscarPlanilhasDoNumero(tipos: PastaDeTipo[], numero: string): Promise<ResultadoPorTipo[]> {
  async function procurar(forcar: boolean) {
    return Promise.all(
      tipos.map(async (tipo) => {
        try {
          const lista = forcar ? await reler(tipo.pasta) : await listaDaPasta(tipo.pasta);
          return { tipo, lista, achadas: lista.planilhas.filter((p) => p.numeros.includes(numero)) };
        } catch (erro) {
          console.error(`[consulta-ordem-fabricacao] Pasta do tipo "${tipo.nome}" não abriu:`, erro);
          return { tipo, lista: null, achadas: [] as PlanilhaListada[] };
        }
      })
    );
  }

  let encontrados = await procurar(false);
  const nenhum = encontrados.every((e) => e.achadas.length === 0);
  const algumaVelha = encontrados.some((e) => e.lista && Date.now() - e.lista.lidaEm > RELER_SE_VAZIO_APOS_MS);
  if (nenhum && algumaVelha) encontrados = await procurar(true);

  const resultado = await Promise.all(
    encontrados
      .filter((e) => e.achadas.length > 0)
      .map(async (e) => ({ tipoId: e.tipo.id, tipoNome: e.tipo.nome, arquivos: await detalhar(e.tipo.pasta, e.achadas) }))
  );

  return resultado.filter((r) => r.arquivos.length > 0);
}

/*
 * Caminho absoluto de uma planilha pedida pelo navegador, garantindo que
 * ela está DENTRO da pasta do tipo ("..\..\outra pasta" é recusado) e que
 * é mesmo uma planilha.
 */
export async function resolverPlanilha(raiz: string, arquivo: string): Promise<{ caminho: string; nome: string }> {
  const raizNormalizada = path.resolve(raiz);
  const caminho = path.resolve(raizNormalizada, arquivo);
  const dentro = caminho.toLowerCase().startsWith(`${raizNormalizada.toLowerCase()}${path.sep}`);
  const nome = path.basename(caminho);

  if (!dentro || !ehPlanilhaDeOrdem(nome)) {
    throw new ValidationError("Arquivo inválido.");
  }

  try {
    const info = await stat(caminho);
    if (!info.isFile()) throw new Error("não é arquivo");
  } catch {
    throw new ValidationError("A planilha não foi encontrada. Ela pode ter sido movida ou renomeada; busque de novo.");
  }

  return { caminho, nome };
}
