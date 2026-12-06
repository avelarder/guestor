import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// Fails the e2e run when the webServer wrapper recorded an instant-validation
// error (scripts/e2e-web-server.mjs). With reuseExistingServer the wrapper
// never runs and the file is absent — that is fine, CI always starts fresh.
export default async function globalTeardown() {
  const logFile = path.join(
    process.cwd(),
    "test-results",
    "web-server-errors.log",
  );
  if (!existsSync(logFile)) return;
  const contents = readFileSync(logFile, "utf8").trim();
  if (!contents) return;
  throw new Error(
    `e2e web server logged an instant-validation error; fix the cause (see AGENTS.md "UI rules"):\n${contents}`,
  );
}
