import { describe, expect, it } from "vitest";

import {
  candidatosNomePasta,
  escolherPastaAutomatica,
  nomeArquivoSeguro,
  nomeComSufixo,
  nomePastaDoEnvio,
  nomePastaValido,
} from "./home-nomes";

/* Amostra de nomes reais de \\SERVIDORGERAL\homes. */
const PASTAS = ["#recycle", "Alice Pedroso", "Almox", "Alisson Conceição", "Daniel Rill", "Pedro Ril", "Pedro Rangel"];

describe("candidatosNomePasta / escolherPastaAutomatica", () => {
  it("primeiro nome + sobrenome acha a pasta quando o nome de exibição tem nome do meio", () => {
    const candidatos = candidatosNomePasta({ nome: "Pedro Henrique", sobrenome: "Ril", nomeExibicao: "Pedro Henrique Ril" });
    expect(escolherPastaAutomatica(candidatos, PASTAS)).toBe("Pedro Ril");
  });

  it("compara sem acento e sem caixa, devolvendo o nome real da pasta", () => {
    const candidatos = candidatosNomePasta({ nome: "Alisson", sobrenome: "Conceicao", nomeExibicao: null });
    expect(escolherPastaAutomatica(candidatos, PASTAS)).toBe("Alisson Conceição");
  });

  it("usa o nome de exibição quando não há nome/sobrenome no AD", () => {
    const candidatos = candidatosNomePasta({ nome: null, sobrenome: null, nomeExibicao: "Daniel Rill" });
    expect(escolherPastaAutomatica(candidatos, PASTAS)).toBe("Daniel Rill");
  });

  it("nunca casa por uma palavra só (pasta genérica)", () => {
    const candidatos = candidatosNomePasta({ nome: "Almox", sobrenome: null, nomeExibicao: "Almox" });
    expect(candidatos).toEqual([]);
    expect(escolherPastaAutomatica(candidatos, PASTAS)).toBeNull();
  });

  it("não acha pasta de outra pessoa com o mesmo primeiro nome", () => {
    const candidatos = candidatosNomePasta({ nome: "Pedro", sobrenome: "Provin", nomeExibicao: "Pedro Provin" });
    expect(escolherPastaAutomatica(candidatos, PASTAS)).toBeNull();
  });

  it("pastas ambíguas (mesmo nome sem acento) não valem no automático", () => {
    const candidatos = candidatosNomePasta({ nome: "Joao", sobrenome: "Silva", nomeExibicao: null });
    expect(escolherPastaAutomatica(candidatos, ["João Silva", "Joao Silva"])).toBeNull();
  });
});

describe("nomePastaValido", () => {
  it("aceita só filho direto", () => {
    expect(nomePastaValido("Pedro Ril")).toBe(true);
    expect(nomePastaValido("..")).toBe(false);
    expect(nomePastaValido("Pedro Ril\\..\\Outro")).toBe(false);
    expect(nomePastaValido("a/b")).toBe(false);
    expect(nomePastaValido("#recycle")).toBe(false);
    expect(nomePastaValido("")).toBe(false);
  });
});

describe("nomeArquivoSeguro", () => {
  it("tira pasta, caracteres proibidos e ponto no fim", () => {
    expect(nomeArquivoSeguro("C:\\fakepath\\relatório.pdf")).toBe("relatório.pdf");
    expect(nomeArquivoSeguro("../../segredo.txt")).toBe("segredo.txt");
    expect(nomeArquivoSeguro('a<b>c:"d|e?.txt')).toBe("a_b_c__d_e_.txt");
    expect(nomeArquivoSeguro("nome. ")).toBe("nome");
    expect(nomeArquivoSeguro("CON.txt")).toBe("_CON.txt");
    expect(nomeArquivoSeguro("...")).toBe("arquivo");
  });

  it("encurta nome enorme mantendo a extensão", () => {
    const nome = nomeArquivoSeguro(`${"x".repeat(300)}.step`);
    expect(nome.length).toBe(200);
    expect(nome.endsWith(".step")).toBe(true);
  });
});

describe("nomeComSufixo / nomePastaDoEnvio", () => {
  it("numera antes da extensão", () => {
    expect(nomeComSufixo("a.pdf", 1)).toBe("a.pdf");
    expect(nomeComSufixo("a.pdf", 2)).toBe("a (2).pdf");
    expect(nomeComSufixo("LEIAME", 3)).toBe("LEIAME (3)");
    expect(nomeComSufixo(".env", 2)).toBe(".env (2)");
  });

  it("pasta do envio na hora de Brasília", () => {
    expect(nomePastaDoEnvio(new Date("2026-12-03T17:05:09Z"))).toBe("2026-12-03 14-05-09");
    expect(nomePastaDoEnvio(new Date("2026-12-04T02:30:00Z"))).toBe("2026-12-03 23-30-00");
  });
});
