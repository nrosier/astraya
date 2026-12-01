/**
 * Small pieces shared by more than one e2e spec — kept here rather than duplicated so the
 * two specs' notion of "fill in a person's birth data" cannot drift apart.
 */
import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

/**
 * `PersonForm` nests each field's inline error `<span>` inside its `<label>`, and validation
 * runs unconditionally — so a freshly-created, still-empty person has an invalid Name/Date/
 * Latitude/Longitude from the very first render, and the label's accessible text becomes
 * `"Name" + errorMessage` with no separating space. The "How the time is known" `<select>` has
 * the same shape for a different reason: its `<label>`'s accessible name includes every nested
 * `<option>`'s text, not just the selected one, so it is never exactly "How the time is known"
 * either. `getByLabel(label, { exact: true })` can't match either case. Scoping by the label's
 * own element (matched with a start-anchored regex, tolerant of the appended text) plus a
 * descendant selector sidesteps the accessible-name computation entirely, and — because the
 * anchor is on the label, not a substring — disambiguates from `AccountPanel`'s same-page
 * Username field (mounted alongside `PersonForm` on every `Stored` route) without an exact match.
 */
export function labeledField(page: Page, label: RegExp, selector: string): Locator {
  const nested = page.locator('label').filter({ hasText: label }).locator(selector);
  // A shared primitive (`ui/primitives/Field`) keeps its control beside its label, tied by `for`/`id`, not inside it.
  const associated = page.getByLabel(label).and(page.locator(selector));
  return nested.or(associated);
}

export interface PersonInput {
  readonly name: string;
  readonly date: string;
  readonly time?: string;
  readonly latitude: string;
  readonly longitude: string;
}

/**
 * Waits out the one-time reload `pwa/register.ts` triggers the instant a fresh context's service worker first takes
 * control (`controllerchange`, after `clients.claim()` in `sw-core.ts`). Without this, anything that runs straight
 * after a navigation (like an axe scan) can have its execution context torn out from under it by that reload.
 *
 * The reload comes once per context, on the first page the worker claims. Once a worker controls the page, no reload
 * is coming, so this returns at once (#1093): it used to wait the full 5 s on every later navigation, and on every
 * hash-only one, for a `load` event that never fired. If the check itself is cut short by the reload, the page is
 * mid-reload, so it waits for that load.
 */
async function settle(page: Page): Promise<void> {
  const controlled = await page
    .evaluate<boolean>("'serviceWorker' in navigator && navigator.serviceWorker.controller !== null")
    .catch(() => false);
  if (controlled) return;
  await page.waitForEvent('load', { timeout: 5_000 }).catch(() => undefined);
}

/** Navigates, then waits out the first-visit service-worker reload (see `settle`). */
export async function gotoAndSettle(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await settle(page);
}

/** Reloads, then waits out the first-visit service-worker reload (see `settle`). */
export async function reloadAndSettle(page: Page): Promise<void> {
  await page.reload();
  await settle(page);
}

/** Starting from the People list, creates a person and saves. Works offline — no network involved. */
export async function createPerson(page: Page, input: PersonInput): Promise<void> {
  await page.getByRole('button', { name: 'Add a person', exact: true }).click();
  await labeledField(page, /^Name/, 'input[type="text"]').fill(input.name);
  await page.locator('input[type="date"]').fill(input.date);
  if (input.time !== undefined) {
    await labeledField(page, /^How the time is known/, 'select').selectOption('recorded');
    await page.locator('input[type="time"]').fill(input.time);
  }
  await labeledField(page, /^Latitude/, 'input[type="number"]').fill(input.latitude);
  await labeledField(page, /^Longitude/, 'input[type="number"]').fill(input.longitude);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByLabel('Status: Saved on this device', { exact: true })).toBeVisible();
}

/**
 * If this device holds local changes from before sign-in, `AccountPanel` swaps in the
 * adoption prompt (#109) instead of completing the switch — accept it, since callers
 * that pre-populate local data want it to end up on the account.
 *
 * Signed-in confirmation is the account tile in the sidebar showing the username (#1183), rather than
 * from `AccountPanel` itself, which no longer repeats it (#230).
 */
export async function signIn(page: Page, username: string, password: string): Promise<void> {
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Username', { exact: true }).fill(username);
  await dialog.getByLabel('Password', { exact: true }).fill(password);
  await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();
  const adopt = page.getByRole('button', { name: 'Add it to my account', exact: true });
  const signedIn = page.getByRole('banner').locator('.profile-tile-name', { hasText: username });
  await expect(adopt.or(signedIn)).toBeVisible();
  if (await adopt.isVisible()) {
    await adopt.click();
  }
  await expect(signedIn).toBeVisible();
}

/**
 * Switches the interface language in Preferences, where the segmented `[ EN | NL ]` control lives (#1183; the
 * profile popover no longer has it). It applies at once; the page the test was on is reopened afterwards, so the
 * caller carries on where it was, now in the new language.
 */
export async function setLanguage(page: Page, code: 'EN' | 'NL'): Promise<void> {
  const before = page.url();
  await page.goto(new URL('#/preferences', before).href);
  await page
    .getByRole('radiogroup', { name: /^(Language|Taal)$/ })
    .getByRole('radio', { name: code, exact: true })
    .check();
  await page.goto(before);
}

/** Opens Preferences from the sidebar's profile popover (#964): open the account menu, then choose Preferences. */
export async function openPreferences(page: Page): Promise<void> {
  await page
    .getByRole('banner')
    .locator('[aria-haspopup="true"].profile-tile, [aria-haspopup="true"].profile-tile-menu')
    .first()
    .click();
  await page.locator('.profile-popover').getByRole('link', { name: 'Preferences', exact: true }).click();
}

/**
 * Opens the Admin Panel from the sidebar's profile popover (#964): open the account menu on the
 * profile tile, then choose Admin Panel. Only an administrative role has the link.
 */
export async function openAdminPanel(page: Page): Promise<void> {
  const menu = page
    .getByRole('banner')
    .locator('[aria-haspopup="true"].profile-tile, [aria-haspopup="true"].profile-tile-menu')
    .first();
  await menu.click();
  await page.locator('.profile-popover').getByRole('link', { name: 'Admin Panel', exact: true }).click();
}

/** Opens a tool (#882): the sidebar's one Tools entry opens the first tool, and the others are route links on the page. */
export async function openTool(page: Page, name: string): Promise<void> {
  await page.getByRole('banner').getByRole('link', { name: 'Tools', exact: true }).click();
  await page.getByRole('navigation', { name: 'Tools subtabs' }).getByRole('link', { name, exact: true }).click();
}

/**
 * Chooses one option of a pill control (#1545): opens the pill by its accessible name (its label plus the current
 * value, so the match is anchored at the start of the name: a tooltip button that merely contains the label does not match), then clicks the matching radio in the card, which commits and closes it.
 */
export async function choosePill(page: Page, label: string, optionText: string): Promise<void> {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await page.getByRole('button', { name: new RegExp(`^${escaped}`) }).click();
  await page
    .getByRole('radiogroup', { name: label, exact: true })
    .getByRole('radio', { name: optionText, exact: true })
    .click();
}

/** Opens one kind of chart (`Natal`, `Draconic`, `Harmonic`, `Solar return` or `Lunar return`): the header's Charts link, then the page's Chart type pill (#511, #1545). */
export async function openChart(page: Page, type: string): Promise<void> {
  await page.getByRole('banner').getByRole('link', { name: 'Charts', exact: true }).click();
  await choosePill(page, 'Chart type', type);
}

/**
 * Opens the natal chart from the header's Charts link (#430), at one of its views (#511): the wheel
 * by default, or `Aspects`, `Placements` or `Patterns & condition` — ordinary links, not ARIA tabs.
 */
export async function openNatalChart(page: Page, view = 'Wheel'): Promise<void> {
  await openChart(page, 'Natal');
  if (view !== 'Wheel') await page.getByRole('link', { name: view, exact: true }).click();
}

/** The Extended settings drawer's five categories (#824, #1544), by their visible names. */
export type SettingsTab = 'Profile & frame' | 'Bodies' | 'Orbs & aspects' | 'Special points' | 'Display & glyphs';

/**
 * Opens the chart's Extended settings drawer (a right-anchored dialog, #824) from its trigger, if it is not open
 * already. With `tab`, it also selects that category, since a control lives in one category only.
 */
export async function openSettings(page: Page, tab?: SettingsTab): Promise<void> {
  const dialog = page.locator('dialog.settings-card');
  const trigger = page.locator('button.extended-settings-trigger');
  const chartActions = page.getByRole('button', { name: 'Chart actions', exact: true });
  // isVisible() does not wait, so let the chart row render before choosing a path (#1093: navigation no longer
  // idles 5 s first, which used to hide this).
  await expect(dialog.or(trigger).or(chartActions).first()).toBeVisible();
  // At 40rem and below the tab row's actions sit behind one "Chart actions" toggle (#818, #826).
  if (!(await dialog.isVisible()) && !(await trigger.isVisible())) await chartActions.click();
  if (!(await dialog.isVisible())) await trigger.click();
  await expect(dialog).toBeVisible();
  if (tab !== undefined) await openSettingsTab(page, tab);
}

/**
 * Selects one category of the drawer: the tab on a wide screen, the labelled select below 40rem (#824). Both name
 * the category the same way, so the helper reads whichever one is on screen.
 */
export async function openSettingsTab(page: Page, tab: SettingsTab): Promise<void> {
  const dialog = page.locator('dialog.settings-card');
  const wideTab = dialog.getByRole('tab', { name: tab, exact: true });
  if (await wideTab.isVisible()) {
    await wideTab.click();
    await expect(wideTab).toHaveAttribute('aria-selected', 'true');
  } else {
    await dialog.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: tab });
  }
  // Fine-tuning controls sit in a collapsed Advanced group on two of the tabs (#856). A spec that asks for a tab
  // wants the controls in it, so open the group; a spec about the collapsed state clicks the tabs itself. Bodies,
  // Orbs & aspects (its orb scale and minor aspects are on the first screen) and Display & glyphs have no Advanced
  // group (#1544).
  if (tab !== 'Display & glyphs' && tab !== 'Bodies' && tab !== 'Orbs & aspects') await openAdvancedGroup(page);
}

/** Opens the open tab's Advanced group (#856), if it is closed. */
export async function openAdvancedGroup(page: Page): Promise<void> {
  const panel = page.locator('dialog.settings-card [role="tabpanel"]:not([hidden])');
  const group = panel.getByRole('button', { name: /^Advanced/ });
  if ((await group.getAttribute('aria-expanded')) === 'false') await group.click();
  await expect(group).toHaveAttribute('aria-expanded', 'true');
}

/** Closes the card with "Apply and redraw": the draft settings and rulers are saved on the person, and the symbols it previewed stay (#510, #806). */
export async function applySettings(page: Page): Promise<void> {
  const dialog = page.locator('dialog.settings-card');
  await dialog.getByRole('button', { name: /^Apply and redraw/ }).click();
  await expect(dialog).toBeHidden();
}

/** Closes the card without applying: whatever was previewed or drafted in it, the rulers and the symbols included, is put back. */
export async function closeSettings(page: Page): Promise<void> {
  const dialog = page.locator('dialog.settings-card');
  if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** One text-showing operation in a PDF: the font resource it is set in (`F15`) and its text. */
export interface PdfTextRun {
  readonly font: string;
  readonly text: string;
}

/**
 * The text a jsPDF-generated PDF draws, run by run, in drawing order (#655). jsPDF writes its streams uncompressed;
 * text in an embedded font is hex glyph codes (`<0022…> Tj`), read back through that font's ToUnicode map, and
 * text in a built-in font is a literal string (`(…) Tj`).
 */
export function pdfTextRuns(raw: string): readonly PdfTextRun[] {
  const objectBody = (id: string): string => new RegExp(`\\n${id} 0 obj([^]*?)endobj`).exec(raw)?.[1] ?? '';
  const maps = new Map<string, Map<string, string>>();
  const mapFor = (resource: string): Map<string, string> => {
    const cached = maps.get(resource);
    if (cached !== undefined) return cached;
    const fontObject = new RegExp(`/${resource} (\\d+) 0 R`).exec(raw)?.[1];
    const toUnicode = fontObject === undefined ? undefined : /\/ToUnicode (\d+) 0 R/.exec(objectBody(fontObject))?.[1];
    const map = new Map<string, string>();
    if (toUnicode !== undefined) {
      for (const [, code, unicode] of objectBody(toUnicode).matchAll(/<([0-9a-f]{4})><([0-9a-f]{4,8})>/gi)) {
        if (code !== undefined && unicode !== undefined)
          map.set(code.toLowerCase(), String.fromCodePoint(parseInt(unicode, 16)));
      }
    }
    maps.set(resource, map);
    return map;
  };
  const runs: PdfTextRun[] = [];
  let font = '';
  for (const [, resource, hex, literal] of raw.matchAll(
    /\/(F\d+) [\d.]+ Tf|<([0-9a-f]+)> Tj|\(((?:\\.|[^\\)])*)\) Tj/gi,
  )) {
    if (resource !== undefined) font = resource;
    else if (hex !== undefined) {
      const map = mapFor(font);
      const text = (hex.toLowerCase().match(/.{4}/g) ?? []).map((code) => map.get(code) ?? '').join('');
      runs.push({ font, text });
    } else if (literal !== undefined) runs.push({ font, text: literal.replace(/\\(.)/g, '$1') });
  }
  return runs;
}
