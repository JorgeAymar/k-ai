import { pgSchema, uuid, text, integer, jsonb, timestamp, index } from "drizzle-orm/pg-core";
import { uuidv7 } from "uuidv7";
import { ownerOnly, userIdCol } from "./_rls";

export const vision = pgSchema("vision");
export const jobStatus = vision.enum("job_status", ["queued", "running", "done", "failed"]);

export const jobs = vision
  .table("jobs", {
    id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
    userId: userIdCol(),
    status: jobStatus("status").notNull().default("queued"),
    imageKey: text("image_key").notNull(),
    result: jsonb("result"),
    model: text("model"),
    latencyMs: integer("latency_ms"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  }, (t) => [index("jobs_user_created").on(t.userId, t.createdAt), ownerOnly(t)])
  .enableRLS();
