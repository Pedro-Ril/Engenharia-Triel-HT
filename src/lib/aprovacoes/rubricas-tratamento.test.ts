import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { ValidationError } from "@/lib/auth/errors";

import { tratarRubrica } from "./rubricas-tratamento";

const TRACO = `<path d="M450 480 C 550 300, 650 600, 750 420 S 950 380, 1000 450" stroke="#3a3a4a" stroke-width="7" fill="none"/>`;

/* Foto de assinatura: papel acinzentado, caneta fina, assinatura no meio de muita margem. */
async function foto(formato: "png" | "jpeg"): Promise<Uint8Array> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1458" height="877"><rect width="1458" height="877" fill="#ecebe6"/>${TRACO}</svg>`;
  const imagem = sharp(Buffer.from(svg));
  return new Uint8Array(await (formato === "png" ? imagem.png() : imagem.jpeg({ quality: 85 })).toBuffer());
}

async function alphaDosCantos(png: Buffer): Promise<number[]> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
  return [alpha(0, 0), alpha(info.width - 1, 0), alpha(0, info.height - 1), alpha(info.width - 1, info.height - 1)];
}

describe("tratarRubrica", () => {
  it("foto em papel: tira o fundo e recorta rente ao traço", async () => {
    const tratada = await tratarRubrica(await foto("png"));

    /* O traço vai de x≈450 a 1000 e y≈380 a 520: recortado, sobra pouco além disso. */
    expect(tratada.largura).toBeGreaterThan(540);
    expect(tratada.largura).toBeLessThan(600);
    expect(tratada.altura).toBeLessThan(200);
    expect(await alphaDosCantos(tratada.png)).toEqual([0, 0, 0, 0]);

    const metadados = await sharp(tratada.png).metadata();
    expect(metadados.format).toBe("png");
    expect(metadados.hasAlpha).toBe(true);
  });

  it("aceita JPG (foto do celular)", async () => {
    const tratada = await tratarRubrica(await foto("jpeg"));
    expect(tratada.largura).toBeLessThan(600);
    expect(await alphaDosCantos(tratada.png)).toEqual([0, 0, 0, 0]);
  });

  it("PNG já transparente: só recorta, não apaga o traço", async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1458" height="877">${TRACO}</svg>`;
    const tratada = await tratarRubrica(new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer()));
    expect(tratada.largura).toBeLessThan(600);

    const { data } = await sharp(tratada.png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let opacos = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 200) opacos += 1;
    expect(opacos).toBeGreaterThan(1000);
  });

  it("imagem grande sai no máximo com 900 × 300", async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="1000"><path d="M50 900 L 3950 100" stroke="#000" stroke-width="30"/></svg>`;
    const tratada = await tratarRubrica(new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer()));
    expect(tratada.largura).toBeLessThanOrEqual(900);
    expect(tratada.altura).toBeLessThanOrEqual(300);
  });

  it("recusa folha em branco, arquivo que não é imagem e imagem minúscula", async () => {
    const branca = new Uint8Array(
      await sharp({ create: { width: 600, height: 200, channels: 3, background: "#ffffff" } }).png().toBuffer()
    );
    await expect(tratarRubrica(branca)).rejects.toThrow(ValidationError);
    await expect(tratarRubrica(new TextEncoder().encode("não é imagem"))).rejects.toThrow(ValidationError);
    await expect(tratarRubrica(new Uint8Array())).rejects.toThrow(ValidationError);

    const minuscula = new Uint8Array(
      await sharp({ create: { width: 20, height: 10, channels: 3, background: "#000000" } }).png().toBuffer()
    );
    await expect(tratarRubrica(minuscula)).rejects.toThrow(/pequena demais/);
  });
});
