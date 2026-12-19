/**
 * @module chart/acg-extra-entries
 * @purpose States every extra Astrocartography line and marker of #2063 as data, for the map's text equivalent (#1371).
 * @conventions Pure; built from the same `AcgExtras` the map is drawn from, in the order `renderAcgExtrasSvg` draws them, so the list cannot disagree with the map; a meridian or horizon line is stated as the natal lines are (`acgLineEntry`), a paran line by its latitude.
 * @exports AcgExtraEntry, acgExtraEntries
 */
import type { AcgExtras } from '../astrology/acg-extras.js';
import type { AngleEvent } from '../astrology/fixed-stars.js';
import { bodyById } from '../astrology/bodies.js';
import { acgLineEntry, type AcgMapEntry } from './acg-map.js';

function keyOf(body: number): string {
  return bodyById(body)?.key ?? 'unknown';
}

/** One extra line or marker the map draws, as data: what the text equivalent lists. */
export type AcgExtraEntry =
  | {
      readonly group: 'orbZone';
      readonly bodyKey: string;
      readonly orb: number;
      readonly kind: 'MC' | 'IC' | 'AC' | 'DC';
      /** The two edges as lines: a band between two meridians, or between two horizon curves. */
      readonly from: AcgMapEntry;
      readonly to: AcgMapEntry;
    }
  | { readonly group: 'transit' | 'progressed'; readonly bodyKey: string; readonly line: AcgMapEntry }
  | {
      readonly group: 'aspect';
      readonly bodyKey: string;
      readonly aspect: string;
      readonly direction: 1 | -1;
      readonly angle: 'MC' | 'IC' | 'AC' | 'DC';
      readonly also: readonly {
        readonly aspect: string;
        readonly angle: 'MC' | 'IC' | 'AC' | 'DC';
        readonly direction: 1 | -1;
      }[];
      readonly eclipticLongitude: number;
      readonly line: AcgMapEntry;
    }
  | {
      readonly group: 'midpoint';
      readonly bodyKey: string;
      readonly otherBodyKey: string;
      readonly midpoint: number;
      readonly line: AcgMapEntry;
    }
  | {
      readonly group: 'paran';
      readonly bodyKey: string;
      readonly otherBodyKey: string;
      readonly eventA: AngleEvent;
      readonly eventB: AngleEvent;
      readonly latitude: number;
    }
  | {
      readonly group: 'zenith' | 'nadir';
      readonly bodyKey: string;
      readonly declination: number;
      readonly latitude: number;
      readonly longitude: number;
    };

/** Every extra line and marker `renderAcgExtrasSvg` draws for `extras`, in drawing order. */
export function acgExtraEntries(extras: AcgExtras | undefined): readonly AcgExtraEntry[] {
  if (extras === undefined) return [];
  const entries: AcgExtraEntry[] = [];
  for (const zone of extras.orbZones ?? []) {
    entries.push({
      group: 'orbZone',
      bodyKey: keyOf(zone.body),
      orb: zone.orb,
      kind: zone.kind,
      from: acgLineEntry(zone.from),
      to: acgLineEntry(zone.to),
    });
  }
  for (const layer of extras.layers ?? []) {
    for (const layerLine of layer.lines) {
      entries.push({ group: layer.layer, bodyKey: keyOf(layerLine.body), line: acgLineEntry(layerLine) });
    }
  }
  for (const item of extras.aspectLines ?? []) {
    entries.push({
      group: 'aspect',
      bodyKey: keyOf(item.body),
      aspect: item.aspect,
      direction: item.direction,
      angle: item.angle,
      eclipticLongitude: item.eclipticLongitude,
      also: item.also,
      line: acgLineEntry(item.line),
    });
  }
  for (const item of extras.midpointLines ?? []) {
    entries.push({
      group: 'midpoint',
      bodyKey: keyOf(item.bodyA),
      otherBodyKey: keyOf(item.bodyB),
      midpoint: item.midpoint,
      line: acgLineEntry(item.line),
    });
  }
  for (const item of extras.paranLines ?? []) {
    entries.push({
      group: 'paran',
      bodyKey: keyOf(item.bodyA),
      otherBodyKey: keyOf(item.bodyB),
      eventA: item.eventA,
      eventB: item.eventB,
      latitude: item.latitude,
    });
  }
  for (const zenith of extras.zeniths ?? []) {
    entries.push({
      group: 'zenith',
      bodyKey: keyOf(zenith.body),
      declination: zenith.declination,
      latitude: zenith.zenith.latitude,
      longitude: zenith.zenith.longitude,
    });
  }
  for (const zenith of extras.zeniths ?? []) {
    entries.push({
      group: 'nadir',
      bodyKey: keyOf(zenith.body),
      declination: zenith.declination,
      latitude: zenith.nadir.latitude,
      longitude: zenith.nadir.longitude,
    });
  }
  return entries;
}
