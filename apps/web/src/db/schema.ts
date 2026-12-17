/**
 * Drizzle mirror of the `control` schema, contract C4.2. Migration 0000 is the contract's
 * DDL verbatim (drizzle/0000_control.sql); this file must describe the same objects,
 * including RLS on every table, the five `gateway_read` policies and the
 * `org_effective_plan` view, so a later `drizzle-kit generate` never emits SQL that
 * disables RLS or drops them. A change here that isn't in the contract is a C18 change.
 */
import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  customType,
  date,
  index,
  inet,
  integer,
  jsonb,
  numeric,
  pgPolicy,
  pgRole,
  pgSchema,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const control = pgSchema("control");

/** Created by the C4.1 bootstrap, not by migrations. */
export const routyGateway = pgRole("routy_gateway").existing();

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

const tstz = (name: string) => timestamp(name, { withTimezone: true });

/** `create policy gateway_read … for select to routy_gateway using (true)` */
const gatewayRead = () =>
  pgPolicy("gateway_read", { as: "permissive", for: "select", to: routyGateway, using: sql`true` });

export const users = control
  .table("users", {
    id: uuid("id").primaryKey(), // = auth.users.id
    email: text("email").notNull().unique("users_email_key"),
    name: text("name"),
    createdAt: tstz("created_at").notNull().defaultNow(),
    lastLoginAt: tstz("last_login_at"),
  })
  .enableRLS();

export const orgs = control
  .table(
    "orgs",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      name: text("name").notNull(),
      /** PAID state; set only by billing webhooks or admin. Use orgEffectivePlan to read. */
      plan: text("plan", { enum: ["free", "pro", "enterprise"] }).notNull().default("free"),
      trialEndsAt: tstz("trial_ends_at"),
      planGraceUntil: tstz("plan_grace_until"),
      isFounding: boolean("is_founding").notNull().default(false),
      foundingLapsedAt: tstz("founding_lapsed_at"),
      createdAt: tstz("created_at").notNull().defaultNow(),
    },
    (t) => [
      check("orgs_name_check", sql`char_length(${t.name}) between 1 and 80`),
      check("orgs_plan_check", sql`${t.plan} in ('free','pro','enterprise')`),
      gatewayRead(),
    ],
  )
  .enableRLS();

export const orgMembers = control
  .table(
    "org_members",
    {
      orgId: uuid("org_id")
        .notNull()
        .references(() => orgs.id, { onDelete: "cascade" }),
      userId: uuid("user_id")
        .notNull()
        .references(() => users.id, { onDelete: "cascade" }),
      role: text("role", { enum: ["owner", "admin", "member"] }).notNull(),
      createdAt: tstz("created_at").notNull().defaultNow(),
    },
    (t) => [
      primaryKey({ name: "org_members_pkey", columns: [t.orgId, t.userId] }),
      check("org_members_role_check", sql`${t.role} in ('owner','admin','member')`),
    ],
  )
  .enableRLS();

export const projects = control
  .table(
    "projects",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      orgId: uuid("org_id")
        .notNull()
        .references(() => orgs.id, { onDelete: "cascade" }),
      name: text("name").notNull(),
      slug: text("slug").notNull(),
      /** null = plan default (C8) */
      dailyRequestLimit: integer("daily_request_limit"),
      deletedAt: tstz("deleted_at"),
      createdAt: tstz("created_at").notNull().defaultNow(),
    },
    (t) => [
      check("projects_name_check", sql`char_length(${t.name}) between 1 and 60`),
      check("projects_slug_check", sql`${t.slug} ~ '^[a-z0-9][a-z0-9-]{0,39}$'`),
      check(
        "projects_daily_request_limit_check",
        sql`${t.dailyRequestLimit} is null or ${t.dailyRequestLimit} > 0`,
      ),
      uniqueIndex("projects_org_slug_uq").on(t.orgId, t.slug).where(sql`deleted_at is null`),
      gatewayRead(),
    ],
  )
  .enableRLS();

export const environments = control
  .table(
    "environments",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      projectId: uuid("project_id")
        .notNull()
        .references(() => projects.id, { onDelete: "cascade" }),
      name: text("name", { enum: ["production", "staging", "development"] }).notNull(),
      mode: text("mode", { enum: ["shadow", "auto", "passthrough"] }).notNull().default("shadow"),
      strategy: text("strategy", { enum: ["balanced", "cheapest", "quality_first"] })
        .notNull()
        .default("balanced"),
      dailySpendCapUsd: numeric("daily_spend_cap_usd", { precision: 12, scale: 2 }),
      createdAt: tstz("created_at").notNull().defaultNow(),
      updatedAt: tstz("updated_at").notNull().defaultNow(),
    },
    (t) => [
      check("environments_name_check", sql`${t.name} in ('production','staging','development')`),
      check("environments_mode_check", sql`${t.mode} in ('shadow','auto','passthrough')`),
      check(
        "environments_strategy_check",
        sql`${t.strategy} in ('balanced','cheapest','quality_first')`,
      ),
      check(
        "environments_daily_spend_cap_usd_check",
        sql`${t.dailySpendCapUsd} is null or ${t.dailySpendCapUsd} > 0`,
      ),
      unique("environments_project_id_name_key").on(t.projectId, t.name),
      gatewayRead(),
    ],
  )
  .enableRLS();

export const providerCredentials = control
  .table(
    "provider_credentials",
    {
      /** Generated by the dashboard BEFORE encrypting: it is in the AAD (C6). */
      id: uuid("id").primaryKey(),
      projectId: uuid("project_id")
        .notNull()
        .references(() => projects.id, { onDelete: "cascade" }),
      /** null = all environments of the project */
      environmentId: uuid("environment_id").references(() => environments.id, {
        onDelete: "cascade",
      }),
      provider: text("provider", {
        enum: [
          "openai",
          "anthropic",
          "google",
          "groq",
          "deepinfra",
          "together",
          "openrouter",
          "nvidia-nim",
          "custom",
        ],
      }).notNull(),
      /** = provider for presets; user-chosen for custom */
      slug: text("slug").notNull(),
      /** required for custom (https only), null for presets */
      baseUrl: text("base_url"),
      /** custom only; null = preset default */
      maxTokensField: text("max_tokens_field", { enum: ["max_tokens", "max_completion_tokens"] }),
      ciphertext: bytea("ciphertext").notNull(),
      iv: bytea("iv").notNull(),
      authTag: bytea("auth_tag").notNull(),
      keyVersion: smallint("key_version").notNull(),
      last4: text("last4").notNull(),
      status: text("status", { enum: ["active", "disabled"] }).notNull().default("active"),
      lastVerifiedAt: tstz("last_verified_at"),
      createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
      createdAt: tstz("created_at").notNull().defaultNow(),
      updatedAt: tstz("updated_at").notNull().defaultNow(),
    },
    (t) => [
      check(
        "provider_credentials_provider_check",
        sql`${t.provider} in ('openai','anthropic','google','groq','deepinfra','together','openrouter','nvidia-nim','custom')`,
      ),
      check("provider_credentials_slug_check", sql`${t.slug} ~ '^[a-z0-9][a-z0-9-]{1,29}$'`),
      check(
        "provider_credentials_max_tokens_field_check",
        sql`${t.maxTokensField} in ('max_tokens','max_completion_tokens')`,
      ),
      check("provider_credentials_iv_check", sql`octet_length(${t.iv}) = 12`),
      check("provider_credentials_auth_tag_check", sql`octet_length(${t.authTag}) = 16`),
      check("provider_credentials_key_version_check", sql`${t.keyVersion} > 0`),
      check("provider_credentials_last4_check", sql`char_length(${t.last4}) = 4`),
      check("provider_credentials_status_check", sql`${t.status} in ('active','disabled')`),
      check(
        "provider_credentials_check",
        sql`(${t.provider} = 'custom') = (${t.baseUrl} is not null)`,
      ),
      check("provider_credentials_check1", sql`${t.provider} = 'custom' or ${t.slug} = ${t.provider}`),
      uniqueIndex("provider_credentials_scope_uq")
        .on(
          t.projectId,
          t.slug,
          sql`coalesce(environment_id, '00000000-0000-0000-0000-000000000000'::uuid)`,
        )
        .where(sql`status = 'active'`),
      gatewayRead(),
    ],
  )
  .enableRLS();

export const apiKeys = control
  .table(
    "api_keys",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      projectId: uuid("project_id")
        .notNull()
        .references(() => projects.id, { onDelete: "cascade" }),
      environmentId: uuid("environment_id")
        .notNull()
        .references(() => environments.id, { onDelete: "cascade" }),
      name: text("name").notNull(),
      /** e.g. `rty_dev_Ab3x` (C5) */
      displayPrefix: text("display_prefix").notNull(),
      keyHash: text("key_hash").notNull().unique("api_keys_key_hash_key"),
      createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
      createdVia: text("created_via", { enum: ["dashboard", "cli"] }).notNull(),
      createdAt: tstz("created_at").notNull().defaultNow(),
      revokedAt: tstz("revoked_at"),
    },
    (t) => [
      check("api_keys_name_check", sql`char_length(${t.name}) between 1 and 60`),
      check("api_keys_key_hash_check", sql`${t.keyHash} ~ '^[0-9a-f]{64}$'`),
      check("api_keys_created_via_check", sql`${t.createdVia} in ('dashboard','cli')`),
      index("api_keys_project_idx").on(t.projectId).where(sql`revoked_at is null`),
      gatewayRead(),
    ],
  )
  .enableRLS();

export const cliTokens = control
  .table(
    "cli_tokens",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      userId: uuid("user_id")
        .notNull()
        .references(() => users.id, { onDelete: "cascade" }),
      tokenHash: text("token_hash").notNull().unique("cli_tokens_token_hash_key"),
      /** e.g. hostname, max 60 chars */
      clientName: text("client_name").notNull(),
      createdAt: tstz("created_at").notNull().defaultNow(),
      lastUsedAt: tstz("last_used_at"),
      /** created_at + 90 days */
      expiresAt: tstz("expires_at").notNull(),
      revokedAt: tstz("revoked_at"),
    },
    (t) => [check("cli_tokens_token_hash_check", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`)],
  )
  .enableRLS();

export const deviceCodes = control
  .table(
    "device_codes",
    {
      deviceCodeHash: text("device_code_hash").primaryKey(),
      userCode: text("user_code").notNull().unique("device_codes_user_code_key"),
      clientName: text("client_name").notNull(),
      status: text("status", { enum: ["pending", "approved", "denied", "consumed"] })
        .notNull()
        .default("pending"),
      userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
      lastPolledAt: tstz("last_polled_at"),
      createdAt: tstz("created_at").notNull().defaultNow(),
      /** created_at + 10 minutes */
      expiresAt: tstz("expires_at").notNull(),
      approvedAt: tstz("approved_at"),
      /** Dashboard-only (migration 0001, DB-6): who started the login, shown on /device. */
      requesterIp: inet("requester_ip"),
    },
    (t) => [
      check("device_codes_device_code_hash_check", sql`${t.deviceCodeHash} ~ '^[0-9a-f]{64}$'`),
      check(
        "device_codes_user_code_check",
        sql`${t.userCode} ~ '^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$'`,
      ),
      check(
        "device_codes_status_check",
        sql`${t.status} in ('pending','approved','denied','consumed')`,
      ),
    ],
  )
  .enableRLS();

export const inviteCodes = control
  .table(
    "invite_codes",
    {
      code: text("code").primaryKey(),
      kind: text("kind", { enum: ["founding"] }).notNull().default("founding"),
      /** e.g. which startup it was made for */
      note: text("note"),
      createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
      createdAt: tstz("created_at").notNull().defaultNow(),
      usedByOrg: uuid("used_by_org")
        .unique("invite_codes_used_by_org_key")
        .references(() => orgs.id, { onDelete: "set null" }),
      usedAt: tstz("used_at"),
    },
    (t) => [
      check("invite_codes_code_check", sql`${t.code} ~ '^[A-Z0-9]{10}$'`),
      check("invite_codes_kind_check", sql`${t.kind} in ('founding')`),
    ],
  )
  .enableRLS();

export const billingSubscriptions = control
  .table(
    "billing_subscriptions",
    {
      orgId: uuid("org_id")
        .primaryKey()
        .references(() => orgs.id, { onDelete: "cascade" }),
      razorpaySubscriptionId: text("razorpay_subscription_id")
        .notNull()
        .unique("billing_subscriptions_razorpay_subscription_id_key"),
      razorpayPlanId: text("razorpay_plan_id").notNull(),
      variant: text("variant", { enum: ["list", "founding"] }).notNull(),
      status: text("status", {
        enum: [
          "created",
          "authenticated",
          "active",
          "pending",
          "halted",
          "cancelled",
          "completed",
          "expired",
        ],
      }).notNull(),
      currentStart: tstz("current_start"),
      currentEnd: tstz("current_end"),
      cancelAtCycleEnd: boolean("cancel_at_cycle_end").notNull().default(false),
      shortUrl: text("short_url"),
      createdAt: tstz("created_at").notNull().defaultNow(),
      updatedAt: tstz("updated_at").notNull().defaultNow(),
    },
    (t) => [
      check("billing_subscriptions_variant_check", sql`${t.variant} in ('list','founding')`),
      check(
        "billing_subscriptions_status_check",
        sql`${t.status} in ('created','authenticated','active','pending','halted','cancelled','completed','expired')`,
      ),
    ],
  )
  .enableRLS();

export const billingEvents = control
  .table("billing_events", {
    /** x-razorpay-event-id */
    eventId: text("event_id").primaryKey(),
    eventType: text("event_type").notNull(),
    payload: jsonb("payload").notNull(),
    receivedAt: tstz("received_at").notNull().defaultNow(),
    processedAt: tstz("processed_at"),
    error: text("error"),
  })
  .enableRLS();

export const notificationDismissals = control
  .table(
    "notification_dismissals",
    {
      userId: uuid("user_id")
        .notNull()
        .references(() => users.id, { onDelete: "cascade" }),
      projectId: uuid("project_id")
        .notNull()
        .references(() => projects.id, { onDelete: "cascade" }),
      kind: text("kind", { enum: ["limit_warning", "limit_exceeded", "limit_blocked"] }).notNull(),
      day: date("day").notNull(),
      dismissedAt: tstz("dismissed_at").notNull().defaultNow(),
    },
    (t) => [
      primaryKey({
        name: "notification_dismissals_pkey",
        columns: [t.userId, t.projectId, t.kind, t.day],
      }),
      check(
        "notification_dismissals_kind_check",
        sql`${t.kind} in ('limit_warning','limit_exceeded','limit_blocked')`,
      ),
    ],
  )
  .enableRLS();

export const auditLog = control
  .table(
    "audit_log",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      orgId: uuid("org_id").references(() => orgs.id, { onDelete: "set null" }),
      userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
      actor: text("actor", { enum: ["user", "cli", "admin", "billing", "system"] }).notNull(),
      /** e.g. 'api_key.created', 'environment.mode_changed' */
      action: text("action").notNull(),
      targetType: text("target_type"),
      targetId: text("target_id"),
      /** never secrets */
      details: jsonb("details").notNull().default(sql`'{}'::jsonb`),
      createdAt: tstz("created_at").notNull().defaultNow(),
    },
    (t) => [
      check("audit_log_actor_check", sql`${t.actor} in ('user','cli','admin','billing','system')`),
      index("audit_log_org_idx").on(t.orgId, t.createdAt.desc().nullsFirst()),
    ],
  )
  .enableRLS();

/** The ONE definition of "is this org Pro right now" (C4.2). Both sides use it. */
export const orgEffectivePlan = control
  .view("org_effective_plan", {
    orgId: uuid("org_id").notNull(),
    effectivePlan: text("effective_plan", { enum: ["free", "pro", "enterprise"] }).notNull(),
  })
  .existing();
