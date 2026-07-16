import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { prisma } from "./db";

export type Role = "SUPER_ADMIN" | "ADMIN" | "OPERATION" | "ACCOUNTANT" | "DRIVER" | "GUIDE";

export interface SessionUser {
  id: string;
  role: Role;
  /** null only for SUPER_ADMIN */
  companyId: string | null;
  companyName: string | null;
  fullName: string;
  email: string;
}

const SESSION_COOKIE = "session";
const SESSION_DAYS = 14;

// Stored as "<salt-hex>:<scrypt-hex>" — prisma/seed.mjs uses the same format.
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await prisma.session.create({ data: { token, userId, expiresAt } });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { token } });
  store.delete(SESSION_COOKIE);
}

/** Session lookup, memoized per request. */
export const getSession = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { token },
    include: { user: { include: { company: true } } },
  });
  if (!session || session.expiresAt < new Date()) return null;
  const u = session.user;
  if (u.status !== "ACTIVE") return null;
  return {
    id: u.id,
    role: u.role as Role,
    companyId: u.companyId,
    companyName: u.company?.name ?? null,
    fullName: u.fullName,
    email: u.email,
  };
});

/** For pages: redirect anonymous visitors to the login screen. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSession();
  if (!user) redirect("/login");
  return user;
}

/**
 * Role guard for pages and server actions. SUPER_ADMIN passes every guard;
 * everyone else must hold one of the listed roles.
 */
export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "SUPER_ADMIN" && !roles.includes(user.role)) redirect("/");
  return user;
}

/**
 * Tenant scope for queries. Company users are pinned to their own companyId;
 * the Super Admin passes an explicit companyId (or undefined = global view).
 */
export function tenantWhere(user: SessionUser): { companyId?: string } {
  return user.companyId ? { companyId: user.companyId } : {};
}
