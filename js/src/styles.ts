import { useInsertionEffect } from "react";

export const PICTUREKIT_CSS = `@layer theme, base, picturekit, components, utilities;
@layer picturekit {
  :where(.pk-backdrop) { position: fixed; inset: 0; z-index: 60; background: light-dark(rgb(46 46 46 / 97%), rgb(55 55 55 / 97%)); }
  :where(.pk-editor) {
    --pk-stage-bg: #202020;
    --pk-stage-ink: #ffffff;
    --pk-stage-edge: #707070;
    --pk-crop-scrim: rgb(0 0 0 / 42%);
    --pk-secondary: light-dark(hsl(0 0% 96%), hsl(0 0% 14%));
    --pk-muted: light-dark(hsl(0 0% 96%), hsl(0 0% 14%));
    --pk-warning: light-dark(hsl(35 66% 31%), hsl(35 65% 58%));
    --pk-primary-ink: light-dark(#ffffff, hsl(0 0% 9%));
    --pk-stroke: 2px;
    --pk-keyline: 4px;
    position: fixed;
    inset: 24px;
    box-sizing: border-box;
    display: grid;
    grid-template: 56px minmax(0, 1fr) 60px / 96px minmax(0, 1fr) 336px;
    overflow: hidden;
    border-radius: 12px;
    background: var(--color-card, light-dark(#ffffff, hsl(0 0% 10%)));
    color: var(--color-card-foreground, light-dark(#171717, hsl(0 0% 95%)));
    font: 13px/18px var(--font-sans, Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
    box-shadow: 0 24px 80px rgb(0 0 0 / 28%), 0 0 0 1px rgb(0 0 0 / 12%);
  }
  :where(.pk-editor[data-mode="simple"]) { grid-template-columns: minmax(0, 1fr) 352px; }
  @media (min-width: 1200px) { :where(.pk-editor[data-mode="advanced"]) { grid-template-columns: 96px minmax(0, 1fr) 360px; } }
  :where(.pk-editor :focus-visible) { outline: 2px solid var(--color-ring, light-dark(#171717, hsl(0 0% 70%))); outline-offset: 2px; }
  :where(.pk-header) { grid-row: 1; grid-column: 1 / -1; position: relative; min-width: 0; display: flex; align-items: center; gap: 16px; padding-inline: 16px; border-bottom: 1px solid var(--color-border, light-dark(#e5e5e5, hsl(0 0% 18%))); }
  :where(.pk-source) { flex: 1; display: flex; align-items: center; gap: 12px; min-width: 0; }
  :where(.pk-source-mark) { box-sizing: border-box; display: grid; place-items: center; flex: none; inline-size: 32px; block-size: 32px; padding: 7px; border: 1px solid var(--color-border, light-dark(#e5e5e5, hsl(0 0% 18%))); border-radius: 8px; color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); }
  :where(.pk-title) { margin: 0; overflow: hidden; font-size: 16px; line-height: 20px; font-weight: 600; white-space: nowrap; text-overflow: ellipsis; }
  :where(.pk-title:focus-visible) { outline: none; }
  :where(.pk-meta) { color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  @media (min-width: 768px) and (max-width: 1230px) { :where(.pk-meta) { display: none; } }
  :where(.pk-mode-switch) { position: absolute; left: 50%; transform: translateX(-50%); display: flex; gap: 4px; padding: 4px; border: 1px solid light-dark(#949494, #666666); border-radius: 8px; background: var(--color-card, light-dark(#ffffff, hsl(0 0% 10%))); }
  :where(.pk-header-actions) { display: flex; align-items: center; gap: 4px; }
  :where(.pk-button, .pk-icon-button, .pk-choice) { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 6px; box-sizing: border-box; min-height: 32px; margin: 0; padding: 0 12px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: inherit; font: inherit; font-weight: 500; cursor: pointer; }
  :where(.pk-button) { min-height: 36px; font-weight: 550; gap: 8px; }
  :where(.pk-icon-button) { width: 40px; min-height: 40px; padding: 0; }
  :where(.pk-button:hover, .pk-icon-button:hover, .pk-choice:hover) { background: var(--color-accent, light-dark(#f5f5f5, hsl(0 0% 14%))); }
  :where(.pk-mode-switch > .pk-choice) { min-width: 82px; min-height: 28px; padding: 0 8px; border-radius: 8px; font-weight: 550; color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); }
  :where(.pk-choice[aria-pressed="true"]) { background: var(--color-accent, light-dark(#f5f5f5, hsl(0 0% 14%))); color: var(--color-foreground, light-dark(#171717, hsl(0 0% 95%))); font-weight: 600; }
  :where(.pk-choice[aria-pressed="true"])::after { content: ""; position: absolute; inset-inline: 12px; bottom: 2px; height: 2px; border-radius: 1px; background: var(--color-primary, light-dark(#171717, hsl(0 0% 95%))); }
  :where(.pk-mode-switch > .pk-choice[aria-pressed="true"]) { background: var(--pk-secondary); color: var(--color-foreground, light-dark(#171717, hsl(0 0% 95%))); font-weight: 550; }
  :where(.pk-mode-switch > .pk-choice[aria-pressed="true"])::after { inset-inline: 8px; inset-block-end: 2px; block-size: 2px; border-radius: 0; background: currentColor; }
  :where(.pk-icon) { width: 16px; height: 16px; flex: none; stroke-width: 1.5px; }
  :where(.pk-icon *) { vector-effect: non-scaling-stroke; }
  :where(.pk-orientation > .pk-button .pk-glyph > *) { vector-effect: non-scaling-stroke; }
  :where(.pk-dimensions > summary > svg > *) { vector-effect: non-scaling-stroke; }
  :where(.pk-zoom-button, .pk-zoom-pan, .pk-zoom-step) > svg > * { vector-effect: non-scaling-stroke; }
  :where(.pk-focus-actions .pk-glyph, .pk-source-mark) > * { vector-effect: non-scaling-stroke; }
  :where(.pk-tools) { grid-area: 2 / 1; display: flex; flex-direction: column; align-items: stretch; gap: 8px; box-sizing: border-box; padding: 4px; background: var(--color-card, light-dark(#ffffff, hsl(0 0% 10%))); color: var(--color-card-foreground, light-dark(#171717, hsl(0 0% 95%))); border-inline-end: 1px solid var(--color-border, light-dark(#e5e5e5, hsl(0 0% 18%))); }
  :where(.pk-tools > .pk-choice) { flex-direction: column; width: 100%; min-width: 0; gap: 8px; min-height: 48px; margin: 0; padding: 0; font-size: 12px; line-height: 16px; font-weight: 600; }
  :where(.pk-tools > .pk-choice[aria-pressed="false"]) { color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); }
  :where(.pk-tools > .pk-choice[aria-pressed="true"]) { background: var(--color-accent, light-dark(#f5f5f5, hsl(0 0% 14%))); color: var(--color-foreground, light-dark(#171717, hsl(0 0% 95%))); }
  :where(.pk-tools > .pk-choice[aria-pressed="true"])::after { inset-inline: 12px; inset-block-end: 2px; block-size: 2px; border-radius: 0; background: currentColor; }
  :where(.pk-stage) { grid-area: 2 / 2; display: grid; min-width: 0; min-height: 0; background: var(--pk-stage-bg); color: var(--pk-stage-ink); }
  :where(.pk-editor[data-mode="simple"] .pk-stage) { grid-column: 1; }
  :where(.pk-dock) { grid-area: 2 / 3; position: relative; display: grid; grid-template-rows: 44px minmax(0, 1fr); min-width: 0; min-height: 0; background: var(--color-card, light-dark(#ffffff, hsl(0 0% 10%))); color: var(--color-card-foreground, light-dark(#171717, hsl(0 0% 95%))); border-inline-start: 1px solid var(--color-border, light-dark(#e5e5e5, hsl(0 0% 18%))); }
  :where(.pk-editor[data-mode="simple"] .pk-dock) { grid-column: 2; }
  :where(.pk-dock-heading) { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 44px; padding-inline: 16px; border-bottom: 1px solid var(--color-border, light-dark(#e5e5e5, hsl(0 0% 18%))); }
  :where(.pk-dock-heading > h2) { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; }
  :where(.pk-dock-heading > .pk-button) { padding-inline: 8px; }
  :where(.pk-inspector) { min-block-size: 0; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; overflow-anchor: none; padding: 12px 16px 16px; scroll-padding-block-end: 16px; }
  :where(.pk-inspector-fade) { position: absolute; inset-inline: 0; bottom: 0; height: 12px; background: linear-gradient(to bottom, transparent, var(--color-card, light-dark(#ffffff, hsl(0 0% 10%)))); pointer-events: none; }
  :where(.pk-group) { display: grid; gap: 8px; padding: 12px 16px; }
  :where(.pk-crop-inspector > .pk-group) { padding-block: 12px; padding-inline: 0; }
  :where(.pk-crop-inspector > .pk-group + .pk-group) { border-top: 1px solid var(--color-border, light-dark(#e5e5e5, hsl(0 0% 18%))); }
  :where(.pk-inspector .pk-group) { padding-inline: 0; }
  :where(.pk-inspector .pk-group + .pk-group) { border-top: 1px solid var(--color-border, light-dark(#e5e5e5, hsl(0 0% 18%))); }
  :where(.pk-inspector .pk-group:first-child) { padding-block-start: 0; }
  :where(.pk-inspector .pk-group:last-child) { padding-block-end: 0; }
  :where(.pk-dimensions) { display: block; min-block-size: 44px; padding-block: 0; border-top: 0; box-shadow: inset 0 1px var(--color-border, light-dark(#e5e5e5, hsl(0 0% 18%))); }
  :where(.pk-dimensions[open]) { padding-block-end: 12px; }
  :where(.pk-dimensions > summary > svg) { inline-size: 16px; block-size: 16px; flex: none; transition: transform .15s; }
  :where(.pk-dimensions[open] > summary > svg) { transform: rotate(180deg); }
  :where(.pk-dimensions > .pk-dim-grid) { margin-block-start: 12px; }
  :where(.pk-group > h3) { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; }
  :where(.pk-focus-section > h3) { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; }
  :where(.pk-glyph) { flex: none; }
  :where(.pk-shape-head) { display: flex; align-items: start; justify-content: space-between; gap: 8px; min-block-size: 36px; }
  :where(.pk-shape-meta) { display: grid; row-gap: 2px; text-align: end; }
  :where(.pk-shape-head > h3) { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; }
  :where(.pk-shape-value) { margin: 0; font-size: 13px; line-height: 18px; font-weight: 600; text-align: end; font-variant-numeric: tabular-nums; }
  :where(.pk-muted) { margin: 0; color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); font-size: 12px; line-height: 16px; }
  :where(.pk-tolerance-help) { margin-block-start: 8px; }
  :where(.pk-segment) { display: grid; grid-template-columns: minmax(0, 1fr) max-content minmax(0, 1.1fr); gap: 2px; padding: 4px; border: 1px solid light-dark(#949494, #666666); border-radius: var(--radius-sm, 8px); }
  :where(.pk-segment > .pk-choice) { min-width: 0; min-height: var(--button-md-height, 36px); padding-inline: 5px; white-space: nowrap; font-size: 13px; line-height: 18px; font-weight: 550; }
  :where(.pk-segment > .pk-choice[aria-pressed="false"]) { color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); }
  :where(.pk-segment > .pk-choice[aria-pressed="true"])::after { inset-inline: 8px; }
  :where(.pk-crop-result) { display: block; }
  :where(.pk-crop-result > .pk-muted) { margin-block-start: 2px; }
  :where(.pk-framing-actions) { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
  :where(.pk-framing-status) { margin: 0; flex-basis: 100%; font-size: 13px; line-height: 18px; font-weight: 600; font-variant-numeric: tabular-nums; }
  :where(.pk-text-button) { min-height: 32px; margin: 0; padding: 0; border: 0; background: transparent; color: var(--color-primary, light-dark(#171717, hsl(0 0% 95%))); font: inherit; font-size: var(--font-sm, 13px); font-weight: 600; text-decoration: underline; cursor: pointer; }
  :where(.pk-crop-result > .pk-text-button, .pk-framing-actions > .pk-text-button) { min-height: 36px; margin-block-start: 8px; padding-inline: 8px; text-decoration: none; }
  :where(.pk-framing-actions > .pk-text-button) { padding-inline: 5px; white-space: nowrap; }
  :where(.pk-field) { display: grid; gap: 4px; font-size: 12px; line-height: 16px; font-weight: 600; }
  :where(.pk-select, .pk-number) { box-sizing: border-box; min-width: 0; width: 100%; min-height: var(--button-md-height, 36px); border: 1px solid light-dark(#949494, #666666); border-radius: var(--radius-sm, 8px); background: var(--color-card, light-dark(#ffffff, hsl(0 0% 10%))); color: inherit; font: inherit; font-weight: 400; }
  :where(.pk-number) { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 4px; padding-inline: 8px; }
  :where(.pk-number > input) { min-width: 0; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; font-size: 13px; font-variant-numeric: tabular-nums; text-align: end; appearance: textfield; }
  :where(.pk-number:focus-within) { outline: 2px solid var(--color-ring, #a3a3a3); outline-offset: 2px; }
  :where(.pk-number > input:focus) { outline: none; }
  :where(.pk-number > input)::-webkit-inner-spin-button, :where(.pk-number > input)::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
  :where(.pk-number:has(input:disabled), .pk-select:disabled) { color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); }
  :where(.pk-unit) { pointer-events: none; color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); font-size: 12px; line-height: 16px; }
  :where(.pk-fold > summary) { min-height: 44px; display: flex; align-items: center; justify-content: space-between; list-style: none; font-size: 14px; line-height: 20px; font-weight: 600; cursor: pointer; }
  :where(.pk-dim-grid) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  :where(.pk-orientation) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  :where(.pk-orientation > .pk-button) { justify-content: flex-start; min-height: var(--button-md-height, 36px); padding-inline: 10px; border-color: light-dark(#949494, #666666); text-align: start; }
  :where(.pk-flip[aria-pressed="true"]) { background: var(--color-accent, light-dark(#f5f5f5, hsl(0 0% 14%))); border-color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); }
  :where(.pk-flip-state) { display: flex; width: 16px; height: 16px; margin-inline-start: auto; flex: none; }
  :where(.pk-flip[aria-pressed="false"] .pk-flip-state) { visibility: hidden; }
  :where(.pk-select) { padding-inline: 8px; }
  :where(.pk-alert) { margin: 0; color: var(--color-destructive, #dc2626); font-size: 12px; line-height: 16px; }
  :where(.pk-range-line) { display: grid; grid-template-columns: minmax(0, 1fr) 72px; align-items: center; column-gap: 8px; row-gap: 0; }
  :where(.pk-range) { --pk-fill-point: calc(7px + (100% - 14px) * var(--pk-fill, 0)); min-width: 0; width: 100%; height: var(--button-md-height, 36px); margin: 0; appearance: none; background-color: transparent; accent-color: var(--color-primary, light-dark(#171717, hsl(0 0% 95%))); cursor: pointer; }
  :where(.pk-range)::-webkit-slider-runnable-track { height: 4px; border-radius: 100px; background: linear-gradient(to right, light-dark(#949494, #666666) min(var(--pk-zero, 50%), var(--pk-fill-point)), var(--color-foreground, #0a0a0a) min(var(--pk-zero, 50%), var(--pk-fill-point)), var(--color-foreground, #0a0a0a) max(var(--pk-zero, 50%), var(--pk-fill-point)), light-dark(#949494, #666666) max(var(--pk-zero, 50%), var(--pk-fill-point))); }
  :where(.pk-range)::-moz-range-track { height: 4px; border-radius: 100px; background: linear-gradient(to right, light-dark(#949494, #666666) min(var(--pk-zero, 50%), var(--pk-fill-point)), var(--color-foreground, #0a0a0a) min(var(--pk-zero, 50%), var(--pk-fill-point)), var(--color-foreground, #0a0a0a) max(var(--pk-zero, 50%), var(--pk-fill-point)), light-dark(#949494, #666666) max(var(--pk-zero, 50%), var(--pk-fill-point))); }
  :where(.pk-range)::-webkit-slider-thumb { appearance: none; width: 14px; height: 14px; margin-top: -5px; border: 0; border-radius: 50%; background: var(--color-foreground, #0a0a0a); }
  :where(.pk-range)::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: var(--color-foreground, #0a0a0a); }
  :where(.pk-range-scale.pk-signed .pk-range)::-webkit-slider-thumb { box-shadow: 0 2px var(--color-card, light-dark(#ffffff, hsl(0 0% 10%))); }
  :where(.pk-range-scale.pk-signed .pk-range)::-moz-range-thumb { box-shadow: 0 2px var(--color-card, light-dark(#ffffff, hsl(0 0% 10%))); }
  :where(.pk-range:disabled) { cursor: default; }
  :where(.pk-range:disabled)::-webkit-slider-runnable-track { background: light-dark(#949494, #666666); }
  :where(.pk-range:disabled)::-moz-range-track { background: light-dark(#949494, #666666); }
  :where(.pk-range:disabled)::-webkit-slider-thumb { background: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); }
  :where(.pk-range:disabled)::-moz-range-thumb { background: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); }
  :where(.pk-scale-labels) { grid-column: 1; display: flex; justify-content: space-between; padding-inline: 0; color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
  :where(.pk-scale-labels.pk-scale-signed) { display: grid; grid-template-columns: 1fr auto 1fr; }
  :where(.pk-scale-labels.pk-scale-signed > :last-child) { justify-self: end; }
  :where(.pk-crop-compact) { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 4px; padding: 4px; justify-self: center; width: min(100%, 420px); box-sizing: border-box; background: #242424; color: #f2f2f2; color-scheme: dark; box-shadow: inset 0 1px var(--color-border, light-dark(#e5e5e5, hsl(0 0% 18%))); }
  :where(.pk-compact-toggle) { position: relative; min-height: var(--hit-target-min, 44px); padding: 4px 18px 4px 4px; border: 1px solid light-dark(#949494, #666666); border-radius: var(--radius-sm, 4px); background: transparent; color: inherit; font: inherit; font-size: var(--font-sm, 13px); white-space: normal; }
  :where(.pk-compact-toggle:not(:disabled, [aria-pressed="true"]):hover) { background: #3d3d3d; }
  :where(.pk-compact-toggle[aria-pressed="true"]) { border-color: var(--color-foreground, #f2f2f2); background: var(--color-accent, #3d3d3d); color: var(--color-foreground, #f2f2f2); }
  :where(.pk-compact-check) { position: absolute; inset-inline-end: 6px; inset-block-start: 50%; display: flex; transform: translateY(-50%); pointer-events: none; }
  :where(.pk-compact-toggle[aria-pressed="false"] .pk-compact-check) { visibility: hidden; }
  :where(.pk-compact-resize) { position: absolute; display: flex; align-items: center; justify-content: center; width: var(--hit-target-min, 44px); height: var(--hit-target-min, 44px); padding: 0; border: 0; background: transparent; transform: translate(-50%, -50%); cursor: nwse-resize; touch-action: none; }
  :where(.pk-resize-glyph) { position: relative; display: block; width: 12px; height: 12px; pointer-events: none; }
  :where(.pk-resize-glyph::before) { content: ""; position: absolute; inset: -1px; border-color: #111111; border-style: solid; border-width: 0 4px 4px 0; }
  :where(.pk-resize-glyph::after) { content: ""; position: absolute; inset: 0; border-color: #ffffff; border-style: solid; border-width: 0 2px 2px 0; }
  :where(.pk-footer) { grid-row: 3; grid-column: 1 / -1; position: relative; z-index: 9; display: flex; align-items: center; gap: 16px; padding: 0 24px; border-top: 1px solid var(--color-border, light-dark(#e5e5e5, hsl(0 0% 18%))); }
  :where(.pk-sr-only) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  @media (min-width: 1200px) {
    :where(.pk-editor[data-mode="advanced"]) { grid-template-columns: 96px minmax(0, 1fr) 360px; }
  }
  :where(.pk-focus-section) { display: grid; gap: 8px; padding: 12px 0; border-top: 1px solid var(--color-border, light-dark(#e5e5e5, hsl(0 0% 18%))); }
  :where(.pk-focus-actions) { display: flex; flex-wrap: wrap; gap: 8px; }
  :where(.pk-focus-actions > .pk-button) { padding-inline: 12px; border: 1px solid light-dark(#949494, #666666); border-radius: 8px; }
  :where(.pk-focus-actions > .pk-text-button) { min-height: 36px; padding-inline: 8px; text-decoration: none; }
  :where(.pk-focus-section > .pk-dim-grid) { margin-block-start: 8px; }
  :where(.pk-note) { margin: 0; color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); font-size: 12px; line-height: 16px; }
  :where(.pk-field input, .pk-number > input) { text-align: end; font-variant-numeric: tabular-nums; }
  :where(.pk-input) { box-sizing: border-box; display: block; inline-size: 100%; min-block-size: 36px; margin: 0; padding: 8px 12px; border: 1px solid light-dark(#949494, #666666); border-radius: 8px; background: transparent; color: inherit; font: inherit; text-align: start; }
  :where(.pk-focus-frame) { position: absolute; pointer-events: none; }
  :where(.pk-focus-target) { position: absolute; inset: 0; cursor: crosshair; pointer-events: auto; }
  :where(.pk-focus-target:focus-visible) { outline: 2px solid #fff; outline-offset: 2px; box-shadow: 0 0 0 5px #000; }
  :where(.pk-focus-marker) { position: absolute; width: 20px; height: 20px; transform: translate(-50%, -50%); pointer-events: none; }
  :where(.pk-places) { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; }
  :where(.pk-place) { margin: 0; display: grid; gap: 4px; font-size: var(--font-sm, 13px); color: var(--color-foreground, light-dark(#171717, hsl(0 0% 95%))); }
  :where(.pk-place > canvas) { border: 1px solid var(--color-border, light-dark(#e5e5e5, hsl(0 0% 18%))); border-radius: var(--radius-sm, 8px); }
  :where(.pk-place > figcaption) { color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); font-size: 12px; line-height: 16px; }
  @media (max-width: 767px) {
    :where(.pk-button) { min-height: 44px; }
    :where(.pk-icon-button) { width: 44px; min-height: 44px; }
    :where(.pk-group) { padding: 12px 16px; }
    :where(.pk-dimensions) { padding-block: 0; }
    :where(.pk-dimensions[open]) { padding-block-end: 12px; }
    :where(.pk-inspector .pk-group) { padding-inline: 0; }
    :where(.pk-inspector .pk-group:first-child) { padding-block-start: 0; }
    :where(.pk-inspector .pk-group:last-child) { padding-block-end: 0; }
    :where(.pk-segment > .pk-choice, .pk-orientation > .pk-button, .pk-select, .pk-number, .pk-text-button, .pk-fold > summary) { min-height: var(--hit-target-min, 44px); }
    :where(.pk-dim-grid) { gap: 12px; }
    :where(.pk-focus-actions > button) { min-height: 44px; }
    :where(.pk-crop-result > .pk-text-button) { min-height: 44px; margin-block-start: 4px; }
    :where(.pk-crop-compact) { width: 100%; }
    :where(.pk-select, .pk-range) { min-height: var(--hit-target-min, 44px); }
  }
  :where(.pk-crop-inspector > .pk-group:last-child:has(> .pk-range-group)) { padding-block-end: 12px; }
  :where(.pk-history) { display: flex; align-items: center; gap: 4px; }
  :where(.pk-icon-button:disabled) { color: var(--color-muted-foreground, #71717a); opacity: .45; }
  :where(.pk-history .pk-icon-button) { inline-size: 36px; min-inline-size: 36px; block-size: 36px; min-block-size: 36px; }
  :where(.pk-history .pk-icon-button:disabled) { opacity: 1; color: var(--color-muted-foreground, #71717a); }
  :where(.pk-history .pk-icon-button:disabled .pk-icon) { opacity: .45; }
  :where(.pk-more) { position: relative; }
  :where(.pk-more .pk-menu .pk-button) { min-block-size: 36px; padding-inline: 8px; font-weight: 600; }
  :where(.pk-menu) { position: absolute; bottom: calc(100% + 8px); left: 0; z-index: 1; border: 1px solid var(--color-border, #e4e4e7); border-radius: 8px; padding: 4px; background: var(--color-card, light-dark(#ffffff, hsl(0 0% 10%))); box-shadow: 0 4px 16px #0005; }
  :where(.pk-status) { display: grid; grid-template-columns: 8px minmax(0, 1fr); align-content: center; column-gap: 8px; margin-left: auto; min-inline-size: 0; color: var(--color-muted-foreground, #71717a); font-size: 13px; line-height: 18px; overflow-wrap: anywhere; }
  :where(.pk-status)::before { content: ""; grid-column: 1; grid-row: 1; align-self: start; margin-top: 6px; inline-size: 6px; block-size: 6px; border-radius: 50%; background: currentColor; }
  :where(.pk-status[data-state="dirty"])::before { background: var(--pk-warning); }
  :where(.pk-status > span) { grid-column: 2; }
  :where(.pk-status[data-state="saved"] .pk-status-save) { color: var(--color-success, #15803d); }
  :where(.pk-status[data-state="failed"] .pk-status-save) { color: light-dark(hsl(0 60% 40%), hsl(0 66% 66%)); }
  :where(.pk-status-warning) { font-size: 13px; line-height: 16px; font-variant-numeric: tabular-nums; color: var(--pk-warning); }
  :where(.pk-status[data-state="failed"])::before { background: light-dark(hsl(0 60% 40%), hsl(0 66% 66%)); }
  :where(.pk-status[data-state="saving"])::before { inline-size: 8px; block-size: 8px; margin-top: 5px; background: transparent; border: 1px solid currentColor; border-right-color: transparent; animation: pk-spin .8s linear infinite; }
  @keyframes pk-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) {
    :where(.pk-status[data-state="saving"])::before { animation: none; }
  }
  :where(.pk-commit) { display: flex; gap: 8px; }
  :where(.pk-commit .pk-button) { height: 36px; border: 1px solid light-dark(#949494, #666666); border-radius: 8px; background: transparent; }
  :where(.pk-commit .pk-primary) { min-inline-size: 96px; border-color: var(--color-primary, light-dark(#171717, hsl(0 0% 95%))); background: var(--color-primary, light-dark(#171717, hsl(0 0% 95%))); color: var(--pk-primary-ink); }
  :where(.pk-commit .pk-button:disabled) { border-color: var(--color-border, light-dark(#e5e5e5, hsl(0 0% 18%))); color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); opacity: 1; }
  :where(.pk-commit .pk-primary:disabled) { background: var(--pk-muted); }
  :where(.pk-confirm-layer) { position: absolute; inset: 0; z-index: 8; display: grid; place-items: center; padding: 24px; background: rgb(0 0 0 / 56%); }
  :where(.pk-confirm) { inline-size: min(100%, 480px); max-block-size: 100%; overflow-y: auto; padding: 24px; border: 1px solid var(--color-border, #e4e4e7); border-radius: var(--radius-md, 6px); background: var(--color-card, light-dark(#ffffff, hsl(0 0% 10%))); color: var(--color-card-foreground, #09090b); }
  :where(.pk-confirm-actions) { display: flex; flex-wrap: wrap; justify-content: end; gap: 8px; margin-top: 24px; }
  :where(.pk-stage-body) { display: grid; grid-template-rows: minmax(0, 1fr) auto; min-inline-size: 0; min-block-size: 0; background: #202020; color: #fff; }
  :where(.pk-viewport) { position: relative; overflow: hidden; padding: 24px; touch-action: none; user-select: none; min-block-size: 0; }
  :where(.pk-viewport[data-pan]) { cursor: grab; }
  :where(.pk-viewport[data-pan]:active) { cursor: grabbing; }
  :where(.pk-picture) { position: absolute; outline: 1px solid #707070; background: #fff; }
  :where(.pk-picture[data-alpha]) { background: repeating-conic-gradient(#dedede 0 25%, #eaeaea 0 50%) 0 0 / 24px 24px; }
  :where(.pk-picture canvas) { display: block; inline-size: 100%; block-size: 100%; }
  :where(.pk-stage-message) { display: grid; place-content: center; gap: 12px; margin: 0; padding: 24px; text-align: center; color: #fff; }
  :where(.pk-stage-toolbar) { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; position: relative; box-sizing: border-box; gap: 8px; min-block-size: 48px; min-inline-size: 0; padding-inline: 16px; border-block-start: 1px solid hsl(0 0% 18%); background: #242424; color: hsl(0 0% 95%); color-scheme: dark; }
  :where(.pk-stage-options) { grid-column: 2; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  :where(.pk-zoom-group) { display: flex; align-items: center; gap: 2px; }
  :where(.pk-stage-toolbar button) { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-block-size: 36px; min-inline-size: 32px; padding-inline: 6px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: inherit; font: inherit; font-weight: 550; }
  :where(.pk-stage-toolbar button:hover:not(:disabled)) { background-color: hsl(0 0% 24%); }
  :where(.pk-stage-toolbar button:disabled) { opacity: 0.45; }
  :where(.pk-stage-toolbar button[aria-pressed="true"]) { background: #3d3d3d; box-shadow: inset 0 0 0 1px #8a8a8a; }
  :where(.pk-zoom-pan) { position: relative; inline-size: 36px; min-inline-size: 36px; min-block-size: 36px; }
  :where(.pk-zoom-pan[aria-pressed="true"]) { border: 1px solid currentColor; background: hsl(0 0% 24%); box-shadow: none; }
  :where(.pk-zoom-pan-check) { position: absolute; inset-inline-end: 2px; inset-block-end: 2px; inline-size: 12px; block-size: 12px; }
  :where(.pk-stage-toolbar :focus-visible) { z-index: 1; outline: 2px solid hsl(0 0% 70%); outline-offset: 2px; }
  :where(.pk-viewport :focus-visible) { outline: 2px solid #fff; outline-offset: 2px; }
  :where(.pk-zoom-readout) { position: relative; display: flex; }
  :where(.pk-zoom-button) { min-inline-size: 92px; padding-inline: 6px; font-variant-numeric: tabular-nums; }
  :where(.pk-zoom-percent) { color: #bdbdbd; font-size: 12px; line-height: 16px; }
  :where(.pk-zoom-menu) { position: absolute; inset-block-end: calc(100% + 8px); inset-inline-start: 50%; transform: translateX(-50%); z-index: 3; display: grid; padding: 4px; min-inline-size: 110px; background: hsl(0 0% 10%); color: hsl(0 0% 95%); border: 1px solid hsl(0 0% 18%); border-radius: 8px; box-shadow: 0 4px 16px #0005; }
  :where(.pk-zoom-menu button) { justify-content: space-between; padding-inline: 12px; white-space: nowrap; }
  :where(.pk-zoom-menu button[aria-current="true"]) { background: hsl(0 0% 24%); }
  :where(.pk-zoom-menu button:hover) { background-color: hsl(0 0% 24%); }
  @media (max-width: 1230px) { :where(.pk-zoom-step), :where(.pk-zoom-percent) { display: none; } }
  @media (min-width: 768px) and (max-width: 1230px) { :where(.pk-zoom-button) { min-inline-size: 70px; padding-inline: 5px; } }
  @media (max-width: 767px) { :where(.pk-viewport) { padding: 8px 12px; } :where(.pk-stage-toolbar) { border-block-start-width: 0; box-shadow: inset 0 1px var(--color-border, #2e2e2e); } }
  @media (pointer: coarse) { :where(.pk-stage-toolbar button) { min-block-size: 44px; min-inline-size: 44px; } }
  :where(.pk-crop) { position: absolute; inset: 0; overflow: visible; pointer-events: none; }
  :where(.pk-crop-shade) { position: absolute; background: var(--pk-crop-scrim); }
  :where(.pk-crop-shade[data-side="top"]) { inset: 0 0 calc(100% - var(--pk-crop-top)) 0; }
  :where(.pk-crop-shade[data-side="bottom"]) { inset: var(--pk-crop-bottom) 0 0 0; }
  :where(.pk-crop-shade[data-side="left"]) { inset: var(--pk-crop-top) calc(100% - var(--pk-crop-left)) calc(100% - var(--pk-crop-bottom)) 0; }
  :where(.pk-crop-shade[data-side="right"]) { inset: var(--pk-crop-top) 0 calc(100% - var(--pk-crop-bottom)) var(--pk-crop-right); }
  :where(.pk-crop-edges) { position: absolute; inset: 0; border: 2px dashed var(--pk-stage-edge); pointer-events: none; }
  :where(.pk-crop-frame) { position: absolute; box-sizing: border-box; border: 1px solid #ffffff; box-shadow: 0 0 0 1px rgb(0 0 0 / 70%); pointer-events: none; }
  :where(.pk-crop-frame[data-automatic]) { border: 1px solid transparent; box-shadow: none; }
  :where(.pk-crop-frame[data-automatic]) { left: max(1px, var(--pk-guide-left)); top: max(1px, var(--pk-guide-top)); width: calc(min(100% - 1px, var(--pk-guide-right)) - max(1px, var(--pk-guide-left))); height: calc(min(100% - 1px, var(--pk-guide-bottom)) - max(1px, var(--pk-guide-top))); }
  :where(.pk-crop-guide) { position: absolute; inset: -1px; width: calc(100% + 2px); height: calc(100% + 2px); overflow: visible; fill: none; stroke-width: 1px; stroke-dasharray: 5 4; shape-rendering: crispEdges; pointer-events: none; }
  :where(.pk-crop-guide-light) { stroke: #ffffff; stroke-width: 1px; width: calc(100% - 3px); height: calc(100% - 3px); }
  :where(.pk-crop-guide-dark) { stroke: #161616; stroke-width: 1px; width: calc(100% - 1px); height: calc(100% - 1px); }
  :where(.pk-crop-frame[data-automatic] .pk-crop-corner) { display: none; }
  :where(.pk-crop-corner) { position: absolute; width: 12px; height: 12px; }
  :where(.pk-crop-corner)::before, :where(.pk-crop-corner)::after { content: ""; position: absolute; border-style: solid; }
  :where(.pk-crop-corner)::before { inset: -1px; border-color: #111111; border-width: var(--pk-keyline); }
  :where(.pk-crop-corner)::after { inset: 0; border-color: #ffffff; border-width: var(--pk-stroke); }
  :where(.pk-crop-corner[data-corner="nw"]) { top: -1px; left: -1px; }
  :where(.pk-crop-corner[data-corner="ne"]) { top: -1px; right: -1px; }
  :where(.pk-crop-corner[data-corner="sw"]) { bottom: -1px; left: -1px; }
  :where(.pk-crop-corner[data-corner="se"]) { bottom: -1px; right: -1px; }
  :where(.pk-crop-corner[data-corner="nw"])::before, :where(.pk-crop-corner[data-corner="nw"])::after { border-right-width: 0; border-bottom-width: 0; }
  :where(.pk-crop-corner[data-corner="ne"])::before, :where(.pk-crop-corner[data-corner="ne"])::after { border-bottom-width: 0; border-left-width: 0; }
  :where(.pk-crop-corner[data-corner="sw"])::before, :where(.pk-crop-corner[data-corner="sw"])::after { border-top-width: 0; border-right-width: 0; }
  :where(.pk-crop-corner[data-corner="se"])::before, :where(.pk-crop-corner[data-corner="se"])::after { border-top-width: 0; border-left-width: 0; }
  :where(.pk-crop-hit) { position: absolute; cursor: move; touch-action: none; pointer-events: auto; }
  :where(.pk-crop-hit[data-pan]) { cursor: inherit; }
  :where(.pk-crop-hit:focus-visible) { outline: 2px solid #ffffff; outline-offset: -3px; box-shadow: inset 0 0 0 4px #111111; }
  :where(.pk-crop-hit[data-guides]) { background-image: linear-gradient(to right, transparent calc(33.333% - 0.5px), rgb(255 255 255 / 55%) calc(33.333% - 0.5px), rgb(255 255 255 / 55%) calc(33.333% + 0.5px), transparent calc(33.333% + 0.5px), transparent calc(66.667% - 0.5px), rgb(255 255 255 / 55%) calc(66.667% - 0.5px), rgb(255 255 255 / 55%) calc(66.667% + 0.5px), transparent calc(66.667% + 0.5px)), linear-gradient(to bottom, transparent calc(33.333% - 0.5px), rgb(255 255 255 / 55%) calc(33.333% - 0.5px), rgb(255 255 255 / 55%) calc(33.333% + 0.5px), transparent calc(33.333% + 0.5px), transparent calc(66.667% - 0.5px), rgb(255 255 255 / 55%) calc(66.667% - 0.5px), rgb(255 255 255 / 55%) calc(66.667% + 0.5px), transparent calc(66.667% + 0.5px)); }
  :where(.pk-crop-grip) { position: absolute; width: 44px; height: 44px; margin: 0; padding: 0; border: 0; background: transparent; transform: translate(-50%, -50%); touch-action: none; pointer-events: auto; }
  :where(.pk-crop-grip[data-grip="nw"]) { top: 0; left: 0; cursor: nwse-resize; }
  :where(.pk-crop-grip[data-grip="ne"]) { top: 0; left: 100%; cursor: nesw-resize; }
  :where(.pk-crop-grip[data-grip="sw"]) { top: 100%; left: 0; cursor: nesw-resize; }
  :where(.pk-crop-grip[data-grip="se"]) { top: 100%; left: 100%; cursor: nwse-resize; }
  :where(.pk-crop-grip[data-grip="n"]) { top: 0; left: 50%; cursor: ns-resize; }
  :where(.pk-crop-grip[data-grip="s"]) { top: 100%; left: 50%; cursor: ns-resize; }
  :where(.pk-crop-grip[data-grip="e"]) { top: 50%; left: 100%; cursor: ew-resize; }
  :where(.pk-crop-grip[data-grip="w"]) { top: 50%; left: 0; cursor: ew-resize; }
  :where(.pk-stage-caption) { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 4px; min-inline-size: 0; block-size: auto; padding-block: 6px; font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; white-space: normal; }
  :where(.pk-stage-version) { font-size: 13px; line-height: 16px; font-weight: 600; white-space: nowrap; }
  :where(.pk-stage-caption-detail) { color: #bdbdbd; }
  @media (min-width: 768px) and (max-width: 1360px) { :where(.pk-stage-caption) { display: grid; gap: 0; font-size: 12px; line-height: 16px; } :where(.pk-stage-version) { font-size: inherit; } :where(.pk-stage-divider) { display: none; } }
  @media (min-width: 768px) and (max-width: 1100px) { :where(.pk-stage-body) { grid-template-rows: minmax(0, 1fr) 84px auto; } :where(.pk-stage-toolbar) { grid-template-rows: auto auto; padding-block: 4px; gap: 0; } :where(.pk-stage-caption), :where(.pk-stage-options) { grid-column: 1 / -1; } }
  :where(.pk-range-group) { display: grid; row-gap: 8px; }
  :where(.pk-field-label) { font-size: 13px; line-height: 18px; font-weight: 400; }
  :where(.pk-range-scale) { position: relative; display: flex; min-width: 0; }
  :where(.pk-range-scale)::before { content: ""; position: absolute; inset-block-start: calc(50% + 4px); inset-inline-start: 7px; width: 1px; height: 8px; background: var(--color-muted-foreground, #737373); pointer-events: none; }
  :where(.pk-range-scale.pk-signed)::before { inset-inline-start: calc(50% - 0.5px); }
  :where(.pk-range-scale:not(.pk-signed))::after { content: ""; position: absolute; inset-block-start: calc(50% + 4px); inset-inline-end: 7px; width: 1px; height: 8px; background: var(--color-muted-foreground, #737373); pointer-events: none; }
  :where(.pk-range-line > .pk-number) { inline-size: 72px; grid-template-columns: minmax(0, 1fr) 12px; gap: 4px; padding: 0 8px; }
  :where(.pk-reset-tone) { justify-self: start; border-color: light-dark(#949494, #666666); font-weight: 500; }
  :where(.pk-switch) { display: flex; align-items: center; justify-content: space-between; gap: 8px; box-sizing: border-box; width: 100%; min-block-size: 36px; margin: 0; padding: 0 4px; border: 0; border-radius: var(--radius-sm, 6px); background: transparent; color: inherit; font: inherit; text-align: start; cursor: pointer; }
  :where(.pk-switch:hover) { background: var(--color-accent, #f5f5f5); }
  :where(.pk-switch:disabled) { cursor: default; opacity: 0.6; }
  :where(.pk-switch-track) { position: relative; display: block; flex: none; box-sizing: border-box; width: 36px; height: 22px; border: 1px solid var(--color-muted-foreground, #737373); border-radius: 100px; background: light-dark(#949494, #666666); }
  :where(.pk-switch-track)::after { content: ""; position: absolute; inset: 2px auto auto 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--color-foreground, #171717); box-shadow: 0 1px 2px rgb(0 0 0 / 20%); }
  :where(.pk-switch[aria-checked="true"] .pk-switch-track) { border-color: var(--color-primary, #171717); background: var(--color-primary, #171717); }
  :where(.pk-switch[aria-checked="true"] .pk-switch-track)::after { transform: translateX(14px); background: var(--color-primary-foreground, var(--pk-primary-ink)); }
  :where(.pk-fold-toggle) { display: flex; align-items: center; justify-content: space-between; box-sizing: border-box; width: 100%; min-height: 44px; margin: 0; padding: 0; border: 0; border-radius: var(--radius-sm, 6px); background: transparent; color: inherit; font: inherit; font-size: 14px; line-height: 20px; font-weight: 600; text-align: start; cursor: pointer; scroll-margin-block-start: 12px; }
  :where(.pk-fold-toggle:hover) { background: var(--color-accent, #f5f5f5); }
  :where(.pk-fold-toggle[aria-expanded="true"] .pk-icon) { transform: rotate(180deg); }
  :where(.pk-light-controls) { display: grid; row-gap: 8px; padding-block: 8px; }
  :where(.pk-light-controls > .pk-group) { padding: 0; border: 0; }
  @media (max-width: 767px) {
    :where(.pk-switch) { min-block-size: var(--hit-target-min, 44px); }
  }
  :where(.pk-view-switch) { display: flex; align-items: center; gap: 4px; padding: 4px; border: 1px solid hsl(0 0% 26%); border-radius: 8px; background: hsl(0 0% 10%); color: hsl(0 0% 95%); }
  :where(.pk-view-switch > .pk-choice) { min-block-size: 36px; padding-inline: 8px; font-weight: 550; }
  :where(.pk-view-switch > .pk-choice[aria-pressed="true"]) { background: hsl(0 0% 24%); box-shadow: none; }
  :where(.pk-view-switch > .pk-choice[aria-pressed="true"])::after { inset-inline: 8px; inset-block-end: 2px; block-size: 2px; border-radius: 0; background: currentColor; }
  :where(.pk-header-actions > .pk-button[aria-pressed="true"]) { background: var(--pk-secondary); }
  :where(.pk-count) { display: inline-grid; place-items: center; min-inline-size: 20px; block-size: 20px; padding-inline: 4px; border-radius: 100px; color: var(--pk-warning); background: color-mix(in srgb, var(--pk-warning) 10%, var(--color-card, light-dark(#ffffff, hsl(0 0% 10%)))); font-size: 12px; line-height: 16px; font-weight: 650; font-variant-numeric: tabular-nums; }
  :where(.pk-count[data-clear]) { color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); background: var(--pk-secondary); }
  :where(.pk-panel) { min-block-size: 0; overflow-y: auto; display: grid; align-content: start; gap: 0; padding: 12px 16px 16px; }
  :where(.pk-file) { display: grid; gap: 8px; padding: 0 0 12px; }
  :where(.pk-file > .pk-field) { font-size: 13px; line-height: 18px; font-weight: 400; gap: 8px; }
  :where(.pk-file > .pk-field > .pk-select) { padding: 8px 12px; }
  :where(.pk-file > h3) { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; }
  :where(.pk-file-line) { margin: 0; color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  :where(.pk-kind) { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px 12px; margin: 0; font-size: 12px; line-height: 16px; }
  :where(.pk-kind > dt) { color: var(--color-muted-foreground, hsl(0 0% 62%)); }
  :where(.pk-kind > dd) { margin: 0; font-weight: 550; overflow-wrap: anywhere; }
  :where(.pk-details-slot) { display: grid; gap: 8px; margin: 0; padding-block: 12px; border-top: 1px solid var(--color-border, light-dark(#e5e5e5, hsl(0 0% 18%))); }
  :where(.pk-details-slot > h3) { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; }
  :where(.pk-check-summary) { margin: 0 0 12px; font-size: 12px; line-height: 16px; color: var(--color-muted-foreground, hsl(0 0% 62%)); }
  :where(.pk-checks) { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
  :where(.pk-checks > li) { display: grid; gap: 4px; align-items: start; }
  :where(.pk-checks > li > h3) { margin: 0; font-size: var(--font-sm, 13px); line-height: 18px; font-weight: 600; }
  :where(.pk-check-state) { margin: 0; font-size: 13px; line-height: 18px; font-weight: 500; color: var(--color-muted-foreground, hsl(0 0% 62%)); }
  :where(.pk-checks > li[data-state="warning"] > .pk-check-state) { color: inherit; font-weight: 600; }
  :where(.pk-checks > li > .pk-button) { justify-self: start; min-height: 28px; margin-inline-start: -8px; padding-inline: 8px; text-decoration: underline; text-underline-offset: 3px; }
  :where(.pk-advisory) { display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 8px; align-items: start; margin-block-start: 8px; }
  :where(.pk-advisory-glyph) { display: block; margin-block-start: 2px; color: var(--color-muted-foreground, hsl(0 0% 62%)); }
  :where(.pk-advisory-glyph > svg) { display: block; inline-size: 16px; block-size: 16px; }
  :where(.pk-advisory-body) { display: grid; gap: 4px; align-items: start; }
  :where(.pk-advisory-body > h3) { margin: 0; font-size: 13px; line-height: 18px; font-weight: 500; color: var(--color-muted-foreground, hsl(0 0% 62%)); }
  :where(.pk-advisory-body > p) { margin: 0; font-size: 12px; line-height: 16px; color: var(--color-muted-foreground, hsl(0 0% 62%)); }
  :where(.pk-advisory-body > .pk-button) { justify-self: start; min-height: 28px; margin-inline-start: -8px; padding-inline: 8px; text-decoration: underline; text-underline-offset: 3px; }
  :where(.pk-check-none) { margin: 0; font-size: 12px; line-height: 16px; color: var(--color-muted-foreground, hsl(0 0% 62%)); }
  :where(.pk-places-section) { display: grid; gap: 8px; margin-block-start: 12px; }
  :where(.pk-places-section > h3) { margin: 0; font-size: 13px; line-height: 18px; font-weight: 500; color: var(--color-muted-foreground, hsl(0 0% 62%)); }
  @media (max-width: 767px) {
    :where(.pk-advisory-body > .pk-button) { min-height: var(--hit-target-min, 44px); }
    :where(.pk-editor), :where(.pk-editor[data-mode="simple"]), :where(.pk-editor[data-mode="advanced"]) { --pk-phone-stage: 192px; inset: 0; inline-size: 100%; min-inline-size: 0; height: 100dvh; max-height: 100dvh; border-radius: 0; grid-template: auto auto var(--pk-phone-stage) auto auto minmax(0, 1fr) auto / minmax(0, 1fr); padding-inline: env(safe-area-inset-left, 0px) env(safe-area-inset-right, 0px); }
    :where(.pk-header) { grid-row: 1; grid-column: 1; display: grid; grid-template-columns: minmax(0, 1fr) auto 44px; grid-template-rows: 44px; grid-auto-rows: 44px; height: calc(88px + env(safe-area-inset-top, 0px)); padding: env(safe-area-inset-top, 0px) 8px 0; gap: 0 4px; border-bottom: 0; box-shadow: inset 0 -1px var(--color-border, #e5e5e5); }
    :where(.pk-source) { grid-area: 1 / 1; min-height: 44px; }
    :where(.pk-meta), :where(.pk-source-mark) { display: none; }
    :where(.pk-header > .pk-button > svg) { display: none; }
    :where(.pk-header > .pk-button:nth-child(2)), :where(.pk-header > .pk-button:last-child) { min-height: 44px; padding-inline: 8px; }
    :where(.pk-header > .pk-button[aria-pressed="true"]) { background: var(--pk-secondary); }
    :where(.pk-header > .pk-button:nth-child(2)) { grid-area: 1 / 2; }
    :where(.pk-header > .pk-icon-button) { grid-area: 1 / 3; margin: 0; }
    :where(.pk-header > .pk-button:last-child) { grid-area: 2 / 2 / 3 / 4; justify-self: end; }
    :where(.pk-mode-switch) { grid-row: 2; grid-column: 1; justify-self: start; position: static; transform: none; border: 0; padding-block: 0; }
    :where(.pk-mode-switch > .pk-choice) { min-width: 44px; min-height: 44px; padding-inline: 10px; }
    :where(.pk-tools > .pk-choice) { flex-direction: row; gap: 8px; height: 44px; font-size: 13px; }
    :where(.pk-tools) { grid-area: 2 / 1; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: start; gap: 4px; block-size: 44px; box-sizing: border-box; padding: 0 8px; box-shadow: none; border-inline-end: 0; border-block-end: 1px solid var(--color-border, #e5e5e5); }
    :where(.pk-stage), :where(.pk-editor[data-mode="simple"] .pk-stage) { grid-area: 3 / 1 / 6; grid-template-rows: subgrid; min-inline-size: 0; }
    :where(.pk-stage-body) { grid-row: 1 / -1; grid-template-rows: subgrid; }
    :where(.pk-viewport) { min-inline-size: 0; max-inline-size: 100%; box-sizing: border-box; }
    :where(.pk-stage-toolbar) { grid-row: 2 / -1; position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto minmax(44px, auto); gap: 0; min-block-size: 44px; justify-content: flex-start; padding: 0 8px; border-block-start: 0; box-shadow: inset 0 1px hsl(0 0% 18%); }
    :where(.pk-stage-toolbar > :not(.pk-stage-options)) { grid-column: 1 / -1; grid-row: 1; min-block-size: 20px; line-height: 16px; }
    :where(.pk-stage-caption) { flex-wrap: nowrap; gap: 0; padding-block: 0; min-block-size: 20px; align-items: center; }
    :where(.pk-stage-version) { min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; margin-inline-end: 4px; }
    :where(.pk-stage-caption-detail) { flex: none; }
    :where(.pk-stage-options) { display: contents; }
    :where(.pk-zoom-group) { grid-row: 2; grid-column: 1; }
    :where(.pk-view-switch) { grid-row: 2; grid-column: 2; gap: 4px; border: 0; padding: 0; }
    :where(.pk-view-switch > .pk-choice) { min-inline-size: 50px; min-block-size: 44px; padding-inline: 6px; }
    @media (max-width: 355px) { :where(.pk-zoom-group) { gap: 0; } :where(.pk-zoom-button) { min-inline-size: 62px; } :where(.pk-view-switch > .pk-choice) { min-inline-size: 44px; padding-inline: 4px; } }
    :where(.pk-stage-toolbar:has(.pk-zoom-menu)) { z-index: 4; }
    :where(.pk-zoom-percent) { display: inline; }
    :where(.pk-zoom-button) { min-inline-size: 70px; min-block-size: 44px; padding-inline: 4px; font-size: 12px; }
    :where(.pk-zoom-pan) { inline-size: 44px; min-inline-size: 44px; min-block-size: 44px; }
    :where(.pk-zoom-readout) { position: static; }
    :where(.pk-zoom-menu) { inset-block: 100% auto; inset-inline: 8px auto; transform: none; inline-size: max-content; max-block-size: 232px; overflow-y: auto; overscroll-behavior: contain; }
    :where(.pk-dock), :where(.pk-editor[data-mode="simple"] .pk-dock) { grid-area: 6 / 1; grid-template-rows: minmax(0, 1fr); min-inline-size: 0; border-inline-start: 0; }
    :where(.pk-dock > *) { min-inline-size: 0; }
    :where(.pk-dock-heading) { display: none; }
    :where(.pk-dock:has(> .pk-inspector[hidden])) { grid-template-rows: 44px minmax(0, 1fr); }
    :where(.pk-dock:has(> .pk-inspector[hidden]) > .pk-dock-heading) { display: flex; padding-inline: 12px; }
    :where(.pk-inspector) { min-inline-size: 0; padding: 12px 12px 16px; scroll-padding-block: 12px 16px; }
    :where(.pk-inspector:has(> .pk-crop-inspector:first-child)) { padding-block-start: 0; }
    :where(.pk-inspector::after) { content: ""; display: block; block-size: var(--pk-inspector-scroll-tail, 0px); }
    :where(.pk-crop-inspector > .pk-group:first-child) { padding-block: 8px; }
    :where(.pk-shape-head) { min-block-size: 0; }
    :where(.pk-shape-value, .pk-framing-status) { line-height: 16px; }
    :where(.pk-segment) { padding-block: 0; }
    :where(.pk-group:has(> .pk-orientation), .pk-orientation) { row-gap: 4px; }
    :where(.pk-dimensions:not([open]) + .pk-group) { padding-block-start: 4px; }
    :where(.pk-dimensions:not([open]) + .pk-group > h3) { line-height: 16px; }
    :where(.pk-panel) { min-inline-size: 0; overflow-x: hidden; overflow-y: auto; padding-inline: 12px; }
    :where(.pk-inspector-fade) { inset-inline: 0 8px; }
    :where(.pk-footer) { grid-row: 7; grid-column: 1 / -1; min-inline-size: 0; display: grid; grid-template-columns: 132px minmax(0, 1fr); grid-template-rows: minmax(44px, auto) 44px; row-gap: 0; column-gap: 8px; padding-inline: 12px; padding-block: 0 max(8px, env(safe-area-inset-bottom, 0px)); }
    :where(.pk-history) { grid-area: 1 / 1; display: grid; grid-template-columns: repeat(3, 44px); gap: 0; }
    :where(.pk-history .pk-icon-button) { inline-size: 44px; min-inline-size: 44px; block-size: 44px; min-block-size: 44px; }
    :where(.pk-status) { grid-column: 2; grid-row: 1; justify-self: end; column-gap: 6px; margin: 0; min-inline-size: 0; font-size: 12px; line-height: 14px; }
    :where(.pk-status)::before { inline-size: 7px; block-size: 7px; margin-top: 4px; }
    :where(.pk-status-warning) { font-size: inherit; line-height: inherit; }
    :where(.pk-commit) { grid-column: 1 / -1; grid-row: 2; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    :where(.pk-commit .pk-button) { height: 44px; }
    :where(.pk-choice:not(.pk-view-switch > .pk-choice)), :where(.pk-tools > .pk-choice) { min-height: 44px; min-width: 44px; }
    @media (max-height: 843px) { :where(.pk-editor) { --pk-phone-stage: clamp(128px, 22dvh, 192px); } }
  }
  :where(.pk-gallery) { display: grid; gap: 12px; color: var(--color-foreground, light-dark(#171717, hsl(0 0% 95%))); font: 13px/18px var(--font-sans, Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif); }
  :where(.pk-gallery:focus) { outline: none; }
  :where(.pk-gallery-grid) { display: grid; grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr)); gap: 12px; margin: 0; padding: 0; list-style: none; }
  :where(.pk-gallery-tile) { position: relative; display: grid; overflow: hidden; border: 1px solid var(--color-border, light-dark(#e4e4e7, #2e2e2e)); border-radius: var(--radius-md, 8px); background: var(--color-card, light-dark(#ffffff, hsl(0 0% 10%))); color: var(--color-card-foreground, light-dark(#171717, hsl(0 0% 95%))); }
  :where(.pk-gallery-tile[data-grabbed]) { outline: 2px solid var(--color-primary, light-dark(#171717, hsl(0 0% 95%))); outline-offset: 2px; }
  :where(.pk-gallery-thumb) { aspect-ratio: 1; overflow: hidden; display: grid; place-items: center; }
  :where(.pk-gallery-corner) { position: absolute; inset-block-start: 4px; inset-inline-start: 4px; }
  :where(.pk-gallery-main) { display: inline-flex; align-items: center; min-block-size: 24px; padding: 2px 8px; border-radius: var(--radius-sm, 4px); background: var(--color-primary, light-dark(#171717, hsl(0 0% 95%))); color: var(--color-primary-foreground, light-dark(#ffffff, hsl(0 0% 9%))); font-size: 12px; font-weight: 500; }
  :where(.pk-gallery-actions) { display: grid; grid-template-columns: repeat(auto-fit, minmax(var(--hit-target-min, 44px), 1fr)); }
  :where(.pk-gallery button) { display: inline-grid; place-items: center; min-inline-size: var(--hit-target-min, 44px); min-block-size: var(--hit-target-min, 44px); padding: 0; border: 0; border-radius: var(--radius-sm, 4px); background: transparent; color: inherit; cursor: pointer; }
  :where(.pk-gallery-corner button) { background: var(--color-card, light-dark(#ffffff, hsl(0 0% 10%))); }
  :where(.pk-gallery button:hover:not(:disabled)) { background: var(--color-accent, light-dark(#f5f5f5, hsl(0 0% 14%))); }
  :where(.pk-gallery button:disabled) { opacity: 0.4; cursor: default; }
  :where(.pk-gallery :focus-visible) { outline: 2px solid var(--color-ring, light-dark(#171717, hsl(0 0% 70%))); outline-offset: 2px; }
  :where(.pk-gallery-empty) { margin: 0; color: var(--color-muted-foreground, light-dark(#737373, hsl(0 0% 64%))); }
  :where(.pk-gallery-error) { margin: 0; color: var(--color-destructive, #dc2626); }
  :where(.pk-gallery-badge) { position: absolute; inset-block-start: 4px; inset-inline-end: 4px; display: inline-flex; align-items: center; min-block-size: 24px; padding: 2px 8px; border: 1px solid var(--color-border, light-dark(#e4e4e7, #2e2e2e)); border-radius: var(--radius-sm, 4px); background: var(--color-card, light-dark(#ffffff, hsl(0 0% 10%))); color: var(--color-card-foreground, light-dark(#171717, hsl(0 0% 95%))); font-size: 12px; font-weight: 500; }
  :where(.pk-gallery-badge[data-state="failed"]) { border-color: transparent; background: var(--color-destructive, #dc2626); color: var(--color-destructive-foreground, #ffffff); }
  :where(.pk-gallery [data-pk-grip]) { touch-action: none; cursor: grab; }
  :where(.pk-gallery [data-pk-dragging]) { opacity: 0.6; }
  :where(.pk-gallery-add) { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-block-start: 12px; }
  :where(.pk-gallery-add > button) { min-block-size: var(--hit-target-min, 44px); }
  :where(.pk-gallery[data-pk-dropping]) { outline: 2px dashed var(--color-primary, #171717); outline-offset: 4px; }
}`;

export function usePicturekitStyles(nonce?: string): void {
  useInsertionEffect(() => {
    if (document.head.querySelector("style[data-picturekit-styles]")) return;
    const style = document.createElement("style");
    style.setAttribute("data-picturekit-styles", "");
    if (nonce) style.setAttribute("nonce", nonce);
    style.textContent = PICTUREKIT_CSS;
    document.head.prepend(style);
  }, [nonce]);
}
