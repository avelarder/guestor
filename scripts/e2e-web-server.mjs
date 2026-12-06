// Playwright webServer wrapper: runs the dev/prod server command and pipes
// its output through unchanged, while scanning for Next.js instant-validation
// failures. Matching lines (plus ~20 lines of context) are appended to
// test-results/web-server-errors.log, which tests/e2e/global-teardown.ts
// turns into a run failure. This keeps "Could not validate `instant` …"
// errors from passing silently in CI.

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, appendFileSync } from "node:fs";
import path from "node:path";

const ERROR_PATTERN =
  /Could not validate `instant`|validate instant UI|failed to render during instant validation/;
const CONTEXT_LINES = 20;

const logDir = path.join(process.cwd(), "test-results");
const logFile = path.join(logDir, "web-server-errors.log");
mkdirSync(logDir, { recursive: true });
writeFileSync(logFile, "");

const command = process.argv.slice(2).join(" ");
if (!command) {
  console.error("usage: node scripts/e2e-web-server.mjs <command>");
  process.exit(1);
}

const child = spawn(command, {
  shell: true,
  env: process.env,
  stdio: ["ignore", "pipe", "pipe"],
});

let contextRemaining = 0;
function scan(line) {
  if (ERROR_PATTERN.test(line)) {
    contextRemaining = CONTEXT_LINES + 1;
  }
  if (contextRemaining > 0) {
    // Playwright may clear test-results after startup; recreate it.
    mkdirSync(logDir, { recursive: true });
    appendFileSync(logFile, `${line}\n`);
    contextRemaining -= 1;
  }
}

function tap(stream, sink) {
  let buffer = "";
  stream.on("data", (chunk) => {
    sink.write(chunk);
    buffer += chunk.toString("utf8");
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) scan(line);
  });
  stream.on("end", () => {
    if (buffer) scan(buffer);
  });
}

tap(child.stdout, process.stdout);
tap(child.stderr, process.stderr);

function killChild() {
  if (child.exitCode !== null || child.killed) return;
  if (process.platform === "win32") {
    // shell: true spawns via cmd.exe; kill the whole tree so pnpm/node die too.
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    child.kill("SIGTERM");
  }
}

process.on("SIGINT", killChild);
process.on("SIGTERM", killChild);

child.on("exit", (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});
