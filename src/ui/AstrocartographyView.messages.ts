/**
 * Message catalogue for `AstrocartographyView.tsx` (#158).
 */
/**
 * @module AstrocartographyView.messages
 * @purpose English/Dutch i18n strings for the Astrocartography screen: line-type/body legends, relocation controls, export labels, and the map's text equivalent (#1371).
 * @conventions Co-located i18n file exporting `{ en, nl }`, consumed by AstrocartographyView.tsx via `useMessages(astrocartographyViewMessages)`; `nl` is typed as `typeof en`.
 * @exports astrocartographyViewMessages
 */
const en = {
  personFallback: 'Person',
  astrocartographyFallback: 'Astrocartography',
  thisPerson: 'This person',
  notCompleteMap: (name: string) =>
    `${name}’s birth record is not complete enough to calculate a map yet. Fill in the missing fields on the`,
  personPageLink: 'person page',
  needsKnownTime: (name: string) =>
    `Astrocartography lines shift about 15° of longitude per hour of birth-time error, so this needs a known birth time. ${name}’s birth time is unknown — the same reason their chart has no houses.`,

  heading: (name: string) => `${name}’s Astrocartography`,
  subtitle:
    'A world map of the lines where each body was rising, setting, culminating or at the lowest point at birth.',
  buildPdf: 'Build PDF →',
  mapCardLabel: 'World map',
  hint: 'Where in the world each body’s angles (MC/IC/AC/DC) fall on the horizon or meridian right now, plus optional Local Space lines (azimuth vectors from the birthplace). Line kind is shown by both colour and dash pattern, so it stays readable without colour.',

  mc: 'MC (Midheaven)',
  ic: 'IC (Nadir)',
  ac: 'AC (Ascendant)',
  dc: 'DC (Descendant)',
  localSpaceLegend: 'Local Space',
  fixedStars: 'Fixed Stars',
  starPosition: (rightAscension: string, declination: string) => `RA ${rightAscension} · Dec ${declination}`,

  meaningsHeading: 'What the lines mean',
  meaningsHint:
    'What each checked body is traditionally read to mean on each checked kind of line, as a starting point for reflection; astrocartography is an interpretive tradition, not a forecast.',

  relocatedAscendantMidheaven: (ascendant: string, midheaven: string) =>
    `Ascendant: ${ascendant} · Midheaven: ${midheaven}`,

  calculating: 'Calculating…',
  updating: 'Updating the map…',
  selectedLines: (count: number) => `${String(count)} ${count === 1 ? 'line type' : 'line types'} selected`,
  showMeanings: 'Show meanings',
  hideMeanings: 'Hide meanings',
  error: (message: string) => `The map could not be calculated. ${message}`,

  omittedLabels: (count: number) =>
    `${String(count)} ${count === 1 ? 'line name is' : 'line names are'} left off the map so the names stay readable and do not overlap. The list below names every line.`,
  equivalentCaption: 'What the map shows',
  equivalentBody: 'Body',
  equivalentShownAs: 'Line or marker',
  equivalentWhere: 'Where',
  birthplaceMarker: 'Birthplace',
  relocationMarker: 'Relocation place',
  coordinates: (latitude: string, longitude: string) => `${latitude}, ${longitude}`,
  meridianWhere: (longitude: string) => `Longitude ${longitude} at every latitude`,
  horizonSpan: (from: string, to: string) => `${from} to ${to}`,
  horizonWhere: (spans: string) => `Drawn over latitudes ${spans}`,
  horizonCrossing: (latitude: string, longitude: string) => `at ${latitude}: longitude ${longitude}`,
  localSpaceWhere: (place: string, azimuth: string, reverse: string) =>
    `Through ${place}, azimuth ${azimuth}° and ${reverse}°`,
  listSeparator: '; ',
  extraOrbZone: 'Orb zone',
  orbZoneWhere: (orb: string, from: string, to: string) =>
    `Within ${orb}° of the line, between its edges. Lower edge: ${from}. Upper edge: ${to}`,
  extraTransit: 'Transit lines',
  extraProgressed: 'Progressed lines',
  extraAspect: 'Aspect to an angle',
  extraMidpoint: 'Midpoint lines',
  extraParan: 'Paran latitudes',
  extraZenith: 'Zenith points',
  extraNadir: 'Nadir points',
  chartOfLabel: (label: string) => `Chart: ${label}`,
  natalChartLabel: 'natal chart',
  lifeEventChartLabel: (label: string) => `life event, ${label}`,
  momentChartLabel: (date: string, time: string) => `${date} ${time}`,
  cycleDateNote: (date: string) => `Transit and progressed lines are for ${date}.`,
  layerWhere: (kind: string, where: string) => `${kind}: ${where}`,
  aspectLineName: (aspect: string, angle: string) => `${aspect} to ${angle}`,
  aspectEclipticAt: (longitude: string) => `angle at ecliptic ${longitude}`,
  aspectAlso: (names: string) => `also: ${names}`,
  midpointLineName: (other: string) => `Midpoint with ${other}`,
  midpointAt: (longitude: string) => `midpoint at ecliptic ${longitude}`,
  paranName: (other: string) => `Paran with ${other}`,
  paranEvents: {
    rising: 'rising',
    culminating: 'culminating',
    setting: 'setting',
    anticulminating: 'anti-culminating',
  },
  paranWhere: (eventA: string, eventB: string, latitude: string) =>
    `${eventA} with ${eventB} at latitude ${latitude}, at every longitude`,
  zenithWhere: (place: string, declination: string) => `Overhead at ${place}; declination ${declination}`,
  nadirWhere: (place: string, declination: string) => `Directly below at ${place}; declination ${declination}`,
  progressedLayerNote: 'Progressed by the secondary progression of the Progressions screen.',
};

const nl: typeof en = {
  personFallback: 'Persoon',
  astrocartographyFallback: 'Astrocartografie',
  thisPerson: 'Deze persoon',
  notCompleteMap: (name: string) =>
    `Het geboorterecord van ${name} is niet volledig genoeg om een kaart te berekenen. Vul de ontbrekende velden in op de`,
  personPageLink: 'persoonspagina',
  needsKnownTime: (name: string) =>
    `Astrocartografielijnen verschuiven ongeveer 15° lengtegraad per uur geboortetijdfout, dus is een bekende geboortetijd vereist. De geboortetijd van ${name} is onbekend — dezelfde reden waarom hun horoscoop geen huizen heeft.`,

  heading: (name: string) => `Astrocartografie van ${name}`,
  subtitle:
    'Een wereldkaart van de lijnen waar elk hemellichaam bij de geboorte opkwam, onderging, culmineerde of op zijn laagste punt stond.',
  buildPdf: 'PDF samenstellen →',
  mapCardLabel: 'Wereldkaart',
  hint: 'Waar op de wereld de hoeken (MC/IC/AC/DC) van elk hemellichaam nu op de horizon of meridiaan vallen, plus optionele Local Space-lijnen (azimutvectoren vanaf de geboorteplaats). Het lijntype wordt zowel door kleur als streeppatroon getoond, zodat het ook zonder kleur leesbaar blijft.',

  mc: 'MC (Hemelmidden)',
  ic: 'IC (Imum Coeli)',
  ac: 'AC (Ascendant)',
  dc: 'DC (Descendant)',
  localSpaceLegend: 'Local Space',
  fixedStars: 'Vaste sterren',
  starPosition: (rightAscension: string, declination: string) => `RA ${rightAscension} · Decl. ${declination}`,

  meaningsHeading: 'Wat de lijnen betekenen',
  meaningsHint:
    'Wat elk aangevinkt hemellichaam traditioneel betekent op elk aangevinkt type lijn, als startpunt voor reflectie; astrocartografie is een interpretatieve traditie, geen voorspelling.',

  relocatedAscendantMidheaven: (ascendant: string, midheaven: string) =>
    `Ascendant: ${ascendant} · Hemelmidden: ${midheaven}`,

  calculating: 'Berekenen…',
  updating: 'Kaart wordt bijgewerkt…',
  selectedLines: (count: number) => `${String(count)} ${count === 1 ? 'lijntype' : 'lijntypen'} geselecteerd`,
  showMeanings: 'Toon betekenissen',
  hideMeanings: 'Verberg betekenissen',
  error: (message: string) => `De kaart kon niet worden berekend. ${message}`,

  omittedLabels: (count: number) =>
    `${String(count)} ${count === 1 ? 'lijnnaam staat' : 'lijnnamen staan'} niet op de kaart, zodat de namen leesbaar blijven en niet overlappen. De lijst hieronder noemt elke lijn.`,
  equivalentCaption: 'Wat de kaart toont',
  equivalentBody: 'Hemellichaam',
  equivalentShownAs: 'Lijn of markering',
  equivalentWhere: 'Waar',
  birthplaceMarker: 'Geboorteplaats',
  relocationMarker: 'Relocatieplaats',
  coordinates: (latitude: string, longitude: string) => `${latitude}, ${longitude}`,
  meridianWhere: (longitude: string) => `Lengtegraad ${longitude} op elke breedtegraad`,
  horizonSpan: (from: string, to: string) => `${from} tot ${to}`,
  horizonWhere: (spans: string) => `Getekend over breedtegraden ${spans}`,
  horizonCrossing: (latitude: string, longitude: string) => `op ${latitude}: lengtegraad ${longitude}`,
  localSpaceWhere: (place: string, azimuth: string, reverse: string) =>
    `Door ${place}, azimut ${azimuth}° en ${reverse}°`,
  listSeparator: '; ',
  extraOrbZone: 'Orbzone',
  orbZoneWhere: (orb: string, from: string, to: string) =>
    `Binnen ${orb}° van de lijn, tussen de randen. Onderrand: ${from}. Bovenrand: ${to}`,
  extraTransit: 'Transitlijnen',
  extraProgressed: 'Voortgangslijnen',
  extraAspect: 'Aspect naar een hoek',
  extraMidpoint: 'Middelpuntlijnen',
  extraParan: 'Paranbreedtegraden',
  extraZenith: 'Zenitpunten',
  extraNadir: 'Nadirpunten',
  chartOfLabel: (label: string) => `Horoscoop: ${label}`,
  natalChartLabel: 'geboortehoroscoop',
  lifeEventChartLabel: (label: string) => `levensgebeurtenis, ${label}`,
  momentChartLabel: (date: string, time: string) => `${date} ${time}`,
  cycleDateNote: (date: string) => `Transit- en voortgangslijnen gelden voor ${date}.`,
  layerWhere: (kind: string, where: string) => `${kind}: ${where}`,
  aspectLineName: (aspect: string, angle: string) => `${aspect} naar ${angle}`,
  aspectEclipticAt: (longitude: string) => `hoek op ecliptica ${longitude}`,
  aspectAlso: (names: string) => `ook: ${names}`,
  midpointLineName: (other: string) => `Middelpunt met ${other}`,
  midpointAt: (longitude: string) => `middelpunt op ecliptica ${longitude}`,
  paranName: (other: string) => `Paran met ${other}`,
  paranEvents: {
    rising: 'opkomend',
    culminating: 'culminerend',
    setting: 'ondergaand',
    anticulminating: 'anti-culminerend',
  },
  paranWhere: (eventA: string, eventB: string, latitude: string) =>
    `${eventA} met ${eventB} op breedtegraad ${latitude}, op elke lengtegraad`,
  zenithWhere: (place: string, declination: string) => `Recht boven op ${place}; declinatie ${declination}`,
  nadirWhere: (place: string, declination: string) => `Recht onder op ${place}; declinatie ${declination}`,
  progressedLayerNote: 'Voortgezet met de secundaire progressie van het scherm Progressies.',
};

export const astrocartographyViewMessages = { en, nl };
