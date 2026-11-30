/**
 * Corpus routing and eviction for the service worker (#2089).
 *
 * `corpus` must be returned for exactly `/corpus/<locale>.json` and nothing
 * else: a prefix match would cache `/api/corpus-overrides/*` or traversal paths.
 */
import { describe, expect, it } from 'vitest';
import { corpusCacheName, ephemerisCacheName, shellCacheName, staleCaches } from '../src/pwa/cache-names.js';
import { classify, type RouteRequest } from '../src/pwa/routing.js';

function request(overrides: Partial<RouteRequest> = {}): RouteRequest {
  return { pathname: '/', method: 'GET', sameOrigin: true, mode: 'cors', ...overrides };
}

describe('classify: corpus', () => {
  it('routes exactly /corpus/<locale>.json for each supported locale', () => {
    expect(classify(request({ pathname: '/corpus/en.json' }))).toBe('corpus');
    expect(classify(request({ pathname: '/corpus/nl.json' }))).toBe('corpus');
  });

  it.each([
    '/corpus/',
    '/corpus',
    '/corpus/x/../en.json',
    '/corpus/fr.json',
    '/corpus/en.json.map',
    '/corpus/en/x.json',
    '/api/corpus-overrides/en',
  ])('bypasses %s', (pathname) => {
    expect(classify(request({ pathname }))).toBe('bypass');
  });

  it('bypasses a cross-origin or non-GET corpus request', () => {
    expect(classify(request({ pathname: '/corpus/en.json', sameOrigin: false }))).toBe('bypass');
    expect(classify(request({ pathname: '/corpus/en.json', method: 'POST' }))).toBe('bypass');
  });
});

describe('staleCaches: corpus', () => {
  it('keeps the current corpus cache and deletes older corpus caches', () => {
    const existing = [
      shellCacheName('2'),
      ephemerisCacheName('2'),
      corpusCacheName('2'),
      corpusCacheName('1'),
      'other-cache',
    ];
    expect(staleCaches(existing, '2')).toEqual([corpusCacheName('1')]);
  });
});
