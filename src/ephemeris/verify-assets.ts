/**
 * @module ephemeris/verify-assets
 * @purpose Verifies the Swiss Ephemeris files actually loaded into the WASM filesystem against the size and SHA-256 recorded in `assets.ts`, so a corrupted, truncated or substituted file is refused rather than silently used (#2097).
 * @conventions The digests are the ones `npm run ephe:sync` already enforces on the shipped files (`assets.ts` is their single record). Hashing uses the platform `crypto.subtle` (async; no dependency) over the bytes in the WASM filesystem, i.e. the bytes the library will really read. Any missing or mismatching file is a hard `EphemerisError`.
 * @exports LoadedFileSystem, verifyLoadedAssets, sha256Hex
 */
import type { EphemerisAsset } from './assets.js';
import { EphemerisError } from './types.js';

/** The slice of the Emscripten filesystem the verification needs. */
export interface LoadedFileSystem {
  analyzePath(path: string, dontResolveLastLink?: boolean): { exists: boolean };
  readFile(path: string): Uint8Array;
}

/** Lower-case hex SHA-256 of `bytes`. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Throws an `EphemerisError` unless every asset is present in the WASM filesystem under `mount` with the recorded size
 * and SHA-256. Missing files are reported first, because the library would otherwise fall back to the lower-precision
 * Moshier theory without any error.
 */
export async function verifyLoadedAssets(
  fs: LoadedFileSystem,
  mount: string,
  assets: readonly EphemerisAsset[],
  baseUrl: string,
): Promise<void> {
  const missing = assets.filter((asset) => !fs.analyzePath(`${mount}/${asset.file}`).exists);
  if (missing.length > 0) {
    throw new EphemerisError(
      `Ephemeris data files failed to load: ${missing.map((asset) => asset.file).join(', ')}. ` +
        `Expected them under ${baseUrl}. Refusing to compute with reduced accuracy.`,
      { call: 'swe_set_ephe_path' },
    );
  }
  const corrupt: string[] = [];
  for (const asset of assets) {
    const bytes = fs.readFile(`${mount}/${asset.file}`);
    if (bytes.byteLength !== asset.bytes || (await sha256Hex(bytes)) !== asset.sha256) corrupt.push(asset.file);
  }
  if (corrupt.length > 0) {
    throw new EphemerisError(
      `Ephemeris data files do not match their recorded SHA-256: ${corrupt.join(', ')}. ` +
        'Refusing to compute with unverified data.',
      { call: 'verifyLoadedAssets' },
    );
  }
}
