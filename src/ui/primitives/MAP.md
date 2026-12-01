# src/ui/primitives/ — Map

Shared UI primitives for the #506 UI/UX overhaul (Phase 1, #508). Business logic stays outside these components — the primitive owns anatomy, states, and keyboard/accessible behavior; the feature owns labels, options, validation, values, and domain consequences. Styled in `src/ui/app.css`'s "Shared primitive styling" block, driven by the `:root` design tokens added alongside these.

- `Button.tsx` — Primary/quiet/danger/plain variants, optional className, standard/compact sizes, default/capsule/circle shapes, busy-label support. Deps: none.
- `Field.tsx` + `Field.messages.ts` — Shared label/help/error/unit slot layout wrapping one form control (its own "optional" wording is translated); `useFieldIds` gives every other field primitive its id/aria-describedby wiring.
- `TextField.tsx` — Single-line text input via `Field`. Deps: `./Field`.
- `PasswordField.tsx` — Masked input via `Field` with a required autocomplete purpose; opt-in show/hide toggle. Deps: `./Field`.
- `StagedDialog.tsx` — Draft card (modal by default; `modal={false}` for a non-modal drawer, #817) with one discard path (Escape, ×, backdrop, leaving the page), focus restored to its trigger, sticky footer; optional `placement="right"` drawer, `phoneSheet` bottom sheet below 40rem (#1508) and pinned `subheader` row (#824). Deps: none.
- `ConfirmDialog.tsx` + `ConfirmDialog.messages.ts` — Confirmation of one named action (Cancel, then a danger or primary confirm) on `StagedDialog`; focus returns to the trigger. Deps: `./StagedDialog`, `./Button`.
- `TimeField.tsx` — Time-of-day input via `Field`, with an optional extra describing id. Deps: `./Field`.
- `TextAreaField.tsx` — Multi-line text input via `Field`; label can be visually hidden. Deps: `./Field`.
- `NumberField.tsx` — Numeric input with the standard Decrease/Increase stepper via `Field`; reports the raw typed string, not a coerced number. Deps: `./Field`.
- `DateField.tsx` — Native `<input type="date">` via `Field` — deliberately not a hand-built calendar grid. Deps: `./Field`.
- `Select.tsx` — Styled native `<select>` via `Field` for 5-12 item choices. Deps: `./Field`.
- `PillSelect.tsx` — Single-choice pill that opens a non-modal radio card (#1545); custom radios so arrows only move focus. Deps: `ui/use-exclusive-open`, `./Select`.
- `Badge.tsx` — Small static label chip for a fact beside a heading (e.g. a placement's sign and house), with an optional colour tone from existing tokens. Deps: none.
- `StatList.tsx` — Definition list of label/value stat tiles inside the existing global `dl` card surface (#826); no consumer yet. Deps: none.
- `EmptyState.tsx` — Shared "nothing here" block for an empty list or panel: message prop plus optional follow-up children, on the existing `.empty` look. Deps: none.
- `Checkbox.tsx` — Shared checkbox anatomy, paired with `Radio`; optional `switchStyle` draws it as an on/off switch, optional `indeterminate` sets the partial state. Deps: none.
- `Radio.tsx` — Shared radio anatomy; always used inside a caller-owned `name`/`radiogroup`; optional `term` puts a glossary popup on one non-interactive word of the label (#1867). Deps: `./use-tooltip-state`.
- `ChoiceGroup.tsx` — Segmented control (2-4 exclusive choices) as a labelled radiogroup over `Radio`; `segmented` draws joined horizontal segments and `showLabel` a visible label (#824). Deps: `./Radio`.
- `OptionCards.tsx` — Radio option cards (2-5 choices needing a title + consequence line), fully-clickable cards.
- `AdvancedGroup.tsx` — Collapsed-by-default group for fine-tuning options (#916), a thin wrapper over Disclosure. Deps: `Disclosure`.
- `Disclosure.tsx` — Shared expandable region: full-width 44px trigger row (title, summary, Show/Hide wording, chevron) over a panel (#511 first user). Deps: none.
- `Popover.tsx` — Trigger button opening a floating panel in flow, mounted only while open; Escape returns focus, outside click and Tab-out close (#1770, first user: life-event category filter). Deps: `ui/use-exclusive-open`.
- `StatusMessage.tsx` — Shared result-state message (loading/updating/empty/zero/partial/offline/success/error) with the right live-region role. Deps: none.
- `FilterSummary.tsx` — One line stating a list is filtered: filter name, shown/total count (live region), and an optional Change-filters action. Deps: none.
- `Notice.tsx` — Persistent explanatory block (warning panel or muted info), distinct from a result state. Deps: none.
- `Tabs.tsx` — Same-page tabs with the WAI-ARIA tab pattern (roving tabindex, arrow/Home/End select-and-focus) and `tabPanelProps` for the labelled panel, in the shared scrolling tab row with edge fades at every width (#818); used by Preferences (#650) and the Report. Deps: `./useTabRowScroll`.
- `useTabRowScroll.ts` — Shared tab-row scroll behaviour (#818): edge-fade state from the scroll position, wheel-to-sideways, open tab kept clear of the fades; used by `Tabs` and `ScrollingTabRow`. Deps: none.
- `Tooltip.tsx` — Shared hover/click/keyboard-focus term-disclosure popup (#456), replacing every native-`title` tooltip in the app. Deps: `./use-tooltip-state`.
- `use-tooltip-state.ts` — Shared open/pinned state, hover delay and outside-click/Escape dismissal for term-disclosure popups (#1867), used by `Tooltip` and `Radio`. Deps: none.
- `FileInput.tsx` — Shared file picker (#587): hidden native `<input type="file">` opened by an accessible button, since the file-chooser dialog itself cannot be restyled; optional primary style (#966). Deps: none.
