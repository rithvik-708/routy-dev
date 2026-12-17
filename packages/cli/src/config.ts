import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Io } from "./context";

/** `$XDG_CONFIG_HOME/routy` (default `~/.config/routy`), or `%APPDATA%\routy` on Windows (2.12.1). */
export function configDir(io: Pick<Io, "env" | "platform" | "homedir">): string {
  if (io.platform === "win32") return join(io.env.APPDATA || join(io.homedir, "AppData", "Roaming"), "routy");
  return join(io.env.XDG_CONFIG_HOME || join(io.homedir, ".config"), "routy");
}

export interface Credentials {
  app_origin: string;
  token: string;
  email: string;
  created_at: string;
}

export interface PendingLogin {
  app_origin: string;
  device_code: string;
  user_code: string;
  verification_uri_complete: string;
  interval: number;
  expires_at: string;
}

function readJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return null;
  }
}

/** Writes a file only the user can read (0600), in a folder only they can open (0700). */
function writePrivate(dir: string, path: string, data: unknown) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
  try {
    chmodSync(path, 0o600);
  } catch {
    /* not supported (Windows) */
  }
}

export function store(io: Pick<Io, "env" | "platform" | "homedir">) {
  const dir = configDir(io);
  const credPath = join(dir, "credentials.json");
  const pendingPath = join(dir, "pending-login.json");
  return {
    dir,
    credPath,
    readCredentials: () => readJson<Credentials>(credPath),
    writeCredentials: (c: Credentials) => writePrivate(dir, credPath, c),
    deleteCredentials: () => existsSync(credPath) && rmSync(credPath),
    readPending: () => readJson<PendingLogin>(pendingPath),
    writePending: (p: PendingLogin) => writePrivate(dir, pendingPath, p),
    deletePending: () => existsSync(pendingPath) && rmSync(pendingPath),
  };
}
export type Store = ReturnType<typeof store>;
