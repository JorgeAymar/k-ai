/** lockStates: la etiqueta del admin refleja lo que el login rechaza de verdad. */
jest.mock("@/lib/db", () => {
  const { fakeDb } = jest.requireActual("./support/fake-db");
  return { db: fakeDb, authSchema: jest.requireActual("@kai/db/schema/auth") };
});

import { lockStates } from "@/lib/login-lock";
import { queue, resetFakeDb } from "./support/fake-db";

const u = (email: string, lockedUntil: Date | null = null) => ({ email, lockedUntil });

it("account lock (locked_until or 24 h ceiling) wins over an IP lock; otherwise null", async () => {
  resetFakeDb();
  queue.select.push([{ email: "ceiling" }], [{ email: "ip" }, { email: "ceiling" }]);
  const of = await lockStates();
  expect(of(u("timer", new Date(Date.now() + 60_000)))).toBe("account");
  expect(of(u("ceiling"))).toBe("account");
  expect(of(u("ip"))).toBe("ip");
  expect(of(u("free", new Date(Date.now() - 1000)))).toBeNull();
});
