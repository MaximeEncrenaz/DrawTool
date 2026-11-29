import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, getTestPrisma, setupTestDb } from "./testUtils";
import { startRuntimeServer } from "./runtimeServer";
import { internalTokenMatches } from "../routes/internalAccounts";

const TOKEN = "t".repeat(40);

describe("internal accounts endpoint", () => {
  let server: Awaited<ReturnType<typeof startRuntimeServer>>;
  const prisma = getTestPrisma();

  beforeAll(async () => {
    setupTestDb();
    await createTestUser(prisma, "alice@example.com");
    server = await startRuntimeServer({ INTERNAL_ACCOUNTS_TOKEN: TOKEN });
  });

  afterAll(async () => {
    await server?.stop();
    await prisma.$disconnect();
  });

  it("lists accounts without secrets for a direct call with the token", async () => {
    const res = await fetch(`${server.url}/internal/accounts`, {
      headers: { Authorization: `Bearer ${TOKEN}` },
      redirect: "manual",
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.accounts).toHaveLength(1);
    expect(body.accounts[0]).toMatchObject({
      email: "alice@example.com",
      active: true,
      stats: { drawings: 0, collections: 0 },
    });
    expect(JSON.stringify(body)).not.toContain("passwordHash");
  });

  it("answers 404 without token, with a wrong one, or through a proxy", async () => {
    // redirect: "manual" : une redirection HTTPS (bug) apparaîtrait en 302.
    const get = (path: string, headers: Record<string, string> = {}) =>
      fetch(`${server.url}${path}`, { headers, redirect: "manual" });
    expect((await get("/internal/accounts")).status).toBe(404);
    expect((await get("/internal/accounts", { Authorization: "Bearer nope" })).status).toBe(404);
    const proxied = await get("/internal/accounts", {
      Authorization: `Bearer ${TOKEN}`,
      "X-Forwarded-For": "1.2.3.4",
    });
    expect(proxied.status).toBe(404);
    // Via le préfixe /api (chemin du nginx public) : jamais de liste renvoyée.
    const viaApi = await get("/api/internal/accounts", {
      Authorization: `Bearer ${TOKEN}`,
      "X-Forwarded-For": "1.2.3.4",
    });
    expect(viaApi.status).not.toBe(200);
  });

  it("stays disabled when the configured token is missing or short", () => {
    expect(internalTokenMatches(undefined, `Bearer ${TOKEN}`)).toBe(false);
    expect(internalTokenMatches("short", "Bearer short")).toBe(false);
    expect(internalTokenMatches(TOKEN, `Bearer ${TOKEN}`)).toBe(true);
  });
});
