/** Shared fixtures. Addresses use the reserved .test TLD (RFC 2606); nothing here is a real account. */
export const EMAIL_DOMAIN = process.env.TEST_EMAIL_DOMAIN ?? "example.test";
export const testEmail = (local: string) => `${local}@${EMAIL_DOMAIN}`;

/** Minimal user shape for functions that only forward it to svc(). */
export const testUser = (over: Record<string, unknown> = {}) => ({
  id: "00000000-0000-4000-8000-000000000001",
  role: "user",
  email: testEmail("unit"),
  name: "Unit",
  timezone: "America/Mexico_City",
  locale: "es",
  ...over,
}) as never;
