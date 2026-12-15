import { expect, test } from "vitest";
import pkg from "../package.json" with { type: "json" };

const manifest = pkg as Record<string, unknown>;
const scripts = pkg.scripts as Record<string, unknown>;

const DEV_DEPENDENCIES = {
  "@eslint/js": "10.0.1",
  "@testing-library/jest-dom": "6.9.1",
  "@testing-library/react": "16.3.2",
  "@testing-library/user-event": "14.6.1",
  "@types/node": "26.1.1",
  "@types/react": "19.2.17",
  "@types/react-dom": "19.2.3",
  eslint: "10.7.0",
  "eslint-plugin-react-hooks": "7.1.1",
  globals: "17.7.0",
  jsdom: "29.1.1",
  react: "19.2.7",
  "react-dom": "19.2.7",
  typescript: "5.9.3",
  "typescript-eslint": "8.63.0",
  vite: "8.2.2",
  vitest: "4.1.11",
};

test("ships dist as an ESM package with no install-time script", () => {
  expect(pkg.name).toBe("@sylly-mika/picturekit");
  expect(pkg.type).toBe("module");
  expect(pkg.main).toBe("./dist/index.js");
  expect(pkg.types).toBe("./dist/index.d.ts");
  expect(pkg.exports).toEqual({
    ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
    "./images": { types: "./dist/images.d.ts", import: "./dist/images.js" },
  });
  expect(pkg.files).toEqual(["dist"]);
  for (const name of ["preinstall", "install", "postinstall", "prepare", "prepack", "postpack"]) {
    expect(scripts[name]).toBeUndefined();
  }
});

test("asks the host only for react and react-dom and installs nothing with it", () => {
  expect(pkg.peerDependencies).toEqual({ react: "^19.2.7", "react-dom": "^19.2.7" });
  for (const field of ["dependencies", "optionalDependencies", "bundleDependencies", "bundledDependencies"]) {
    expect(manifest[field]).toBeUndefined();
  }
});

test("pins every dev dependency to an exact version", () => {
  expect(pkg.devDependencies).toEqual(DEV_DEPENDENCIES);
});

test("loads the jest-dom matchers and the React act environment", () => {
  document.body.innerHTML = "<p>ready</p>";
  expect(document.querySelector("p")).toBeInTheDocument();
  expect((globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT).toBe(true);
});
