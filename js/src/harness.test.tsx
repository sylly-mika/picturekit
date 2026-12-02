import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it } from "vitest";
import { HarnessApp, createHarnessApi, harnessPicture, parseHarnessSearch } from "../harness/main.js";

const pressed = (name: string) => screen.getByRole("button", { name, pressed: true });

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  document.documentElement.classList.remove("dark");
});

it("opens, closes and reopens the editor", async () => {
  render(<HarnessApp search="" />);
  expect(screen.getByRole("dialog", { name: "Edit picture" })).toBeInTheDocument();
  expect(screen.getByText("PNG · 1600 × 1200 px")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("button", { name: "Open picture editor" })).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Open picture editor" }));
  expect(screen.getByRole("dialog", { name: "Edit picture" })).toBeInTheDocument();
});

it.each([
  ["", { mode: undefined, canWrite: true, dark: false, failSaves: false, delayMs: 400 }],
  ["?mode=advanced&readonly=1", { mode: "advanced", canWrite: false, dark: false, failSaves: false, delayMs: 400 }],
  ["?mode=simple&theme=dark&save=fail", { mode: "simple", canWrite: true, dark: true, failSaves: true, delayMs: 400 }],
  ["?mode=expert&readonly=0&theme=light", { mode: undefined, canWrite: true, dark: false, failSaves: false, delayMs: 400 }],
])("reads the query flags of %j", (search, flags) => {
  expect(parseHarnessSearch(search)).toEqual(flags);
});

it("applies the mode and the dark theme to the page", () => {
  const { unmount } = render(<HarnessApp search="?mode=advanced&theme=dark" />);
  expect(pressed("Advanced")).toBeInTheDocument();
  expect(document.documentElement).toHaveClass("dark");

  unmount();
  expect(document.documentElement).not.toHaveClass("dark");
});

it("saves into the fake api and fails on demand", async () => {
  const api = createHarnessApi({ delayMs: 0, failSaves: false });
  const saved = await api.save({ brightness: 10 });
  expect(saved).toMatchObject({ ok: true, picture: { brightness: 10, revision: 2 } });
  expect(await api.get("harness-picture")).toMatchObject({ brightness: 10, revision: 2 });
  expect(await api.onKind("banner")).toMatchObject({ ok: true, picture: { kind: "banner", revision: 3 } });

  const failing = createHarnessApi({ delayMs: 0, failSaves: true });
  expect(await failing.save({ brightness: 10 })).toEqual({
    ok: false,
    status: 0,
    message: "Saving is switched off by ?save=fail.",
  });
  expect(await failing.get("x")).toMatchObject({ brightness: 0, revision: 1 });
  expect(harnessPicture.revision).toBe(1);
});
