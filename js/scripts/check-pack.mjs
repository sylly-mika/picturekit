// check:pack packs picturekit as a release install sees it and uses the package
// from a temp app with no bundler: its files, its "use client" first line, its
// WHY: runtime exports, the images subpath that must stay free of the banner and of
// WHY: imports, and its types under nodenext and bundler resolution.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { packPackage, removeCopies } from "./pack.mjs";

const root = resolve(import.meta.dirname, "..");
const failures = [];

const FORBIDDEN_SCRIPTS = ["preinstall", "install", "postinstall", "prepare", "prepack", "postpack"];
const ALLOWED = /^(package\.json|README\.md|LICENSE|dist\/[A-Za-z0-9_./-]+\.(js|d\.ts))$/;
const REQUIRED = ["package.json", "README.md", "LICENSE", "dist/index.js", "dist/index.d.ts", "dist/images.js", "dist/images.d.ts"];
const EXPORTS = [
  "DEFAULT_EDIT",
  "EDIT_SOURCE_POLL_INTERVAL_MS",
  "EDIT_SOURCE_POLL_LIMIT",
  "GALLERY_POLL_INTERVAL_MS",
  "GALLERY_POLL_LIMIT",
  "PREVIEW_MAX_SIDE",
  "PictureEditor",
  "PictureGallery",
  "UNDO_DEPTH",
  "defaultGalleryMessages",
  "defaultPictureMessages",
  "editDraftReducer",
  "fromMedia",
  "galleryReducer",
  "isDirty",
  "moveId",
  "previewEdit",
  "renderEdit",
  "toPatch",
  "useEditSource",
  "usePendingRefresh",
  "usePicturekitStyles",
];
const IMAGES_EXPORTS = ["pickRendition", "renditionSrcSet"];
const IMAGES_IMPORTS = /^\s*import\b|\bfrom\s*["']|\bimport\s*\(/m;
const LINKED = ["react", "react-dom", "@types/react", "@types/react-dom"];

const PROBE_MJS = `import * as kit from "@sylly-mika/picturekit";
import * as images from "@sylly-mika/picturekit/images";
export const names = Object.keys(kit).sort();
export const imageNames = Object.keys(images).sort();
export const picked = images.pickRendition([960, 160, 480], 500);
export const srcSet = images.renditionSrcSet([960, 160, 480], (width) => "/m/" + width);
`;

const PROBE_TS = `import * as kit from "@sylly-mika/picturekit";
import { pickRendition, renditionSrcSet } from "@sylly-mika/picturekit/images";
const stored: readonly number[] = [960, 160, 480];
export const names: string[] = Object.keys(kit);
export const picked: number = pickRendition(stored, 500);
export const srcSet: string = renditionSrcSet(stored, (width: number): string => "/m/" + width);
`;

function checkScripts() {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  for (const name of FORBIDDEN_SCRIPTS) {
    if (pkg.scripts && name in pkg.scripts) {
      failures.push(`package.json has a "${name}" script; a git install would run it`);
    }
  }
}

async function pack(tmp) {
  const info = await packPackage(["--offline", "--ignore-scripts", "--pack-destination", tmp]);
  const paths = info.files.map((f) => f.path);
  for (const p of paths) {
    if (!ALLOWED.test(p) || p.includes(".test.")) failures.push(`packed file not allowed: ${p}`);
  }
  for (const p of REQUIRED) {
    if (!paths.includes(p)) failures.push(`packed file missing: ${p}`);
  }
  for (const p of paths) {
    if (p.startsWith("dist/") && p.endsWith(".js") && !paths.includes(p.slice(0, -3) + ".d.ts")) {
      failures.push(`no declaration for ${p}`);
    }
  }
  return join(tmp, info.filename);
}

function makeApp(tmp, tarball) {
  const app = join(tmp, "app");
  const pkgDir = join(app, "node_modules", "@sylly-mika", "picturekit");
  mkdirSync(pkgDir, { recursive: true });
  mkdirSync(join(app, "node_modules", "@types"), { recursive: true });
  execFileSync("tar", ["-xzf", tarball, "-C", pkgDir, "--strip-components=1"]);
  for (const dep of LINKED) {
    symlinkSync(join(root, "node_modules", dep), join(app, "node_modules", dep), "dir");
  }
  writeFileSync(join(app, "package.json"), JSON.stringify({ name: "picturekit-probe", private: true, type: "module" }));
  writeFileSync(join(app, "probe.mjs"), PROBE_MJS);
  writeFileSync(join(app, "probe.ts"), PROBE_TS);
  return app;
}

function checkEntries(app) {
  const pkgDir = join(app, "node_modules", "@sylly-mika", "picturekit");
  if (!readFileSync(join(pkgDir, "dist/index.js"), "utf8").startsWith('"use client";')) {
    failures.push('dist/index.js does not start with "use client"');
  }
  const images = join(pkgDir, "dist/images.js");
  if (!existsSync(images)) {
    failures.push("dist/images.js is missing");
  } else {
    const code = readFileSync(images, "utf8");
    if (code.includes("use client")) failures.push('dist/images.js has "use client"; a server component could not import it');
    if (/react/i.test(code)) failures.push("dist/images.js mentions react");
    if (IMAGES_IMPORTS.test(code)) failures.push("dist/images.js imports a module; the subpath must stand alone");
  }
}

async function checkRuntime(app) {
  try {
    const probe = await import(pathToFileURL(join(app, "probe.mjs")).href);
    if (probe.names.join(",") !== EXPORTS.join(",")) failures.push(`runtime exports are ${probe.names.join(",")}`);
    if (probe.imageNames.join(",") !== IMAGES_EXPORTS.join(",")) failures.push(`images runtime exports are ${probe.imageNames.join(",")}`);
    if (probe.picked !== 960) failures.push(`pickRendition([960, 160, 480], 500) answered ${probe.picked}`);
    if (probe.srcSet !== "/m/160 160w, /m/480 480w, /m/960 960w") failures.push(`renditionSrcSet answered ${probe.srcSet}`);
  } catch (err) {
    failures.push(`runtime import failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function checkTypes(app) {
  const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
  for (const [resolution, module] of [["nodenext", "nodenext"], ["bundler", "esnext"]]) {
    const config = join(app, `tsconfig.${resolution}.json`);
    writeFileSync(
      config,
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          target: "ES2022",
          lib: ["ES2022", "DOM"],
          module,
          moduleResolution: resolution,
          jsx: "react-jsx",
          skipLibCheck: true,
          types: [],
        },
        files: ["probe.ts"],
      }),
    );
    try {
      execFileSync(process.execPath, [tsc, "-p", config], { cwd: app, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    } catch (err) {
      failures.push(`types (${resolution}) failed:\n${err.stdout || err.message}`);
    }
  }
}

const tmp = mkdtempSync(join(tmpdir(), "picturekit-pack-"));
// WHY: a signal's default action ends the process without running the finally, so the handler removes the temp folder and the copies.
const onSignal = (code) => () => {
  rmSync(tmp, { recursive: true, force: true });
  removeCopies();
  process.exit(code);
};
const onInt = onSignal(130);
const onTerm = onSignal(143);
process.on("SIGINT", onInt);
process.on("SIGTERM", onTerm);
try {
  checkScripts();
  let tarball = null;
  try {
    tarball = await pack(tmp);
  } catch (err) {
    failures.push(`npm pack failed: ${err.stderr || err.message}`);
  }
  if (tarball) {
    const app = makeApp(tmp, tarball);
    checkEntries(app);
    await checkRuntime(app);
    checkTypes(app);
  }
} finally {
  process.off("SIGINT", onInt);
  process.off("SIGTERM", onTerm);
  rmSync(tmp, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error("check:pack: FAILED");
  for (const f of failures) console.error(`- ${f}`);
  process.exit(1);
}
console.log("check:pack: ok");
