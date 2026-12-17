import { sql } from "drizzle-orm";
import { z } from "zod";
import type { DbOrTx } from "@/db/types";

/** C13: the change notifications the gateway LISTENs for on `routy_control`. */
const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
const projectScoped = z.object({ v: z.literal(1), org_id: uuid, project_id: uuid });

export const controlPayloadSchema = z.discriminatedUnion("type", [
  projectScoped.extend({ type: z.literal("api_key_created") }),
  projectScoped.extend({ type: z.literal("api_key_revoked"), key_hash: z.string().regex(/^[0-9a-f]{64}$/) }),
  projectScoped.extend({ type: z.literal("environment_updated") }),
  projectScoped.extend({ type: z.literal("credential_changed") }),
  projectScoped.extend({ type: z.literal("project_updated") }),
  projectScoped.extend({ type: z.literal("project_deleted") }),
  z.object({ v: z.literal(1), type: z.literal("plan_changed"), org_id: uuid }),
]);
export type ControlPayload = z.infer<typeof controlPayloadSchema>;
export type ControlChange = ControlPayload["type"];
/** A payload without `v` (distributive, so each change type keeps its own fields). */
export type ControlNotice = ControlPayload extends infer T ? (T extends unknown ? Omit<T, "v"> : never) : never;

export const NOTIFY_CHANNEL = "routy_control";
const MAX_BYTES = 1000;

/**
 * Runs `select pg_notify('routy_control', $json)` inside the transaction of the change, so the
 * gateway hears about it only if it commits (C13). Validates the payload and its size first.
 */
export async function notifyControl(tx: DbOrTx, payload: ControlNotice): Promise<void> {
  const parsed = controlPayloadSchema.parse({ v: 1, ...payload });
  const json = JSON.stringify(parsed);
  if (Buffer.byteLength(json) > MAX_BYTES) throw new Error("control notification over 1,000 bytes");
  await tx.execute(sql`select pg_notify(${NOTIFY_CHANNEL}, ${json})`);
}
