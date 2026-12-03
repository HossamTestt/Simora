/**
 * Pure TypeScript EAN-13 Barcode Generator, Validator & SVG Renderer.
 * Supports internal GS1 200-prefix generation, check-digit validation,
 * and crisp SVG rendering for thermal (50x30mm, 40x25mm) & A4 labels.
 */

const L_CODES = [
  "0001101", "0011001", "0010011", "0111101", "0100011",
  "0110001", "0101111", "0111011", "0110111", "0001011",
];

const G_CODES = [
  "0100111", "0110011", "0011011", "0100001", "0011101",
  "0111001", "0000101", "0010001", "0001001", "0010111",
];

const R_CODES = [
  "1110010", "1100110", "1101100", "1000010", "1011100",
  "1001110", "1010000", "1000100", "1001000", "1110100",
];

const PARITY_MAP = [
  "LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG",
  "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL",
];

export function computeEan13CheckDigit(base12: string): number {
  if (!/^\d{12}$/.test(base12)) {
    throw new Error("EAN-13 base must be exactly 12 digits");
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = Number(base12[i]);
    sum += i % 2 === 1 ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10;
}

export function generateEan13FromSequence(seq: number): string {
  const padded = String(Math.max(1, Math.floor(seq))).padStart(9, "0").slice(-9);
  const base12 = `200${padded}`;
  return `${base12}${computeEan13CheckDigit(base12)}`;
}

export function isValidEan13(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  const expected = computeEan13CheckDigit(code.slice(0, 12));
  return Number(code[12]) === expected;
}

export function isValidBarcode(code: string): boolean {
  const clean = code.trim();
  if (!clean) return false;
  if (/[eE][+-]?\d+/.test(clean)) return false; // reject scientific notation
  if (/^\d{13}$/.test(clean)) return isValidEan13(clean);
  return /^[A-Za-z0-9\-_.]{4,32}$/.test(clean);
}

export function encodeEan13Bits(code: string): boolean[] | null {
  if (!isValidEan13(code)) return null;
  const first = Number(code[0]);
  const parity = PARITY_MAP[first];
  let bits = "101"; // Start guard

  for (let i = 1; i <= 6; i++) {
    const d = Number(code[i]);
    bits += parity[i - 1] === "L" ? L_CODES[d] : G_CODES[d];
  }

  bits += "01010"; // Center guard

  for (let i = 7; i <= 12; i++) {
    const d = Number(code[i]);
    bits += R_CODES[d];
  }

  bits += "101"; // End guard
  return Array.from(bits).map((b) => b === "1");
}

export function ean13ToSVG(
  code: string,
  options: { height?: number; moduleWidth?: number } = {}
): string | null {
  const bits = encodeEan13Bits(code);
  if (!bits) return null;
  const height = options.height ?? 44;
  const mw = options.moduleWidth ?? 1.5;
  const totalWidth = bits.length * mw;

  let rects = "";
  let i = 0;
  while (i < bits.length) {
    if (bits[i]) {
      let run = 0;
      while (i + run < bits.length && bits[i + run]) run++;
      rects += `<rect x="${(i * mw).toFixed(2)}" y="0" width="${(run * mw).toFixed(2)}" height="${height}" fill="#000"/>`;
      i += run;
    } else {
      i++;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth.toFixed(1)}" height="${height}" viewBox="0 0 ${totalWidth.toFixed(1)} ${height}" shape-rendering="crispEdges">${rects}</svg>`;
}
