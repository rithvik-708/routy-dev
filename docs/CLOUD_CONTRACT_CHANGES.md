# Proposed changes to the Routy Cloud contract (C18)

Each entry says what changes, why, and the exact new text. The Emperor applies accepted entries to both specs and to `docs/CLOUD_CONTRACT.md` in both repos on the same day.

## 1. C7: Together AI base URL (proposed 2026-12-17, DB-0)

**What.** In the C7 table, change the `together` row's base URL from `https://api.together.xyz/v1` to `https://api.together.ai/v1`.

**Why.** DB-0 asks for every C7 URL to be checked against the provider's current docs. Together's OpenAI-compatibility page (https://docs.together.ai/docs/openai-api-compatibility) now gives only `https://api.together.ai/v1`. On 2026-12-17 the old host still answered `GET /v1/models` with 401 and no redirect, so nothing is broken today. If the old host ever starts redirecting, key verification will fail, because it treats any 3xx as a failure. All other C7 rows matched the providers' docs.

**Exact new text** (the C7 row):

```
| `together` | openai-compatible | `https://api.together.ai/v1` | `max_tokens` | `GET {base}/models`, Bearer |
```

**Version.** Minor (1.0 → 1.1): the gateway calls this base URL for `together` credentials, so it must change too.

**Blocks.** Nothing. `packages/shared/src/presets.ts` keeps the C7 1.0 value until this is accepted.

**Status.** Waiting for the Emperor.
