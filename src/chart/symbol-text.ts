/**
 * The two non-drawn ways to write a symbol (#419): its Unicode astrological character, and a
 * three-letter text code. Every body, sign and aspect the glyph registry draws has both, and
 * `test/chart-symbol-classes.test.ts` fails if one is added to the registry without them.
 *
 * The codes are the English abbreviations an ephemeris prints (SUN, MOO, MER …); they are the same
 * in every interface language, which keeps a wheel readable as a picture and a screen reader's
 * accessible names (which come from the translated tables, not from these) untouched.
 *
 * Signs append U+FE0E, the text-presentation selector: without it Apple and some Android systems
 * draw ♈ as a colour emoji, which is the unpredictability this setting exists to let a reader avoid
 * when they pick the Unicode class.
 */
/**
 * @module chart/symbol-text
 * @purpose Provides the two non-drawn ways to render a glyph: its Unicode astrological character and its three-letter ephemeris-style text code, for every body/sign/aspect the glyph registry (`glyphs.ts`) covers.
 * @conventions Text codes are the English ephemeris abbreviations (SUN, MOO, MER, ...) kept the same across every interface language on purpose, so a wheel stays readable as a picture; sign Unicode characters append the U+FE0E text-presentation selector to force text-style rendering and avoid platforms substituting a colour emoji.
 * @exports unicodeSymbol, textSymbol, BODY_UNICODE, SIGN_UNICODE, ASPECT_UNICODE, BODY_CODES, SIGN_CODES, ASPECT_CODES; SymbolKind type.
 */
export type SymbolKind = 'body' | 'sign' | 'aspect';

const TEXT_PRESENTATION = '︎';

export const BODY_UNICODE: Readonly<Record<string, string>> = {
  sun: '☉',
  moon: '☽',
  mercury: '☿',
  venus: '♀',
  mars: '♂',
  jupiter: '♃',
  saturn: '♄',
  uranus: '♅',
  neptune: '♆',
  pluto: '♇',
  meanNode: '☊',
  trueNode: '☊',
  southNode: '☋',
  meanLilith: '⚸',
  osculatingLilith: '⚸',
  interpolatedLilith: '⚸',
  chiron: '⚷',
  pholus: '⯛', // U+2BDB PHOLUS, Unicode 11
  earth: '⊕', // U+2295 CIRCLED PLUS, the Earth as the glyph draws it (#1407)
  ceres: '⚳',
  pallas: '⚴',
  juno: '⚵',
  vesta: '⚶',
};

export const SIGN_UNICODE: Readonly<Record<string, string>> = {
  Aries: '♈',
  Taurus: '♉',
  Gemini: '♊',
  Cancer: '♋',
  Leo: '♌',
  Virgo: '♍',
  Libra: '♎',
  Scorpio: '♏',
  Sagittarius: '♐',
  Capricorn: '♑',
  Aquarius: '♒',
  Pisces: '♓',
};

/** There is no standard character for the quintile series, so those two are the letters astrologers write; the decile, novile and septile follow the same letter pattern (D, N, S) with no source behind it (#1184). */
export const ASPECT_UNICODE: Readonly<Record<string, string>> = {
  conjunction: '☌',
  semisextile: '⚺',
  semisquare: '∠',
  sextile: '⚹',
  quintile: 'Q',
  square: '□',
  trine: '△',
  sesquiquadrate: '⚼',
  biquintile: 'bQ',
  quincunx: '⚻',
  decile: 'D',
  novile: 'N',
  septile: 'S',
  opposition: '☍',
};

export const BODY_CODES: Readonly<Record<string, string>> = {
  sun: 'SUN',
  moon: 'MOO',
  mercury: 'MER',
  venus: 'VEN',
  mars: 'MAR',
  jupiter: 'JUP',
  saturn: 'SAT',
  uranus: 'URA',
  neptune: 'NEP',
  pluto: 'PLU',
  meanNode: 'MNO',
  trueNode: 'TNO',
  southNode: 'SNO',
  meanLilith: 'MLI',
  osculatingLilith: 'OLI',
  interpolatedLilith: 'ILI',
  chiron: 'CHI',
  pholus: 'PHO',
  // The seven opt-in dwarf bodies (#2286) have a text label only, no glyph: the first three letters of the name.
  eris: 'ERI',
  sedna: 'SED',
  makemake: 'MAK',
  haumea: 'HAU',
  quaoar: 'QUA',
  nessus: 'NES',
  chariklo: 'CHA',
  earth: 'EAR',
  ceres: 'CER',
  pallas: 'PAL',
  juno: 'JUN',
  vesta: 'VES',
};

export const SIGN_CODES: Readonly<Record<string, string>> = {
  Aries: 'ARI',
  Taurus: 'TAU',
  Gemini: 'GEM',
  Cancer: 'CAN',
  Leo: 'LEO',
  Virgo: 'VIR',
  Libra: 'LIB',
  Scorpio: 'SCO',
  Sagittarius: 'SAG',
  Capricorn: 'CAP',
  Aquarius: 'AQU',
  Pisces: 'PIS',
};

export const ASPECT_CODES: Readonly<Record<string, string>> = {
  conjunction: 'CNJ',
  semisextile: 'SSX',
  semisquare: 'SSQ',
  sextile: 'SXT',
  quintile: 'QNT',
  square: 'SQR',
  trine: 'TRI',
  sesquiquadrate: 'SQQ',
  biquintile: 'BQN',
  quincunx: 'QNX',
  decile: 'DEC',
  novile: 'NOV',
  septile: 'SEP',
  opposition: 'OPP',
};

/** The Unicode character for a symbol, or `undefined` for one this module does not know. */
export function unicodeSymbol(kind: SymbolKind, key: string): string | undefined {
  if (kind === 'body') return BODY_UNICODE[key];
  if (kind === 'sign') {
    const sign = SIGN_UNICODE[key];
    return sign === undefined ? undefined : sign + TEXT_PRESENTATION;
  }
  return ASPECT_UNICODE[key];
}

/** The three-letter code for a symbol, or `undefined` for one this module does not know. */
export function textSymbol(kind: SymbolKind, key: string): string | undefined {
  if (kind === 'body') return BODY_CODES[key];
  if (kind === 'sign') return SIGN_CODES[key];
  return ASPECT_CODES[key];
}
