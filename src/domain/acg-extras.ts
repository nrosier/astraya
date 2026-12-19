/**
 * The extra Astrocartography line kinds of #2063, computed from the engine: cyclocartography layers (transit and
 * progressed lines for a chosen date), aspect-to-angle lines, midpoint lines, paran latitudes, zenith/nadir points and orb zones.
 *
 * Kept apart from `astrocartography.ts` so the natal map costs nothing when none of them is on: the Astrocartography
 * screen loads this module with a dynamic `import()` only when a setting asks for one of them, and the natal output is
 * identical with every option absent.
 */
/**
 * @module acg-extras
 * @purpose Reads the engine for the extra Astrocartography lines of #2063 and hands the numbers to `astrology/acg-extras`.
 * @conventions Pure async `(natal, provider, options) => Promise<AcgExtras>`, no rendering; each field of the result is present only when its option is. A transit layer is the chosen date's equatorial positions and ARMC at longitude 0, so a layer at the natal Julian day is the natal map. A progressed layer uses `computeSecondaryProgression` exactly as the Progressions screen calls it (day for a year, Naibod MC method): the progressed bodies are read at the progressed day and the progressed ARMC at the chart place less its longitude is the ARMC at longitude 0. Parans are the Placements table's points (`paranPointsOf`: each body at its own event's instant, topocentric Moon), tropical and equatorial. Everything is tropical, as the natal map is.
 * @exports AcgExtrasOptions, layerAtJd, computeAcgExtras
 */
import { acgLinesOf } from './astrocartography.js';
import {
  ACG_ASPECT_ANGLES,
  aspectToAngleLines,
  midpointLines,
  paranLatitudes,
  orbZones,
  zenithPoint,
  type AcgLayer,
  type AcgExtras,
  type AcgParanLine,
  type AspectAngle,
} from '../astrology/acg-extras.js';
import { DEFAULT_ORB_CONFIG, orbForPoint, type OrbConfig } from '../astrology/aspects.js';
import { bodyById } from '../astrology/bodies.js';
import type { AcgSamplingOptions } from '../astrology/astrocartography.js';
import type { BodyId, Degrees, EphemerisProvider, GeoPosition, JulianDayUT } from '../ephemeris/types.js';
import { isParanBody } from './chart-tables.js';
import { paranPointsOf } from './paran-points.js';
import { computeSecondaryProgression } from './secondary-progression.js';
import { julianDayFor } from '../time/julian.js';
import { resolveMoment } from '../time/resolve.js';
import type { BirthMomentInput } from '../time/types.js';

type LineType = 'MC' | 'IC' | 'AC' | 'DC';

export interface AcgExtrasOptions {
  readonly bodies: readonly BodyId[];
  readonly lineTypes: readonly LineType[];
  readonly sampling?: AcgSamplingOptions;
  /** A transit layer for this Julian day (the Progressions screen's noon UT of the chosen date). */
  readonly transitJd?: JulianDayUT;
  /** A progressed layer for this target Julian day, by the Progressions screen's secondary progression. */
  readonly progressedTargetJd?: JulianDayUT;
  /** Aspect-to-angle lines for these aspect keys; absent means none. */
  readonly aspectKeys?: readonly string[];
  /** Midpoint lines for every pair of the bodies. */
  readonly midpoints?: boolean;
  /** Paran latitude lines for every pair of the paran bodies among `bodies`. */
  readonly parans?: boolean;
  /** Zenith and nadir points for every body. */
  readonly zeniths?: boolean;
  /** Orb zones around the natal lines, each as wide as the body's aspect orb under `orbConfig` (default the standard orbs). */
  readonly orbZones?: boolean;
  readonly orbConfig?: OrbConfig;
}

function norm360(degrees: Degrees): Degrees {
  return ((degrees % 360) + 360) % 360;
}

/** The ARMC at longitude 0 for a Julian day: sidereal time there is independent of latitude and house system. */
async function armcAtGreenwich(provider: EphemerisProvider, jd: JulianDayUT): Promise<Degrees> {
  const houses = await provider.houses(jd, { latitude: 0, longitude: 0, altitude: 0 }, 'P');
  return houses.armc;
}

/** The lines of `bodies` at one Julian day, built exactly as the natal map builds them. */
export async function layerAtJd(
  provider: EphemerisProvider,
  jd: JulianDayUT,
  bodies: readonly BodyId[],
  lineTypes: readonly LineType[],
  sampling?: AcgSamplingOptions,
): Promise<AcgLayer['lines']> {
  const [positions, armc0] = await Promise.all([
    provider.positions(jd, bodies, { equatorial: true }),
    armcAtGreenwich(provider, jd),
  ]);
  return acgLinesOf(positions, lineTypes, armc0, sampling);
}

async function progressedLayer(
  moment: BirthMomentInput,
  place: GeoPosition,
  provider: EphemerisProvider,
  targetJd: JulianDayUT,
  options: AcgExtrasOptions,
): Promise<AcgLayer> {
  const progression = await computeSecondaryProgression(moment, targetJd, provider, { mcMethod: 'naibod' });
  const positions = await provider.positions(progression.progressedJd, options.bodies, { equatorial: true });
  // The progressed ARMC is for the chart place; local sidereal time is the ARMC at longitude 0 plus the longitude.
  const armc0 = norm360(progression.houses.armc - place.longitude);
  return {
    layer: 'progressed',
    jd: progression.progressedJd,
    lines: acgLinesOf(positions, options.lineTypes, armc0, options.sampling),
  };
}

/** The angles an aspect line is drawn to: the line types the map shows, in the MC, IC, AC, DC order. */
function aspectAnglesFor(lineTypes: readonly LineType[]): readonly AspectAngle[] {
  return ACG_ASPECT_ANGLES.filter((angle) => lineTypes.includes(angle));
}

async function paranLines(
  jd: JulianDayUT,
  place: GeoPosition,
  bodies: readonly BodyId[],
  provider: EphemerisProvider,
): Promise<readonly AcgParanLine[]> {
  const paranBodies = bodies.filter((body) => isParanBody(body));
  const points = await paranPointsOf(jd, place, paranBodies, [], provider);
  const lines: AcgParanLine[] = [];
  paranBodies.forEach((first, index) => {
    const firstPoints = points.bodies.get(first);
    if (firstPoints === undefined) return;
    for (const second of paranBodies.slice(index + 1)) {
      const secondPoints = points.bodies.get(second);
      if (secondPoints !== undefined) lines.push(...paranLatitudes(first, firstPoints, second, secondPoints));
    }
  });
  return lines;
}

/** The extra lines `options` ask for, for the chart cast at `moment`. */
export async function computeAcgExtras(
  moment: BirthMomentInput,
  provider: EphemerisProvider,
  options: AcgExtrasOptions,
): Promise<AcgExtras> {
  const natalJd = await julianDayFor(provider, resolveMoment(moment));
  const place: GeoPosition = { ...moment.coordinates, altitude: 0 };

  const layers: AcgLayer[] = [];
  if (options.transitJd !== undefined) {
    layers.push({
      layer: 'transit',
      jd: options.transitJd,
      lines: await layerAtJd(provider, options.transitJd, options.bodies, options.lineTypes, options.sampling),
    });
  }
  if (options.progressedTargetJd !== undefined) {
    layers.push(await progressedLayer(moment, place, provider, options.progressedTargetJd, options));
  }

  const needsNatalSky =
    options.aspectKeys !== undefined ||
    options.midpoints === true ||
    options.zeniths === true ||
    options.orbZones === true;
  let aspectLines: AcgExtras['aspectLines'];
  let midpoints: AcgExtras['midpointLines'];
  let zeniths: AcgExtras['zeniths'];
  let zones: AcgExtras['orbZones'];
  if (needsNatalSky) {
    const [armc0, ecliptic, equatorial, obliquity] = await Promise.all([
      armcAtGreenwich(provider, natalJd),
      provider.positions(natalJd, options.bodies),
      provider.positions(natalJd, options.bodies, { equatorial: true }),
      provider.obliquity(natalJd),
    ]);
    const bodies = ecliptic.map((position) => ({ body: position.body, longitude: position.longitude }));
    if (options.aspectKeys !== undefined) {
      aspectLines = aspectToAngleLines(
        bodies,
        options.aspectKeys,
        aspectAnglesFor(options.lineTypes),
        obliquity,
        armc0,
        options.sampling,
      );
    }
    if (options.midpoints === true) {
      midpoints = midpointLines(bodies, options.lineTypes, obliquity, armc0, options.sampling);
    }
    if (options.orbZones === true) {
      const config = options.orbConfig ?? DEFAULT_ORB_CONFIG;
      zones = orbZones(
        bodies.map(({ body, longitude }) => {
          const definition = bodyById(body);
          // The orb Astraya applies between an angle and a body in conjunction; no number of its own.
          const { allowedOrb } = orbForPoint(
            'conjunction',
            { key: definition?.key, category: definition?.category ?? 'planet' },
            config,
          );
          return { body, longitude, orb: allowedOrb };
        }),
        options.lineTypes,
        obliquity,
        armc0,
        options.sampling,
      );
    }
    if (options.zeniths === true) {
      zeniths = equatorial.map((position) =>
        zenithPoint(position.body, { rightAscension: position.longitude, declination: position.latitude }, armc0),
      );
    }
  }
  const paran = options.parans === true ? await paranLines(natalJd, place, options.bodies, provider) : undefined;

  return {
    ...(layers.length === 0 ? {} : { layers }),
    ...(aspectLines === undefined ? {} : { aspectLines }),
    ...(midpoints === undefined ? {} : { midpointLines: midpoints }),
    ...(paran === undefined ? {} : { paranLines: paran }),
    ...(zeniths === undefined ? {} : { zeniths }),
    ...(zones === undefined ? {} : { orbZones: zones }),
  };
}
