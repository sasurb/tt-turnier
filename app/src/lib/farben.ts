/**
 * Farben der Oberfläche (ab 0.20). Die Werte selbst stehen in app.css (Variablen --k-*, --t-*, --b-*);
 * hier nur die Kontrastrechnung nach WCAG 2.x, mit der farben.test.ts alle Paare prüft.
 */

/** Hex-Farbe (#rgb oder #rrggbb) in [r, g, b] 0–255 */
export function rgb(hex: string): [number, number, number] {
  const h = hex.trim().replace('#', '');
  const voll = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  if (!/^[0-9a-f]{6}$/i.test(voll)) throw new Error(`Keine Hex-Farbe: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(voll.slice(i, i + 2), 16)) as [number, number, number];
}

/** Relative Leuchtdichte nach WCAG */
export function leuchtdichte(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Kontrastverhältnis 1–21 */
export function kontrast(a: string, b: string): number {
  const la = leuchtdichte(a);
  const lb = leuchtdichte(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Variablen eines CSS-Blocks lesen (nur Hex-Werte) */
export function variablen(css: string): Record<string, string> {
  const aus: Record<string, string> = {};
  for (const m of css.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,6})\s*;/g)) aus[m[1]!] = m[2]!;
  return aus;
}
