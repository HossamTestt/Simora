/**
 * Pure TypeScript Code128 barcode encoder.
 * Produces an array of boolean values (true = bar, false = space).
 * No external dependencies.
 */

// Code128B character set (space=0 through DEL=95)
const CODE128B_CHARS =
  " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~";

// Code128 bar patterns: each entry is a number whose 11 bits (MSB→LSB) represent bars/spaces
// Patterns from the Code 128 specification
const PATTERNS: number[] = [
  0b11011001100, // 0  — space (Code B index 0)
  0b11001101100, // 1
  0b11001100110, // 2
  0b10010011000, // 3
  0b10010001100, // 4
  0b10001001100, // 5
  0b10011001000, // 6
  0b10011000100, // 7
  0b10001100100, // 8
  0b11001001000, // 9
  0b11001000100, // 10
  0b11000100100, // 11
  0b10110011100, // 12
  0b10011011100, // 13
  0b10011001110, // 14
  0b10111001100, // 15
  0b10011101100, // 16
  0b10011100110, // 17
  0b11001110010, // 18
  0b11001011100, // 19
  0b11001001110, // 20
  0b11011100100, // 21
  0b11001110100, // 22
  0b11101101110, // 23
  0b11101001100, // 24
  0b11100101100, // 25
  0b11100100110, // 26
  0b11101100100, // 27
  0b11100110100, // 28
  0b11100110010, // 29
  0b11011011000, // 30
  0b11011000110, // 31
  0b11000110110, // 32
  0b10100011000, // 33
  0b10001011000, // 34
  0b10001000110, // 35
  0b10110001000, // 36
  0b10001101000, // 37
  0b10001100010, // 38
  0b11010001000, // 39
  0b11000101000, // 40
  0b11000100010, // 41
  0b10110111000, // 42
  0b10110001110, // 43
  0b10001101110, // 44
  0b10111011000, // 45
  0b10111000110, // 46
  0b10001110110, // 47
  0b11101110110, // 48
  0b11010001110, // 49
  0b11000101110, // 50
  0b11011101000, // 51
  0b11011100010, // 52
  0b11011101110, // 53
  0b11101011000, // 54
  0b11101000110, // 55
  0b11100010110, // 56
  0b11101101000, // 57
  0b11101100010, // 58
  0b11100011010, // 59
  0b11101111010, // 60
  0b11001000010, // 61
  0b11110001010, // 62
  0b10100110000, // 63
  0b10100001100, // 64
  0b10010110000, // 65
  0b10010000110, // 66
  0b10000101100, // 67
  0b10000100110, // 68
  0b10110010000, // 69
  0b10110000100, // 70
  0b10011010000, // 71
  0b10011000010, // 72
  0b10000110100, // 73
  0b10000110010, // 74
  0b11000010010, // 75
  0b11001010000, // 76
  0b11110111010, // 77
  0b11000010100, // 78
  0b10001111010, // 79
  0b10100111100, // 80
  0b10010111100, // 81
  0b10010011110, // 82
  0b10111100100, // 83
  0b10011110100, // 84
  0b10011110010, // 85
  0b11110100100, // 86
  0b11110010100, // 87
  0b11110010010, // 88
  0b11011011110, // 89
  0b11011110110, // 90
  0b11110110110, // 91
  0b10101111000, // 92
  0b10100011110, // 93
  0b10001011110, // 94
  0b10111101000, // 95
  0b10111100010, // 96
  0b11110101000, // 97
  0b11110100010, // 98
  0b10111011110, // 99
  0b10111101110, // 100
  0b11101011110, // 101
  0b11110101110, // 102
  0b11010000100, // 103 — START A
  0b11010010000, // 104 — START B
  0b11010011100, // 105 — START C
  0b11000111010, // 106 — STOP
];

const START_B = 104;
const STOP = 106;

/** Encode a string using Code128B. Returns array of boolean module widths. */
export function encodeCode128(text: string): boolean[] {
  const modules: boolean[] = [];

  function addPattern(codeIndex: number) {
    const p = PATTERNS[codeIndex];
    for (let bit = 10; bit >= 0; bit--) {
      modules.push(((p >> bit) & 1) === 1);
    }
  }

  // Start B
  addPattern(START_B);
  let checksum = START_B;

  for (let i = 0; i < text.length; i++) {
    const charIndex = CODE128B_CHARS.indexOf(text[i]);
    if (charIndex < 0) {
      // Skip unsupported characters
      continue;
    }
    addPattern(charIndex);
    checksum += charIndex * (i + 1);
  }

  // Check symbol
  addPattern(checksum % 103);

  // Stop
  addPattern(STOP);

  // Final bar (2 modules wide = bar + bar)
  modules.push(true);
  modules.push(true);

  return modules;
}

/** Generate an SVG string for the given barcode text */
export function barcodeToSVG(
  text: string,
  opts: { height?: number; moduleWidth?: number; quiet?: number } = {}
): string {
  const { height = 60, moduleWidth = 2, quiet = 10 } = opts;
  const modules = encodeCode128(text);
  const totalWidth = modules.length * moduleWidth + quiet * 2;

  const rects: string[] = [];
  let x = quiet;
  let inBar = false;
  let barStart = 0;

  for (let i = 0; i <= modules.length; i++) {
    const isBar = i < modules.length && modules[i];
    if (isBar && !inBar) {
      barStart = x;
      inBar = true;
    } else if (!isBar && inBar) {
      rects.push(
        `<rect x="${barStart}" y="0" width="${x - barStart}" height="${height}" fill="black"/>`
      );
      inBar = false;
    }
    x += moduleWidth;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${height}" viewBox="0 0 ${totalWidth} ${height}">${rects.join("")}</svg>`;
}
