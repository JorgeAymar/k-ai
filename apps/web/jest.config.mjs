/**
 * Jest (unit tests) for apps/web + packages/contracts.
 * - rootDir is the monorepo root so coverage can be attributed to packages/contracts too.
 * - SWC transforms TS and the ESM-only deps (jose) to CommonJS.
 * - "server-only" is mapped to an empty module; "@/..." to apps/web/src.
 * - Only tests/unit is scanned: E2E tests (tests/e2e) are not run here.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('jest').Config} */
const config = {
  rootDir: path.resolve(here, "../.."),
  testEnvironment: "node",
  watchman: false,
  roots: ["<rootDir>/apps/web/tests/unit"],
  testMatch: ["**/*.test.ts"],
  setupFiles: ["<rootDir>/apps/web/tests/unit/support/setup-env.ts"],
  transform: {
    "^.+\\.(t|j|mj)sx?$": ["@swc/jest", { jsc: { parser: { syntax: "typescript" }, target: "es2022" }, module: { type: "commonjs" } }],
  },
  // pnpm: node_modules/.pnpm/jose@x/node_modules/jose/... must be transformed (ESM-only).
  transformIgnorePatterns: ["/node_modules/(?!(\\.pnpm/[^/]+/node_modules/)?(jose)/)"],
  moduleNameMapper: {
    "^server-only$": "<rootDir>/apps/web/tests/unit/support/empty.ts",
    "^@/(.*)$": "<rootDir>/apps/web/src/$1",
    "^@kai/contracts$": "<rootDir>/packages/contracts/src/index.ts",
  },
  collectCoverageFrom: [
    "apps/web/src/lib/{password,crypto,resolve,dates,budget,digest}.ts",
    "apps/web/src/i18n/{index,locales}.ts",
    "apps/web/src/app/(app)/revisar/actions.ts",
    "packages/contracts/src/**/*.ts",
  ],
  coverageProvider: "v8",
  coverageDirectory: "<rootDir>/apps/web/coverage",
  coverageReporters: ["text", "text-summary"],
};

export default config;
