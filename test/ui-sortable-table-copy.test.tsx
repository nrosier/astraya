// @vitest-environment jsdom
/**
 * The Copy action in SortableTable (#2110): it goes through the shared clipboard helper, and the result is announced
 * through StatusMessage — a success as a polite live region, a refusal or a missing API as an alert with the fallback.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SortableTable } from '../src/ui/SortableTable.js';
import { type TableColumn } from '../src/ui/table-sort.js';

interface Row {
  readonly id: string;
  readonly house: number;
}

const ROWS: readonly Row[] = [
  { id: 'a', house: 1 },
  { id: 'b', house: 2 },
];

const COLUMNS: readonly TableColumn<Row>[] = [{ key: 'house', label: 'House', valueOf: (row) => row.house }];

let root: Root | undefined;

function mount(node: React.ReactNode): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(node);
  });
  return container;
}

function table(): HTMLElement {
  return mount(
    <SortableTable
      caption="Demo"
      columns={COLUMNS}
      rows={ROWS}
      getRowKey={(row) => row.id}
      downloadFilename="demo.csv"
    />,
  );
}

async function clickCopy(container: HTMLElement): Promise<void> {
  const copy = Array.from(container.querySelectorAll('button')).find((button) =>
    /Copy|Copied/.test(button.textContent),
  );
  expect(copy).toBeDefined();
  await act(async () => {
    copy?.click();
    await Promise.resolve();
    await Promise.resolve();
  });
}

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('SortableTable Copy (#2110)', () => {
  it('announces a successful copy and shows Copied on the button', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const container = table();
    await clickCopy(container);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(container.querySelector('button')?.textContent).toContain('Copied');
    const status = container.querySelector('[role=status]');
    expect(status?.textContent).toContain('Copied to the clipboard.');
    expect(status?.className).toContain('sr-only');
  });

  it('announces a denied copy as an alert with the fallback', async () => {
    const writeText = vi.fn(() => Promise.reject(new DOMException('denied', 'NotAllowedError')));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const container = table();
    await clickCopy(container);
    const alert = container.querySelector('[role=alert]');
    expect(alert?.textContent).toContain('Could not copy: the browser did not allow access to the clipboard.');
    expect(alert?.textContent).toContain('Use Download CSV instead.');
    expect(container.querySelector('button')?.textContent).not.toContain('Copied');
  });

  it('announces a missing clipboard API as an alert without throwing', async () => {
    vi.stubGlobal('navigator', {});
    const container = table();
    await clickCopy(container);
    const alert = container.querySelector('[role=alert]');
    expect(alert?.textContent).toContain('Copying is not available in this browser or on this connection.');
    expect(alert?.textContent).toContain('Use Download CSV instead.');
  });
});
