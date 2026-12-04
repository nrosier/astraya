/**
 * @module ui/basis-edit-link
 * @purpose Where a screen's basis Edit link goes (#2191): the person's Extended settings drawer on their natal chart when the person owns the value, else Preferences > Astrology, as the natal chart does (#2120).
 * @conventions Pure; takes the `source` and `rulershipSource` that `usePersonCalculationSettings` returns, so the screens that read person settings share one ownership rule. The screen's own basis line is unchanged (#1935).
 * @exports basisEditFor, BasisEdit
 */
import { BASIS_EDIT_HREF } from './PageHeader.js';
import type { PersonCalculationSettings } from './person-calculation-settings.js';
import { routeHref } from './route.js';

export interface BasisEdit {
  readonly basisEditHref: string;
  readonly basisEditTarget: 'preferences' | 'person';
}

/** The Edit link props for a screen that reads `personId`'s calculation settings. */
export function basisEditFor(
  personId: string,
  sources: Pick<PersonCalculationSettings, 'source' | 'rulershipSource'>,
): BasisEdit {
  const personOwnsBasis = sources.source === 'person' || sources.rulershipSource === 'person';
  return personOwnsBasis
    ? {
        basisEditHref: routeHref({
          kind: 'chart',
          personId,
          chartType: 'natal',
          view: 'wheel',
          drawer: 'extended-settings',
        }),
        basisEditTarget: 'person',
      }
    : { basisEditHref: BASIS_EDIT_HREF, basisEditTarget: 'preferences' };
}
