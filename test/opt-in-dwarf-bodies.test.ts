/**
 * The seven opt-in dwarf planets and centaurs (#2065): their Swiss files load on demand, never at startup, and a bad
 * file is refused. Real Swiss Ephemeris throughout (test/engine-harness.ts pattern), never a mock; only `fetch` is
 * observed so the test can see which files the engine asked for.
 */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BODIES, DWARF_OPT_IN_BODIES, OPT_IN_BODIES, bodyIdsFor, bodyByKey } from '../src/astrology/bodies.js';
import { EPHEMERIS_DATA_FILES, FIXED_STARS_ASSET, OPT_IN_BODY_ASSETS } from '../src/ephemeris/assets.js';
import { SwissEphemerisEngine } from '../src/ephemeris/engine.js';
import { SE } from '../src/ephemeris/generated-constants.js';
import { EphemerisError } from '../src/ephemeris/types.js';
import { localEpheBaseUrl, localWasmUrl } from './engine-harness.js';

const STARTUP_FILES = [...EPHEMERIS_DATA_FILES, FIXED_STARS_ASSET].map((asset) => asset.file);
const ERIS = SE.SE_AST_OFFSET + 136199;
const publicEphe = new URL(localEpheBaseUrl).pathname;
const scratch: string[] = [];

/** A directory holding only the startup files, plus any extra file the test copies or writes into it. */
function startupOnlyDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'astraya-ephe-'));
  scratch.push(dir);
  mkdirSync(dir, { recursive: true });
  for (const file of STARTUP_FILES) copyFileSync(join(publicEphe, file), join(dir, file));
  return dir;
}

function engineFor(dir: string): SwissEphemerisEngine {
  return new SwissEphemerisEngine({ epheBaseUrl: pathToFileURL(dir + '/').href, wasmUrl: localWasmUrl });
}

/** Records every file name `fetch` is asked for while `run` executes. */
async function fetchedFiles(run: () => Promise<unknown>): Promise<string[]> {
  const seen: string[] = [];
  const real = globalThis.fetch;
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    seen.push(url.slice(url.lastIndexOf('/') + 1));
    return real(input, init);
  });
  try {
    await run();
  } finally {
    spy.mockRestore();
  }
  return seen;
}

afterEach(() => {
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('opt-in dwarf-planet bodies (#2065, real engine)', () => {
  it('startup loads no opt-in file', async () => {
    // The directory has no opt-in file at all, so startup would fail (and fetch would show it) if it asked for one.
    const engine = engineFor(startupOnlyDir());
    const files = await fetchedFiles(() => engine.initialize());
    for (const asset of OPT_IN_BODY_ASSETS) expect(files).not.toContain(asset.file);
    for (const file of STARTUP_FILES) expect(files).toContain(file);
    await engine.dispose();
  });

  it('requesting Eris loads s136199.se1 on demand and returns a position', async () => {
    const dir = startupOnlyDir();
    copyFileSync(join(publicEphe, 's136199.se1'), join(dir, 's136199.se1'));
    const engine = engineFor(dir);
    await engine.initialize();
    const jd = await engine.julianDay(2000, 1, 1, 12);
    const files = await fetchedFiles(async () => {
      const position = await engine.position(jd, ERIS);
      expect(position.longitude).toBeGreaterThanOrEqual(0);
      expect(position.longitude).toBeLessThan(360);
      await engine.position(jd, ERIS);
    });
    expect(files.filter((file) => file === 's136199.se1')).toHaveLength(1);
    expect(files).toEqual(['s136199.se1']);
    await engine.dispose();
  });

  it('refuses a lazily loaded file whose digest does not match, and a file that is missing', async () => {
    const dir = startupOnlyDir();
    const bytes = Uint8Array.from(readFileSync(join(publicEphe, 's136199.se1')));
    bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 0xff;
    writeFileSync(join(dir, 's136199.se1'), bytes);
    const engine = engineFor(dir);
    await engine.initialize();
    const jd = await engine.julianDay(2000, 1, 1, 12);
    const corrupt = engine.position(jd, ERIS);
    await expect(corrupt).rejects.toBeInstanceOf(EphemerisError);
    await expect(corrupt).rejects.toThrow(/SHA-256/);
    // The next request retries and is refused again: the bad file was not left in the filesystem.
    await expect(engine.position(jd, ERIS)).rejects.toThrow(/SHA-256/);
    const sedna = SE.SE_AST_OFFSET + 90377;
    await expect(engine.position(jd, sedna)).rejects.toThrow(/failed to load/);
    await engine.dispose();
  });

  it('does not include Orcus in the opt-in set', () => {
    expect(DWARF_OPT_IN_BODIES.map((body) => body.key)).toEqual([
      'eris',
      'sedna',
      'makemake',
      'haumea',
      'quaoar',
      'nessus',
      'chariklo',
    ]);
    expect(bodyByKey('orcus')).toBeUndefined();
    expect(DWARF_OPT_IN_BODIES.some((body) => body.id === SE.SE_AST_OFFSET + 90482)).toBe(false);
    expect(
      OPT_IN_BODY_ASSETS.some((asset) => asset.file.includes('90482') || (asset.url ?? '').includes('90482')),
    ).toBe(false);
  });

  it('leaves every default body list unchanged and the startup list at four files', () => {
    expect(bodyIdsFor()).toEqual(BODIES.map((body) => body.id));
    expect(bodyIdsFor({ includeBodies: [] })).toEqual(BODIES.map((body) => body.id));
    expect(OPT_IN_BODIES.map((body) => body.key)).toEqual(['pholus']);
    expect(STARTUP_FILES).toEqual(['sepl_18.se1', 'semo_18.se1', 'seas_18.se1', 'sefstars.txt']);
    expect(bodyIdsFor({ includeBodies: ['eris', 'nessus'] }).slice(-2)).toEqual([
      DWARF_OPT_IN_BODIES[0]?.id,
      DWARF_OPT_IN_BODIES[5]?.id,
    ]);
  });

  it('returns a Swiss-file position for each of the seven at 2000-01-01 12:00 UT', async () => {
    // The engine refuses any result whose return flags lack SEFLG_SWIEPH (258 = SWIEPH | SPEED; 260 = MOSEPH | SPEED),
    // so a position coming back at all means the Swiss file was used.
    const engine = new SwissEphemerisEngine({ epheBaseUrl: localEpheBaseUrl, wasmUrl: localWasmUrl });
    await engine.initialize();
    const jd = await engine.julianDay(2000, 1, 1, 12);
    for (const body of DWARF_OPT_IN_BODIES) {
      const position = await engine.position(jd, body.id);
      expect(Number.isFinite(position.longitude), body.key).toBe(true);
      expect(position.longitude, body.key).toBeGreaterThanOrEqual(0);
      expect(position.longitude, body.key).toBeLessThan(360);
    }
    await engine.dispose();
  });
});
