/**
 * Tests for the worker bridge (protocol + host + client).
 *
 * These run the real engine behind a loopback transport rather than a real
 * Worker. That is a deliberate choice, not a shortcut: it exercises the actual
 * protocol, dispatch and error paths in Node with no polyfill, and every payload
 * is passed through `structuredClone` exactly as `postMessage` would. Anything
 * that is not genuinely cloneable — a class instance, a function, a getter —
 * fails here instead of only in a browser.
 */
import { describe, expect, it } from 'vitest';
import { computePlanetaryReturn } from '../src/domain/planetary-return.js';
import { SE } from '../src/ephemeris/generated-constants.js';
import {
  EphemerisEngineRestartedError,
  MAX_RESTARTS,
  WorkerEphemerisProvider,
  type EphemerisTransport,
} from '../src/ephemeris/client.js';
import { serveEphemeris, type WorkerScope } from '../src/ephemeris/worker.js';
import type { EphemerisRequest, EphemerisResponse } from '../src/ephemeris/protocol.js';
import { EphemerisError, type EphemerisProvider } from '../src/ephemeris/types.js';
import { julianDayFor } from '../src/time/julian.js';
import { resolveMoment } from '../src/time/resolve.js';
import type { BirthMomentInput } from '../src/time/types.js';
import { getEngine, localEpheBaseUrl, localWasmUrl } from './engine-harness.js';

/** An in-process transport that clones both directions, as postMessage does. */
function loopback(engine: EphemerisProvider): { transport: EphemerisTransport; closed: () => boolean } {
  let deliverToWorker: ((event: MessageEvent<EphemerisRequest>) => void) | undefined;
  let deliverToClient: (response: EphemerisResponse) => void = () => {};
  let closed = false;

  const scope: WorkerScope = {
    addEventListener: (_type, listener) => {
      deliverToWorker = listener;
    },
    postMessage: (message) => {
      const cloned = structuredClone(message);
      queueMicrotask(() => {
        deliverToClient(cloned);
      });
    },
    close: () => {
      closed = true;
    },
  };
  serveEphemeris(scope, engine);

  return {
    closed: () => closed,
    transport: {
      send: (request) => {
        const cloned = structuredClone(request);
        queueMicrotask(() => deliverToWorker?.({ data: cloned } as MessageEvent<EphemerisRequest>));
      },
      onMessage: (handler) => {
        deliverToClient = handler;
      },
      onError: () => {},
      close: () => {},
    },
  };
}

async function bridged(): Promise<WorkerEphemerisProvider> {
  const { transport } = loopback(await getEngine());
  return new WorkerEphemerisProvider(transport);
}

const JD_2024 = 2_460_310.5; // 2024-01-01 00:00 UT

describe('worker bridge', () => {
  it('returns positions identical to the direct engine', async () => {
    const direct = await getEngine();
    const client = await bridged();
    const jd = await client.julianDayFromUtc(1969, 7, 20, 20, 17, 40);

    expect(jd).toBe(await direct.julianDayFromUtc(1969, 7, 20, 20, 17, 40));

    for (const body of [SE.SE_SUN, SE.SE_MOON, SE.SE_PLUTO, SE.SE_CHIRON]) {
      // Exact equality, not a tolerance: the bridge must not alter numbers at all.
      expect(await client.position(jd, body)).toEqual(await direct.position(jd, body));
    }
  });

  it('round-trips houses, including the 1-based cusp array', async () => {
    const place = { latitude: 52.370216, longitude: 4.895168, altitude: 0 };
    const client = await bridged();
    const houses = await client.houses(JD_2024, place, 'P');

    expect(houses).toEqual(await (await getEngine()).houses(JD_2024, place, 'P'));
    // Index 0 is unused padding; cloning must preserve that shape or every chart
    // rotates by one house.
    expect(houses.cusps).toHaveLength(13);
    expect(houses.cusps[1]).toBeCloseTo(houses.ascendant, 10);
    expect(houses.cusps[10]).toBeCloseTo(houses.midheaven, 10);
  });

  it('returns Sun and Moon crossings identical to the direct engine', async () => {
    const direct = await getEngine();
    const client = await bridged();

    expect(await client.nextSunCrossing(JD_2024, 100)).toBe(await direct.nextSunCrossing(JD_2024, 100));
    expect(await client.nextMoonCrossing(JD_2024, 200)).toBe(await direct.nextMoonCrossing(JD_2024, 200));
  });

  it('preserves EphemerisError identity and context across the boundary', async () => {
    const client = await bridged();
    // Year 1500 is outside the shipped 1800-2399 data range, so the engine refuses.
    const jd = await client.julianDay(1500, 1, 1, 0);

    const thrown = await client.position(jd, SE.SE_SUN).then(
      () => undefined,
      (error: unknown) => error,
    );

    expect(thrown).toBeInstanceOf(EphemerisError);
    expect((thrown as EphemerisError).context.jd).toBeCloseTo(jd, 6);
    expect((thrown as EphemerisError).message).toMatch(/range/i);
  });

  it('serialises calls, so global WASM state cannot be observed mid-call', async () => {
    // The hazard is that swe_set_sid_mode is global mutable state: an engine that
    // yields between setting the mode and reading a position could have its mode
    // changed underneath it and return a chart wrong by a whole ayanamsa.
    //
    // The stub yields exactly there, which the real engine currently never does.
    // That is the point: this test pins the host's serialisation guarantee rather
    // than the engine's present-day synchronicity, and it does fail if the queue
    // in serveEphemeris is removed.
    const order: string[] = [];
    let mode = 'tropical';
    const stub = {
      async position(_jd: number, body: number) {
        const requested = body === SE.SE_MOON ? 'sidereal' : 'tropical';
        mode = requested;
        await Promise.resolve(); // the dangerous yield
        order.push(`${requested}:${mode}`);
        return {
          body,
          longitude: 0,
          latitude: 0,
          distance: 1,
          longitudeSpeed: 1,
          latitudeSpeed: 0,
          distanceSpeed: 0,
          retrograde: false,
        };
      },
    } as unknown as EphemerisProvider;

    const client = new WorkerEphemerisProvider(loopback(stub).transport);
    await Promise.all([client.position(JD_2024, SE.SE_SUN), client.position(JD_2024, SE.SE_MOON)]);

    // Each call must read back the mode it set. Interleaved, the first would
    // observe the second's mode.
    expect(order).toEqual(['tropical:tropical', 'sidereal:sidereal']);
  });

  it('keeps tropical and sidereal answers consistent through the bridge', async () => {
    // Not a concurrency test (see above): this checks that the zodiac option and
    // the ayanamsa call survive serialisation and still agree with each other.
    const client = await bridged();
    const sidereal = { kind: 'sidereal', ayanamsa: SE.SE_SIDM_LAHIRI } as const;

    const [tropical, lahiri, ayanamsa] = await Promise.all([
      client.position(JD_2024, SE.SE_SUN),
      client.position(JD_2024, SE.SE_SUN, { zodiac: sidereal }),
      client.ayanamsa(JD_2024, SE.SE_SIDM_LAHIRI),
    ]);

    const delta = ((tropical.longitude - lahiri.longitude + 540) % 360) - 180;
    expect(delta).toBeCloseTo(ayanamsa, 6);
    expect(ayanamsa).toBeGreaterThan(23);
    expect(ayanamsa).toBeLessThan(25);
  });

  it('forwards a user-defined ayanamsa definition through the bridge, giving the engine’s own value (#1964)', async () => {
    const client = await bridged();
    const engine = await getEngine();
    const user = { referenceDate: '1950-01-01', degrees: 23.2 };
    const [viaClient, direct] = await Promise.all([
      client.ayanamsa(JD_2024, SE.SE_SIDM_USER, { user }),
      engine.ayanamsa(JD_2024, SE.SE_SIDM_USER, { user }),
    ]);
    expect(viaClient).toBe(direct);
    await expect(client.ayanamsa(JD_2024, SE.SE_SIDM_USER)).rejects.toThrow(/user-defined ayanamsa/);
  });

  it('rejects in-flight calls when the worker dies rather than hanging', async () => {
    let failWorker: ((error: Error) => void) | undefined;
    const client = new WorkerEphemerisProvider({
      send: () => {},
      onMessage: () => {},
      onError: (handler) => {
        failWorker = handler;
      },
      close: () => {},
    });

    const inFlight = client.position(JD_2024, SE.SE_SUN);
    failWorker?.(new Error('worker exploded'));

    await expect(inFlight).rejects.toThrow('worker exploded');
    // Latched: later calls fail fast instead of queueing against a dead worker.
    await expect(client.position(JD_2024, SE.SE_MOON)).rejects.toThrow('worker exploded');
  });

  it('rejects a call the worker never answers, rather than hanging on it forever (#332)', async () => {
    // A worker that neither replies nor errors is the case `onError` cannot cover: the
    // iterative crossing searches can fail to converge inside the WASM engine, and then
    // the promise would never settle and the UI would show a spinner with no way out.
    const client = new WorkerEphemerisProvider(
      { send: () => {}, onMessage: () => {}, onError: () => {}, close: () => {} },
      { requestTimeoutMs: 10 },
    );

    await expect(client.nextSunCrossing(JD_2024, 0)).rejects.toThrow(/did not answer nextSunCrossing within 10ms/);
    // One stuck search is not a dead worker, so the provider is not latched fatal: the
    // next call gets its own chance (and its own timeout) rather than inheriting the
    // failure.
    await expect(client.position(JD_2024, SE.SE_SUN)).rejects.toThrow(/did not answer position/);
  });

  it('does not time out a call that answers in time', async () => {
    // The other half of the timeout: a short bound must not start failing ordinary calls.
    const { transport } = loopback(await getEngine());
    const client = new WorkerEphemerisProvider(transport, { requestTimeoutMs: 10_000 });
    await expect(client.position(JD_2024, SE.SE_SUN)).resolves.toBeDefined();
  });

  it('closes the worker scope on dispose and refuses further calls', async () => {
    // A private engine, so disposing does not tear down the shared one.
    const { transport, closed } = loopback(
      new (await import('../src/ephemeris/engine.js')).SwissEphemerisEngine({
        epheBaseUrl: localEpheBaseUrl,
        wasmUrl: localWasmUrl,
      }),
    );
    const client = new WorkerEphemerisProvider(transport);
    await client.initialize();
    await client.dispose();

    expect(closed()).toBe(true);
    await expect(client.position(JD_2024, SE.SE_SUN)).rejects.toThrow(/disposed/i);
  });

  it('reports the Swiss Ephemeris version through the bridge', async () => {
    // The About page needs this; it only reaches it via the worker.
    expect(await (await bridged()).version()).toMatch(/^\d+\.\d+/);
  });

  it('resolves a house system display name through the bridge', async () => {
    const client = await bridged();
    expect(await client.houseSystemName('P')).toBe(await (await getEngine()).houseSystemName('P'));
  });

  it('resolves an ayanamsa display name through the bridge', async () => {
    const client = await bridged();
    expect(await client.ayanamsaName(SE.SE_SIDM_LAHIRI)).toBe(
      await (await getEngine()).ayanamsaName(SE.SE_SIDM_LAHIRI),
    );
  });

  it('finds a genuine Uranus return through the bridge within a real-world time budget (#71)', async () => {
    // A Uranus return's generic crossing search makes thousands of individual
    // ephemeris calls (#71's OUTER_PLANET_CROSSING_BUDGET). Each one here pays
    // the real postMessage-equivalent cost — structuredClone plus a
    // queueMicrotask hop each way — that `getEngine()`'s direct, in-process
    // timing never pays. This is the actual number a chart's UI thread would
    // wait on if it ever wired up a return search behind the real worker.
    const client = await bridged();
    const natal: BirthMomentInput = {
      civil: { year: 1990, month: 6, day: 15, hour: 14, minute: 30, second: 0 },
      coordinates: { latitude: 38.7478, longitude: -85.0672 },
      offsetOverrideMinutes: -300,
    };
    const natalJd = await julianDayFor(client, resolveMoment(natal));

    const start = performance.now();
    const result = await computePlanetaryReturn(natal, SE.SE_URANUS, natalJd + 5 * 365.25, client);
    const elapsedMs = performance.now() - start;

    expect(result.returnJd).toBeGreaterThan(natalJd + 75 * 365.25);
    // Generous: this guards against an accidental quadratic blow-up (e.g. the
    // bisectCrossing redundant-fetch regressing), not a tight perf budget.
    expect(elapsedMs).toBeLessThan(15_000);
  });
});

/** A position stub's answer: the shape `position` returns, with a recognisable longitude. */
function stubPosition(body: number, longitude: number) {
  return {
    body,
    longitude,
    latitude: 0,
    distance: 1,
    longitudeSpeed: 1,
    latitudeSpeed: 0,
    distanceSpeed: 0,
    retrograde: false,
  };
}

/** An engine whose WASM instance has aborted: every position call throws Emscripten's abort, as #1856 reported. */
function abortingEngine(): EphemerisProvider {
  return {
    initialize: () => Promise.resolve(),
    position: () => {
      const error = new Error('Aborted(segmentation fault). Build with -sASSERTIONS for more info.');
      error.name = 'RuntimeError';
      return Promise.reject(error);
    },
  } as unknown as EphemerisProvider;
}

/** A healthy replacement engine that counts how often it is initialised. */
function healthyEngine(): { engine: EphemerisProvider; initialized: () => number } {
  let count = 0;
  const engine = {
    initialize: () => {
      count += 1;
      return Promise.resolve();
    },
    position: (_jd: number, body: number) => Promise.resolve(stubPosition(body, 123)),
  } as unknown as EphemerisProvider;
  return { engine, initialized: () => count };
}

/** A transport that records whether it was closed. */
function closable(transport: EphemerisTransport): { transport: EphemerisTransport; closed: () => boolean } {
  let closed = false;
  return {
    closed: () => closed,
    transport: {
      ...transport,
      close: () => {
        closed = true;
      },
    },
  };
}

describe('engine abort recovery (#1856)', () => {
  it('restarts the engine after an Emscripten abort: the aborted call says so, and the next call works', async () => {
    const dead = closable(loopback(abortingEngine()).transport);
    const healthy = healthyEngine();
    let spawned = 0;
    const client = new WorkerEphemerisProvider(dead.transport, {
      spawn: () => {
        spawned += 1;
        return loopback(healthy.engine).transport;
      },
    });
    await client.initialize();

    await expect(client.position(JD_2024, SE.SE_SUN)).rejects.toBeInstanceOf(EphemerisEngineRestartedError);
    expect(spawned).toBe(1);
    expect(dead.closed()).toBe(true);

    const next = await client.position(JD_2024, SE.SE_SUN);
    expect(next.longitude).toBe(123);
    // The fresh engine was initialised (once) before it answered.
    expect(healthy.initialized()).toBe(1);
  });

  it('rejects the calls that were queued on the dead engine, then serves new calls', async () => {
    const healthy = healthyEngine();
    const client = new WorkerEphemerisProvider(loopback(abortingEngine()).transport, {
      spawn: () => loopback(healthy.engine).transport,
    });
    await client.initialize();

    const results = await Promise.allSettled([
      client.position(JD_2024, SE.SE_SUN),
      client.position(JD_2024, SE.SE_MOON),
      client.position(JD_2024, SE.SE_MARS),
    ]);
    for (const result of results) {
      expect(result.status).toBe('rejected');
      if (result.status === 'rejected') expect(result.reason).toBeInstanceOf(EphemerisEngineRestartedError);
    }
    await expect(client.position(JD_2024, SE.SE_MOON)).resolves.toMatchObject({ longitude: 123 });
  });

  it('stops restarting after MAX_RESTARTS within the window, and latches the original abort', async () => {
    let spawned = 0;
    const client = new WorkerEphemerisProvider(loopback(abortingEngine()).transport, {
      spawn: () => {
        spawned += 1;
        return loopback(abortingEngine()).transport;
      },
    });
    await client.initialize();
    for (let attempt = 0; attempt < MAX_RESTARTS; attempt += 1) {
      await expect(client.position(JD_2024, SE.SE_SUN)).rejects.toBeInstanceOf(EphemerisEngineRestartedError);
    }
    expect(spawned).toBe(MAX_RESTARTS);
    // The next abort latches: no more restarts, and every later call fails fast with the engine's own message.
    await expect(client.position(JD_2024, SE.SE_SUN)).rejects.toThrow(/Aborted\(segmentation fault\)/);
    await expect(client.position(JD_2024, SE.SE_SUN)).rejects.toThrow(/Aborted\(segmentation fault\)/);
    expect(spawned).toBe(MAX_RESTARTS);
  });

  it('without a spawn factory, an abort passes through unchanged and nothing restarts', async () => {
    const client = new WorkerEphemerisProvider(loopback(abortingEngine()).transport);
    await client.initialize();
    await expect(client.position(JD_2024, SE.SE_SUN)).rejects.toThrow(/Aborted\(segmentation fault\)/);
  });

  it('restarts after the worker itself dies, when a spawn factory is given', async () => {
    let failWorker: ((error: Error) => void) | undefined;
    const healthy = healthyEngine();
    const client = new WorkerEphemerisProvider(
      {
        send: () => {},
        onMessage: () => {},
        onError: (handler) => {
          failWorker = handler;
        },
        close: () => {},
      },
      { spawn: () => loopback(healthy.engine).transport },
    );
    const inFlight = client.position(JD_2024, SE.SE_SUN);
    failWorker?.(new Error('worker exploded'));
    await expect(inFlight).rejects.toBeInstanceOf(EphemerisEngineRestartedError);
    await expect(client.position(JD_2024, SE.SE_SUN)).resolves.toMatchObject({ longitude: 123 });
  });
});

/** An engine whose calls never settle, so the worker's serial queue stays blocked behind the head request (#2095). */
function stuckEngine(): EphemerisProvider {
  return {
    initialize: () => Promise.resolve(),
    position: () => new Promise<never>(() => {}),
  } as unknown as EphemerisProvider;
}

describe('worker timeout recovery (#2095)', () => {
  it('terminates and replaces a worker whose head request never settles, then recomputes on the new one', async () => {
    const stuck = closable(loopback(stuckEngine()).transport);
    const direct = await getEngine();
    let spawned = 0;
    const client = new WorkerEphemerisProvider(stuck.transport, {
      requestTimeoutMs: 20,
      spawn: () => {
        spawned += 1;
        return loopback(direct).transport;
      },
    });
    await client.initialize();

    const head = client.position(JD_2024, SE.SE_SUN);
    const queued = client.position(JD_2024, SE.SE_MOON);
    await expect(head).rejects.toThrow(/did not answer position within 20ms/);
    // The call queued behind the stuck head was on the retired worker: it is told so, not left hanging.
    await expect(queued).rejects.toBeInstanceOf(EphemerisEngineRestartedError);
    expect(spawned).toBe(1);
    expect(stuck.closed()).toBe(true);

    // A fresh calculation on the replacement is the exact engine result, recomputed, not stale or partial.
    await expect(client.position(JD_2024, SE.SE_SUN)).resolves.toEqual(await direct.position(JD_2024, SE.SE_SUN));
  });

  it('keeps the restart limit: after MAX_RESTARTS timeouts the failure latches', async () => {
    let spawned = 0;
    const client = new WorkerEphemerisProvider(loopback(stuckEngine()).transport, {
      requestTimeoutMs: 10,
      spawn: () => {
        spawned += 1;
        return loopback(stuckEngine()).transport;
      },
    });
    await client.initialize();
    for (let attempt = 0; attempt <= MAX_RESTARTS; attempt += 1) {
      await expect(client.position(JD_2024, SE.SE_SUN)).rejects.toThrow(/did not answer position within 10ms/);
    }
    expect(spawned).toBe(MAX_RESTARTS);
    // Latched with the timeout error: later calls fail fast and nothing more is spawned.
    await expect(client.position(JD_2024, SE.SE_SUN)).rejects.toThrow(/did not answer position within 10ms/);
    expect(spawned).toBe(MAX_RESTARTS);
  });

  it('ignores a late reply from the retired worker', async () => {
    let lateReply: ((response: EphemerisResponse) => void) | undefined;
    const healthy = healthyEngine();
    const client = new WorkerEphemerisProvider(
      {
        send: () => {},
        onMessage: (handler) => {
          lateReply = handler;
        },
        onError: () => {},
        close: () => {},
      },
      { requestTimeoutMs: 10, spawn: () => loopback(healthy.engine).transport },
    );
    await expect(client.position(JD_2024, SE.SE_SUN)).rejects.toThrow(/did not answer position/);
    lateReply?.({ id: 1, ok: true, value: stubPosition(SE.SE_SUN, 999) });
    await expect(client.position(JD_2024, SE.SE_SUN)).resolves.toMatchObject({ longitude: 123 });
  });
});
