/** Chat history purge: default 180 days, 0 disables, deletes conversations by updated_at (messages cascade). */
const execute = jest.fn();
jest.mock("server-only", () => ({}));
jest.mock("@/lib/db", () => ({ db: { execute: (...a: unknown[]) => execute(...a) }, authSchema: jest.requireActual("@kai/db/schema/auth") }));
jest.mock("@/lib/svc", () => ({ svc: jest.fn() }));
jest.mock("@/lib/audit-db", () => ({ purgeAudit: jest.fn() }));
jest.mock("@/lib/audit", () => ({ errorCode: jest.fn() }));

import { chatHistoryRetentionDays, purgeChatHistory } from "@/lib/retention";

const flat = (q: unknown) => JSON.stringify((q as { queryChunks: unknown[] }).queryChunks);

describe("chat history retention", () => {
  const OLD = process.env.CHAT_HISTORY_RETENTION_DAYS;
  beforeEach(() => { execute.mockReset(); delete process.env.CHAT_HISTORY_RETENTION_DAYS; });
  afterAll(() => { if (OLD === undefined) delete process.env.CHAT_HISTORY_RETENTION_DAYS; else process.env.CHAT_HISTORY_RETENTION_DAYS = OLD; });

  it("defaults to 180, accepts 0 and ignores garbage", () => {
    expect(chatHistoryRetentionDays()).toBe(180);
    process.env.CHAT_HISTORY_RETENTION_DAYS = "30"; expect(chatHistoryRetentionDays()).toBe(30);
    process.env.CHAT_HISTORY_RETENTION_DAYS = "0"; expect(chatHistoryRetentionDays()).toBe(0);
    process.env.CHAT_HISTORY_RETENTION_DAYS = "abc"; expect(chatHistoryRetentionDays()).toBe(180);
    process.env.CHAT_HISTORY_RETENTION_DAYS = "-5"; expect(chatHistoryRetentionDays()).toBe(180);
  });

  it("0 never touches the database", async () => {
    process.env.CHAT_HISTORY_RETENTION_DAYS = "0";
    expect(await purgeChatHistory()).toEqual({ conversations: 0 });
    expect(execute).not.toHaveBeenCalled();
  });

  it("deletes stale conversations by updated_at and returns the count", async () => {
    execute.mockResolvedValue({ rows: [{ id: "a" }, { id: "b" }] });
    expect(await purgeChatHistory()).toEqual({ conversations: 2 });
    const q = flat(execute.mock.calls[0][0]);
    expect(q).toContain("auth.chat_conversations");
    expect(q).toContain("updated_at");
    expect(q).toContain("180");
  });
});
