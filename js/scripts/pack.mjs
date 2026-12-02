// npm pack takes only the files under js/, so the README and LICENSE at the
// repository root are copied in for the pack and removed again afterwards.
import { execFile } from "node:child_process";
import { copyFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const js = resolve(import.meta.dirname, "..");
const COPIED = ["README.md", "LICENSE"];
const copies = COPIED.map((file) => join(js, file));

export function removeCopies() {
  for (const copy of copies) rmSync(copy, { force: true });
}

export async function packPackage(npmArgs = []) {
  // WHY: a signal's default action ends the process without running the finally, so the handler removes the copies.
  const onSignal = (code) => () => {
    removeCopies();
    process.exit(code);
  };
  const onInt = onSignal(130);
  const onTerm = onSignal(143);
  process.on("SIGINT", onInt);
  process.on("SIGTERM", onTerm);
  try {
    for (const file of COPIED) copyFileSync(join(js, "..", file), join(js, file));
    const { stdout } = await execFileAsync("npm", ["pack", "--json", ...npmArgs], { cwd: js, encoding: "utf8" });
    const [info] = JSON.parse(stdout);
    return info;
  } finally {
    process.off("SIGINT", onInt);
    process.off("SIGTERM", onTerm);
    removeCopies();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log((await packPackage(process.argv.slice(2))).filename);
}
