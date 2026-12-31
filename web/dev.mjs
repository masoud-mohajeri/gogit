import { createServer } from "vite";
import { spawn } from "node:child_process";
import { once } from "node:events";

const vite = await createServer({ root: "web" });
await vite.listen();
const child = spawn(
  "./bin/gogit-dev",
  [...(process.env.NO_OPEN ? ["--no-open"] : []), "--", process.argv[2]],
  { stdio: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill(signal));
try {
  const [code] = await once(child, "exit");
  process.exitCode = code ?? 1;
} finally {
  await vite.close();
}
