import { describe, expect, it } from 'vitest';
import { paarName } from './modell';
import type { SpielerDaten } from './modell';

const s = (vorname: string, nachname: string) => ({ vorname, nachname }) as SpielerDaten;

describe('Paket 0.29: Paarname', () => {
  it('Nur ein Name eingetragen (Nachname leer): voller Name statt Anfangsbuchstabe', () => {
    expect(paarName(s('Lukas', ''), s('Britta', ''))).toBe('Lukas/Britta');
    expect(paarName(s('', 'Lukas'), s('', 'Britta'))).toBe('Lukas/Britta');
  });
  it('Gleicher Nachname: Vornamen-Initial, sonst nur Nachnamen', () => {
    expect(paarName(s('Max', 'Meyer'), s('Eva', 'Meyer'))).toBe('M. Meyer/E. Meyer');
    expect(paarName(s('Max', 'Hansen'), s('Eva', 'Schmidt'))).toBe('Hansen/Schmidt');
  });
  it('Gemischt: ein voller Name, ein einzelner Name', () => {
    expect(paarName(s('Max', 'Hansen'), s('Britta', ''))).toBe('Hansen/Britta');
  });
});
