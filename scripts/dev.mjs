import { spawn } from "node:child_process";

async function isServerRunning() {
  try {
    const res = await fetch("http://localhost:3001/api/health");
    return res.ok;
  } catch {
    return false;
  }
}

const serverAlreadyUp = await isServerRunning();
const server = serverAlreadyUp
  ? null
  : spawn(process.execPath, ["server/index.mjs"], { stdio: "inherit" });

const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js"], {
  stdio: "inherit",
});

function shutdown(code = 0) {
  server?.kill();
  vite.kill();
  process.exit(code);
}

server?.on("exit", (code) => {
  if (code && code !== 0) shutdown(code);
});
vite.on("exit", (code) => shutdown(code ?? 0));
process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
