import { and, eq } from "drizzle-orm";
import { notificationDismissals } from "@/db/schema";
import type { Db } from "@/db/types";
import { DISMISS_KINDS, type DismissKind, type Dismissed } from "@/lib/notifications";

/** Which limit pop-ups this user dismissed for this project on this UTC day (2.9). */
export async function dismissalsFor(db: Db, userId: string, projectId: string, day: string): Promise<Dismissed> {
  const rows = await db
    .select({ kind: notificationDismissals.kind })
    .from(notificationDismissals)
    .where(and(eq(notificationDismissals.userId, userId), eq(notificationDismissals.projectId, projectId), eq(notificationDismissals.day, day)));
  const kinds = new Set(rows.map((r) => r.kind));
  return Object.fromEntries(DISMISS_KINDS.map((k) => [k, kinds.has(k)])) as Dismissed;
}

export async function dismiss(db: Db, userId: string, projectId: string, kind: DismissKind, day: string): Promise<void> {
  await db.insert(notificationDismissals).values({ userId, projectId, kind, day }).onConflictDoNothing();
}

/** A dismissal is for "today" in UTC; allow yesterday and tomorrow for clocks near midnight. */
export function isDismissibleDay(day: string, now = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const t = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== day) return false;
  const today = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  return Math.abs(t - today) <= 86_400_000;
}
