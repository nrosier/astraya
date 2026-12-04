/**
 * The engine must not compute with anything but the pinned Swiss Ephemeris files (#2097): a missing file is an error
 * (not a silent Moshier result), a file whose bytes differ from the recorded SHA-256 is refused, and a position whose
 * return flags show another backend fails. Uses the real engine and the real shipped files; the corrupted and missing
 * variants are copies in a temporary directory.
 */
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import SwissEPH from 'sweph-wasm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BODIES, OPT_IN_BODIES } from '../src/astrology/bodies.js';
import { EPHEMERIS_DATA_FILES, EPHEMERIS_FIRST_INSTANT, FIXED_STARS_ASSET } from '../src/ephemeris/assets.js';
import { SwissEphemerisEngine } from '../src/ephemeris/engine.js';
import { CYCLE_PRESETS } from '../src/ui/cycles.js';
import { MIN_EPHEMERIS_YEAR } from '../src/ui/year-range.js';
import { EphemerisError } from '../src/ephemeris/types.js';
import { SE } from '../src/ephemeris/generated-constants.js';
import { sha256Hex } from '../src/ephemeris/verify-assets.js';
import { localEpheBaseUrl, localWasmUrl } from './engine-harness.js';

const sourceDir = resolve(import.meta.dirname, '..', 'public/ephe');
const ALL = [...EPHEMERIS_DATA_FILES, FIXED_STARS_ASSET];
const dirs: string[] = [];

function copyDir(skip?: string, corrupt?: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'astraya-ephe-'));
  dirs.push(dir);
  for (const asset of ALL) {
    if (asset.file === skip) continue;
    if (asset.file === corrupt) {
      const bytes = Uint8Array.from(readFileSync(join(sourceDir, asset.file)));
      bytes[bytes.length >> 1] = (bytes[bytes.length >> 1] ?? 0) ^ 0xff;
      writeFileSync(join(dir, asset.file), bytes);
    } else {
      copyFileSync(join(sourceDir, asset.file), join(dir, asset.file));
    }
  }
  return pathToFileURL(dir + '/').href;
}

function engineFor(epheBaseUrl: string): SwissEphemerisEngine {
  return new SwissEphemerisEngine({ epheBaseUrl, wasmUrl: localWasmUrl });
}

afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

describe('Swiss file verification (#2097)', () => {
  it('records digests that match the shipped files', async () => {
    for (const asset of ALL) {
      expect(await sha256Hex(readFileSync(join(sourceDir, asset.file)))).toBe(asset.sha256);
    }
  });

  it('initializes with the shipped files', async () => {
    const engine = engineFor(localEpheBaseUrl);
    await engine.initialize();
    await engine.dispose();
  });

  it('reports a missing data file as an error instead of computing with Moshier', async () => {
    const engine = engineFor(copyDir('semo_18.se1'));
    await expect(engine.initialize()).rejects.toThrow(/semo_18\.se1/);
    await expect(engine.position(2_451_545, SE.SE_MOON)).rejects.toThrow();
  });

  it('refuses a data file whose bytes do not match the recorded hash', async () => {
    const engine = engineFor(copyDir(undefined, 'sepl_18.se1'));
    await expect(engine.initialize()).rejects.toThrow(/SHA-256.*sepl_18\.se1/);
  });
});

describe('return-flag check (#2097)', () => {
  interface Captured {
    wasm: { _swe_calc_ut(jd: number, body: number, flags: number, xx: number, serr: number): number };
  }
  const sweph = SwissEPH as unknown as { init: (...args: unknown[]) => Promise<Captured> };
  const originalInit = sweph.init.bind(SwissEPH);
  let engine: SwissEphemerisEngine;
  let captured: Captured | undefined;

  beforeAll(async () => {
    sweph.init = async (...args: unknown[]) => {
      captured = await originalInit(...args);
      return captured;
    };
    engine = engineFor(localEpheBaseUrl);
    await engine.initialize();
    sweph.init = originalInit;
  });
  afterAll(async () => {
    await engine.dispose();
  });

  it('computes positions from the Swiss files', async () => {
    const sun = await engine.position(2_451_545, SE.SE_SUN);
    expect(sun.longitude).toBeGreaterThan(279);
    expect(sun.longitude).toBeLessThan(281);
  });

  it('fails a position the real library computed with the Moshier theory', async () => {
    const wasm = captured?.wasm;
    if (wasm === undefined) throw new Error('the WASM instance was not captured');
    const real = wasm._swe_calc_ut.bind(wasm);
    wasm._swe_calc_ut = (jd, body, flags, xx, serr) =>
      real(jd, body, (flags & ~SE.SEFLG_SWIEPH) | SE.SEFLG_MOSEPH, xx, serr);
    try {
      await expect(engine.position(2_451_545, SE.SE_SUN)).rejects.toThrow(/did not use the Swiss Ephemeris files/);
    } finally {
      wasm._swe_calc_ut = real;
    }
    await expect(engine.position(2_451_545, SE.SE_SUN)).resolves.toBeDefined();
  });
});

describe('first supported instant (#2097)', () => {
  const BODY_IDS = [...BODIES, ...OPT_IN_BODIES].map((body) => body.id);
  let engine: SwissEphemerisEngine;
  beforeAll(async () => {
    engine = engineFor(localEpheBaseUrl);
    await engine.initialize();
  });
  afterAll(async () => {
    await engine.dispose();
  });

  it('computes every body at the first supported instant via the Swiss files (the flag check passes)', async () => {
    const { year, month, day } = EPHEMERIS_FIRST_INSTANT;
    const jd = await engine.julianDay(year, month, day, 0);
    for (const body of BODY_IDS) {
      const position = await engine.position(jd, body);
      expect(Number.isFinite(position.longitude), String(body)).toBe(true);
    }
    expect((await engine.position(jd, SE.SE_EARTH, { heliocentric: true })).distance).toBeGreaterThan(0.9);
  });

  it('rejects the instants before the bound with a clear EphemerisError, even though the files nominally start 1800-01-01', async () => {
    const { year, month, day } = EPHEMERIS_FIRST_INSTANT;
    const first = await engine.julianDay(year, month, day, 0);
    for (const jd of [first - 1e-6, first - 1, first - 2]) {
      const error: unknown = await engine.position(jd, SE.SE_PLUTO).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(EphemerisError);
      expect((error as EphemerisError).message).toMatch(/outside the shipped ephemeris range 1800-01-03 to 2399/);
    }
  });

  it('starts the Cycles presets and the year fields at the first whole year inside the range', () => {
    expect(MIN_EPHEMERIS_YEAR).toBe(EPHEMERIS_FIRST_INSTANT.year + 1);
    for (const preset of CYCLE_PRESETS) {
      if ('from' in preset.span) expect(preset.span.from).toBe(MIN_EPHEMERIS_YEAR);
    }
  });
});
