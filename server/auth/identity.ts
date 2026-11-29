/**
 * Identity is a boundary, not a branch scattered through handlers.
 *
 * Everything downstream asks this module "who is this request from", and never
 * "was it a local session or OIDC" — that question has exactly one answer site.
 * Today there is one implementation, the local session cookie; OIDC becomes a
 * second implementation feeding the same `User` shape, not a parallel path.
 */

/**
 * @module identity
 * @purpose The single boundary every route uses to resolve "who is this request from" and to require a given role, regardless of whether the session is local-password or OIDC-derived.
 * @conventions All callers ask this module for identity/role, never branch on session type themselves; `resolveUser` treats a disabled user's still-live session as unauthenticated, and `requireUser`/`requireAdmin`/`requireSuperAdmin` are Fastify preHandlers that set `request.user` on success or reply 401/403 and leave it unset.
 * @exports User, roleFields, getUserById, getUserByUsername, getUserCredentialsByUsername, getUserByOidcIdentity, createOidcUser, getUserByPasswordSetToken, consumePasswordSetToken, resolveUser, requireUser, requireAdmin, requireSuperAdmin
 */
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Database } from '../db.ts';
import { hasRole, isRole, type Role } from './roles.ts';
import { hashBearerToken } from './token-hash.ts';
import { SESSION_COOKIE, getSession, touchSession } from './sessions.ts';

export interface User {
  readonly id: string;
  readonly username: string;
  readonly role: Role;
  /** An admin or a super admin: may use the admin screens that are not account management. */
  readonly isAdmin: boolean;
  /** May manage accounts and roles as well. */
  readonly isSuperAdmin: boolean;
  readonly createdAt: string;
  readonly disabledAt: string | null;
}

interface UserRow {
  readonly id: string;
  readonly username: string;
  readonly password_hash: string | null;
  readonly role: string;
  readonly created_at: string;
  readonly disabled_at: string | null;
  readonly oidc_issuer: string | null;
  readonly oidc_subject: string | null;
}

/**
 * Exactly the `UserRow` fields, never `SELECT *`: the users table also holds the TOTP secret ciphertext
 * (`totp_secret`, `totp_secret_iv`), which must not load on every authenticated request (#1782).
 */
const USER_COLUMNS = 'id, username, password_hash, role, created_at, disabled_at, oidc_issuer, oidc_subject';

interface PasswordSetTokenRow extends UserRow {
  readonly password_set_token_expires_at: string | null;
}

/** Builds the `User` fields that follow from a role, so no caller can set one without the others. */
export function roleFields(role: Role): Pick<User, 'role' | 'isAdmin' | 'isSuperAdmin'> {
  return { role, isAdmin: hasRole(role, 'admin'), isSuperAdmin: hasRole(role, 'super_admin') };
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    // The CHECK constraint makes anything else impossible; an unrecognised value is treated as no privilege.
    ...roleFields(isRole(row.role) ? row.role : 'user'),
    createdAt: row.created_at,
    disabledAt: row.disabled_at,
  };
}

export function getUserById(db: Database, id: string): User | null {
  const row = db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).get(id) as UserRow | undefined;
  return row ? toUser(row) : null;
}

export function getUserByUsername(db: Database, username: string): User | null {
  const row = db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE username = ?`).get(username) as UserRow | undefined;
  return row ? toUser(row) : null;
}

/**
 * Only the login route needs the hash itself; everywhere else gets the shape above.
 * `passwordHash` is `null` for an OIDC-only account — the login route's dummy-hash
 * fallback already treats that exactly like "no such user".
 */
export function getUserCredentialsByUsername(
  db: Database,
  username: string,
): { user: User; passwordHash: string | null } | null {
  const row = db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE username = ?`).get(username) as UserRow | undefined;
  return row ? { user: toUser(row), passwordHash: row.password_hash } : null;
}

/**
 * The credential revision and disabled flag now, for the login re-check after the password hash (#2081). `null` if the
 * user has gone. A reset that finished during the hash has advanced the revision, so the caller rejects the login.
 */
export function getCredentialState(
  db: Database,
  userId: string,
): { credentialVersion: number; disabled: boolean } | null {
  const row = db.prepare('SELECT credential_version, disabled_at FROM users WHERE id = ?').get(userId) as
    { credential_version: number; disabled_at: string | null } | undefined;
  return row ? { credentialVersion: row.credential_version, disabled: row.disabled_at !== null } : null;
}

/** Looks up a user by their OIDC identity, provisioned on a prior sign-in via that same issuer. */
export function getUserByOidcIdentity(db: Database, issuer: string, subject: string): User | null {
  const row = db
    .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE oidc_issuer = ? AND oidc_subject = ?`)
    .get(issuer, subject) as UserRow | undefined;
  return row ? toUser(row) : null;
}

/**
 * Creates a new user JIT-provisioned from an OIDC identity (#75) — the role is always
 * `user`; OIDC never creates an admin directly (a group match promotes at sign-in, `admin-promotion.ts`). Throws on a
 * `UNIQUE` violation, which happens when `username` collides with an existing row —
 * whether local or under a different OIDC identity — since silently linking accounts
 * on a username coincidence would let one Authentik user claim another account.
 */
export function createOidcUser(
  db: Database,
  params: { readonly id: string; readonly username: string; readonly issuer: string; readonly subject: string },
): User {
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO users (id, username, password_hash, created_at, oidc_issuer, oidc_subject) VALUES (?, ?, NULL, ?, ?, ?)',
  ).run(params.id, params.username, now, params.issuer, params.subject);
  return { id: params.id, username: params.username, ...roleFields('user'), createdAt: now, disabledAt: null };
}

/**
 * Looks up a user by an admin-issued one-time link (#135) — used by both
 * "create a local account" and "reset a password", since a fresh row with
 * `password_hash = NULL` and an existing row awaiting a reset are the same
 * mechanism from this function's point of view.
 */
export function getUserByPasswordSetToken(
  db: Database,
  token: string,
): { readonly user: User; readonly expiresAt: string | null } | null {
  const row = db
    .prepare(`SELECT ${USER_COLUMNS}, password_set_token_expires_at FROM users WHERE password_set_token = ?`)
    .get(hashBearerToken(token)) as PasswordSetTokenRow | undefined;
  return row ? { user: toUser(row), expiresAt: row.password_set_token_expires_at } : null;
}

/**
 * Sets the password and clears the token — single-use by construction, not by a
 * separate flag. The write is conditional on the token still matching and not
 * being expired at write time, so two concurrent redemptions (or a token that
 * expired while the password was hashing) cannot both succeed (#1379). Returns
 * `true` only when exactly this call changed the row.
 */
export function consumePasswordSetToken(db: Database, userId: string, token: string, passwordHash: string): boolean {
  const result = db
    .prepare(
      `UPDATE users SET password_hash = ?, password_set_token = NULL, password_set_token_expires_at = NULL
       WHERE id = ? AND password_set_token = ?
         AND (password_set_token_expires_at IS NULL OR password_set_token_expires_at >= ?)`,
    )
    .run(passwordHash, userId, hashBearerToken(token), new Date().toISOString());
  return Number(result.changes) === 1;
}

/**
 * Resolves the request's session cookie to a user, or `null` for no session, an
 * expired one, or one whose user has since been disabled. A disabled user's
 * sessions are revoked outright (see `revokeAllSessionsForUser`), but checking
 * `disabledAt` here too closes the gap between disabling a user and that revoke
 * actually running.
 *
 * Touches the session (sliding expiry) as a side effect of a successful
 * resolution — a session that is being used is, by definition, not idle.
 */
export function resolveUser(db: Database, request: FastifyRequest): User | null {
  const sessionId = request.cookies[SESSION_COOKIE];
  if (!sessionId) return null;
  const session = getSession(db, sessionId);
  if (!session) return null;
  const user = getUserById(db, session.userId);
  if (user?.disabledAt !== null) return null;
  touchSession(db, sessionId);
  return user;
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: User;
  }
}

/**
 * A `preHandler` for routes that require a signed-in user — both operation-relay
 * routes (`server/ops/routes.ts`) and nothing else, because anonymous use of the
 * app itself must never need a session.
 */
export function requireUser(db: Database) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const user = resolveUser(db, request);
    if (!user) {
      await reply.code(401).send({ code: 'not-authenticated', error: 'Not authenticated' });
      return;
    }
    request.user = user;
  };
}

function requireRole(db: Database, required: Role, message: string) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const user = resolveUser(db, request);
    if (!user) {
      await reply.code(401).send({ code: 'not-authenticated', error: 'Not authenticated' });
      return;
    }
    if (!hasRole(user.role, required)) {
      await reply.code(403).send({ code: 'forbidden', error: message });
      return;
    }
    request.user = user;
  };
}

/** `requireUser` plus an admin check (an admin or a super admin): the admin screens that are not account management. */
export function requireAdmin(db: Database) {
  return requireRole(db, 'admin', 'Admin access required');
}

/** Super admin only (#431): creating, deleting and otherwise managing accounts, and granting or removing roles. */
export function requireSuperAdmin(db: Database) {
  return requireRole(db, 'super_admin', 'Super admin access required');
}
