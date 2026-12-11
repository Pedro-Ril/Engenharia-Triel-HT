import "server-only";

import sharp from "sharp";

import { ValidationError } from "@/lib/auth/errors";

/*
 * Tratamento da rubrica no envio (testado em rubricas-tratamento.test.ts).
 *
 * O carimbo do PDF tem ~1 cm de altura: a imagem inteira é encolhida até
 * caber ali. Uma foto de 1458 × 877 com a assinatura no meio virava um
 * rabisco ilegível num retângulo cinza. Por isso, antes de gravar:
 *  - papel (fundo claro) vira transparente; PNG que já vem transparente
 *    fica como está;
 *  - a imagem é recortada rente ao traço;
 *  - o traço é escurecido (caneta fraca em foto sai cinza-claro);
 *  - fica no máximo 900 × 300, em PNG -- o que vai para o banco é leve.
 */

/* Entrada: PNG ou JPG (foto do celular), antes do tratamento. */
export const TAMANHO_MAXIMO_RUBRICA = 8 * 1024 * 1024;
const LADO_MAXIMO_ENTRADA = 8000;
const LARGURA_MAXIMA_SAIDA = 900;
const ALTURA_MAXIMA_SAIDA = 300;
/* Folga em volta do traço depois do recorte. */
const MARGEM = 6;
/* Alpha a partir do qual o pixel conta como traço (recorte). */
const ALPHA_TRACO = 24;

export interface RubricaTratada {
  png: Buffer;
  largura: number;
  altura: number;
}

/* Brilho do papel: o percentil 90 do brilho -- a maior parte da foto é papel. */
function brilhoDoPapel(histograma: Uint32Array, total: number): number {
  let acumulado = 0;
  for (let brilho = 0; brilho < 256; brilho += 1) {
    acumulado += histograma[brilho];
    if (acumulado >= total * 0.9) return brilho;
  }
  return 255;
}

export async function tratarRubrica(conteudo: Uint8Array): Promise<RubricaTratada> {
  if (conteudo.length === 0) throw new ValidationError("O arquivo está vazio.");
  if (conteudo.length > TAMANHO_MAXIMO_RUBRICA) {
    throw new ValidationError(`A rubrica pode ter no máximo ${TAMANHO_MAXIMO_RUBRICA / 1024 / 1024} MB.`);
  }

  const metadados = await sharp(conteudo)
    .metadata()
    .catch(() => null);
  if (!metadados || (metadados.format !== "png" && metadados.format !== "jpeg")) {
    throw new ValidationError("Envie a rubrica em PNG ou JPG.");
  }
  if ((metadados.pages ?? 1) > 1) throw new ValidationError("PNG animado não serve de rubrica.");
  if (!metadados.width || !metadados.height || metadados.width < 40 || metadados.height < 15) {
    throw new ValidationError("A imagem é pequena demais para uma rubrica (mínimo 40 × 15 pixels).");
  }
  if (metadados.width > LADO_MAXIMO_ENTRADA || metadados.height > LADO_MAXIMO_ENTRADA) {
    throw new ValidationError(`A imagem é grande demais (máximo ${LADO_MAXIMO_ENTRADA} pixels de lado).`);
  }

  /* rotate() sem argumento: aplica a orientação do EXIF (foto de celular deitada). */
  const { data, info } = await sharp(conteudo).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: largura, height: altura } = info;
  const total = largura * altura;

  let transparentes = 0;
  const histograma = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) transparentes += 1;
    histograma[Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])] += 1;
  }

  /* Mais de 20% transparente: já veio recortada, sem papel para tirar. */
  const jaTransparente = transparentes > total * 0.2;
  const papel = brilhoDoPapel(histograma, total);

  for (let i = 0; i < data.length; i += 4) {
    if (!jaTransparente) {
      const brilho = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      /* Até 25 abaixo do papel é papel (sombra, textura); 80 abaixo já é traço cheio. */
      const tinta = Math.min(Math.max((papel - 25 - brilho) / 55, 0), 1);
      data[i + 3] = Math.round(data[i + 3] * tinta);
    }
    /* Escurece o traço mantendo a cor da caneta (azul continua azul). */
    data[i] = Math.round(data[i] * 0.55);
    data[i + 1] = Math.round(data[i + 1] * 0.55);
    data[i + 2] = Math.round(data[i + 2] * 0.55);
  }

  let minX = largura;
  let minY = altura;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < altura; y += 1) {
    for (let x = 0; x < largura; x += 1) {
      if (data[(y * largura + x) * 4 + 3] >= ALPHA_TRACO) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) {
    throw new ValidationError("Não encontrei a assinatura na imagem. Use uma foto nítida, com a assinatura escura sobre papel claro.");
  }

  const esquerda = Math.max(minX - MARGEM, 0);
  const topo = Math.max(minY - MARGEM, 0);
  const recorte = {
    left: esquerda,
    top: topo,
    width: Math.min(maxX + MARGEM, largura - 1) - esquerda + 1,
    height: Math.min(maxY + MARGEM, altura - 1) - topo + 1,
  };

  const { data: png, info: saida } = await sharp(data, { raw: { width: largura, height: altura, channels: 4 } })
    .extract(recorte)
    .resize({ width: LARGURA_MAXIMA_SAIDA, height: ALTURA_MAXIMA_SAIDA, fit: "inside", withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toBuffer({ resolveWithObject: true });

  return { png, largura: saida.width, altura: saida.height };
}
