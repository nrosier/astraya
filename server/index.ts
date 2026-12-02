/**
 * Astraya's HTTP server.
 *
 * It serves the built single-page app, and — as of M8 — local-account sign-in
 * (`server/auth/`) and an operation relay (`server/ops/`) against a SQLite
 * database it owns (`server/db.ts`). All additive: a user who never signs in
 * reaches this server only to download the app itself, exactly as before.
 *
 * It never participates in calculation. Charts are computed in the browser, and
 * the server stores accounts and an opaque operation log, never a person or a
 * chart — see ADR 0002.
 */

/**
 * @module index
 * @purpose Astraya's Fastify app factory and process entry point: serves the built single-page app and, additively, local-account sign-in and the operation sync relay.
 * @conventions Never participates in chart calculation — the server stores accounts and an opaque operation log only (ADR 0002); the cross-origin-write check (`csrf.ts`) and the CSP/security-header hooks are registered before every route, including the static handler, so no route can be added that bypasses them; `trustProxy` is read from `ASTRAYA_TRUST_PROXY` and defaults to trusting nothing; each `build()` owns an unref'd hourly expired-session sweep (`auth/sessions.ts`), cleared in `onClose` before the database closes.
 * @exports build, BuildOptions, SESSION_SWEEP_INTERVAL_MS
 */
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import Fastify, { type FastifyError } from 'fastify';
import { STATUS_CODES } from 'node:http';
import { errorCodeForStatus } from './error-codes.ts';
import fastifyStatic from '@fastify/static';
import fastifyCookie from '@fastify/cookie';
import fastifyRateLimit from '@fastify/rate-limit';
import { buildCsp, stripCspMeta } from './csp.ts';
import { isCrossOriginWrite } from './csrf.ts';
import { openDatabase } from './db.ts';
import { registerAuthRoutes } from './auth/routes.ts';
import { registerTotpRoutes } from './auth/totp-routes.ts';
import { sweepExpiredSessions } from './auth/sessions.ts';
import { registerAdminRoutes } from './auth/admin-routes.ts';
import { loadOidcConfig } from './auth/oidc.ts';
import { adminGroupStartupNotice } from './auth/admin-promotion.ts';
import { registerOpsRoutes } from './ops/routes.ts';
import { isEntryPoint, opsDbPath } from './ops/cli.ts';
import { registerCorpusOverrideRoutes } from './corpus-overrides-routes.ts';
import { registerCorpusCandidateRoutes } from './corpus-candidates-routes.ts';
import { registerCorpusSubmissionRoutes } from './corpus-submissions-routes.ts';
import { registerProfileOverlayRoute } from './profile-overlay.ts';
import { registerInterpretationRoutes } from './interpretation-routes.ts';

const here = dirname(fileURLToPath(import.meta.url));
const distRoot = resolve(here, '..', 'dist');

const PORT = Number(process.env.PORT ?? 8080);
const HOST = process.env.HOST ?? '0.0.0.0';
const DB_PATH = opsDbPath(process.env, resolve(here, '..', 'data', 'astraya.db'));

/**
 * `trustProxy` controls whether Fastify honours `X-Forwarded-For`/`X-Forwarded-Proto`
 * at all. Read from `ASTRAYA_TRUST_PROXY` rather than hardcoded `true`: trusting those
 * headers unconditionally means any client, not just a real reverse proxy, can spoof
 * them — defeating `@fastify/rate-limit`'s per-IP keying, and letting a request claim
 * `X-Forwarded-Proto: http` to get a session cookie minted without `Secure`
 * (`isSecureRequest` in `auth/routes.ts` trusts `request.protocol`, which is exactly
 * what this setting governs). Unset means no reverse proxy is trusted, which is the
 * safe default for a deployment with no reverse proxy in front of it.
 *
 * Deliberately no hop-count (bare integer) support: Fastify treats a numeric
 * `trustProxy` as untrustworthy and fails closed (trusts nothing), because a hop count
 * alone cannot validate the immediate peer — a direct client could just send enough
 * hops' worth of `X-Forwarded-For` entries to make itself look like it arrived through
 * that many proxies. A list of the actual trusted proxy IPs/CIDRs is the only form that
 * can be validated against who is actually connecting, so that's the only list form
 * this accepts.
 */
function parseTrustProxy(value: string | undefined): boolean | string[] {
  if (value === undefined || value === '') return false;
  return value.split(',').map((entry) => entry.trim());
}
const TRUST_PROXY = parseTrustProxy(process.env.ASTRAYA_TRUST_PROXY);

/**
 * Hashed build assets and the ephemeris data files are immutable for the life of a
 * release, so they are cached hard. `index.html` must not be, or a browser would
 * keep loading an old app against new assets after a deploy.
 */
const IMMUTABLE = 'public, max-age=31536000, immutable';
const NO_CACHE = 'no-cache';
/** Private API responses: not stored by the browser or any shared cache (#2083). */
const PRIVATE_NO_STORE = 'private, no-store';

/**
 * 180 days, subdomains included — long enough to be worth setting, short enough that a
 * deployer who later moves off TLS is not locked out for two years. Deliberately no
 * `preload`: that is a one-way submission to a browser-vendor list on behalf of someone
 * else's domain, which is not this server's decision to make.
 */
const HSTS = 'max-age=15552000; includeSubDomains';

/** How often `build()` sweeps expired sessions from the database (#1364). */
export const SESSION_SWEEP_INTERVAL_MS = 60 * 60 * 1000;

export interface BuildOptions {
  /** Overrides `ASTRAYA_DB_PATH`. Tests pass `:memory:` so nothing touches disk. */
  readonly dbPath?: string;
  /** Sends the server log to this stream instead of stdout; tests use it to assert that nothing secret is logged. */
  readonly logStream?: NodeJS.WritableStream;
  /** Serves the built app from this folder instead of `dist/`; the cross-engine e2e update test serves a copy it can change. */
  readonly distRoot?: string;
}

export async function build(options: BuildOptions = {}) {
  const app = Fastify({
    // Set explicitly, not left to Fastify's default (#919). A single op is one base64 payload
    // inside the JSON body: a near-maximum (50,000-character) note revision is about 67 KB for
    // Latin text and about 200 KB for CJK text. 1 MiB leaves room for one such op plus JSON
    // overhead, with headroom for escaped control characters. The client keeps each push batch
    // under `PUSH_BATCH_MAX_BYTES` (src/sync/engine.ts), so many near-maximum ops are split into
    // several requests rather than refused with 413. The default is kept on purpose: the admin
    // corpus-candidate import takes up to 5,000 entries in one body, and a smaller limit would
    // break it.
    bodyLimit: 1024 * 1024,
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
      ...(options.logStream !== undefined ? { stream: options.logStream } : {}),
      // The default `req` serializer logs the full URL, including a query string —
      // e.g. `/auth/oidc/callback?code=…&state=…` (#313b). Never needed for this
      // log's purpose (request-rate/error diagnostics), so drop it entirely rather
      // than try to redact specific known-sensitive parameter names.
      serializers: {
        req(request) {
          return { method: request.method, url: request.url.split('?')[0] ?? request.url };
        },
      },
    },
    trustProxy: TRUST_PROXY,
  });

  // One error boundary (#1362). Fastify's default handler sends every thrown error's message to
  // the client. A 4xx (413 body limit, 415 media type, 429 rate limit, 400 parser) is a client
  // fault whose message is safe and useful, so it keeps its status and message; anything else is
  // logged in full here and answered with a generic body that carries no thrown text.
  app.setErrorHandler((error: FastifyError, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      return reply.code(status).send({
        statusCode: status,
        code: errorCodeForStatus(status),
        error: STATUS_CODES[status] ?? 'Error',
        message: error.message,
      });
    }
    request.log.error({ err: error }, 'unhandled error');
    const generic = STATUS_CODES[status] ?? 'Internal Server Error';
    return reply
      .code(status)
      .send({ statusCode: status, code: errorCodeForStatus(status), error: generic, message: generic });
  });

  const db = openDatabase(options.dbPath ?? DB_PATH);
  // #1364: expired sessions (and an OIDC row's stored ID token) are deleted hourly. Owned by this
  // app instance, not module scope, so each `build()` gets its own timer and `close()` stops it.
  // unref: cleanup must never be the reason the process stays alive.
  const sessionSweep = setInterval(() => {
    void sweepExpiredSessions(db, app.log);
  }, SESSION_SWEEP_INTERVAL_MS).unref();
  app.addHook('onClose', () => {
    clearInterval(sessionSweep);
    db.close();
  });

  // `loadOidcConfig` throws on a present-but-malformed issuer — deliberately, so
  // a deployment mistake fails the boot rather than silently serving OIDC-less.
  const oidcConfig = loadOidcConfig();
  const adminGroupNotice = adminGroupStartupNotice(
    oidcConfig !== null,
    oidcConfig?.adminGroupClaim ?? process.env.ASTRAYA_OIDC_ADMIN_GROUP_CLAIM ?? 'groups',
  );
  if (adminGroupNotice) app.log[adminGroupNotice.level](adminGroupNotice.message);
  // A self-hosted Nominatim instance (#290, #291): its origin replaces the default
  // public Nominatim host in `connect-src`. Must match the scheme+host
  // `VITE_NOMINATIM_URL` was built against, or the CSP blocks the lookup.
  const geocodeOrigin = process.env.ASTRAYA_GEOCODE_ORIGIN;
  const csp = buildCsp({
    ...(oidcConfig ? { issuerOrigin: new URL(oidcConfig.issuer).origin } : {}),
    ...(geocodeOrigin ? { geocodeOrigin } : {}),
  });

  // HSTS is only correct once the deployment is actually served over TLS, and
  // `ASTRAYA_PUBLIC_URL` is the one place a deployer already states that (#339). Sending it
  // unconditionally would make a plain-HTTP instance — the local-network case this app is
  // built for — unreachable in any browser that had ever seen the header. `URL.parse`
  // rather than `new URL`: a malformed value here must not become a boot failure for a
  // server that has no other reason to need it.
  const publicOrigin = process.env.ASTRAYA_PUBLIC_URL ? URL.parse(process.env.ASTRAYA_PUBLIC_URL) : null;
  const hsts = publicOrigin?.protocol === 'https:';

  await app.register(fastifyCookie);
  await app.register(fastifyRateLimit, { global: false });

  // Registered before every route, including the static handler, so no write can be added
  // that forgets it — see `server/csrf.ts` for why this is an origin check rather than a
  // token.
  app.addHook('onRequest', async (request, reply) => {
    const allowedHosts = publicOrigin === null ? [request.host] : [request.host, publicOrigin.host];
    if (isCrossOriginWrite({ method: request.method, origin: request.headers.origin, allowedHosts })) {
      await reply.code(403).send({ code: 'cross-origin-rejected', error: 'Cross-origin request rejected' });
    }
  });

  // No await in this body, on purpose: Fastify's hook contract is the same async signature for
  // every hook, and the `onRequest` hook just above genuinely awaits — keeping every hook here
  // one shape is worth more than trimming `async` off this one (same reasoning as the carve-outs
  // for `src/ephemeris/engine.ts` and the test doubles in `test/**/*.ts`).
  // oxlint-disable-next-line typescript/require-await
  app.addHook('onSend', async (request, reply) => {
    reply.header('Content-Security-Policy', csp.header);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    if (hsts) reply.header('Strict-Transport-Security', HSTS);
    // Birth data never leaves the browser, and the app has no use for camera/microphone,
    // so those stay denied. Geolocation is allowed for this origin only (#248's opt-in
    // "Use my location" map control) — it never leaves the browser either, and the
    // permission still requires an explicit user gesture and browser prompt per use.
    reply.header('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()');
    if (request.url.startsWith('/ephe/') || request.url.startsWith('/assets/')) {
      reply.header('Cache-Control', IMMUTABLE);
    } else if (!request.url.startsWith('/healthz')) {
      // A route that set its own policy keeps it: a `noStore` route that set `no-store` (the TOTP enrolment routes, #1500,
      // and the profile overlay, #2083), or the app shell's explicit `no-cache`. A response with no policy of its own is
      // private, so it is not stored by the browser or a shared cache: `private, no-store` (#2083), not `no-cache`.
      const ownPolicy = reply.getHeader('Cache-Control');
      const keepsOwnNoStore = request.routeOptions.config.noStore === true && ownPolicy === 'no-store';
      // The app shell is public HTML, served statically from the build (`/`, `/index.html`): it keeps `no-cache`, as the
      // shell is revalidated on every load (#2083 leaves the shell as it was).
      // The static plugin sets its own `public, max-age=0` on a file it serves; the shell has always been `no-cache` here,
      // so an HTML response keeps the policy it had before this change (#2083 leaves the shell as it was).
      const isHtml = (reply.getHeader('Content-Type') ?? '').toString().startsWith('text/html');
      if (isHtml) {
        reply.header('Cache-Control', NO_CACHE);
      } else if (!keepsOwnNoStore && ownPolicy !== NO_CACHE) {
        reply.header('Cache-Control', PRIVATE_NO_STORE);
      }
    }
  });

  app.get('/healthz', () => ({ status: 'ok' }));

  registerAuthRoutes(app, db);
  registerTotpRoutes(app, db);
  registerAdminRoutes(app, db);
  registerOpsRoutes(app, db);
  registerCorpusOverrideRoutes(app, db);
  registerCorpusCandidateRoutes(app, db);
  registerCorpusSubmissionRoutes(app, db);
  registerProfileOverlayRoute(app, db);
  registerInterpretationRoutes(app, db);

  await app.register(fastifyStatic, { root: options.distRoot ?? distRoot, index: ['index.html'] });

  // Only computed when an issuer is configured, and only read from disk on first
  // request, not here: CI runs the test suite before `npm run build`, so `dist/`
  // doesn't exist yet while `build()` is called from tests — an eager read here
  // would make every server test depend on a prior build having already run.
  let strippedIndexHtml: Buffer | undefined;
  async function getStrippedIndexHtml(): Promise<Buffer> {
    if (!strippedIndexHtml) {
      const raw = await readFile(resolve(options.distRoot ?? distRoot, 'index.html'), 'utf8');
      strippedIndexHtml = Buffer.from(stripCspMeta(raw), 'utf8');
    }
    return strippedIndexHtml;
  }

  // `@fastify/static`'s `wildcard: true` (the default) registers exactly one
  // route, `GET/HEAD /*` — not a literal `/` — so find-my-way's exact-beats-
  // wildcard resolution means this route wins regardless of registration order.
  // Only registered when an issuer or a self-hosted geocode origin is configured:
  // the static meta tag can't express an issuer-scoped `connect-src`/`form-action`
  // or a non-default `connect-src` geocode host, so once either exists the header
  // becomes the only correct copy of the policy (see `stripCspMeta`'s doc comment).
  if (oidcConfig || geocodeOrigin) {
    app.get('/', async (_request, reply) => {
      return reply
        .type('text/html; charset=utf-8')
        .header('Cache-Control', NO_CACHE)
        .send(await getStrippedIndexHtml());
    });
  }

  // SPA fallback. Routes are client-side, so an unknown path is the app's problem
  // to resolve, not a 404 — except for API paths, where a 404 is the honest answer.
  app.setNotFoundHandler(async (request, reply) => {
    if (request.url.startsWith('/api/')) return reply.code(404).send({ code: 'not-found', error: 'Not found' });
    if (oidcConfig) {
      return reply
        .type('text/html; charset=utf-8')
        .header('Cache-Control', NO_CACHE)
        .send(await getStrippedIndexHtml());
    }
    return reply.type('text/html').header('Cache-Control', NO_CACHE).sendFile('index.html');
  });

  return app;
}

if (isEntryPoint(import.meta.url, process.argv[1])) {
  const app = await build();

  // Containers are stopped with SIGTERM. Without this the process is killed
  // mid-request and the orchestrator reports an unclean exit on every deploy.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => {
      app.log.info(`${signal} received, shutting down`);
      void app.close().then(() => process.exit(0));
    });
  }

  try {
    await app.listen({ port: PORT, host: HOST });
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}
