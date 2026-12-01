import { describe, expect, it, vi } from 'vitest';
import { type ClipboardHost, copyText } from '../src/ui/clipboard.js';

describe('copyText (#2110)', () => {
  it('copies when the API is there', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    const host: ClipboardHost = { clipboard: { writeText } };

    await expect(copyText('a\tb', host)).resolves.toBe('copied');
    expect(writeText).toHaveBeenCalledWith('a\tb');
  });

  it('reports a denied write', async () => {
    const host: ClipboardHost = {
      clipboard: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) },
    };

    await expect(copyText('x', host)).resolves.toBe('failed');
  });

  it('reports a missing API without throwing', async () => {
    await expect(copyText('x', {})).resolves.toBe('unavailable');
    await expect(copyText('x', { clipboard: {} })).resolves.toBe('unavailable');
  });
});
