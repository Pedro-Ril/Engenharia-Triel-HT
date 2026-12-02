import { describe, expect, it } from "vitest";

import type { OrdemProducaoResumo } from "@/modules/ordem-producao/types/ordemProducao.types";
import { montarOrdensEncontradas, type LinhaEstrutura } from "./estrutura-equipamento";

function linha(
  numOrdem: string,
  numOrdemPai: string | null,
  nivel: number,
  codItem: string,
  extra: Partial<Omit<LinhaEstrutura, "ordem">> = {}
): LinhaEstrutura {
  return {
    ordem: { numOrdem, codItem, descItem: `Item ${codItem}`, situacao: "ABERTA" } as OrdemProducaoResumo,
    numOrdemPai,
    nivel,
    paiForaDaArvore: false,
    compartilhada: false,
    bateCodItem: false,
    ...extra,
  };
}

describe("montarOrdensEncontradas", () => {
  /* Recorte do equipamento 1104 (empresa 2): chassi → ... → 150378 no nível 3 aqui. */
  const estrutura = [
    linha("5515237", null, 0, "154373"),
    linha("5515269", "5515237", 1, "150472"),
    linha("5515246", "5515269", 2, "150500"),
    linha("5515314", "5515246", 3, "150378", { bateCodItem: true }),
    linha("5515238", null, 0, "298385"),
  ];

  it("monta o caminho da raiz até a OP do item", () => {
    const [achada, ...resto] = montarOrdensEncontradas(estrutura, ["5515314"]);
    expect(resto).toHaveLength(0);
    expect(achada.numOrdem).toBe("5515314");
    expect(achada.nivel).toBe(3);
    expect(achada.caminho.map((p) => p.numOrdem)).toEqual(["5515237", "5515269", "5515246", "5515314"]);
    expect(achada.outrosPaisNaEstrutura).toBe(0);
    expect(achada.compartilhada).toBe(false);
  });

  it("sem a lista do ERP, usa o bate_cod_item das linhas", () => {
    expect(montarOrdensEncontradas(estrutura).map((o) => o.numOrdem)).toEqual(["5515314"]);
  });

  it("OP com dois pais: uma entrada só, pelo caminho mais curto, contando o outro pai", () => {
    const linhas = [
      linha("1", null, 0, "RAIZ"),
      linha("2", "1", 1, "A"),
      linha("3", "2", 2, "B"),
      linha("9", "3", 3, "ALVO", { bateCodItem: true }),
      linha("9", "1", 1, "ALVO", { bateCodItem: true }),
    ];
    const [achada, ...resto] = montarOrdensEncontradas(linhas);
    expect(resto).toHaveLength(0);
    expect(achada.nivel).toBe(1);
    expect(achada.caminho.map((p) => p.numOrdem)).toEqual(["1", "9"]);
    expect(achada.outrosPaisNaEstrutura).toBe(1);
  });

  it("marca compartilhada quando alguma linha da OP atende fora do equipamento", () => {
    const linhas = [
      linha("1", null, 0, "RAIZ"),
      linha("5", "1", 1, "ALVO", { bateCodItem: true, paiForaDaArvore: true }),
    ];
    expect(montarOrdensEncontradas(linhas)[0].compartilhada).toBe(true);
  });

  it("várias OPs do item: mais perto da raiz primeiro", () => {
    const linhas = [
      linha("1", null, 0, "RAIZ"),
      linha("2", "1", 1, "X"),
      linha("30", "2", 2, "15038A", { bateCodItem: true }),
      linha("20", "1", 1, "15038B", { bateCodItem: true }),
      linha("10", "1", 1, "15038C", { bateCodItem: true }),
    ];
    expect(montarOrdensEncontradas(linhas).map((o) => o.numOrdem)).toEqual(["10", "20", "30"]);
  });

  it("não entra em laço com ciclo nem quebra com pai ausente", () => {
    const linhas = [
      linha("1", "2", 1, "A", { bateCodItem: true }),
      linha("2", "1", 2, "B"),
      linha("7", "999", 1, "C", { bateCodItem: true }),
    ];
    const resultado = montarOrdensEncontradas(linhas);
    expect(resultado.find((o) => o.numOrdem === "1")?.caminho.map((p) => p.numOrdem)).toEqual(["2", "1"]);
    expect(resultado.find((o) => o.numOrdem === "7")?.caminho.map((p) => p.numOrdem)).toEqual(["7"]);
  });
});
