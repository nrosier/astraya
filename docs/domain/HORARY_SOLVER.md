# Horary solved contact order

Architect note for #2177. It states how horary perfection and ingress order is solved from ephemeris roots instead of constant-speed estimates: the root-finding method, the search windows, when the solved order overrides the estimate, and what happens when no root is found. The solver landed in PR #2230. The code is `src/astrology/aspect-roots.ts` and `src/domain/horary-judgment.ts`; the tests are `test/astrology-aspect-roots.test.ts` and `test/domain-horary-judgment.test.ts`.

This note describes the code as merged on `main` (615151cc). Every number below is read from the code, with its file and line. Numbers marked "derived" are arithmetic on those constants, not separate constants. None of the window sizes cites a source; see the open questions.

## Decision

Owner decision on #2177, 2026-12-03: solve perfection and ingress order from the aspect, station and ingress roots. Estimated labels stay for any case the solver cannot settle.

## What is solved, and for whom

`judgeHoraryWithMotion` (`src/domain/horary-judgment.ts:626-639`) judges once without a forecast to learn the two significators (`:634`), solves one `HoraryMotionForecast` for them (`:635-637`), and judges again with that forecast (`:638`). The forecast holds three kinds of root, all measured in days from the question moment `questionJd`, which the screen passes as `ready.chart.jd` (`src/ui/HoraryView.tsx:149`):

| Root         | Forecast field   | Found by                                   | Scope                                                  |
| ------------ | ---------------- | ------------------------------------------ | ------------------------------------------------------ |
| Exact aspect | `contactDays`    | `findFirstAspectRoots` (`aspect-roots.ts`) | Each contact, below                                    |
| Station      | `stationDays`    | `findStations` (`stations.ts:79-125`)      | Each significator; the first station only (`:610-612`) |
| Sign ingress | `signChangeDays` | `findSignIngresses` (`sign-ingress.ts:57`) | Each significator; the first ingress only (`:615-616`) |

A contact is an aspect in `data.aspects` that is major (`horary-judgment.ts:587`), has both bodies among the seven classical planets (`:588-589`) and has at least one significator (`:590`). `data.aspects` for a horary chart holds only the aspects within Lilly's moiety orbs at the question moment (`src/domain/horary.ts:40-48`, `:63`). The contacts are therefore the aspects known at the question moment. The solver orders them; it does not discover a body that enters orb later.

The forecast sets `solved: true` (`:618`). That tells `judgePerfection` that a significator absent from `stationDays` or `signChangeDays` has no such event in the window (`:229-232`).

## Root-finding method

Sample, then bisect, to a second. It is the same idiom as `transit-events.ts`, `stations.ts` and `sign-ingress.ts`.

### Aspect roots (`src/astrology/aspect-roots.ts`)

Signature: `findFirstAspectRoots(provider, requests, fromJd, toJd, zodiac?)` returns a `Map` from request index to Julian day (`:52-58`). A request with no root is absent from the map (`:49-51`). `toJd < fromJd` throws a `RangeError` (`:59`).

1. **Sampling.** Instants run from `fromJd` in steps of `SAMPLE_STEP_DAYS = 0.5` while `t < toJd`, and `toJd` is always appended (`:16`, `:62-64`). The window is closed at both ends. All instants are read at once with `Promise.all`, one `provider.positions` call per instant for the union of the requested bodies (`:61`, `:65`).
2. **Target.** For each request the target is chosen once, at the window start: the aspect angle or its mirror `360 - angle`, whichever is nearer to the current longitude difference `B - A` (`:37-41`, `:74`). A tie goes to the angle. For 0 and 180 the two are the same. An applying aspect is therefore solved toward its own side. The other side is never searched.
3. **Gap.** `gapAt` is the signed distance of `B - A` from the target, in (-180, 180] (`:31-35`, `:43-46`). It is zero at the exact moment.
4. **Bracketing.** Walk the samples in order. A bracket is a pair of consecutive samples whose gaps change sign (`:91`), or whose later gap is exactly 0 (`:91`). A pair with `|g0 - g1| >= 180` is skipped, because a jump that large is the gap wrapping past the branch cut and not a crossing (`:92`). A sample whose gap is exactly 0 is a root at that sample (`:84-87`). The first bracket wins and the loop stops for that request (`:105`).
5. **Bisection.** `BISECTION_TOLERANCE_DAYS = 1 / 86400`, one second (`:17`). While the bracket is wider than the tolerance, read both bodies at the midpoint and keep the half on the side of the original gap sign (`:93-103`). The root is the midpoint of the final bracket (`:104`). Derived: a 0.5-day bracket is 43,200 tolerances wide, so bisection takes 16 midpoint reads, and the root is within half a second of the true crossing, up to engine precision.
6. **Zodiac.** The function accepts a `zodiac` and passes it to every read (`:60`). The horary path does not pass one (`horary-judgment.ts:596-601`). See open question 10.

### Station roots (`src/astrology/stations.ts`)

The same method over `longitudeSpeed` instead of a longitude gap. Sampling step `DEFAULT_SAMPLE_STEP_DAYS = 0.5` (`:36`), all samples read at once (`:91-92`), bracket on a speed sign change (`:101-122`), bisection tolerance `1 / 86400` (`:38`, `:40-64`). Results are sorted by time (`:124`). The Sun and Moon never station, so a significator that is the Sun or Moon has no `stationDays` entry (`:12-17`).

### Ingress roots (`src/astrology/sign-ingress.ts`)

Step `0.5` days (`:17`). It reads one body one instant at a time, sequentially, from `fromJd` while `jd <= toJd` (`:68-81`). When two consecutive samples are in different signs, it bisects the boundary to `1 / 86400` day (`:19`, `:29-49`, `:75`). An ingress by a retrograde body back over a boundary is its own event (`:10`, `:76`). The solver takes the first event, forward or retrograde (`horary-judgment.ts:615-616`).

## Search windows

One window serves all three searches: `[questionJd, questionJd + window]` (`horary-judgment.ts:594`, `:596-601`, `:608`, `:615`). It starts at the question moment and is bounded as follows (`:568-569`, `:592-593`):

```text
estimates = timeToPerfect(contact) per contact, or 0 when the estimate is undefined
window    = min(365, max(30, 2 * max(0, ...estimates)))     // days
```

- `timeToPerfect` is the constant-speed estimate `orb / |speedA - speedB|` from the current chart. It is undefined without positions or when the two speeds are equal (`:240-247`).
- The cap `MAX_SEARCH_DAYS = 365` (`:568-569`), the floor `30` and the factor `2` (`:593`) are constants in the code. The code gives no source for any of them. The comment at `:568` says only that past a year no horary perfection is read.
- The estimate is taken over every contact, including separating ones, where `orb / speed` is the time since the exact moment and not a time to it. A contact with an undefined estimate counts as 0 and does not widen the window.
- Derived cost at the cap: the aspect and station searches read 731 instants each (730 stepped instants plus `toJd`), up to seven bodies per read for the aspects and the significators for the stations. The ingress search reads about 731 instants in sequence per significator, because it scans the whole window even though only the first event is used.

## When the solved order overrides the estimate

The rule is per contact, then per rule, then for the whole result.

### Per contact: `timingOf` (`horary-judgment.ts:270-275`)

- If `forecast.contactDays` has a root for the pair, keyed by `contactKey` (the unordered pair, `:235-238`), the contact's time is that root and it is `solved`.
- Otherwise the time is `timeToPerfect(aspect, positions)` and it is not `solved`. That value can itself be undefined.

### Per rule

Times decide whether a rule holds against the direct aspect. In every case the comparison is a strict `<`, so a tie keeps the direct aspect.

| Rule        | Holds when                                                                                                                                   | Lines      |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Prohibition | a third body perfects to a significator (`perfects`), its time is below the direct time, and it interposes (or interposition cannot be read) | `:287-311` |
| Frustration | a third body perfects to a significator and its time is below the direct time                                                                | `:315-338` |
| Refranation | a significator's first station time is below the direct time                                                                                 | `:341-350` |
| Sign change | a significator's first ingress time is below the direct time                                                                                 | `:351-360` |

- Prohibition and frustration compare the two contact times when both are defined. When either is undefined they fall back to comparing orbs at the question moment (`:292-295`, `:321-324`), which is the old pre-#2177 rule.
- Refranation and sign change need only the station or ingress time. When the direct time is undefined they hold on any station or ingress in the window (`:342`, `:352`).
- Translation and collection use no times at all (`:377-395`). The solver has no effect on them, and they are never labelled estimated.

### Which rule is reported

Held rules are collected in the code's fixed order: prohibition, then frustration, then for each significator (querent first) refranation and then sign change (`:282-283`, `:339-361`). The first is the reported kind and the rest go to `alsoApplies` (`:362-374`). In prohibition and frustration the first qualifying third body in `HORARY_PLANET_IDS` order is reported, and the loop then stops (`:308`, `:335`). Solved times therefore decide which rules hold. They do not rank the held rules by which event comes first. The practitioner note `rule-order` says this (`:530-531`, `:559`).

### Result flag and labels

`fromEphemeris` is set only when every time that chose the kind was solved (`:127-131`, `:276-277`):

| Result kind    | `fromEphemeris` is set when                                | Line   |
| -------------- | ---------------------------------------------------------- | ------ |
| `prohibition`  | the third body's contact and the direct contact are solved | `:306` |
| `frustration`  | the third body's contact and the direct contact are solved | `:333` |
| `refranation`  | the direct contact is solved and `forecast.solved` is true | `:348` |
| `signChange`   | the direct contact is solved and `forecast.solved` is true | `:358` |
| `directAspect` | the direct contact is solved                               | `:368` |

The flag is what the screen reads (`src/ui/HoraryView.tsx:390-399`):

- **Time line.** When `timeToPerfectDays` is defined, `fromEphemeris === true` shows "Time to perfection, solved from the ephemeris: N days." (`timingSolved`); otherwise "Estimated time to perfection: N days." (`timing`). Both are in `src/ui/HoraryView.messages.ts:80-81` (en) and `:228-229` (nl).
- **Order line.** `orderIsEstimated(kind, fromEphemeris)` (`horary-judgment.ts:207-210`) is false when `fromEphemeris` is true. Otherwise it is true exactly for `prohibition`, `frustration`, `signChange` and `refranation`. When it is true the screen shows `orderEstimated`: "Which contact comes first is estimated from the planets' speeds at the question time, not solved from the ephemeris." (`HoraryView.messages.ts:82-83`, nl `:230-231`).

So the estimate label stays whenever one of the four impediment kinds is chosen and any time behind it was estimated. A solved root never overrides a contact that has none: the unsolved contact keeps its estimate (or the orb fallback) and the result is not flagged.

## When no root is found

- **In the solver.** The request is absent from the map (`aspect-roots.ts:49-51`). The test `reports no root for a contact that does not become exact in the window` pins it with a 5-day Sun-Saturn square (`test/astrology-aspect-roots.test.ts:49-54`).
- **In the forecast.** The contact has no `contactDays` entry, so `timingOf` falls back to the estimate and `solved: false` (`horary-judgment.ts:270-275`). A significator with no station or ingress has no entry in `stationDays` or `signChangeDays`. With `solved: true` that means "none in the window", so no refranation or sign change is reported for it.
- **In the result.** `fromEphemeris` is absent, so the time line says "Estimated" and, for the four impediment kinds, the order line shows (`test/domain-horary-judgment.test.ts:689-699`). If the estimate is also undefined (equal speeds, or no positions), the time line is not shown at all (`HoraryView.tsx:390`), and prohibition and frustration compare orbs.
- **Nothing is dropped.** A contact the solver cannot settle is still judged. It is labelled, not removed.

## What the tests pin

- `test/astrology-aspect-roots.test.ts`: Sun-Moon conjunction and opposition of 2024-04-08 and 2024-04-23 within ten minutes (`:17-34`); the separation is on the angle within 0.001 degrees at the solved moment for a square (`:36-47`); no root in a short window (`:49-54`). The ten-minute figure is the test's own tolerance against calendar facts, not the solver's tolerance.
- `test/domain-horary-judgment.test.ts:645-750`: a solved root overrides the constant-speed order (`:656`); a solved earlier root prohibits and is not labelled estimated (`:673`); a contact without a root keeps the estimate unflagged (`:689`); a solved station before or after the root gives refranation or direct aspect (`:701`); against the real engine, the direct-aspect time lands on the angle (`:720`).
- The stations and ingress finders have their own tests (`test/astrology-stations.test.ts`, `test/astrology-sign-ingress.test.ts`).

Not pinned by any test I found: the window formula (30, 2, 365), the mirror-side choice, a separating or retrograde re-crossing contact, a solved sign change through `judgeHoraryWithMotion`, and the saved-judgment label.

## Open questions

These are places where the code is underspecified or looks wrong. None is changed by this note. Each needs an owner decision, to be recorded on #2177 before code changes.

1. **The saved summary drops the solved flag.** `horarySummaryFrom` stores `timeToPerfectDays` but not `fromEphemeris` (`src/ui/horary.ts:105-110`; `HoraryJudgmentSummary.perfection` at `src/store/horary-judgments.ts:120-125`). Reopening a saved judgment calls `t.timing` and `orderIsEstimated(kind)` with no flag (`src/ui/HoraryJudgments.tsx:252-255`). A judgment solved at save time therefore reopens labelled "Estimated time" and shows the order-estimated line for the four impediment kinds. Should the record carry the flag, and does that need a record version change (the record is version 2, `HORARY_RECORD_VERSION`, `store/horary-judgments.ts:78`)?
2. **Solved and estimated times are compared directly.** When only one of two contacts has a root, the comparison at `:292-294` and `:321-323` sets a solved time against a constant-speed estimate. The result is flagged unsolved, but the kind may still depend on that comparison. Should a mixed pair use the orb fallback instead?
3. **`directAspect` can be flagged solved on a partly estimated order.** The flag depends only on the direct root (`:368`). A third body whose own time was estimated may have been judged not to come first. The time line then says "solved" (`HoraryView.tsx:392`). The `fromEphemeris` comment says "every contact whose order chose this kind" (`:127-131`), which would include those rejected contacts.
4. **Refranation and sign change on an unsolved direct time.** With an undefined direct time, any station or ingress in the window counts (`:342`, `:352`), and the window can be 365 days. A station months away can be reported as refranation. These results are labelled estimated, but the rule has no bound.
5. **The window constants have no source.** 30, 2 and 365 (`:568-569`, `:593`) are the code's own. The comment at `:568` says no perfection is read past a year, but `judgePerfection` has no such cut: a direct aspect with an estimate over 365 days is still reported with that estimate. Also, separating contacts widen the window with a time since exact (see Search windows). Which source or owner decision fixes these numbers, and should the one-year rule be enforced?
6. **A solver failure is not handled.** `judgeHoraryWithMotion` has no `try` and the screen has no `catch` or error state (`HoraryView.tsx:149-153`). If the provider rejects, the judgment section never appears and the estimate is not shown. The owner decision keeps estimated labels for a case the solver cannot settle; it does not say whether an exception counts. Separately, in `findFirstAspectRoots` a missing position during bisection breaks the loop (`aspect-roots.ts:100`) and still records the unconverged bracket midpoint as a root (`:104`). Should that be "no root"?
7. **Silent misses become "no root".** A contact that touches the target twice inside one 0.5-day step has no sign change (`:91`) and is missed; so is a near-tangent retrograde loop. A pair exact at the start is a root only when its gap is bit-exactly 0 (`:84`). Neither case is distinguishable from a true no-root, and both fall back to the estimate. The comment at `:15` calls the step safe because a crossing is monotone inside it; that is true for the Moon and not proven for slow, nearly stationary pairs.
8. **Refranation's reported time.** For refranation and sign change the time shown is the direct contact's first exact moment (`:346`, `:356`). After a refranation that moment is a later re-crossing, or absent. Should the time line show the station or ingress time, or none, for those kinds?
9. **Which held rule is reported.** Solved times decide whether a rule holds but not which one is reported (see "Which rule is reported"). The reported third body is also the first in sphere order, not the one with the earliest root. Should the earliest solved event win?
10. **The zodiac is not passed.** The solver and both finders accept a zodiac, and `solveMotionForecast` passes none (`:596-601`, `:608`, `:615`). It matches today, because `computeHoraryChart` casts a tropical chart (`src/domain/horary.ts:63`). If horary gains a sidereal option, ingress boundaries and longitudes must use the chart's zodiac, or the solved order would differ from the chart.
11. **Latency is unmeasured.** The ingress search scans the whole window one awaited read at a time although only the first event is used (`sign-ingress.ts:68-81`), and the screen shows nothing until the whole solve ends (`HoraryView.tsx:148`, `:380`). No test or note records the time at the 365-day cap. Should the ingress search stop at its first event, and should the screen show the estimate first?
12. **Statements to re-check.** The comment on `signChangeDays` says "under its current motion" (`:221`), which the solved path no longer matches. The visual review step `capture the #2100 estimated-order screen` still expects the estimated order line (`e2e/visual-review.spec.ts:977-1002`); I did not run it, and a solved order may remove that line.

## Status

Written for the last acceptance criterion of #2177. It documents the merged behaviour and changes no code. The open questions above are for the owner.
