/**
 * The panel beside a bi-wheel (Transits, Synastry) that says what the clicked symbol is (#418):
 * the body and the ring it is on, its sign and degree, the house it falls in on the first ring, and
 * its aspects to the other ring — or, for a sign or an aspect line, what stands in it or joins them.
 * The facts come from `resolveBiWheelSelection`; this only words them, in either language.
 */
/**
 * @module BiWheelSelectionPanel
 * @purpose Renders the info panel beside a bi-wheel chart (Transits, Synastry) describing whatever body, sign, or aspect line the user clicked.
 * @conventions Pure presentational component: the facts come from `resolveBiWheelSelection`/`bi-wheel-selection.js`, this module only words them in the active locale via co-located `BiWheelSelectionPanel.messages.ts`.
 * @exports BiWheelSelectionPanel
 */
import { formatOrb } from './format.js';
import { useState } from 'react';
import { type AspectMotion, aspectMotionOf } from '../astrology/aspects.js';
import type { Locale } from '../interpretation/schema.js';
import { aspectMotionPresentation } from './aspect-motion.js';
import { aspectDisplayName, bodyDisplayName, signDisplayName } from './astro-names.messages.js';
import type { BiWheelAspect, BiWheelFacts, BodyOnRing } from './bi-wheel-selection.js';
import { biWheelSelectionPanelMessages } from './BiWheelSelectionPanel.messages.js';
import { useMessages } from './messages.js';
import { Button } from './primitives/Button.js';
import { SelectionActionsSlotContext } from './selection-actions-slot.js';

interface Props {
  readonly facts: BiWheelFacts;
  /** The ring labels, by ring index. */
  readonly ringLabels: readonly string[];
  readonly locale: Locale;
  readonly onClear: () => void;
  /** The Transits screen's AI interpretation (#2028): with it, the card splits into the placement (left) and an action row and the interpretation (right). */
  readonly children?: React.ReactNode;
}

function minutes(value: number): string {
  return String(value).padStart(2, '0');
}

export function BiWheelSelectionPanel({ facts, ringLabels, locale, onClear, children }: Props) {
  const t = useMessages(biWheelSelectionPanelMessages);
  // The action-row slot a child (the AI interpretation's Regenerate) portals its button into (#2028).
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const ringLabel = (ring: number): string => ringLabels[ring] ?? '';
  const bodyOnRing = (bodyKey: string, ring: number): string =>
    t.onRing(bodyDisplayName(bodyKey, locale), ringLabel(ring));
  const place = (body: BodyOnRing): string =>
    `${signDisplayName(body.signName, locale)} ${String(body.degree)}°${minutes(body.minute)}'${body.retrograde ? ` ${t.retrograde}` : ''}`;

  const aspectItem = ({ row, other }: BiWheelAspect) => (
    <li key={`${row.bodyAKey}-${row.aspectKey}-${row.bodyBKey}-${String(other.ring)}`}>
      {aspectDisplayName(row.aspectKey, locale)} {bodyOnRing(other.bodyKey, other.ring)} (
      {orbText(row.orb, aspectMotionOf(row))})
    </li>
  );

  const heading =
    facts.kind === 'body'
      ? bodyOnRing(facts.body.bodyKey, facts.body.ring)
      : facts.kind === 'sign'
        ? signDisplayName(facts.signName, locale)
        : t.aspectBetween(
            aspectDisplayName(facts.row.aspectKey, locale),
            bodyOnRing(facts.a.bodyKey, facts.a.ring),
            bodyOnRing(facts.b.bodyKey, facts.b.ring),
          );
  const orbText = (orb: number, motion: AspectMotion): string =>
    `${t.orbLabel} ${formatOrb(orb)}, ${aspectMotionPresentation(motion, t).label}`;

  const factLines = (
    <>
      {facts.kind === 'body' && (
        <>
          <p>
            {place(facts.body)}
            {facts.houseInFirstRing !== undefined && ` — ${t.inHouse(ringLabel(0), facts.houseInFirstRing)}`}
          </p>
          {facts.aspects.length === 0 ? (
            <p className="hint">{t.noContacts}</p>
          ) : (
            <ul aria-label={t.contactsHeading}>{facts.aspects.map(aspectItem)}</ul>
          )}
          {facts.ownAspects.length > 0 && (
            <ul aria-label={t.ownAspectsHeading(ringLabel(facts.body.ring))}>{facts.ownAspects.map(aspectItem)}</ul>
          )}
        </>
      )}

      {facts.kind === 'sign' &&
        (facts.bodies.length === 0 ? (
          <p className="hint">{t.signEmpty}</p>
        ) : (
          <ul>
            {facts.bodies.map((body) => (
              <li key={`${body.bodyKey}@${String(body.ring)}`}>
                {bodyOnRing(body.bodyKey, body.ring)} {body.degree}°{minutes(body.minute)}'
                {body.retrograde ? ` ${t.retrograde}` : ''}
              </li>
            ))}
          </ul>
        ))}

      {facts.kind === 'aspect' && <p>{orbText(facts.row.orb, aspectMotionOf(facts.row))}</p>}
    </>
  );

  const hasExtra = children !== undefined && children !== null && children !== false;
  if (!hasExtra) {
    return (
      <div className="chart-isolation-panel">
        <div className="chart-isolation-head">
          <strong>{heading}</strong>
          <Button onClick={onClear}>{t.clear}</Button>
        </div>
        {factLines}
      </div>
    );
  }

  // The split card (#2028, owner spec): the placement on the left (60%), and on the right (40%) the action row at the
  // top (Regenerate, when a reading is shown, then Clear) with the AI interpretation below it. One column when narrow.
  return (
    <div className="chart-isolation-panel chart-isolation-panel--split">
      <div className="chart-isolation-main">
        <div className="chart-isolation-head">
          <strong>{heading}</strong>
        </div>
        {factLines}
      </div>
      <div className="chart-isolation-aside">
        <div className="chart-isolation-actions">
          <span ref={setSlot} className="chart-isolation-action-slot" />
          <Button onClick={onClear}>{t.clear}</Button>
        </div>
        <SelectionActionsSlotContext.Provider value={slot}>{children}</SelectionActionsSlotContext.Provider>
      </div>
    </div>
  );
}
