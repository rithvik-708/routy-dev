/** Environment names (contract C3). Short forms appear only in Routy key prefixes (C5). */
export const ENVIRONMENTS = ["production", "staging", "development"] as const;
export type EnvironmentName = (typeof ENVIRONMENTS)[number];

export const ENV_SHORT = {
  production: "prod",
  staging: "stg",
  development: "dev",
} as const satisfies Record<EnvironmentName, string>;
export type EnvShort = (typeof ENV_SHORT)[EnvironmentName];

export function isEnvironmentName(value: string): value is EnvironmentName {
  return (ENVIRONMENTS as readonly string[]).includes(value);
}

export function envFromShort(short: string): EnvironmentName | null {
  for (const env of ENVIRONMENTS) if (ENV_SHORT[env] === short) return env;
  return null;
}
