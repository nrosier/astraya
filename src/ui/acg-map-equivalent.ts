/**
 * @module ui/acg-map-equivalent
 * @purpose The rows of the Astrocartography map's text equivalent (#1371): one per line and marker the map draws, with its body, line type and geography, in the reader's language.
 * @conventions Pure; built only from `acgMapEntries`/`acgMapPlaces` of the same `AcgMapInput` the map is drawn from, so the table and the map cannot disagree. Coordinates use `formatCoordinate`; words come from AstrocartographyView.messages and astro-names.
 * @exports AcgEquivalentRow, acgEquivalentRows, starPositionText. The #2063 extra lines (transit, progressed, aspect-to-angle, midpoint, paran, zenith and nadir) follow the fixed stars, each stated by the same words as a natal line of its type plus what sets it apart.
 */
import {
  acgMapEntries,
  acgMapPlaces,
  acgStarEntries,
  type AcgMapEntry,
  type AcgMapInput,
  type AcgMapPoint,
} from '../chart/acg-map.js';
import { acgExtraEntries, type AcgExtraEntry } from '../chart/acg-extra-entries.js';
import type { Locale } from '../interpretation/schema.js';
import { aspectDisplayName, bodyDisplayName } from './astro-names.messages.js';
import { astrocartographyViewMessages } from './AstrocartographyView.messages.js';
import { formatCoordinate, formatFixed } from './format.js';

/** One row of the map's text equivalent: a drawn line, or a marked place (whose body is empty). */
export interface AcgEquivalentRow {
  readonly key: string;
  readonly body: string;
  readonly shownAs: string;
  readonly where: string;
}

type Messages = typeof astrocartographyViewMessages.en;

/** `RA 152.09° · Dec 11.97°`: the star's position as the tooltip and the text equivalent state it (#2018). */
export function starPositionText(
  entry: { readonly rightAscension: number; readonly declination: number },
  t: Messages,
): string {
  return t.starPosition(`${formatFixed(entry.rightAscension, 2)}°`, `${formatFixed(entry.declination, 2)}°`);
}

function place(point: AcgMapPoint, t: Messages, locale: Locale): string {
  return t.coordinates(
    formatCoordinate(point.latitude, 'lat', locale),
    formatCoordinate(point.longitude, 'lon', locale),
  );
}

function kindName(entry: AcgMapEntry, t: Messages): string {
  switch (entry.kind) {
    case 'MC':
      return t.mc;
    case 'IC':
      return t.ic;
    case 'AC':
      return t.ac;
    case 'DC':
      return t.dc;
    case 'localSpace':
      return t.localSpaceLegend;
  }
}

function whereOf(entry: AcgMapEntry, t: Messages, locale: Locale): string {
  switch (entry.kind) {
    case 'MC':
    case 'IC':
      return t.meridianWhere(formatCoordinate(entry.longitude, 'lon', locale));
    case 'AC':
    case 'DC': {
      const spans = entry.spans
        .map((span) =>
          t.horizonSpan(formatCoordinate(span.from, 'lat', locale), formatCoordinate(span.to, 'lat', locale)),
        )
        .join(t.listSeparator);
      const crossings = entry.crossings.map((point) =>
        t.horizonCrossing(
          formatCoordinate(point.latitude, 'lat', locale),
          formatCoordinate(point.longitude, 'lon', locale),
        ),
      );
      return [t.horizonWhere(spans), ...crossings].join(t.listSeparator);
    }
    case 'localSpace':
      return t.localSpaceWhere(
        place(entry.origin, t, locale),
        formatFixed(entry.azimuth, 2),
        formatFixed(entry.reverseAzimuth, 2),
      );
  }
}

function eclipticText(longitude: number): string {
  return `${formatFixed(longitude, 2)}°`;
}

/** One extra line or marker (#2063) as a row: the kind it is drawn as, and where. */
function extraRow(entry: AcgExtraEntry, index: number, t: Messages, locale: Locale): AcgEquivalentRow {
  const body = bodyDisplayName(entry.bodyKey, locale);
  switch (entry.group) {
    case 'orbZone':
      return {
        key: `orbZone-${entry.kind}-${entry.bodyKey}`,
        body,
        shownAs: `${t.extraOrbZone}: ${kindName(entry.from, t)}`,
        where: t.orbZoneWhere(formatFixed(entry.orb, 2), whereOf(entry.from, t, locale), whereOf(entry.to, t, locale)),
      };
    case 'transit':
    case 'progressed': {
      const name = entry.group === 'transit' ? t.extraTransit : t.extraProgressed;
      return {
        key: `${entry.group}-${entry.line.kind}-${entry.bodyKey}`,
        body,
        shownAs: `${name}: ${kindName(entry.line, t)}`,
        where: whereOf(entry.line, t, locale),
      };
    }
    case 'aspect': {
      const also = entry.also.map((other) => `${aspectDisplayName(other.aspect, locale)} ${kindShort(other.angle)}`);
      return {
        key: `aspect-${entry.angle}-${entry.aspect}-${String(entry.direction)}-${entry.bodyKey}`,
        body,
        shownAs: `${t.aspectLineName(aspectDisplayName(entry.aspect, locale), kindShort(entry.angle))}: ${kindName(entry.line, t)}`,
        where: [
          t.aspectEclipticAt(eclipticText(entry.eclipticLongitude)),
          whereOf(entry.line, t, locale),
          ...(also.length === 0 ? [] : [t.aspectAlso(also.join(', '))]),
        ].join(t.listSeparator),
      };
    }
    case 'midpoint':
      return {
        key: `midpoint-${entry.line.kind}-${entry.bodyKey}-${entry.otherBodyKey}`,
        body,
        shownAs: `${t.midpointLineName(bodyDisplayName(entry.otherBodyKey, locale))}: ${kindName(entry.line, t)}`,
        where: [t.midpointAt(eclipticText(entry.midpoint)), whereOf(entry.line, t, locale)].join(t.listSeparator),
      };
    case 'paran':
      return {
        key: `paran-${String(index)}-${entry.bodyKey}-${entry.otherBodyKey}-${entry.eventA}-${entry.eventB}`,
        body,
        shownAs: t.paranName(bodyDisplayName(entry.otherBodyKey, locale)),
        where: t.paranWhere(
          t.paranEvents[entry.eventA],
          t.paranEvents[entry.eventB],
          formatCoordinate(entry.latitude, 'lat', locale),
        ),
      };
    case 'zenith':
    case 'nadir': {
      const at = place({ latitude: entry.latitude, longitude: entry.longitude }, t, locale);
      const declination = `${formatFixed(entry.declination, 2)}°`;
      return {
        key: `${entry.group}-${entry.bodyKey}`,
        body,
        shownAs: entry.group === 'zenith' ? t.extraZenith : t.extraNadir,
        where: entry.group === 'zenith' ? t.zenithWhere(at, declination) : t.nadirWhere(at, declination),
      };
    }
  }
}

function kindShort(kind: 'MC' | 'IC' | 'AC' | 'DC'): string {
  return kind;
}

/** The map's text equivalent for `input`: every drawn line in drawing order, then the birthplace and relocation markers. */
export function acgEquivalentRows(input: AcgMapInput, locale: Locale): readonly AcgEquivalentRow[] {
  const t = astrocartographyViewMessages[locale];
  const lines = acgMapEntries(input).map((entry) => ({
    key: `${entry.kind}-${entry.bodyKey}`,
    body: bodyDisplayName(entry.bodyKey, locale),
    shownAs: kindName(entry, t),
    where: whereOf(entry, t, locale),
  }));
  const stars = acgStarEntries(input).map((entry) => {
    const spans = (entry.spans ?? [])
      .map((span) =>
        t.horizonSpan(formatCoordinate(span.from, 'lat', locale), formatCoordinate(span.to, 'lat', locale)),
      )
      .join(t.listSeparator);
    return {
      key: `star-${entry.kind}-${entry.star}`,
      body: entry.star,
      shownAs: `${t.fixedStars}: ${entry.kind}`,
      where: [
        entry.longitude === undefined
          ? t.horizonWhere(spans)
          : t.meridianWhere(formatCoordinate(entry.longitude, 'lon', locale)),
        starPositionText(entry, t),
      ].join(t.listSeparator),
    };
  });
  const places = acgMapPlaces(input);
  const markers: AcgEquivalentRow[] = [
    { key: 'marker-natal', body: '', shownAs: t.birthplaceMarker, where: place(places.natal, t, locale) },
  ];
  if (places.relocation !== undefined) {
    markers.push({
      key: 'marker-relocation',
      body: '',
      shownAs: t.relocationMarker,
      where: place(places.relocation, t, locale),
    });
  }
  const extras = acgExtraEntries(input.extras).map((entry, index) => extraRow(entry, index, t, locale));
  return [...lines, ...stars, ...extras, ...markers];
}
