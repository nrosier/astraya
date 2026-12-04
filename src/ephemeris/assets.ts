/**
 * The exact set of Swiss Ephemeris assets Astraya ships, pinned by digest.
 *
 * `sweph-wasm` is a 110 MB package containing 150 `.se1` files. We ship three
 * of them plus the WASM binary (~2.5 MB) and deliberately exclude the rest —
 * plus one file, the fixed star catalog, that the package does not contain at
 * all and is fetched separately. Pinning size and SHA-256 means an upstream
 * repack, or a change to the externally-fetched file, cannot silently change
 * the numbers this app reports: `npm run ephe:sync` fails loudly instead.
 */

/**
 * @module ephemeris/assets
 * @purpose Declares the exact set of Swiss Ephemeris data files, the fixed-star catalog, and the WASM binary Astraya ships, each pinned by size and SHA-256.
 * @conventions Each asset is pinned to an exact byte size and SHA-256 digest so an upstream repack or a change to the externally-fetched fixed-star file is caught rather than silently trusted; `npm run ephe:sync` fails loudly on a mismatch. The shipped `_18` data files cover only 1800-2399 CE.
 * @exports EphemerisAsset, EPHEMERIS_DATA_FILES, FIXED_STARS_ASSET, WASM_BINARY, ALL_ASSETS, EPHE_BASE_URL, EPHE_MOUNT, EPHEMERIS_YEAR_RANGE, EPHEMERIS_FIRST_INSTANT
 */
export interface EphemerisAsset {
  /** Filename as served from `/ephe/` and as named inside the WASM filesystem. */
  readonly file: string;
  /** Path within the `sweph-wasm` package. Mutually exclusive with `url`. */
  readonly from?: string;
  /** A file not shipped in the npm package, fetched from here instead. Mutually exclusive with `from`. */
  readonly url?: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly description: string;
}

/** Ephemeris data files loaded into the WASM filesystem at runtime. */
export const EPHEMERIS_DATA_FILES: readonly EphemerisAsset[] = [
  {
    file: 'sepl_18.se1',
    from: 'dist/ephe/sepl_18.se1',
    bytes: 484_055,
    sha256: '0b7e416e3c1be9e6a0dd1d711dae7f7685793a0e7df13f76363a493dc27b6ea1',
    description: 'Planets, 1800-2399 CE',
  },
  {
    file: 'semo_18.se1',
    from: 'dist/ephe/semo_18.se1',
    bytes: 1_304_771,
    sha256: 'ecfa54dbf5bc0b5a9bc3e04ed28629a821e98625eacae38f4070593bba0e2980',
    description: 'Moon, 1800-2399 CE',
  },
  {
    file: 'seas_18.se1',
    from: 'dist/ephe/seas_18.se1',
    bytes: 223_002,
    sha256: '5fd9c2aa1654e37c09a6aeb558076e795409b7dc4bd948ebc0faa7d4a7686b5b',
    description: 'Main asteroids incl. Chiron, 1800-2399 CE',
  },
] as const;

/**
 * Fixed star names and coordinates (#33). Unlike the files above, this is not
 * shipped inside the `sweph-wasm` npm package — omitting it makes every
 * `swe_fixstar2_*` lookup fail — so it is pinned to a fetched copy of
 * Astrodienst's own file instead of a path inside `node_modules`.
 */
export const FIXED_STARS_ASSET: EphemerisAsset = {
  file: 'sefstars.txt',
  url: 'https://raw.githubusercontent.com/aloistr/swisseph/bb65079744e63e6610ab24f188e88b27ac1965f9/ephe/sefstars.txt',
  bytes: 136_618,
  sha256: '18b0dcafbe5b7240773daba2c038a325f5b3fc4163f61e0a7f4e92abd4f517c6',
  description: 'Fixed star names, positions and proper motions',
};

/** The Emscripten build of the Swiss Ephemeris C library. */
export const WASM_BINARY: EphemerisAsset = {
  file: 'swisseph.wasm',
  from: 'dist/wasm/swisseph.wasm',
  bytes: 584_227,
  sha256: 'b8edc953c490d073f542fce22a9d50df85169fbb2e5e6573ec064df9d0bf622d',
  description: 'Swiss Ephemeris compiled to WebAssembly',
};

export const ALL_ASSETS: readonly EphemerisAsset[] = [...EPHEMERIS_DATA_FILES, FIXED_STARS_ASSET, WASM_BINARY];

/** Public URL prefix the assets are served from. Must stay same-origin for CSP. */
export const EPHE_BASE_URL = `${import.meta.env.BASE_URL}ephe/`;

/** Directory the data files are mounted at inside the WASM filesystem. */
export const EPHE_MOUNT = '/ephe';

/**
 * Date range covered by the shipped `_18` data files, as Gregorian years.
 * Requests outside this window must fail with a clear message rather than
 * returning whatever the fallback Moshier theory produces.
 *
 * This also happens to close #18 (Chiron and asteroid validity windows) for
 * free: Chiron's own documented validity is 675-4650 CE, strictly wider than
 * what we ship, so the file range below is always the tighter — and only
 * reachable — constraint. There is no narrower Chiron-specific check to add.
 */
export const EPHEMERIS_YEAR_RANGE = { first: 1800, last: 2399 } as const;

/**
 * The first instant the engine computes: 1800-01-03 00:00 UT (#2097). The `_18` files start at 1800-01-01 00:00 UT, but
 * for the first hours the library still computes with the Moshier theory while reporting no error. Measured on the real
 * engine, every body it computes (planets, Moon, nodes, Liliths, Chiron, Pholus, the four asteroids, Earth; geocentric,
 * heliocentric, equatorial, true-position and no-nutation flags) returned `SEFLG_SWIEPH` from 1800-01-01 00:00 UT plus
 * 0.2400 days (Pluto, the largest margin; Neptune 0.1785, Uranus 0.1045, Pholus 0.0955, the rest below 0.06). The bound
 * is the first whole date after that margin, plus a safety day. The upper end (2400-01-01) showed no margin. The
 * first whole year inside the supported range is therefore 1801, which is what year fields use (`ui/year-range`).
 */
export const EPHEMERIS_FIRST_INSTANT = { year: 1800, month: 1, day: 3 } as const;
