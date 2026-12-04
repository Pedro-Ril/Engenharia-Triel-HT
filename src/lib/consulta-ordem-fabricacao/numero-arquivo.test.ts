import { describe, expect, it } from "vitest";

import { ehPlanilhaDeOrdem, normalizarNumeroDigitado, numerosNoNomeArquivo } from "./numero-arquivo";

describe("numerosNoNomeArquivo", () => {
  it.each([
    ["N.11509 - 19t.06c. - Transportes Edivan Ltda.xlsx", ["11509"]],
    ["Agrosuper .n. 3222.xlsx", ["3222"]],
    ["Sebastião Donizete - n. 2984.xlsm", ["2984"]],
    ["Ciber Equipamentos Rodoviários nº 1113.xlsx", ["1113"]],
    ["Ciber Equip. Rodoviários Ltda.n.135.xlsx", ["135"]],
    ["Agricola Super Ltda. n°2805.xlsx", ["2805"]],
    ["RL Transportes Ltda. N°2656 RT-1436.xlsx", ["2656"]],
    ["Usitec - OSI-6942.xls", ["6942"]],
    ["Agroceres OSI 6230.xls", ["6230"]],
    ["N, 10539 - 20t06c - Elenice Mizusaki.xlsx", ["10539"]],
    ["Transportadora Volare.n.O53.xlsx", ["53"]],
    ["Transporte Martins Borges Ltda. N. TRIEL-2629 RT-1230.xlsx", ["2629"]],
    ["Triel-HT - Car. Aves n. 031 - OSI 5514.xls", ["31", "5514"]],
  ])("%s -> %j", (nome, esperado) => {
    expect(numerosNoNomeArquivo(nome)).toEqual(esperado);
  });

  it("sem marca, aceita só o número no fim do nome", () => {
    expect(numerosNoNomeArquivo("RM transportes - 2517.xlsx")).toEqual(["2517"]);
    expect(numerosNoNomeArquivo("Nutripar Ltda. 284.xlsx")).toEqual(["284"]);
  });

  it("não confunde data, modelo ou número no meio do nome", () => {
    expect(numerosNoNomeArquivo("A-Ordem Fabric.Carroc. Suínos 19.07.07.xls")).toEqual([]);
    expect(numerosNoNomeArquivo("AA - Ordem Fabricação Suínos Alumínio - Atualização 09.09.2022.xlsx")).toEqual([]);
    expect(numerosNoNomeArquivo("Cassio Trasnsportes Ltda.xlsx")).toEqual([]);
    /* "n" no fim de "Edivan" não é marca; com marca, o 1500 do começo não conta. */
    expect(numerosNoNomeArquivo("1500 - Ciber Equipamentos Rodoviários nº 1112.xlsx")).toEqual(["1112"]);
  });

  it("113 não casa com 1113", () => {
    expect(numerosNoNomeArquivo("Copacol - .n.1113.xlsx")).not.toContain("113");
  });
});

describe("normalizarNumeroDigitado", () => {
  it("aceita só dígitos, com ou sem marca, e tira zeros à esquerda", () => {
    expect(normalizarNumeroDigitado(" 11509 ")).toBe("11509");
    expect(normalizarNumeroDigitado("0135")).toBe("135");
    expect(normalizarNumeroDigitado("n. 2984")).toBe("2984");
    expect(normalizarNumeroDigitado("OSI-6942")).toBe("6942");
  });

  it("recusa vazio e texto", () => {
    expect(normalizarNumeroDigitado("")).toBeNull();
    expect(normalizarNumeroDigitado("abc")).toBeNull();
    expect(normalizarNumeroDigitado("12a")).toBeNull();
  });
});

describe("ehPlanilhaDeOrdem", () => {
  it("só planilhas, sem o arquivo de trava do Excel", () => {
    expect(ehPlanilhaDeOrdem("x.xlsx")).toBe(true);
    expect(ehPlanilhaDeOrdem("x.XLS")).toBe(true);
    expect(ehPlanilhaDeOrdem("x.xlsm")).toBe(true);
    expect(ehPlanilhaDeOrdem("x.pdf")).toBe(false);
    expect(ehPlanilhaDeOrdem("~$x.xlsx")).toBe(false);
  });
});
