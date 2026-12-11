import { describe, expect, it } from "vitest";

import {
  bcdParaCartao,
  cartaoParaBcd,
  decodificarBilhetes,
  decodificarListaAcesso,
  decodificarListaBiometria,
  embaralharCredencial,
  hashDigitais,
  montarRegistroBiometria,
  normalizarCartao,
  registroParaEnvio,
  TAMANHO_ENVIO_BIOMETRIA,
  templateDeHexSia,
  templateValido,
} from "./topdata-protocolo";

/* Template sintético (não é digital de ninguém): bytes pseudoaleatórios + soma nos 2 últimos. */
function templateSintetico(semente: number): Buffer {
  const t = Buffer.alloc(498);
  t[0] = 0x04;
  let x = semente;
  for (let i = 1; i < 440; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    t[i] = x & 0xff;
  }
  let soma = 0;
  for (let i = 0; i < 496; i++) soma += t[i];
  t.writeUInt16LE(soma & 0xffff, 496);
  return t;
}

/* Implementação copiada da página da catraca (CryptoService.cripto), para comparar. */
function criptoDaPagina(texto: string): string {
  let e = 0;
  let n = 3535;
  let s = "";
  for (let i = 0; i < texto.length; i++) {
    e = texto.charCodeAt(i);
    e ^= n / 256;
    e ^= n % 256;
    s += Math.floor(e / 16).toString(16).toUpperCase() + (e % 16).toString(16).toUpperCase();
    n = (19436 * n) % 43117;
  }
  return s;
}

describe("embaralharCredencial", () => {
  it("gera o mesmo que a página da catraca", () => {
    for (const texto of ["admin", "Senha@123", "", "çãé"]) {
      expect(embaralharCredencial(texto)).toBe(criptoDaPagina(texto));
    }
  });
});

describe("cartão", () => {
  it("normaliza e converte para BCD e de volta", () => {
    expect(normalizarCartao("08476999")).toBe("8476999");
    expect(normalizarCartao("0")).toBe("0");
    expect(cartaoParaBcd("8476999").toString("hex")).toBe("0000000008476999");
    expect(bcdParaCartao(Buffer.from("0000000008476999", "hex"))).toBe("8476999");
  });

  it("recusa cartão com letras ou mais de 16 dígitos", () => {
    expect(() => normalizarCartao("12A4")).toThrow();
    expect(() => normalizarCartao("12345678901234567")).toThrow();
  });
});

describe("template", () => {
  it("confere a soma dos 2 últimos bytes", () => {
    const t = templateSintetico(1);
    expect(templateValido(t)).toBe(true);
    const corrompido = Buffer.from(t);
    corrompido[10] ^= 0xff;
    expect(templateValido(corrompido)).toBe(false);
  });

  it("lê o hexadecimal do SIA", () => {
    const t = templateSintetico(2);
    expect(templateDeHexSia(t.toString("hex"))?.equals(t)).toBe(true);
    expect(templateDeHexSia(t.toString("hex").slice(2))).toBeNull();
    expect(templateDeHexSia(null)).toBeNull();
  });
});

describe("montarRegistroBiometria", () => {
  it("monta o cabeçalho como a catraca (1 dedo)", () => {
    const t1 = templateSintetico(3);
    const r = montarRegistroBiometria("12345678", [t1]);

    expect(r.length).toBe(570);
    expect(r.subarray(0, 4).toString("hex")).toBe("5555aaaa");
    /* cartão 0000000012345678 em BCD, +1 em cada byte */
    expect(r.subarray(5, 13).toString("hex")).toBe("0101010113355779");
    expect(r.readUInt16BE(48)).toBe(502);
    expect(r.readUInt16BE(50)).toBe(0);
    expect(r.subarray(70, 72).toString("hex")).toBe("1000");
    expect(r.subarray(72, 570).equals(t1)).toBe(true);
  });

  it("monta dois dedos em blocos de 502 bytes", () => {
    const t1 = templateSintetico(4);
    const t2 = templateSintetico(5);
    const r = montarRegistroBiometria("8476999", [t1, t2]);

    expect(r.length).toBe(1072);
    expect(r.readUInt16BE(48)).toBe(502);
    expect(r.readUInt16BE(50)).toBe(502);
    expect(r.subarray(570, 574).toString("hex")).toBe("00001000");
    expect(r.subarray(72, 570).equals(t1)).toBe(true);
    expect(r.subarray(574, 1072).equals(t2)).toBe(true);
    expect(registroParaEnvio(r).length).toBe(TAMANHO_ENVIO_BIOMETRIA);
  });

  it("recusa template inválido ou mais de 2 dedos", () => {
    const t = templateSintetico(6);
    expect(() => montarRegistroBiometria("1", [t, t, t])).toThrow();
    expect(() => montarRegistroBiometria("1", [])).toThrow();
    expect(() => montarRegistroBiometria("1", [Buffer.alloc(10)])).toThrow();
  });

  it("hash muda quando a digital muda", () => {
    const a = templateSintetico(7);
    const b = templateSintetico(8);
    expect(hashDigitais([])).toBeNull();
    expect(hashDigitais([a])).not.toBe(hashDigitais([b]));
    expect(hashDigitais([a, b])).toBe(hashDigitais([a, b]));
  });
});

describe("listas lidas da catraca", () => {
  it("lista de acesso (formato livre)", () => {
    const dados = Buffer.from("0100000000000008267333650001000000000847699965", "hex");
    expect(decodificarListaAcesso(dados)).toEqual([
      { posicao: 0, cartao: "8267333", horario: 101 },
      { posicao: 1, cartao: "8476999", horario: 101 },
    ]);
    expect(decodificarListaAcesso(Buffer.alloc(0))).toEqual([]);
  });

  it("lista de biometrias", () => {
    const dados = Buffer.from("00000000000000000847699901", "hex");
    expect(decodificarListaBiometria(dados)).toEqual({
      pacoteAtual: 0,
      totalPacotes: 0,
      registros: [{ id: 0, cartao: "8476999" }],
    });
  });

  it("bilhetes, pulando posição vazia (tipo 255)", () => {
    const bilhete = (id: number, tipo: number, cartaoHex: string) =>
      Buffer.concat([
        Buffer.from([id >> 8, id & 0xff, tipo, 11, 12, 26, 14, 36]),
        Buffer.from(cartaoHex, "hex"),
        Buffer.from([0, 0]),
      ]);

    const dados = Buffer.concat([
      Buffer.from([1]),
      bilhete(41, 11, "0000000008476999"),
      bilhete(42, 255, "0000000000000000"),
      bilhete(43, 10, "0000000008267333"),
    ]);

    expect(decodificarBilhetes(dados)).toEqual([
      { id: 41, tipo: 11, dataHora: "2026-12-11T14:36:00", cartao: "8476999" },
      { id: 43, tipo: 10, dataHora: "2026-12-11T14:36:00", cartao: "8267333" },
    ]);
  });
});
