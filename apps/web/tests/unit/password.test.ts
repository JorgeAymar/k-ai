import { hashPassword, verifyPassword, passwordProblem, MIN_PASSWORD } from "@/lib/password";
import { testEmail } from "./support/fixtures";

// Test-only passwords, generated per run (no literal credentials in the suite).
const rnd = () => Math.random().toString(36).slice(2, 10);
const pw = () => `Pw${rnd()}9`;
const letters = (n: number) => "a".repeat(n - 1) + "1";

describe("hashPassword / verifyPassword", () => {
  it("round-trips: hash then verify the same password", async () => {
    const p = pw();
    const h = await hashPassword(p);
    expect(h).toMatch(/^scrypt\$32768\$8\$1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
    expect(h).not.toContain(p);
    await expect(verifyPassword(p, h)).resolves.toBe(true);
  });

  it("rejects a wrong password", async () => {
    const p = pw();
    const h = await hashPassword(p);
    await expect(verifyPassword(p + "x", h)).resolves.toBe(false);
    await expect(verifyPassword(p.toUpperCase(), h)).resolves.toBe(false);
  });

  it("uses a random salt (same password -> different hashes, both verify)", async () => {
    const p = pw();
    const [a, b] = await Promise.all([hashPassword(p), hashPassword(p)]);
    expect(a).not.toBe(b);
    await expect(verifyPassword(p, a)).resolves.toBe(true);
    await expect(verifyPassword(p, b)).resolves.toBe(true);
  });

  it("returns false for null / undefined / empty stored hash", async () => {
    await expect(verifyPassword(pw(), null)).resolves.toBe(false);
    await expect(verifyPassword(pw(), undefined)).resolves.toBe(false);
    await expect(verifyPassword(pw(), "")).resolves.toBe(false);
  });

  it("returns false for malformed or foreign-algorithm hashes", async () => {
    await expect(verifyPassword(pw(), "bcrypt$10$abc$def")).resolves.toBe(false);
    await expect(verifyPassword(pw(), "scrypt$32768$8$1$$")).resolves.toBe(false);
    await expect(verifyPassword(pw(), "not-a-hash")).resolves.toBe(false);
  });

  it("normalizes NFKC (full-width and composed/decomposed forms verify alike)", async () => {
    const h = await hashPassword("ｃａｆｅ1234"); // full-width
    await expect(verifyPassword("cafe1234", h)).resolves.toBe(true);
    const h2 = await hashPassword("café123"); // precomposed é
    await expect(verifyPassword("café123", h2)).resolves.toBe(true); // e + combining accent
  });

  it("handles unicode passwords", async () => {
    const p = "ñandú🙂Ação7";
    const h = await hashPassword(p);
    await expect(verifyPassword(p, h)).resolves.toBe(true);
    await expect(verifyPassword("nandu🙂Acao7", h)).resolves.toBe(false);
  });
});

describe("passwordProblem", () => {
  it("MIN_PASSWORD is 8", () => expect(MIN_PASSWORD).toBe(8));

  it.each([
    [0, "short"], [1, "short"], [7, "short"], [8, null], [9, null], [127, null], [128, null], [129, "long"], [500, "long"],
  ])("length %i -> %s", (n, want) => {
    const s = n === 0 ? "" : n === 1 ? "a" : letters(n);
    expect(passwordProblem(s)).toBe(want);
  });

  it("weak: only letters or only digits or symbols", () => {
    expect(passwordProblem("abcdefgh")).toBe("weak");
    expect(passwordProblem("12345678")).toBe("weak");
    expect(passwordProblem("!!!!!!!!1")).toBe("weak");
    expect(passwordProblem("abcd efgh!")).toBe("weak");
  });

  it("accepts letters from any script (unicode \\p{L})", () => {
    expect(passwordProblem("ñandú123")).toBeNull();
    expect(passwordProblem("пароль12")).toBeNull();
    expect(passwordProblem("密码密码密码12")).toBeNull();
  });

  it("counts UTF-16 code units for length (emoji = 2)", () => {
    // "a1" + 3 emoji = 2 + 6 = 8 code units -> passes the min-length rule.
    expect(passwordProblem("a1🙂🙂🙂")).toBeNull();
    expect(passwordProblem("a1🙂🙂")).toBe("short"); // 6
  });

  it("email: rejects a password containing the e-mail local part (case-insensitive)", () => {
    expect(passwordProblem("xxJuanPerez9", testEmail("juanperez"))).toBe("email");
    expect(passwordProblem("JUANPEREZ2025", testEmail("JuanPerez"))).toBe("email");
    expect(passwordProblem("Lunes2025x", testEmail("juanperez"))).toBeNull();
  });

  it("email: ignores local parts shorter than 3 chars and missing email", () => {
    expect(passwordProblem("ab12cdefgh", testEmail("ab"))).toBeNull();
    expect(passwordProblem("abc12345", testEmail("abc"))).toBe("email");
    expect(passwordProblem("abc12345", undefined)).toBeNull();
    expect(passwordProblem("abc12345", "")).toBeNull();
  });

  it("rule order: short/long win over weak and email", () => {
    expect(passwordProblem("abc", testEmail("abc"))).toBe("short");
    expect(passwordProblem("a".repeat(129))).toBe("long");
  });
});
