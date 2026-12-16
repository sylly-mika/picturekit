import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GalleryItem, GalleryResult } from "./core/gallery.js";
import { PictureGallery, type PictureGalleryProps } from "./PictureGallery.js";

const ITEMS: GalleryItem[] = [
  { id: "id-a", name: "a.jpg", media_type: "image/jpeg", renditions_state: "ready" },
  { id: "id-b", name: "b.jpg", media_type: "image/jpeg", renditions_state: "ready" },
  { id: "id-c", name: "c.jpg", media_type: "image/jpeg", renditions_state: "ready" },
];

function Host(props: {
  initial: GalleryItem[];
  reorder: (ids: string[]) => Promise<GalleryResult>;
  remove: (id: string) => Promise<GalleryResult>;
  extra?: Partial<PictureGalleryProps>;
}) {
  const [items, setItems] = useState(props.initial);
  return (
    <PictureGallery
      items={items}
      canWrite
      renderThumbnail={(item) => <span>{item.name}</span>}
      onReorder={async (ids) => {
        const r = await props.reorder(ids);
        if (r.ok) setItems(ids.map((id) => items.find((i) => i.id === id)!));
        return r;
      }}
      onRemove={async (id) => {
        const r = await props.remove(id);
        if (r.ok) setItems(items.filter((i) => i.id !== id));
        return r;
      }}
      {...props.extra}
    />
  );
}

function setup(initial: GalleryItem[] = ITEMS, extra?: Partial<PictureGalleryProps>) {
  const reorder = vi.fn(async () => ({ ok: true }) as GalleryResult);
  const remove = vi.fn(async () => ({ ok: true }) as GalleryResult);
  render(<Host initial={initial} reorder={reorder} remove={remove} extra={extra} />);
  return { user: userEvent.setup(), reorder, remove };
}

function tiles(): HTMLElement[] {
  return within(screen.getByRole("list", { name: "Pictures" })).getAllByRole("listitem");
}

function shown(): string[] {
  return tiles().map((tile) => tile.querySelector(".pk-gallery-thumb")?.textContent ?? "");
}

function actions(tile: HTMLElement): HTMLButtonElement[] {
  return within(tile.querySelector(".pk-gallery-actions") as HTMLElement).getAllByRole("button") as HTMLButtonElement[];
}

function grip(name: string): HTMLButtonElement {
  return screen.getByRole("button", { name: `Reorder ${name}` }) as HTMLButtonElement;
}

function status(): string | null {
  return screen.getByRole("status").textContent;
}

function expectMainMark(name: string) {
  const names = shown();
  expect(names[0]).toBe(name);
  tiles().forEach((tile, index) => {
    if (index === 0) {
      expect(within(tile).getByText("Main picture")).toBeTruthy();
      expect(within(tile).queryByRole("button", { name: /the main picture/ })).toBeNull();
    } else {
      expect(within(tile).getByRole("button", { name: `Make ${names[index]} the main picture` })).toBeTruthy();
      expect(within(tile).queryByText("Main picture")).toBeNull();
    }
  });
}

afterEach(() => {
  cleanup();
  document.querySelectorAll("style[data-picturekit-styles]").forEach((style) => style.remove());
});

describe("PictureGallery", () => {
  it.each([[ITEMS], [[ITEMS[0]]]])("renders each tile with the main mark first and the same controls in the same order", (items) => {
    setup(items);
    expect(shown()).toEqual(items.map((item) => item.name));
    tiles().forEach((tile, index) => {
      const name = items[index].name;
      if (index === 0) {
        expect(within(tile).getByText("Main picture")).toBeTruthy();
        expect(within(tile).queryByRole("button", { name: /the main picture/ })).toBeNull();
      } else {
        expect(within(tile).getByRole("button", { name: `Make ${name} the main picture` })).toBeTruthy();
        expect(within(tile).queryByText("Main picture")).toBeNull();
      }
      expect(actions(tile).map((button) => [button.getAttribute("aria-label"), button.disabled])).toEqual([
        [`Reorder ${name}`, false],
        [`Move ${name} earlier`, index === 0],
        [`Move ${name} later`, index === items.length - 1],
        [`Remove ${name}`, false],
      ]);
    });
  });

  it("keeps the main mark on the first tile after a Move button", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Move b.jpg earlier" }));
    expect(shown()).toEqual(["b.jpg", "a.jpg", "c.jpg"]);
    expectMainMark("b.jpg");
  });

  it("keeps the main mark on the first tile after a keyboard drop", async () => {
    const { user } = setup();
    grip("b.jpg").focus();
    await user.keyboard("{Enter}");
    await user.keyboard("{ArrowLeft}{Enter}");
    expect(shown()).toEqual(["b.jpg", "a.jpg", "c.jpg"]);
    expectMainMark("b.jpg");
  });

  it("moves the main mark to the next first tile after removing the first picture", async () => {
    const { user, remove } = setup();
    await user.click(screen.getByRole("button", { name: "Remove a.jpg" }));
    await waitFor(() => expect(shown()).toEqual(["b.jpg", "c.jpg"]));
    expect(remove).toHaveBeenCalledWith("id-a");
    expectMainMark("b.jpg");
  });

  it("shows the empty text and no list when there are no items", () => {
    setup([]);
    expect(screen.getByText("No pictures yet.")).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("renders no control when the app cannot write", () => {
    render(
      <PictureGallery
        items={ITEMS}
        canWrite={false}
        renderThumbnail={(item) => <span>{item.name}</span>}
        onReorder={vi.fn(async () => ({ ok: true }) as GalleryResult)}
        onRemove={vi.fn(async () => ({ ok: true }) as GalleryResult)}
      />,
    );
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(within(tiles()[0]).getByText("Main picture")).toBeTruthy();
    expect(shown()).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
  });

  it("makes a picture main with one reorder of the whole order", async () => {
    const { user, reorder, remove } = setup();
    await user.click(screen.getByRole("button", { name: "Make c.jpg the main picture" }));
    expect(reorder).toHaveBeenCalledTimes(1);
    expect(reorder).toHaveBeenCalledWith(["id-c", "id-a", "id-b"]);
    expect(remove).not.toHaveBeenCalled();
    expect(shown()).toEqual(["c.jpg", "a.jpg", "b.jpg"]);
    expect(within(tiles()[0]).getByText("Main picture")).toBeTruthy();
    expect(within(tiles()[0]).getByText("c.jpg")).toBeTruthy();
    expect(status()).toBe("c.jpg moved to position 1 of 3.");
    expect(document.activeElement).toBe(grip("c.jpg"));
  });

  it.each([
    ["Move b.jpg earlier", "b.jpg", 1, "Reorder b.jpg"],
    ["Move a.jpg later", "a.jpg", 2, "Move a.jpg later"],
  ])("moves a picture one place with the Move buttons and keeps focus on the moved picture", async (button, name, position, focused) => {
    const { user, reorder } = setup();
    await user.click(screen.getByRole("button", { name: button }));
    expect(reorder).toHaveBeenCalledTimes(1);
    expect(reorder).toHaveBeenCalledWith(["id-b", "id-a", "id-c"]);
    expect(status()).toBe(`${name} moved to position ${position} of 3.`);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: focused }));
  });

  it("shows the new order before the app answers", async () => {
    const reorder = vi.fn(() => new Promise<GalleryResult>(() => {}));
    const remove = vi.fn(async () => ({ ok: true }) as GalleryResult);
    render(<Host initial={ITEMS} reorder={reorder} remove={remove} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Move b.jpg later" }));
    expect(shown()).toEqual(["a.jpg", "c.jpg", "b.jpg"]);
  });

  it.each([
    [ITEMS, "Remove b.jpg", "id-b", ["a.jpg", "c.jpg"], "Reorder c.jpg"],
    [ITEMS, "Remove c.jpg", "id-c", ["a.jpg", "b.jpg"], "Reorder b.jpg"],
    [[ITEMS[0]], "Remove a.jpg", "id-a", [], "root"],
  ])("removes through onRemove and moves focus to the next picture", async (initial, button, id, left, focus) => {
    const { user, remove, reorder } = setup(initial);
    await user.click(screen.getByRole("button", { name: button }));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith(id);
    expect(reorder).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("button", { name: button })).toBeNull());
    if (left.length > 0) expect(shown()).toEqual(left);
    else expect(screen.getByText("No pictures yet.")).toBeTruthy();
    const target = focus === "root" ? document.querySelector(".pk-gallery") : grip(focus.replace("Reorder ", ""));
    expect(document.activeElement).toBe(target);
  });

  it("shows the app's refusal and returns to the app's order", async () => {
    const first = setup();
    first.reorder.mockResolvedValueOnce({ ok: false, message: "Order not saved" }).mockResolvedValueOnce({ ok: true });
    await first.user.click(screen.getByRole("button", { name: "Move b.jpg later" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Order not saved"));
    expect(shown()).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    await first.user.click(screen.getByRole("button", { name: "Make c.jpg the main picture" }));
    expect(screen.queryByRole("alert")).toBeNull();
    cleanup();

    const second = setup();
    second.remove.mockResolvedValueOnce({ ok: false, message: "Not removed" });
    await second.user.click(screen.getByRole("button", { name: "Remove b.jpg" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Not removed"));
    expect(shown()).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    cleanup();

    const third = setup();
    third.reorder.mockRejectedValueOnce(new Error("offline"));
    await third.user.click(screen.getByRole("button", { name: "Move b.jpg later" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Error: offline"));
    expect(shown()).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
  });

  it.each([[" "], ["{Enter}"]])("picks a picture up from the keyboard without writing", async (key) => {
    const { user, reorder } = setup();
    grip("b.jpg").focus();
    await user.keyboard(key);
    expect(status()).toBe("b.jpg picked up, position 2 of 3.");
    expect(grip("b.jpg").getAttribute("aria-pressed")).toBe("true");
    expect(grip("b.jpg").closest("li")?.hasAttribute("data-grabbed")).toBe(true);
    expect(reorder).not.toHaveBeenCalled();
    expect(shown()).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
  });

  it.each([
    ["b.jpg", "{ArrowLeft}", ["b.jpg", "a.jpg", "c.jpg"], 1, "b.jpg"],
    ["b.jpg", "{ArrowUp}", ["b.jpg", "a.jpg", "c.jpg"], 1, "b.jpg"],
    ["b.jpg", "{ArrowRight}", ["a.jpg", "c.jpg", "b.jpg"], 3, "b.jpg"],
    ["b.jpg", "{ArrowDown}", ["a.jpg", "c.jpg", "b.jpg"], 3, "b.jpg"],
    ["c.jpg", "{Home}", ["c.jpg", "a.jpg", "b.jpg"], 1, "c.jpg"],
    ["a.jpg", "{End}", ["b.jpg", "c.jpg", "a.jpg"], 3, "a.jpg"],
  ])("moves the picked-up picture with the arrow, Home and End keys", async (picked, key, order, position, moved) => {
    const { user, reorder } = setup();
    grip(picked).focus();
    await user.keyboard(" ");
    await user.keyboard(key);
    expect(reorder).not.toHaveBeenCalled();
    expect(shown()).toEqual(order);
    expect(status()).toBe(`${moved} moved to position ${position} of 3.`);
    expect(document.activeElement).toBe(grip(moved));
    expect(grip(moved).getAttribute("aria-pressed")).toBe("true");
  });

  it.each([[" "], ["{Enter}"]])("drops with Space or Enter and writes the whole order once", async (key) => {
    const { user, reorder } = setup();
    grip("b.jpg").focus();
    await user.keyboard(" ");
    await user.keyboard("{ArrowRight}");
    await user.keyboard(key);
    expect(reorder).toHaveBeenCalledTimes(1);
    expect(reorder).toHaveBeenCalledWith(["id-a", "id-c", "id-b"]);
    expect(status()).toBe("b.jpg dropped at position 3 of 3.");
    expect(grip("b.jpg").getAttribute("aria-pressed")).toBe("false");
    expect(grip("b.jpg").closest("li")?.hasAttribute("data-grabbed")).toBe(false);
    expect(document.activeElement).toBe(grip("b.jpg"));
    expect(shown()).toEqual(["a.jpg", "c.jpg", "b.jpg"]);
  });

  it("drops at the starting place without writing", async () => {
    const { user, reorder } = setup();
    grip("b.jpg").focus();
    await user.keyboard(" ");
    await user.keyboard("{ArrowRight}{ArrowLeft}{Enter}");
    expect(reorder).not.toHaveBeenCalled();
    expect(status()).toBe("b.jpg dropped at position 2 of 3.");
    expect(grip("b.jpg").getAttribute("aria-pressed")).toBe("false");
  });

  it.each([["{Escape}", true], ["{Tab}", false]])("cancels the grab with Escape or Tab and restores the order", async (key, onGrip) => {
    const { user, reorder } = setup();
    grip("b.jpg").focus();
    await user.keyboard(" ");
    await user.keyboard("{End}");
    await user.keyboard(key);
    expect(shown()).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    expect(status()).toBe("Reorder cancelled. b.jpg is back at position 2 of 3.");
    expect(reorder).not.toHaveBeenCalled();
    expect(grip("b.jpg").getAttribute("aria-pressed")).toBe("false");
    if (onGrip) expect(document.activeElement).toBe(grip("b.jpg"));
  });

  it("ignores the move keys and Escape when nothing is picked up", async () => {
    const { user, reorder } = setup();
    grip("b.jpg").focus();
    await user.keyboard("{ArrowRight}{End}{Escape}");
    expect(shown()).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    expect(status()).toBe("");
    expect(reorder).not.toHaveBeenCalled();
    expect(grip("b.jpg").getAttribute("aria-pressed")).toBe("false");
  });

  it("leaves the order and the announcement alone at the edge", async () => {
    const { user } = setup();
    grip("a.jpg").focus();
    await user.keyboard(" ");
    await user.keyboard("{ArrowLeft}{Home}");
    expect(shown()).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    expect(status()).toBe("a.jpg picked up, position 1 of 3.");
  });

  it("cancels a grab when a tile button is pressed", async () => {
    const { user, reorder } = setup();
    grip("b.jpg").focus();
    await user.keyboard(" ");
    await user.keyboard("{End}");
    await user.click(screen.getByRole("button", { name: "Move c.jpg earlier" }));
    expect(reorder).toHaveBeenCalledTimes(1);
    expect(reorder).toHaveBeenCalledWith(["id-a", "id-c", "id-b"]);
    expect(status()).toBe("c.jpg moved to position 2 of 3.");
    expect(document.querySelectorAll('.pk-gallery-grip[aria-pressed="true"]')).toHaveLength(0);
    expect(document.querySelectorAll("[data-grabbed]")).toHaveLength(0);
  });

  it("describes the grip with the keyboard hint and takes the app's words", () => {
    setup();
    const hint = document.getElementById(grip("a.jpg").getAttribute("aria-describedby") ?? "");
    expect(hint?.textContent).toBe("Press Space or Enter to pick up, the arrow keys to move, Space or Enter to drop, Escape to cancel.");
    cleanup();

    setup(ITEMS, { messages: { grab: "Pārkārtot {name}", list: "Bildes" } });
    expect(within(screen.getByRole("list", { name: "Bildes" })).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Pārkārtot a.jpg" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove a.jpg" })).toBeTruthy();
  });

  it("puts the kit style sheet into the page once with the nonce", () => {
    const reorder = vi.fn(async () => ({ ok: true }) as GalleryResult);
    const remove = vi.fn(async () => ({ ok: true }) as GalleryResult);
    render(
      <>
        <Host initial={ITEMS} reorder={reorder} remove={remove} extra={{ nonce: "n0nce" }} />
        <Host initial={ITEMS} reorder={reorder} remove={remove} extra={{ nonce: "n0nce" }} />
      </>,
    );
    const styles = document.querySelectorAll("style[data-picturekit-styles]");
    expect(styles).toHaveLength(1);
    expect(styles[0].getAttribute("nonce")).toBe("n0nce");
    expect(styles[0].textContent).toContain(".pk-gallery-grid");
  });
});

describe("PictureGallery badge and Edit", () => {
  function badge(tile: HTMLElement): [string | null, string | null] {
    const el = tile.querySelector<HTMLElement>(".pk-gallery-badge");
    return el ? [el.getAttribute("data-state"), el.textContent] : [null, null];
  }

  it.each([true, false])("shows each tile's copies state whether or not the app can write (canWrite %s)", (canWrite) => {
    const items: GalleryItem[] = [
      { id: "id-a", name: "a.jpg", media_type: "image/jpeg", renditions_state: "pending" },
      { id: "id-b", name: "b.jpg", media_type: "image/jpeg", renditions_state: "failed" },
      { id: "id-c", name: "c.jpg", media_type: "image/jpeg", renditions_state: "ready" },
      { id: "id-d", name: "d.jpg", media_type: "image/jpeg", renditions_state: "none" },
    ];
    render(
      <PictureGallery
        items={items}
        canWrite={canWrite}
        renderThumbnail={(item) => <span>{item.name}</span>}
        onReorder={vi.fn(async () => ({ ok: true }) as GalleryResult)}
        onRemove={vi.fn(async () => ({ ok: true }) as GalleryResult)}
        onEdit={vi.fn()}
        messages={{ processing: "Apstrādā" }}
      />,
    );
    expect(tiles().map(badge)).toEqual([
      ["pending", "Apstrādā"],
      ["failed", "Copies not made"],
      [null, null],
      [null, null],
    ]);
    if (canWrite) expect(screen.getAllByRole("button", { name: /^Edit / })).toHaveLength(4);
    else expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("puts Edit between Move later and Remove only when the app passes onEdit", () => {
    const items: GalleryItem[] = [
      { id: "id-a", name: "a.jpg", media_type: "image/jpeg", renditions_state: "ready" },
      { id: "id-b", name: "b.png", media_type: "image/png", renditions_state: "ready" },
      { id: "id-c", name: "c.gif", media_type: "image/gif", renditions_state: "ready" },
    ];
    setup(items, { onEdit: vi.fn() });
    tiles().forEach((tile, i) => {
      const n = items[i].name;
      expect(actions(tile).map((b) => [b.getAttribute("aria-label"), b.disabled])).toEqual([
        [`Reorder ${n}`, false],
        [`Move ${n} earlier`, i === 0],
        [`Move ${n} later`, i === 2],
        [`Edit ${n}`, n === "c.gif"],
        [`Remove ${n}`, false],
      ]);
    });
    cleanup();
    setup(items);
    expect(screen.queryAllByRole("button", { name: /^Edit / })).toHaveLength(0);
    tiles().forEach((tile) => expect(actions(tile)).toHaveLength(4));
  });

  it("opens the editor through onEdit and cancels a held grab", async () => {
    const onEdit = vi.fn();
    const { user, reorder, remove } = setup(ITEMS, { onEdit });
    grip("b.jpg").focus();
    await user.keyboard(" ");
    await user.keyboard("{ArrowRight}");
    await user.click(screen.getByRole("button", { name: "Edit a.jpg" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith("id-a");
    expect(status()).toBe("Reorder cancelled. b.jpg is back at position 2 of 3.");
    expect(shown()).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    expect(reorder).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });
});
