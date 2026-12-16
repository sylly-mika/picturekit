import { describe, expect, it } from "vitest";
import { PICTUREKIT_CSS } from "./styles.js";

describe("the editor style sheet", () => {
  it("draws a focus ring at least 2px wide on the editor's controls", () => {
    const ring = /:where\(\.pk-editor :focus-visible\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(ring).toBeDefined();
    const width = /outline:\s*(\d+)px solid/.exec(ring ?? "")?.[1];
    expect(Number(width)).toBeGreaterThanOrEqual(2);
  });

  it("stacks the stage caption only between 768px and 1360px", () => {
    expect(PICTUREKIT_CSS).toContain(
      "@media (min-width: 768px) and (max-width: 1360px) { :where(.pk-stage-caption) { display: grid; gap: 0; font-size: 12px; line-height: 16px; } :where(.pk-stage-version) { font-size: inherit; } :where(.pk-stage-divider) { display: none; } }",
    );
    expect(PICTUREKIT_CSS).not.toContain("@media (max-width: 1360px) { :where(.pk-stage-caption-detail)");
  });

  it("makes the desktop switch row 36px tall", () => {
    const rule = /:where\(\.pk-switch\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(rule).toMatch(/min-block-size: 36px/);
  });

  it("lays the crop result out as block flow, not a wrapping row", () => {
    const rule = /:where\(\.pk-crop-result\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(rule).toMatch(/display: block/);
    expect(rule).not.toMatch(/flex/);
  });

  it("sets each crop corner's two anchored edges 1px outside the frame", () => {
    const anchors = {
      nw: /top: -1px; left: -1px/,
      ne: /top: -1px; right: -1px/,
      sw: /bottom: -1px; left: -1px/,
      se: /bottom: -1px; right: -1px/,
    };
    for (const [corner, anchor] of Object.entries(anchors)) {
      const rule = new RegExp(`:where\\(\\.pk-crop-corner\\[data-corner="${corner}"\\]\\) \\{([^}]*)\\}`).exec(PICTUREKIT_CSS)?.[1];
      expect(rule, corner).toMatch(anchor);
    }
  });

  it("gives the focus Clear button the Reset crop text-button treatment", () => {
    const rule = /:where\(\.pk-focus-actions > \.pk-text-button\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(rule).toMatch(/min-height: 36px/);
    expect(rule).toMatch(/padding-inline: 8px/);
    expect(rule).toMatch(/text-decoration: none/);
  });

  it("starts the focus coordinate grid 8px below the focus note row", () => {
    const rule = /:where\(\.pk-focus-section > \.pk-dim-grid\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(rule).toMatch(/margin-block-start: 8px/);
  });

  it("lays the native dimensions disclosure out as a block with no grid gap or top border", () => {
    const rule = /:where\(\.pk-dimensions\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(rule).toMatch(/display: block/);
    expect(rule).toMatch(/padding-block: 0/);
    expect(rule).toMatch(/border-top: 0/);
  });

  it("draws the dimensions chevron as a 16px SVG, not a CSS border", () => {
    const rule = /:where\(\.pk-dimensions > summary > svg\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(rule).toMatch(/inline-size: 16px/);
    expect(rule).toMatch(/block-size: 16px/);
    expect(PICTUREKIT_CSS).not.toMatch(/:where\(\.pk-fold > summary\)::after/);
  });

  it("keeps the orientation, dimensions, zoom, focus and source-mark glyph strokes at the rail's 1.5px", () => {
    expect(PICTUREKIT_CSS).toContain(":where(.pk-orientation > .pk-button .pk-glyph > *) { vector-effect: non-scaling-stroke; }");
    expect(PICTUREKIT_CSS).toContain(":where(.pk-dimensions > summary > svg > *) { vector-effect: non-scaling-stroke; }");
    expect(PICTUREKIT_CSS).toContain(":where(.pk-zoom-button, .pk-zoom-pan, .pk-zoom-step) > svg > * { vector-effect: non-scaling-stroke; }");
    expect(PICTUREKIT_CSS).toContain(":where(.pk-focus-actions .pk-glyph, .pk-source-mark) > * { vector-effect: non-scaling-stroke; }");
  });

  it("keeps 12px below the open dimensions fields and above the side-field grid", () => {
    const open = /:where\(\.pk-dimensions\[open\]\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(open).toMatch(/padding-block-end: 12px/);
    const grid = /:where\(\.pk-dimensions > \.pk-dim-grid\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(grid).toMatch(/margin-block-start: 12px/);
  });

  it("lays the source-shape advisory out as a two-column row with 8px above it", () => {
    const rule = /:where\(\.pk-advisory\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(rule).toMatch(/grid-template-columns: 16px minmax\(0, 1fr\)/);
    expect(rule).toMatch(/gap: 8px/);
    expect(rule).toMatch(/margin-block-start: 8px/);
  });

  it("sets the advisory heading to 13px/18px weight 500 and its action to a 28px underlined button", () => {
    const heading = /:where\(\.pk-advisory-body > h3\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(heading).toMatch(/font-size: 13px/);
    expect(heading).toMatch(/line-height: 18px/);
    expect(heading).toMatch(/font-weight: 500/);
    const action = /:where\(\.pk-advisory-body > \.pk-button\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(action).toMatch(/min-height: 28px/);
    expect(action).toMatch(/text-underline-offset: 3px/);
  });

  it("gives the dock no outer row gap and 12px 16px 16px padding", () => {
    const rule = /:where\(\.pk-panel\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(rule).toMatch(/gap: 0/);
    expect(rule).toMatch(/padding: 12px 16px 16px/);
  });

  it("sets the Kind field at 13px/18px with an 8px label gap and an 8px 12px select", () => {
    const field = /:where\(\.pk-file > \.pk-field\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(field).toMatch(/font-size: 13px/);
    expect(field).toMatch(/line-height: 18px/);
    expect(field).toMatch(/font-weight: 400/);
    expect(field).toMatch(/gap: 8px/);
    const select = /:where\(\.pk-file > \.pk-field > \.pk-select\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(select).toMatch(/padding: 8px 12px/);
  });

  it("draws control edges in the design's grey for each theme, not a host token", () => {
    expect(PICTUREKIT_CSS).not.toContain("--color-input");
    const segment = /:where\(\.pk-segment\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(segment).toContain("light-dark(#949494, #666666)");
  });

  it("rounds segments, selects and number fields with the design's 8px radius", () => {
    const segment = /:where\(\.pk-segment\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(segment).toContain("border-radius: var(--radius-sm, 8px)");
    const field = /:where\(\.pk-select, \.pk-number\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(field).toContain("border-radius: var(--radius-sm, 8px)");
  });

  it("covers the host page behind the dialog with a 97% grey scrim in both modes", () => {
    const backdrop = /:where\(\.pk-backdrop\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(backdrop).toContain("background: light-dark(rgb(46 46 46 / 97%), rgb(55 55 55 / 97%))");
  });

  it("draws both crop guide strokes at 1px", () => {
    const light = /:where\(\.pk-crop-guide-light\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(light).toContain("stroke-width: 1px");
    const dark = /:where\(\.pk-crop-guide-dark\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(dark).toContain("stroke-width: 1px");
  });

  it("keeps 12px under the crop inspector's last group after the phone zero reset", () => {
    const rule = ":where(.pk-crop-inspector > .pk-group:last-child:has(> .pk-range-group)) { padding-block-end: 12px; }";
    const at = PICTUREKIT_CSS.indexOf(rule);
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeGreaterThan(PICTUREKIT_CSS.lastIndexOf(":where(.pk-inspector .pk-group:last-child) { padding-block-end: 0; }"));
  });

  it("drops the phone group padding from the closed dimensions row and keeps 12px when it is open", () => {
    const phoneGroup = PICTUREKIT_CSS.indexOf(":where(.pk-group) { padding: 12px 16px; }");
    expect(phoneGroup).toBeGreaterThan(-1);
    const closed = PICTUREKIT_CSS.indexOf(":where(.pk-dimensions) { padding-block: 0; }");
    expect(closed).toBeGreaterThan(phoneGroup);
    const open = PICTUREKIT_CSS.lastIndexOf(":where(.pk-dimensions[open]) { padding-block-end: 12px; }");
    expect(open).toBeGreaterThan(phoneGroup);
  });
});

describe("the gallery style sheet", () => {
  it("lays the gallery out as an auto-filling grid of 9rem columns", () => {
    const grid = /:where\(\.pk-gallery-grid\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(grid).toContain("grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr))");
  });

  it("makes every gallery button at least the host hit target in both directions", () => {
    const button = /:where\(\.pk-gallery button\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(button).toContain("min-inline-size: var(--hit-target-min, 44px)");
    expect(button).toContain("min-block-size: var(--hit-target-min, 44px)");
    const actions = /:where\(\.pk-gallery-actions\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(actions).toContain("minmax(var(--hit-target-min, 44px), 1fr)");
  });

  it("draws a focus ring at least 2px wide on the gallery's controls", () => {
    const ring = /:where\(\.pk-gallery :focus-visible\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    const width = /outline: (\d+)px solid/.exec(ring ?? "")?.[1];
    expect(width).toBeDefined();
    expect(Number(width)).toBeGreaterThanOrEqual(2);
  });

  it("keeps every gallery selector inside :where() in the picturekit layer", () => {
    const matches = Array.from(PICTUREKIT_CSS.matchAll(/\.pk-gallery[\w-]*/g));
    expect(matches.length).toBeGreaterThan(0);
    const layer = PICTUREKIT_CSS.indexOf("@layer picturekit {");
    const last = PICTUREKIT_CSS.lastIndexOf("}");
    for (const match of matches) {
      const at = match.index ?? -1;
      expect(at).toBeGreaterThan(layer);
      expect(at).toBeLessThan(last);
      const lineStart = PICTUREKIT_CSS.lastIndexOf("\n", at) + 1;
      expect(PICTUREKIT_CSS.slice(lineStart, at)).toContain(":where(");
    }
  });

  it("lets the gallery grip take a touch drag and dims the dragged tile", () => {
    expect(PICTUREKIT_CSS).toContain(":where(.pk-gallery [data-pk-grip]) { touch-action: none; cursor: grab; }");
    expect(PICTUREKIT_CSS).toContain(":where(.pk-gallery [data-pk-dragging]) { opacity: 0.6; }");
  });

  it("places the processing badge in the top-end corner and fills the failed one", () => {
    const badge = /:where\(\.pk-gallery-badge\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(badge).toContain("position: absolute");
    expect(badge).toContain("inset-inline-end: 4px");
    const failed = /:where\(\.pk-gallery-badge\[data-state="failed"\]\) \{([^}]*)\}/.exec(PICTUREKIT_CSS)?.[1];
    expect(failed).toContain("background: var(--color-destructive, #dc2626)");
    expect(failed).toContain("color: var(--color-destructive-foreground, #ffffff)");
  });
});
