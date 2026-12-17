import { describe, expect, it } from "vitest";
import { mutationRejection } from "./csrf";

const APP = "https://app.routy.test";
const h = (o: Record<string, string>) => new Headers(o);

describe("mutationRejection", () => {
  it("allows same-origin JSON", () => {
    expect(mutationRejection(h({ "content-type": "application/json", origin: APP }), APP)).toBeNull();
    expect(mutationRejection(h({ "content-type": "application/json; charset=utf-8", origin: APP }), APP)).toBeNull();
  });
  it.each([
    [{ origin: APP }],
    [{ "content-type": "text/plain", origin: APP }],
    [{ "content-type": "application/x-www-form-urlencoded", origin: APP }],
    [{ "content-type": "multipart/form-data", origin: APP }],
    [{ "content-type": "application/json" }],
    [{ "content-type": "application/json", origin: "https://evil.test" }],
    [{ "content-type": "application/json", origin: "null" }],
    [{ "content-type": "application/json", origin: `${APP}.evil.test` }],
  ])("rejects %j", (headers) => expect(mutationRejection(h(headers), APP)).not.toBeNull());
});
