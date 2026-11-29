/**
 * The local-account HTTP surface: sign in, sign out, "who am I", and the
 * one-time bootstrap that creates the first admin. Mounted unconditionally —
 * signing in is optional (the anonymous path elsewhere on this server is
 * untouched), but the routes that make it possible always exist.
 */

/**
 * @module routes
 * @purpose The local-account HTTP surface: login, logout, "who am I", OIDC config/callback, first-admin setup, and setting a password from an admin-issued link.
 * @conventions Mounted unconditionally — signing in is optional, the anonymous path elsewhere on this server is untouched; session cookies are always `httpOnly`, `sameSite: 'lax'`, and `secure` only when the request is actually HTTPS; `/api/setup` returns 404 rather than 403 once already bootstrapped, so the route's existence isn't confirmed to an attacker; an account with TOTP enabled (#1500) signs in only when the login body also carries `totpCode` (a current code or a recovery code, checked by `login-totp.ts` after the password), and a missing or wrong code gets the wrong-password response and counts on the same per-username throttle.
 * @exports registerAuthRoutes
 */
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Database } from '../db.ts';
import {
  describeOidcAdminGroupCheck,
  promoteLocalUserIfAllowlisted,
  promoteOidcUserIfGroupMatched,
} from './admin-promotion.ts';
import { superAdminExists, announceBootstrap, checkBootstrapToken } from './bootstrap.ts';
import {
  getUserByUsername,
  getUserByOidcIdentity,
  getUserByPasswordSetToken,
  getUserCredentialsByUsername,
  getCredentialState,
  consumePasswordSetToken,
  createOidcUser,
  resolveUser,
  roleFields,
} from './identity.ts';
import { clearLoginThrottle, isLoginThrottled, recordFailedLogin } from './login-throttle.ts';
import { checkLoginSecondStep } from './login-totp.ts';
import { exchangeCode, getDiscovery, getEndSessionEndpoint, loadOidcConfig, verifyIdToken } from './oidc.ts';
import { DUMMY_PASSWORD_HASH, hashPassword, passwordIsTooWeak, verifyPassword } from './passwords.ts';
import { SESSION_COOKIE, createSession, getSession, revokeAllSessionsForUser, revokeSession } from './sessions.ts';
import { BODY_REQUIRED_ERROR, bodyObject } from '../request-body.ts';

/** `Secure` only makes sense once the app is actually served over HTTPS. */
function isSecureRequest(request: { protocol: string }): boolean {
  return request.protocol === 'https';
}

/**
 * Generous for any real username, but a firm bound: with no cap, an attacker
 * cycling through huge usernames grows `login-throttle.ts`'s per-username map
 * with a small number of huge keys instead of many small ones (#317).
 */
const MAX_USERNAME_LENGTH = 64;

interface LoginBody {
  readonly username?: unknown;
  readonly password?: unknown;
  /** The TOTP second step (#1500): a current code or a recovery code, sent with the password again. */
  readonly totpCode?: unknown;
}

interface SetupBody {
  readonly token?: unknown;
  readonly username?: unknown;
  readonly password?: unknown;
}

interface OidcCallbackBody {
  readonly code?: unknown;
  readonly codeVerifier?: unknown;
  readonly nonce?: unknown;
}

interface SetPasswordBody {
  readonly token?: unknown;
  readonly password?: unknown;
}

export function registerAuthRoutes(app: FastifyInstance, db: Database): void {
  announceBootstrap(db, app.log);

  app.post<{ Body: LoginBody }>(
    '/api/auth/login',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const body = bodyObject(request.body);
      if (!body) return reply.code(400).send({ code: 'body-required', error: BODY_REQUIRED_ERROR });
      const { username, password } = body;
      if (typeof username !== 'string' || typeof password !== 'string' || username === '' || password === '') {
        return reply.code(400).send({ code: 'missing-fields', error: 'username and password are required' });
      }
      if (username.length > MAX_USERNAME_LENGTH) {
        return reply.code(400).send({
          code: 'username-too-long',
          error: `username must be at most ${String(MAX_USERNAME_LENGTH)} characters`,
        });
      }

      if (isLoginThrottled(username)) {
        return reply.code(429).send({ code: 'rate-limited', error: 'Too many attempts. Try again later.' });
      }

      const credentials = getUserCredentialsByUsername(db, username);
      // The revision as it was when the password was read (#2081). A reset that completes during the Argon2 await advances
      // it; the re-check below then refuses the session.
      const revisionBeforeHash = credentials
        ? getCredentialState(db, credentials.user.id)?.credentialVersion
        : undefined;
      // Verify against a fixed dummy hash even when the username doesn't exist, so
      // this response takes the same shape and roughly the same time either way —
      // the point is that a client can't tell "no such user" from "wrong password".
      const valid = await verifyPassword(credentials?.passwordHash ?? DUMMY_PASSWORD_HASH, password);

      // Checked again after the Argon2 await: concurrent guesses all passed the first check before any of them
      // recorded a failure. Before the wrong-password branch, so a throttled burst gets the same 429 whether or not
      // the password was right. No await sits between this check, the password and code checks and
      // `recordFailedLogin`, so the requests are counted one after another from here on.
      if (isLoginThrottled(username)) {
        return reply.code(429).send({ code: 'rate-limited', error: 'Too many attempts. Try again later.' });
      }

      if (!credentials || !valid || credentials.user.disabledAt !== null) {
        recordFailedLogin(username);
        return reply.code(401).send({ code: 'invalid-credentials', error: 'Invalid username or password' });
      }

      // The TOTP second step (#1500): the client resends the password with `totpCode`. No or a wrong code on an
      // enabled account is the same response as a wrong password and counts on the same throttle.
      const totpCode = typeof body.totpCode === 'string' ? body.totpCode : undefined;
      if (checkLoginSecondStep(db, credentials.user.id, totpCode) === 'refused') {
        recordFailedLogin(username);
        return reply.code(401).send({ code: 'invalid-credentials', error: 'Invalid username or password' });
      }

      clearLoginThrottle(username);
      const user = promoteLocalUserIfAllowlisted(db, credentials.user, username);
      // Re-read after the hash (#2081): if a reset completed during the await, the revision moved and no session is issued.
      const revisionAfterHash = getCredentialState(db, user.id);
      if (
        revisionBeforeHash === undefined ||
        revisionAfterHash === null ||
        revisionAfterHash.credentialVersion !== revisionBeforeHash ||
        revisionAfterHash.disabled
      ) {
        recordFailedLogin(username);
        return reply.code(401).send({ code: 'invalid-credentials', error: 'Invalid username or password' });
      }
      const session = createSession(db, user.id);
      reply.setCookie(SESSION_COOKIE, session.cookieValue, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isSecureRequest(request),
        path: '/',
        expires: new Date(session.expiresAt),
      });
      return reply.send({ user });
    },
  );

  app.post('/api/auth/logout', async (request, reply) => {
    const sessionId = request.cookies[SESSION_COOKIE];
    let endSessionUrl: string | undefined;
    if (sessionId) {
      // Read first (the stored `oidc_id_token`, #77, says whether Authentik needs to be
      // told too), but revoke before anything that touches the network: signing out must
      // never depend on the identity provider being reachable (#1361).
      const session = getSession(db, sessionId);
      revokeSession(db, sessionId);
      if (session?.oidcIdToken) {
        try {
          const oidcConfig = loadOidcConfig();
          const endSessionEndpoint = oidcConfig ? await getEndSessionEndpoint(oidcConfig.issuer) : undefined;
          if (oidcConfig && endSessionEndpoint) {
            const url = new URL(endSessionEndpoint);
            url.searchParams.set('id_token_hint', session.oidcIdToken);
            url.searchParams.set('post_logout_redirect_uri', oidcConfig.publicUrl);
            endSessionUrl = url.toString();
          }
        } catch (error) {
          // Best effort: the local session is already gone. Without the URL the browser
          // just skips ending the Authentik session.
          app.log.warn({ err: error }, 'OIDC end-session lookup failed; signed out locally only');
        }
      }
    }
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.send({ ok: true, ...(endSessionUrl !== undefined ? { endSessionUrl } : {}) });
  });

  app.get('/api/auth/me', async (request, reply) => {
    const user = resolveUser(db, request);
    if (!user) return reply.code(401).send({ code: 'not-authenticated', error: 'Not authenticated' });
    return reply.send({ user });
  });

  app.get('/api/auth/oidc/config', async (_request, reply) => {
    const oidcConfig = loadOidcConfig();
    if (!oidcConfig) return reply.send({ enabled: false });
    // The authorization endpoint is resolved here, server-side, rather than left for
    // the browser to discover on its own: a direct browser fetch to the issuer's
    // `/.well-known/openid-configuration` depends on the issuer sending CORS headers
    // on that endpoint, which Authentik does not do by default. The server has no
    // such constraint, and `getDiscovery` is already cached per-issuer.
    let authorizationEndpoint: string;
    try {
      authorizationEndpoint = (await getDiscovery(oidcConfig.issuer)).authorization_endpoint;
    } catch (error) {
      // Silently reporting disabled here would hide a real misconfiguration
      // (issuer unreachable, malformed discovery document) from anyone watching
      // logs (#319) — log it, then still degrade to "disabled" for the caller.
      app.log.error({ error }, 'OIDC discovery failed');
      return reply.send({ enabled: false });
    }
    return reply.send({
      enabled: true,
      issuer: oidcConfig.issuer,
      clientId: oidcConfig.clientId,
      authorizationEndpoint,
    });
  });

  app.post<{ Body: OidcCallbackBody }>(
    '/api/auth/oidc/callback',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const oidcConfig = loadOidcConfig();
      if (!oidcConfig) return reply.code(404).send({ code: 'not-found', error: 'Not found' });

      const body = bodyObject(request.body);
      if (!body) return reply.code(400).send({ code: 'body-required', error: BODY_REQUIRED_ERROR });
      const { code, codeVerifier, nonce } = body;
      if (typeof code !== 'string' || typeof codeVerifier !== 'string' || typeof nonce !== 'string') {
        return reply.code(400).send({ code: 'missing-fields', error: 'code, codeVerifier and nonce are required' });
      }

      let claims: Awaited<ReturnType<typeof verifyIdToken>>;
      try {
        const { idToken } = await exchangeCode({ config: oidcConfig, code, codeVerifier });
        claims = await verifyIdToken(oidcConfig, idToken);
        if (claims.nonce !== nonce) {
          return await reply.code(401).send({ code: 'oidc-sign-in-failed', error: 'OIDC sign-in failed' });
        }

        let user = getUserByOidcIdentity(db, oidcConfig.issuer, claims.subject);
        if (!user) {
          const username = claims.preferredUsername ?? claims.subject;
          // A username collision against an existing row — local or a *different*
          // OIDC identity — is rejected rather than silently linked: that would let
          // one Authentik user claim another account by username coincidence.
          if (getUserByUsername(db, username)) {
            return await reply
              .code(409)
              .send({ code: 'username-taken', error: 'An account with this username already exists' });
          }
          user = createOidcUser(db, { id: randomUUID(), username, issuer: oidcConfig.issuer, subject: claims.subject });
        }
        if (user.disabledAt !== null) {
          return await reply.code(401).send({ code: 'oidc-sign-in-failed', error: 'OIDC sign-in failed' });
        }

        // Every callback, not just JIT provisioning: group membership can change on
        // the IdP side after the account already exists.
        user = promoteOidcUserIfGroupMatched(db, user, claims.groups);
        const groupCheck = describeOidcAdminGroupCheck(claims.groups, oidcConfig.adminGroupClaim);
        request.log[groupCheck.level]({ ...groupCheck.fields, role: user.role }, groupCheck.message);

        const session = createSession(db, user.id, { oidcIdToken: idToken });
        reply.setCookie(SESSION_COOKIE, session.cookieValue, {
          httpOnly: true,
          sameSite: 'lax',
          secure: isSecureRequest(request),
          path: '/',
          expires: new Date(session.expiresAt),
        });
        return await reply.send({ user });
      } catch (error) {
        app.log.warn({ error }, 'OIDC callback failed');
        return reply.code(401).send({ code: 'oidc-sign-in-failed', error: 'OIDC sign-in failed' });
      }
    },
  );

  app.post<{ Body: SetupBody }>(
    '/api/setup',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request, reply) => {
      // 404, not 403: a 403 would confirm the route exists as an ongoing attack
      // surface after the instance is already bootstrapped.
      if (superAdminExists(db)) return reply.code(404).send({ code: 'not-found', error: 'Not found' });

      const body = bodyObject(request.body);
      if (!body) return reply.code(400).send({ code: 'body-required', error: BODY_REQUIRED_ERROR });
      const { token, username, password } = body;
      if (typeof token !== 'string' || typeof username !== 'string' || typeof password !== 'string') {
        return reply.code(400).send({ code: 'missing-fields', error: 'token, username and password are required' });
      }

      const tokenError = checkBootstrapToken(token);
      if (tokenError) return reply.code(401).send({ code: `setup-token-${tokenError}`, error: tokenError });

      if (username === '') return reply.code(400).send({ code: 'username-required', error: 'username is required' });
      if (username.length > MAX_USERNAME_LENGTH) {
        return reply.code(400).send({
          code: 'username-too-long',
          error: `username must be at most ${String(MAX_USERNAME_LENGTH)} characters`,
        });
      }
      if (getUserByUsername(db, username))
        return reply.code(409).send({ code: 'username-taken', error: 'Username already taken' });
      if (passwordIsTooWeak(password, username))
        return reply.code(400).send({ code: 'password-too-weak', error: 'Password is too weak' });

      const passwordHash = await hashPassword(password);
      const id = randomUUID();
      const now = new Date().toISOString();
      db.prepare(
        "INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, 'super_admin', ?)",
      ).run(id, username, passwordHash, now);
      // Re-announce: an admin now exists, so this clears the in-memory token and the
      // bootstrap flow is done for this process's lifetime (a restart is needed to
      // bootstrap again, which can't happen while an admin row already exists).
      announceBootstrap(db, app.log);

      const session = createSession(db, id);
      reply.setCookie(SESSION_COOKIE, session.cookieValue, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isSecureRequest(request),
        path: '/',
        expires: new Date(session.expiresAt),
      });
      return reply
        .code(201)
        .send({ user: { id, username, ...roleFields('super_admin'), createdAt: now, disabledAt: null } });
    },
  );

  // Public and unauthenticated (#135): the caller has no session yet — they're
  // either a brand-new account created by an admin, or resetting a forgotten
  // password. No session is created here; the person signs in normally afterward.
  app.post<{ Body: SetPasswordBody }>(
    '/api/auth/set-password',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const body = bodyObject(request.body);
      if (!body) return reply.code(400).send({ code: 'body-required', error: BODY_REQUIRED_ERROR });
      const { token, password } = body;
      if (typeof token !== 'string' || typeof password !== 'string' || token === '' || password === '') {
        return reply.code(400).send({ code: 'missing-fields', error: 'token and password are required' });
      }

      const found = getUserByPasswordSetToken(db, token);
      if (!found || (found.expiresAt !== null && new Date(found.expiresAt).getTime() < Date.now())) {
        return reply.code(401).send({ code: 'link-invalid', error: 'This link is invalid or has expired' });
      }
      if (passwordIsTooWeak(password, found.user.username)) {
        return reply.code(400).send({ code: 'password-too-weak', error: 'Password is too weak' });
      }

      const passwordHash = await hashPassword(password);
      // One transaction (#2081): the token consume, the new hash, the revision bump and the session revoke commit together,
      // so no session can be created between them. A failure rolls the whole reset back.
      db.exec('BEGIN');
      try {
        // Conditional write: the token may have been redeemed or expired while hashing (#1379).
        if (!consumePasswordSetToken(db, found.user.id, token, passwordHash)) {
          db.exec('ROLLBACK');
          return await reply.code(401).send({ code: 'link-invalid', error: 'This link is invalid or has expired' });
        }
        db.prepare('UPDATE users SET credential_version = credential_version + 1 WHERE id = ?').run(found.user.id);
        // A password change ends every session signed in under the old credentials (#1360).
        revokeAllSessionsForUser(db, found.user.id);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return reply.send({ ok: true });
    },
  );
}
