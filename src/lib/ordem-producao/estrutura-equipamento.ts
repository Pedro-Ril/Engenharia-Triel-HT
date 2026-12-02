import type {
  OrdemNaEstrutura,
  OrdemProducaoResumo,
  PassoCaminho,
} from "@/modules/ordem-producao/types/ordemProducao.types";

/*
 * Estrutura de OPs de um equipamento, como a API do ERP devolve
 * (/api/ordem-producao/equipamento/{n}): uma linha por ARESTA pai → filha,
 * em pré-ordem. Uma OP que atende a mais de um pai aparece uma vez por pai
 * (a subárvore dela só na primeira). Aqui vira o que a tela precisa: as
 * OPs do item procurado, cada uma com o caminho desde a raiz -- em vez de
 * mandar as até 3.000 linhas para o navegador (celular).
 */

export interface LinhaEstrutura {
  ordem: OrdemProducaoResumo;
  numOrdemPai: string | null;
  /* Menor distância até uma raiz (0 = raiz). */
  nivel: number | null;
  paiForaDaArvore: boolean;
  compartilhada: boolean;
  bateCodItem: boolean;
}

/* Profundidade máxima ao subir pelos pais (a maior estrutura real tem 13 níveis). */
const MAX_PASSOS = 200;

function passo(linha: LinhaEstrutura): PassoCaminho {
  return {
    numOrdem: linha.ordem.numOrdem,
    codItem: linha.ordem.codItem,
    descItem: linha.ordem.descItem,
    situacao: linha.ordem.situacao,
    nivel: linha.nivel,
  };
}

function nivelOrdenavel(nivel: number | null): number {
  return nivel ?? Number.MAX_SAFE_INTEGER;
}

/*
 * `codigosQueBatem`: os num_ordem que o ERP marcou (ordens_bate_cod_item);
 * vazio = usa o bate_cod_item de cada linha.
 */
export function montarOrdensEncontradas(linhas: LinhaEstrutura[], codigosQueBatem: string[] = []): OrdemNaEstrutura[] {
  /* Por OP: todas as linhas (uma por pai) e a de menor nível -- o caminho mais curto até a raiz. */
  const porOrdem = new Map<string, LinhaEstrutura[]>();
  for (const linha of linhas) {
    const numOrdem = linha.ordem.numOrdem;
    if (!numOrdem) continue;
    const doMesmo = porOrdem.get(numOrdem);
    if (doMesmo) doMesmo.push(linha);
    else porOrdem.set(numOrdem, [linha]);
  }
  const maisProxima = new Map<string, LinhaEstrutura>();
  for (const [numOrdem, doMesmo] of porOrdem) {
    maisProxima.set(
      numOrdem,
      doMesmo.reduce((a, b) => (nivelOrdenavel(b.nivel) < nivelOrdenavel(a.nivel) ? b : a))
    );
  }

  const alvo = new Set(
    codigosQueBatem.length ? codigosQueBatem : linhas.filter((l) => l.bateCodItem).map((l) => l.ordem.numOrdem)
  );

  const encontradas: OrdemNaEstrutura[] = [];
  for (const numOrdem of alvo) {
    const linha = maisProxima.get(numOrdem);
    if (!linha) continue;

    const caminho: PassoCaminho[] = [passo(linha)];
    const vistos = new Set([numOrdem]);
    let atual = linha;
    while (atual.numOrdemPai && caminho.length < MAX_PASSOS) {
      const pai = maisProxima.get(atual.numOrdemPai);
      /* Pai fora da lista ou ciclo: o caminho para aqui (o ERP já corta ciclos; é só defesa). */
      if (!pai || vistos.has(pai.ordem.numOrdem)) break;
      vistos.add(pai.ordem.numOrdem);
      caminho.push(passo(pai));
      atual = pai;
    }
    caminho.reverse();

    const doMesmo = porOrdem.get(numOrdem) ?? [];
    const paisNaEstrutura = new Set(doMesmo.map((l) => l.numOrdemPai).filter(Boolean));

    encontradas.push({
      ...linha.ordem,
      nivel: linha.nivel,
      caminho,
      outrosPaisNaEstrutura: Math.max(0, paisNaEstrutura.size - 1),
      compartilhada: doMesmo.some((l) => l.compartilhada || l.paiForaDaArvore),
    });
  }

  /* Mais perto da raiz primeiro; empate pela OP. */
  return encontradas.sort(
    (a, b) =>
      nivelOrdenavel(a.nivel) - nivelOrdenavel(b.nivel) ||
      a.numOrdem.localeCompare(b.numOrdem, "pt-BR", { numeric: true })
  );
}
