import "server-only";

/** APP_ORIGIN and API_ORIGIN (C15), read at request time on the server and passed to client components. */
export function origins(): { appOrigin: string; apiOrigin: string } {
  const strip = (v: string) => v.replace(/\/+$/, "");
  return {
    appOrigin: strip(process.env.NEXT_PUBLIC_APP_ORIGIN || "http://127.0.0.1:3000"),
    // C16: locally the gateway listens on 4000.
    apiOrigin: strip(process.env.NEXT_PUBLIC_API_ORIGIN || "http://127.0.0.1:4000"),
  };
}
