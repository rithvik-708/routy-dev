// Stub. DB-2 implements the eight C12 endpoints, fixtures, /__mock/state and the fake provider.
import { createServer } from "node:http";

const port = Number(process.env.MOCK_GATEWAY_PORT ?? 4100);

const server = createServer((_req, res) => {
  res.writeHead(501, { "content-type": "application/json" });
  res.end(JSON.stringify({ error: { code: "not_implemented", message: "The mock gateway arrives in DB-2." } }));
});

server.listen(port, "127.0.0.1", () => {
  console.log(`mock gateway (stub) on http://127.0.0.1:${port}`);
});
