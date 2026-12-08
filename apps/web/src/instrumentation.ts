import type { Instrumentation } from "next";

/** Errores no controlados del servidor → registro de actividad, con el mismo id de petición y el digest que ve la persona. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { audit, errorCode } = await import("./lib/audit");
  const h = request.headers["x-request-id"];
  await audit(null, "server_error", undefined, {
    outcome: "error", source: request.headers["x-audit-source"] === "cron" ? "cron" : "web",
    requestId: typeof h === "string" ? h : undefined,
    meta: {
      method: request.method, path: request.path.split("?")[0], route: context.routePath,
      digest: (err as { digest?: string }).digest, error: errorCode(err),
    },
  });
};
