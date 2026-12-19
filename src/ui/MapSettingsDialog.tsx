/**
 * The Astrocartography screen's one settings surface (#512): a trigger that says what is applied, and a staged
 * dialog holding everything that shapes the map — line types, primary and additional bodies, Local Space and
 * relocation — as a single draft. Apply commits the whole draft at once; every other way out discards it.
 */
/**
 * @module ui/MapSettingsDialog
 * @purpose Edits the map's settings (chart, line types, bodies, Local Space, relocation and the #2063 extra line kinds) as a draft inside a StagedDialog and hands the validated whole to the caller on Apply, so one commit triggers exactly one recalculation.
 * @conventions The draft is reset from the applied settings every time the dialog opens; Apply is disabled while nothing differs or the relocation is invalid; there is no nested "Extended" disclosure — additional bodies are a visible group in the same scrolling form as the primary ones. Deep link (#1667): `?drawer=map-settings` on the astrocartography route opens the drawer on load, and closing removes `drawer` from the URL, via `useDrawerDeepLink`.
 * @exports MapSettingsDialog
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { EXTENDED_ACG_BODY_IDS, TRADITIONAL_ACG_BODY_IDS } from '../domain/astrocartography.js';
import type { BodyId } from '../ephemeris/types.js';
import { bodyDisplayName } from './astro-names.messages.js';
import { bodyById } from '../astrology/bodies.js';
import { useLocale } from './locale.js';
import { ACG_ASPECT_KEYS } from '../astrology/acg-extras.js';
import type { LifeEventPickerOption } from '../domain/life-events.js';
import {
  ALL_LINE_TYPES,
  chartChoiceErrors,
  extraLineCount,
  relocationErrors,
  sameMapSettings,
  summaryCounts,
  type ChartChoice,
  type LineType,
  type MapSettings,
} from './map-settings.js';
import { aspectDisplayName } from './astro-names.messages.js';
import { todayInputValue } from './format.js';
import { DateField } from './primitives/DateField.js';
import { Select } from './primitives/Select.js';
import { TextField } from './primitives/TextField.js';
import { TimeField } from './primitives/TimeField.js';
import { mapSettingsDialogMessages } from './MapSettingsDialog.messages.js';
import { useMessages } from './messages.js';
import { Badge } from './primitives/Badge.js';
import { Checkbox } from './primitives/Checkbox.js';
import { NumberField } from './primitives/NumberField.js';
import { StagedDialog } from './primitives/StagedDialog.js';
import { Button } from './primitives/Button.js';
import { useDrawerDeepLink } from './use-drawer-deep-link.js';

/** The map's applied basis as a read-only badge (#978): what is drawn, never a control. Placed on the map surface. */
export function MapBasisBadge({ settings }: { readonly settings: MapSettings }): React.JSX.Element {
  const t = useMessages(mapSettingsDialogMessages);
  const counts = summaryCounts(settings);
  return (
    <p className="map-basis">
      <span className="map-basis-label">{t.basisLabel}</span>{' '}
      <Badge>
        {t.summary(
          counts.lineTypes,
          counts.bodies,
          counts.localSpace,
          counts.relocated,
          extraLineCount(settings),
          settings.chart.kind !== 'natal',
        )}
      </Badge>
    </p>
  );
}

function bodyName(body: BodyId, locale: 'en' | 'nl'): string {
  const key = bodyById(body)?.key ?? String(body);
  return bodyDisplayName(key, locale);
}

export function MapSettingsDialog({
  applied,
  onApply,
  lineTypeLabels,
  lifeEvents = [],
}: {
  readonly applied: MapSettings;
  readonly onApply: (next: MapSettings) => void;
  readonly lineTypeLabels: Readonly<Record<LineType, string>>;
  /** The person's dated life events, offered as charts to map (#2063). */
  readonly lifeEvents?: readonly LifeEventPickerOption[];
}): React.JSX.Element {
  const t = useMessages(mapSettingsDialogMessages);
  const [locale] = useLocale();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<MapSettings>(applied);

  const errors = relocationErrors(draft);
  const chartErrors = chartChoiceErrors(draft.chart);
  const invalid =
    errors.latitude !== undefined ||
    errors.longitude !== undefined ||
    Object.keys(chartErrors).length > 0 ||
    (draft.chart.kind === 'life-event' && draft.chart.eventId === '');
  const dirty = !sameMapSettings(draft, applied);

  const openDrawer = (): void => {
    setDraft(applied);
    setOpen(true);
  };
  // The drawer deep link (#1667): `?drawer=map-settings` opens it on load and closing removes the parameter.
  const deepLink = useDrawerDeepLink('map-settings');
  const openOnDeepLink = useEffectEvent((): void => {
    openDrawer();
  });
  useEffect(() => {
    if (deepLink.requested) openOnDeepLink();
  }, [deepLink.requested]);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open && deepLink.requested) deepLink.clear();
    wasOpen.current = open;
  }, [open, deepLink]);

  const discard = (): void => {
    setOpen(false);
  };
  const apply = (): void => {
    if (invalid || !dirty) return;
    onApply(draft);
    setOpen(false);
  };
  const toggleLineType = (lineType: LineType, checked: boolean): void => {
    setDraft((current) => ({
      ...current,
      lineTypes: checked ? [...current.lineTypes, lineType] : current.lineTypes.filter((item) => item !== lineType),
    }));
  };
  const toggleBody = (body: BodyId, checked: boolean): void => {
    setDraft((current) => ({
      ...current,
      bodies: checked ? [...current.bodies, body] : current.bodies.filter((item) => item !== body),
    }));
  };
  const chooseChart = (kind: ChartChoice['kind']): void => {
    setDraft((current) => ({
      ...current,
      chart:
        kind === 'natal'
          ? { kind }
          : kind === 'life-event'
            ? { kind, eventId: lifeEvents[0]?.id ?? '' }
            : { kind, date: todayInputValue(), time: '12:00', latitude: '', longitude: '' },
    }));
  };
  const toggleAspect = (key: string, checked: boolean): void => {
    setDraft((current) => ({
      ...current,
      aspectKeys: checked ? [...current.aspectKeys, key] : current.aspectKeys.filter((item) => item !== key),
    }));
  };
  const setMoment = (patch: Partial<Extract<ChartChoice, { readonly kind: 'moment' }>>): void => {
    setDraft((current) =>
      current.chart.kind === 'moment' ? { ...current, chart: { ...current.chart, ...patch } } : current,
    );
  };
  const errorText = (kind: 'range' | 'both' | undefined, min: string, max: string): string | undefined =>
    kind === undefined ? undefined : kind === 'both' ? t.errorBoth : t.errorRange(min, max);

  return (
    <>
      <Button type="button" ref={triggerRef} variant="quiet" aria-haspopup="dialog" onClick={openDrawer}>
        {t.trigger}
      </Button>

      <StagedDialog
        open={open}
        heading={t.heading}
        closeLabel={t.closeLabel}
        placement="right"
        phoneSheet
        dialogClassName="settings-card drawer-fit"
        onDiscard={discard}
        returnFocusTo={triggerRef}
        footer={
          <>
            <Button
              shape="capsule"
              className="primitive-button-form-action"
              disabled={!dirty || invalid}
              aria-label={dirty && !invalid ? t.apply : t.applyNothing}
              onClick={apply}
            >
              {t.apply}
            </Button>
            <Button shape="capsule" className="primitive-button-form-action" onClick={discard}>
              {t.cancel}
            </Button>
          </>
        }
      >
        <p className="hint">{t.appliesOnApply}</p>

        <fieldset className="field-group settings-card-group">
          <legend>{t.chartLegend}</legend>
          <p className="hint">{t.chartHint}</p>
          <Select
            label={t.chartKindLabel}
            value={draft.chart.kind}
            options={[
              { value: 'natal', label: t.chartNatal },
              { value: 'life-event', label: t.chartLifeEvent, disabled: lifeEvents.length === 0 },
              { value: 'moment', label: t.chartMoment },
            ]}
            onChange={(value) => {
              if (value === 'natal' || value === 'life-event' || value === 'moment') chooseChart(value);
            }}
          />
          {draft.chart.kind === 'life-event' && (
            <Select
              label={t.lifeEventLabel}
              value={draft.chart.eventId}
              options={
                lifeEvents.length === 0
                  ? [{ value: '', label: t.lifeEventNone }]
                  : lifeEvents.map((event) => ({ value: event.id, label: `${event.dateLabel} · ${event.label}` }))
              }
              onChange={(value) => {
                setDraft((current) => ({ ...current, chart: { kind: 'life-event', eventId: value } }));
              }}
            />
          )}
          {draft.chart.kind === 'moment' && (
            <>
              <DateField
                label={t.momentDateLabel}
                value={draft.chart.date}
                error={chartErrors.date === undefined ? undefined : t.momentErrorDate}
                onChange={(value) => {
                  setMoment({ date: value });
                }}
              />
              <TimeField
                label={t.momentTimeLabel}
                value={draft.chart.time}
                error={chartErrors.time === undefined ? undefined : t.momentErrorTime}
                onChange={(value) => {
                  setMoment({ time: value });
                }}
              />
              <TextField
                label={t.momentLatitudeLabel}
                value={draft.chart.latitude}
                error={chartErrors.latitude === undefined ? undefined : t.momentErrorLatitude}
                onChange={(value) => {
                  setMoment({ latitude: value });
                }}
              />
              <TextField
                label={t.momentLongitudeLabel}
                value={draft.chart.longitude}
                error={chartErrors.longitude === undefined ? undefined : t.momentErrorLongitude}
                onChange={(value) => {
                  setMoment({ longitude: value });
                }}
              />
            </>
          )}
        </fieldset>

        <fieldset className="field-group settings-card-group">
          <legend>{t.lineTypesLegend}</legend>
          <div className="settings-card-choices">
            {ALL_LINE_TYPES.map((lineType) => (
              <Checkbox
                key={lineType}
                label={lineTypeLabels[lineType]}
                checked={draft.lineTypes.includes(lineType)}
                onChange={(checked) => {
                  toggleLineType(lineType, checked);
                }}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="field-group settings-card-group">
          <legend>{t.primaryBodiesLegend}</legend>
          <div className="settings-card-choices">
            {TRADITIONAL_ACG_BODY_IDS.map((body) => (
              <Checkbox
                key={body}
                label={bodyName(body, locale)}
                checked={draft.bodies.includes(body)}
                onChange={(checked) => {
                  toggleBody(body, checked);
                }}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="field-group settings-card-group">
          <legend>{t.additionalBodiesLegend}</legend>
          <div className="settings-card-choices">
            {EXTENDED_ACG_BODY_IDS.map((body) => (
              <Checkbox
                key={body}
                label={bodyName(body, locale)}
                checked={draft.bodies.includes(body)}
                onChange={(checked) => {
                  toggleBody(body, checked);
                }}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="field-group settings-card-group">
          <legend>{t.localSpaceLegend}</legend>
          <Checkbox
            label={t.showLocalSpaceLines}
            checked={draft.localSpace}
            onChange={(checked) => {
              setDraft((current) => ({ ...current, localSpace: checked }));
            }}
          />
        </fieldset>

        <fieldset className="field-group settings-card-group">
          <legend>{t.relocationLegend}</legend>
          <p className="hint">{t.relocationHint}</p>
          <NumberField
            label={t.latitudeLabel}
            step="any"
            min={-90}
            max={90}
            value={draft.relocationLat}
            error={errorText(errors.latitude, '-90', '90')}
            onChange={(value) => {
              setDraft((current) => ({ ...current, relocationLat: value }));
            }}
          />
          <NumberField
            label={t.longitudeLabel}
            step="any"
            min={-180}
            max={180}
            value={draft.relocationLon}
            error={errorText(errors.longitude, '-180', '180')}
            onChange={(value) => {
              setDraft((current) => ({ ...current, relocationLon: value }));
            }}
          />
        </fieldset>

        <fieldset className="field-group settings-card-group">
          <legend>{t.cyclesLegend}</legend>
          <p className="hint">{t.cyclesHint}</p>
          <Checkbox
            label={t.showTransitLines}
            checked={draft.transitLines}
            onChange={(checked) => {
              setDraft((current) => ({ ...current, transitLines: checked }));
            }}
          />
          <Checkbox
            label={t.showProgressedLines}
            checked={draft.progressedLines}
            onChange={(checked) => {
              setDraft((current) => ({ ...current, progressedLines: checked }));
            }}
          />
          {(draft.transitLines || draft.progressedLines) && (
            <DateField
              label={t.cycleDateLabel}
              value={draft.cycleDate === '' ? todayInputValue() : draft.cycleDate}
              onChange={(value) => {
                setDraft((current) => ({ ...current, cycleDate: value }));
              }}
            />
          )}
        </fieldset>

        <fieldset className="field-group settings-card-group">
          <legend>{t.anglesLegend}</legend>
          <Checkbox
            label={t.showAspectLines}
            description={t.aspectLinesHint}
            checked={draft.aspectLines}
            onChange={(checked) => {
              setDraft((current) => ({ ...current, aspectLines: checked }));
            }}
          />
          {draft.aspectLines && (
            <div className="settings-card-choices" role="group" aria-label={t.aspectsLegend}>
              {ACG_ASPECT_KEYS.map((key) => (
                <Checkbox
                  key={key}
                  label={aspectDisplayName(key, locale)}
                  checked={draft.aspectKeys.includes(key)}
                  onChange={(checked) => {
                    toggleAspect(key, checked);
                  }}
                />
              ))}
            </div>
          )}
          <Checkbox
            label={t.showMidpointLines}
            description={t.midpointLinesHint}
            checked={draft.midpointLines}
            onChange={(checked) => {
              setDraft((current) => ({ ...current, midpointLines: checked }));
            }}
          />
        </fieldset>

        <fieldset className="field-group settings-card-group">
          <legend>{t.pointsLegend}</legend>
          <Checkbox
            label={t.showParanLines}
            description={t.paranLinesHint}
            checked={draft.paranLines}
            onChange={(checked) => {
              setDraft((current) => ({ ...current, paranLines: checked }));
            }}
          />
          <Checkbox
            label={t.showOrbZones}
            description={t.orbZonesHint}
            checked={draft.orbZones}
            onChange={(checked) => {
              setDraft((current) => ({ ...current, orbZones: checked }));
            }}
          />
          <Checkbox
            label={t.showZeniths}
            description={t.zenithsHint}
            checked={draft.zeniths}
            onChange={(checked) => {
              setDraft((current) => ({ ...current, zeniths: checked }));
            }}
          />
        </fieldset>
      </StagedDialog>
    </>
  );
}
