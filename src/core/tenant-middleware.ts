/**
 * Multi-Tenant Restriction Middleware
 * ===================================
 *
 * Defense-in-depth tenant isolation, three layers deep:
 *
 *   1. HTTP layer  — resolve the caller's identity (JWT) into a TenantContext
 *                    and reject anything cross-tenant before it reaches
 *                    business logic.
 *   2. ORM layer   — a query guard that force-injects `companyId` into every
 *                    read/write on tenant-owned models, so a forgotten WHERE
 *                    clause can never leak another firm's data.
 *   3. DB layer    — per-transaction Postgres GUCs (`app.company_id`,
 *                    `app.is_super_admin`) that drive the Row-Level Security
 *                    policies in db/schema.sql. Even raw SQL is fenced in.
 *
 * The Super Admin (Umumy Admin) has no companyId and bypasses isolation —
 * every cross-tenant access is written to the audit log.
 *
 * Framework-agnostic: Req/Res are minimal structural types, so this drops
 * into Express, Fastify, or a Next.js route handler with a thin adapter.
 */

import { AsyncLocalStorage } from "node:async_hooks";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Role =
  | "SUPER_ADMIN" // platform owner — global visibility
  | "ADMIN" // Firmanyň ýolbaşçysy
  | "OPERATION" // bookings & dispatch staff
  | "ACCOUNTANT" // Buhgalter
  | "DRIVER" // Şofýor
  | "GUIDE"; // Ekskursiýa ýolbaşçysy

export interface TenantContext {
  userId: string;
  role: Role;
  /** null for SUPER_ADMIN only — everyone else is pinned to one company. */
  companyId: string | null;
  isSuperAdmin: boolean;
}

/** Minimal structural request/response so we don't depend on a framework. */
export interface Req {
  headers: Record<string, string | string[] | undefined>;
  /** Populated by this middleware. */
  tenant?: TenantContext;
  params?: Record<string, string>;
}
export interface Res {
  status(code: number): Res;
  json(body: unknown): void;
}
export type Next = (err?: unknown) => void;

export interface TokenVerifier {
  /** Verify JWT signature + expiry and return its claims, or throw. */
  verify(token: string): Promise<{ sub: string; role: Role; companyId: string | null }>;
}

export interface AuditSink {
  write(entry: {
    companyId: string | null;
    actorId: string;
    action: string;
    detail?: Record<string, unknown>;
  }): Promise<void>;
}

// ---------------------------------------------------------------------------
// 1. Request-scoped tenant context (AsyncLocalStorage)
//    Any code — service, repository, background job — can call
//    currentTenant() without threading the context through every signature.
// ---------------------------------------------------------------------------

const tenantStore = new AsyncLocalStorage<TenantContext>();

export function currentTenant(): TenantContext {
  const ctx = tenantStore.getStore();
  if (!ctx) {
    // Fail closed: code running outside an authenticated scope gets nothing.
    throw new Error("No tenant context — endpoint reached without authentication scope");
  }
  return ctx;
}

export function runWithTenant<T>(ctx: TenantContext, fn: () => Promise<T>): Promise<T> {
  return tenantStore.run(ctx, fn);
}

// ---------------------------------------------------------------------------
// 2. HTTP middleware: authenticate → build TenantContext → scope the request
// ---------------------------------------------------------------------------

export function tenantMiddleware(verifier: TokenVerifier) {
  return async (req: Req, res: Res, next: Next): Promise<void> => {
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ")
      ? header.slice("Bearer ".length)
      : null;

    if (!token) {
      res.status(401).json({ error: "Missing bearer token" });
      return;
    }

    let claims: Awaited<ReturnType<TokenVerifier["verify"]>>;
    try {
      claims = await verifier.verify(token);
    } catch {
      res.status(401).json({ error: "Invalid or expired token" });
      return;
    }

    const isSuperAdmin = claims.role === "SUPER_ADMIN";
    if (!isSuperAdmin && !claims.companyId) {
      // A tenant user without a company binding is a broken token — reject.
      res.status(403).json({ error: "Token has no company binding" });
      return;
    }

    const ctx: TenantContext = {
      userId: claims.sub,
      role: claims.role,
      companyId: isSuperAdmin ? null : claims.companyId,
      isSuperAdmin,
    };
    req.tenant = ctx;

    // Everything downstream of this middleware sees currentTenant().
    await runWithTenant(ctx, () => new Promise<void>((resolve) => {
      next();
      resolve();
    }));
  };
}

/**
 * Role guard: `router.post('/invoices', requireRole('ADMIN', 'ACCOUNTANT'), …)`
 * SUPER_ADMIN passes every guard (they administer the platform).
 */
export function requireRole(...roles: Role[]) {
  return (req: Req, res: Res, next: Next): void => {
    const ctx = req.tenant;
    if (!ctx) {
      res.status(401).json({ error: "Unauthenticated" });
      return;
    }
    if (ctx.isSuperAdmin || roles.includes(ctx.role)) {
      next();
      return;
    }
    res.status(403).json({ error: `Requires role: ${roles.join(" | ")}` });
  };
}

/**
 * URL-parameter tenancy check for routes like /companies/:companyId/….
 * A tenant may only address their own company; the Super Admin may address
 * any company, and the access is audited.
 */
export function enforceCompanyParam(audit: AuditSink, param = "companyId") {
  return async (req: Req, res: Res, next: Next): Promise<void> => {
    const ctx = req.tenant;
    const requested = req.params?.[param];
    if (!ctx || !requested) {
      res.status(400).json({ error: "Missing tenant scope" });
      return;
    }
    if (ctx.isSuperAdmin) {
      await audit.write({
        companyId: requested,
        actorId: ctx.userId,
        action: "superadmin.cross_tenant_access",
        detail: { param, requested },
      });
      next();
      return;
    }
    if (ctx.companyId !== requested) {
      // Deliberately 404, not 403 — do not confirm the other tenant exists.
      res.status(404).json({ error: "Not found" });
      return;
    }
    next();
  };
}

// ---------------------------------------------------------------------------
// 3. ORM query guard (Prisma-style $extends). Every tenant-owned model gets
//    companyId injected into filters and writes automatically.
// ---------------------------------------------------------------------------

/** Models that carry a companyId discriminator (mirror of db/schema.sql). */
export const TENANT_MODELS = new Set([
  "User", "DriverProfile", "GuideProfile", "StaffShift", "StaffTimeOff",
  "VehicleType", "Vehicle", "VehicleLiveState", "VehicleMaintenanceWindow",
  "City", "District", "Program", "ProgramStop", "Contract", "ContractRate",
  "Booking", "Trip", "TripStatusEvent", "Notification",
  "Invoice", "InvoiceLine", "Payment",
]);

interface QueryArgs {
  where?: Record<string, unknown>;
  data?: Record<string, unknown> | Record<string, unknown>[];
}

/**
 * Wrap every ORM operation. Usage with Prisma:
 *
 *   const db = prisma.$extends({
 *     query: { $allModels: { $allOperations: guardTenantQuery } },
 *   });
 */
export async function guardTenantQuery<T>(params: {
  model?: string;
  operation: string;
  args: QueryArgs;
  query: (args: QueryArgs) => Promise<T>;
}): Promise<T> {
  const { model, operation, args, query } = params;

  // Non-model ops ($queryRaw etc.) are covered by RLS at the DB layer.
  if (!model || !TENANT_MODELS.has(model)) return query(args);

  const ctx = currentTenant();

  // Super Admin reads globally; writes still target an explicit company
  // (the caller must set companyId in `data` — we never guess).
  if (ctx.isSuperAdmin) return query(args);

  const companyId = ctx.companyId;
  if (!companyId) throw new Error("Tenant context has no companyId");

  const isWrite = /^(create|update|upsert|delete)/.test(operation);
  const isRead = /^(find|count|aggregate|groupBy)/.test(operation);

  if (isRead || isWrite) {
    // Force the tenant filter — overwriting anything the caller passed, so a
    // handcrafted `where: { companyId: someoneElse }` cannot escape the fence.
    args.where = { ...(args.where ?? {}), companyId };
  }
  if (/^(create|upsert)/.test(operation) && args.data) {
    if (Array.isArray(args.data)) {
      args.data = args.data.map((d) => ({ ...d, companyId }));
    } else {
      args.data = { ...args.data, companyId };
    }
  }
  return query(args);
}

// ---------------------------------------------------------------------------
// 4. DB session fencing — arms the Row-Level Security policies.
//    Run every unit of work inside withTenantTransaction(); RLS then blocks
//    anything the upper layers may have missed, including raw SQL.
// ---------------------------------------------------------------------------

export interface SqlExecutor {
  query(sql: string, params?: unknown[]): Promise<unknown>;
}

export async function withTenantTransaction<T>(
  db: SqlExecutor,
  work: (tx: SqlExecutor) => Promise<T>,
): Promise<T> {
  const ctx = currentTenant();
  await db.query("BEGIN");
  try {
    // set_config with is_local=true scopes the GUC to this transaction only.
    await db.query("SELECT set_config('app.company_id', $1, true)", [ctx.companyId ?? ""]);
    await db.query("SELECT set_config('app.is_super_admin', $1, true)", [String(ctx.isSuperAdmin)]);
    const result = await work(db);
    await db.query("COMMIT");
    return result;
  } catch (err) {
    await db.query("ROLLBACK");
    throw err;
  }
}
