#!/usr/bin/env node
// Stands in for the Claude CLI in Olive's evals: runs the real one and keeps each ask (its arguments, what went in,
// what came out) as a file in $OLIVE_LOG_DIR, so a failure can be traced to what she was told and what she said.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const args = process.argv.slice(2);
let input = "";
process.stdin.on("data", (d) => { input += d; });
process.stdin.on("end", () => {
  const child = spawn(process.env.CLAUDE_REAL || "claude", args, { stdio: ["pipe", "pipe", "inherit"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; process.stdout.write(d); });
  child.on("close", (code) => {
    const dir = process.env.OLIVE_LOG_DIR;
    if (dir) {
      const sys = args[args.indexOf("--system-prompt") + 1] ?? "";
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${Date.now()}-${process.pid}.json`), JSON.stringify({ at: Date.now(), model: args[args.indexOf("--model") + 1], system: sys, input, output: out }));
    }
    process.exit(code ?? 0);
  });
  child.stdin.end(input);
});
