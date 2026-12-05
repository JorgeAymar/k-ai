jest.mock("node:crypto", () => {
  const actual = jest.requireActual("node:crypto");
  return { ...actual, randomInt: jest.fn(actual.randomInt) };
});
import * as nodeCrypto from "node:crypto";
import { loginCode, codeHash, safeEqual, normalizeCode, sha256, randomToken, inviteCode } from "@/lib/crypto";

const randomInt = nodeCrypto.randomInt as unknown as jest.Mock;

describe("loginCode", () => {
  it("always returns exactly 4 digits", () => {
    for (let i = 0; i < 2000; i++) expect(loginCode()).toMatch(/^\d{4}$/);
  });
  it.each([[0, "0000"], [7, "0007"], [42, "0042"], [999, "0999"], [9999, "9999"]])(
    "pads %i with leading zeros -> %s", (n, want) => {
      randomInt.mockReturnValueOnce(n);
      expect(loginCode()).toBe(want);
    });
  it("draws uniformly from [0, 10000)", () => {
    randomInt.mockClear();
    loginCode();
    expect(randomInt).toHaveBeenCalledWith(0, 10_000);
  });
});

describe("codeHash", () => {
  it("is stable for the same token id + code", () => {
    expect(codeHash("tok-1", "0420")).toBe(codeHash("tok-1", "0420"));
    expect(codeHash("tok-1", "0420")).toMatch(/^[0-9a-f]{64}$/);
  });
  it("differs across token ids (salted) and codes", () => {
    expect(codeHash("tok-1", "0420")).not.toBe(codeHash("tok-2", "0420"));
    expect(codeHash("tok-1", "0420")).not.toBe(codeHash("tok-1", "0421"));
  });
  it("equals sha256(`${id}:${code}`)", () => {
    expect(codeHash("t", "1234")).toBe(sha256("t:1234"));
  });
});

describe("sha256", () => {
  it("matches known vectors", () => {
    expect(sha256("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("hashes unicode as UTF-8", () => {
    expect(sha256("ñ")).toBe(nodeCrypto.createHash("sha256").update(Buffer.from("ñ", "utf8")).digest("hex"));
  });
});

describe("safeEqual", () => {
  it("true for equal strings, false otherwise", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });
  it("false (no throw) for different lengths", () => {
    expect(() => safeEqual("abc", "abcd")).not.toThrow();
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
  it("does not throw when string lengths match but UTF-8 byte lengths differ", () => {
    // "ñ" is 1 UTF-16 unit but 2 UTF-8 bytes: timingSafeEqual would throw on unequal buffers.
    expect(() => safeEqual("ñ", "n")).not.toThrow();
    expect(safeEqual("ñ", "n")).toBe(false);
  });
});

describe("normalizeCode", () => {
  it("trims and uppercases", () => {
    expect(normalizeCode("  kai-abcd-efgh \n")).toBe("KAI-ABCD-EFGH");
    expect(normalizeCode("")).toBe("");
  });
});

describe("randomToken", () => {
  it("is base64url with 256 bits by default", () => {
    const t = randomToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(t).toHaveLength(43); // ceil(32*8/6)
    expect(Buffer.from(t, "base64url")).toHaveLength(32);
  });
  it("respects the byte length", () => {
    expect(Buffer.from(randomToken(16), "base64url")).toHaveLength(16);
  });
  it("has no collisions in 5000 draws and roughly uniform characters", () => {
    const set = new Set(Array.from({ length: 5000 }, () => randomToken()));
    expect(set.size).toBe(5000);
    const chars = new Set([...set].join(""));
    expect(chars.size).toBe(64);
  });
});

describe("inviteCode", () => {
  it("format KAI-XXXX-XXXX without ambiguous chars", () => {
    for (let i = 0; i < 500; i++) {
      const c = inviteCode();
      expect(c).toMatch(/^KAI-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    }
  });
});
