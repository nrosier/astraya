/**
 * Drawing and text-equivalent entries for the extra Astrocartography line kinds of #2063. Kept apart from
 * `acg-map.ts` so the natal map's drawing is unchanged when none of them is present.
 */
/**
 * @module chart/acg-extra-lines
 * @purpose Draws the cyclocartography, aspect-to-angle, midpoint and paran lines and the zenith/nadir markers on the Astrocartography map (#2063).
 * @conventions Pure SVG strings like `acg-map.ts`, drawn in the same projection (`x = (lon + 180) / 360 * width`, `y = (90 - lat) / 180 * height`); every kind differs from the natal lines by dash pattern, weight or shape as well as colour, never by colour alone; a transit line is thin and a progressed line is a wide translucent band, both in the body's own colour and its own kind's dash pattern; a paran line is a horizontal line across the map at its latitude; a zenith is a filled circle and a nadir a hollow ring, both stroked in the body's colour. Extra lines carry no names on the map (the legend names the kind, the text list names every line).
 * @exports AcgExtraKind, acgExtraKinds, renderAcgExtrasSvg
 */
import type { AcgExtras, AcgOrbZone } from '../astrology/acg-extras.js';
import { bodyById } from '../astrology/bodies.js';
import type { AcgLine } from '../domain/astrocartography.js';
import { circle, line, polygon, polyline } from './svg-primitives.js';

/** The kinds of extra line the legend names, in drawing order. */
export type AcgExtraKind = 'orbZone' | 'transit' | 'progressed' | 'aspect' | 'midpoint' | 'paran' | 'zenith' | 'nadir';

const KIND_ORDER: readonly AcgExtraKind[] = [
  'orbZone',
  'transit',
  'progressed',
  'aspect',
  'midpoint',
  'paran',
  'zenith',
  'nadir',
];

/** The kinds `extras` holds at least one of, in the legend's order. */
export function acgExtraKinds(extras: AcgExtras | undefined): readonly AcgExtraKind[] {
  if (extras === undefined) return [];
  const present = new Set<AcgExtraKind>();
  if ((extras.orbZones ?? []).length > 0) present.add('orbZone');
  for (const layer of extras.layers ?? []) if (layer.lines.length > 0) present.add(layer.layer);
  if ((extras.aspectLines ?? []).length > 0) present.add('aspect');
  if ((extras.midpointLines ?? []).length > 0) present.add('midpoint');
  if ((extras.paranLines ?? []).length > 0) present.add('paran');
  if ((extras.zeniths ?? []).length > 0) {
    present.add('zenith');
    present.add('nadir');
  }
  return KIND_ORDER.filter((kind) => present.has(kind));
}

function keyOf(body: number): string {
  return bodyById(body)?.key ?? 'unknown';
}

interface Point {
  readonly latitude: number;
  readonly longitude: number;
}

type Project = (point: Point) => { x: number; y: number };
type Split = (points: readonly Point[]) => (readonly Point[])[];

/** One meridian or horizon line as strokes, with `className` for its kind and `extra` for what sets it apart. */
function strokes(layerLine: AcgLine, extra: string, project: Project, mapHeight: number, split: Split): string[] {
  const key = keyOf(layerLine.body);
  const kindClass = `acg-line-${layerLine.kind.toLowerCase()}`;
  const className = `${kindClass} ${kindClass}-${key} ${extra}`;
  if (!('segments' in layerLine)) {
    const x = project({ latitude: 0, longitude: layerLine.longitude }).x;
    return [line(x, 0, x, mapHeight, className)];
  }
  return layerLine.segments.flatMap((segment) => split(segment)).map((run) => polyline(run.map(project), className));
}

/** The longitude of a horizon line at each sampled latitude, for pairing the two edges of an orb zone. */
function byLatitude(horizon: Extract<AcgLine, { readonly segments: unknown }>): Map<number, number> {
  return new Map(horizon.segments.flat().map((point) => [point.latitude, point.longitude]));
}

/** An orb zone as filled shapes: a band between two meridians, or the strip between two horizon curves. */
function zoneShapes(zone: AcgOrbZone, project: Project, width: number, mapHeight: number): string[] {
  const className = `acg-orb-zone acg-orb-zone-${keyOf(zone.body)}`;
  const { from, to } = zone;
  if (!('segments' in from) || !('segments' in to)) {
    if ('segments' in from || 'segments' in to) return [];
    const x1 = project({ latitude: 0, longitude: from.longitude }).x;
    const x2 = project({ latitude: 0, longitude: to.longitude }).x;
    const rect = (left: number, right: number): string =>
      polygon(
        [
          { x: left, y: 0 },
          { x: right, y: 0 },
          { x: right, y: mapHeight },
          { x: left, y: mapHeight },
        ],
        className,
      );
    // A band that crosses the map's edge is drawn as the two pieces on either side of it.
    return x1 <= x2 ? [rect(x1, x2)] : [rect(x1, width), rect(0, x2)];
  }
  const low = byLatitude(from);
  const high = byLatitude(to);
  const latitudes = [...low.keys()].filter((latitude) => high.has(latitude)).sort((a, b) => a - b);
  const shapes: string[] = [];
  let run: { latitude: number; a: number; b: number }[] = [];
  const flush = (): void => {
    if (run.length > 1) {
      const edgeA = run.map((row) => project({ latitude: row.latitude, longitude: row.a }));
      const edgeB = run.map((row) => project({ latitude: row.latitude, longitude: row.b })).reverse();
      shapes.push(polygon([...edgeA, ...edgeB], className));
    }
    run = [];
  };
  for (const latitude of latitudes) {
    const a = low.get(latitude);
    const b = high.get(latitude);
    if (a === undefined || b === undefined) continue;
    const previous = run[run.length - 1];
    // A jump of more than half the map in an edge is the antimeridian, or a gap in the curve: the shape starts again.
    if (
      previous !== undefined &&
      (Math.abs(a - previous.a) > 180 || Math.abs(b - previous.b) > 180 || Math.abs(a - b) > 180)
    ) {
      flush();
    }
    if (Math.abs(a - b) > 180) continue;
    run.push({ latitude, a, b });
  }
  flush();
  return shapes;
}

/** The SVG strings for the extra line kinds, in drawing order: layers, aspect, midpoint, paran lines, then zenith and nadir markers. */
export function renderAcgExtrasSvg(
  extras: AcgExtras,
  project: Project,
  width: number,
  mapHeight: number,
  split: Split,
): string[] {
  const parts: string[] = [];
  // Zones go first, so every line is drawn over them.
  for (const zone of extras.orbZones ?? []) parts.push(...zoneShapes(zone, project, width, mapHeight));
  for (const layer of extras.layers ?? []) {
    for (const layerLine of layer.lines) {
      parts.push(...strokes(layerLine, `acg-layer acg-layer-${layer.layer}`, project, mapHeight, split));
    }
  }
  for (const item of extras.aspectLines ?? []) {
    parts.push(...strokes(item.line, 'acg-extra-aspect', project, mapHeight, split));
  }
  for (const item of extras.midpointLines ?? []) {
    parts.push(...strokes(item.line, 'acg-extra-midpoint', project, mapHeight, split));
  }
  for (const item of extras.paranLines ?? []) {
    const y = project({ latitude: item.latitude, longitude: 0 }).y;
    parts.push(line(0, y, width, y, 'acg-extra-paran'));
  }
  for (const zenith of extras.zeniths ?? []) {
    const key = keyOf(zenith.body);
    const at = project(zenith.zenith);
    parts.push(circle(at.x, at.y, 4.5, `acg-zenith acg-line-mc-${key}`));
  }
  for (const zenith of extras.zeniths ?? []) {
    const key = keyOf(zenith.body);
    const at = project(zenith.nadir);
    parts.push(circle(at.x, at.y, 4.5, `acg-nadir acg-line-mc-${key}`));
  }
  return parts;
}
