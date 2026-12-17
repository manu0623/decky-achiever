// Adds a "Checklist" row to the per-game list in the left Steam menu.
//
// Measured structure (see docs/qam-menu.md): the rows are elements with
// { text, onActivate }. They are built by the column component that receives
// { app, navRef, collapsible }. That component is not a module export, so the
// live fiber is wrapped: the wrapper calls the original, finds the row array in
// the output and pushes one cloned row into it. After render, a DOM sync keeps
// that row hidden or shown to match the lists that are ready, even when Steam
// rendered the menu while the lists were erased.
//
// Do not add React hooks to the wrapper. Its hook list must stay identical to
// the original component, or Steam throws React error #310.
//
// Rules: never break the Steam UI. Every step is guarded, and on any error the
// injection stops and the menu renders as Steam made it.

import { callable } from "@decky/api";
import { cloneElement } from "react";
import { Navigation } from "@decky/ui";

const listAppIds = callable<[], number[]>("list_appids");

const ROUTE = "/checklist";
const RETRY_MS = 1000;
const HOST_ROOT = 3;

let listAppids = new Set<number>();
let timer: ReturnType<typeof setInterval> | null = null;
let patched: { fiber: any; original: any } | null = null;
let fused = false;

export function setListAppids(appids: number[]): void {
  listAppids = new Set(appids.map(Number));
  syncRenderedRows();
}

export async function refreshMenuAppids(): Promise<void> {
  try {
    setListAppids(await listAppIds());
  } catch {
    /* offline: keep the last set */
  }
}

function rootFiber(): any {
  try {
    for (const element of Array.from(document.querySelectorAll("*"))) {
      const key = Object.keys(element).find(
        (name) => name.startsWith("__reactContainer") || name.startsWith("__reactFiber"),
      );
      if (!key) continue;
      let fiber = (element as any)[key];
      if (fiber && fiber.current) fiber = fiber.current;
      for (let step = 0; fiber && fiber.return && step < 3000; step++) fiber = fiber.return;
      return fiber;
    }
  } catch {
    /* no root, nothing to do */
  }
  return null;
}

function findFiber(root: any, match: (fiber: any) => boolean, cap = 80000): any {
  const stack = [root];
  let count = 0;
  while (stack.length && count++ < cap) {
    const fiber = stack.pop();
    if (!fiber) continue;
    try {
      if (match(fiber)) return fiber;
    } catch {
      /* skip this node */
    }
    if (fiber.child) stack.push(fiber.child);
    if (fiber.sibling) stack.push(fiber.sibling);
  }
  return null;
}

function collectRowArrays(node: any, cap = 20000): any[][] {
  const found: any[][] = [];
  const stack = [node];
  const seen = new Set<any>();
  let count = 0;
  while (stack.length && count++ < cap) {
    const current = stack.pop();
    if (current == null) continue;
    if (Array.isArray(current)) {
      const rows = current.filter(
        (item: any) => item && typeof item === "object" && item.props && typeof item.props.text === "string",
      );
      if (rows.length >= 4) found.push(current);
      for (const item of current) stack.push(item);
      continue;
    }
    if (typeof current === "object") {
      if (seen.has(current)) continue;
      seen.add(current);
      if (current.props && current.props.children != null) stack.push(current.props.children);
    }
  }
  return found;
}

function openChecklist(): void {
  try {
    Navigation.Navigate(ROUTE);
    Navigation.CloseSideMenus();
  } catch {
    /* the route may not exist yet */
  }
}

function isOurRow(props: any): boolean {
  // The marker is on rows this build adds. The second check covers a row left
  // by an older build until the menu renders again.
  return !!props && (props.__khChecklistRow === true ||
    (props.text === "Checklist" && typeof props.onActivate === "function" &&
      props.onActivate.name === "openChecklist"));
}

// A rendered menu keeps its old row across list changes. Hide or show that row
// now so the Checklist entry follows the list state at once.
function syncRenderedRows(): void {
  try {
    const root = rootFiber();
    if (!root) return;
    const stack = [root];
    let count = 0;
    while (stack.length && count++ < 80000) {
      const fiber = stack.pop();
      if (!fiber) continue;
      try {
        if (isOurRow(fiber.memoizedProps)) {
          let appid = 0;
          let up = fiber.return;
          for (let step = 0; up && step < 15; step++, up = up.return) {
            const app = up.memoizedProps?.app;
            if (app && app.appid != null) {
              appid = Number(app.appid);
              break;
            }
          }
          let node = fiber;
          while (node && !(node.stateNode && node.stateNode.nodeType === 1)) node = node.child;
          const element = node?.stateNode;
          if (element && element.style) {
            element.style.display = appid && listAppids.has(appid) ? "" : "none";
          }
        }
      } catch {
        /* skip this node */
      }
      if (fiber.child) stack.push(fiber.child);
      if (fiber.sibling) stack.push(fiber.sibling);
    }
  } catch {
    /* never touch the menu on a failed sync */
  }
}

function injectRows(output: any, props: any): boolean {
  const appid = Number(props?.app?.appid ?? 0);
  if (!appid) return false;
  const arrays = collectRowArrays(output);
  if (!arrays.length) return false;
  arrays.sort((a, b) => b.length - a.length);
  const rows = arrays[0];
  if (rows.some((row: any) => isOurRow(row.props))) return false;
  const template = rows[0];
  const row = cloneElement(template, {
    text: "Checklist",
    onActivate: openChecklist,
    active: false,
    disabled: false,
    __khChecklistRow: true,
  } as any);
  // Put it under "Achievements". Fall back to just below the first row.
  const anchor = rows.findIndex((item: any) => item.props.text === "Achievements");
  rows.splice(anchor >= 0 ? anchor + 1 : 1, 0, row);
  return true;
}

function scheduleRowSync(): void {
  // Run after React commits the row. The animation frame hides it before the
  // next paint; the timeout is a fallback when frames are paused or missing.
  try {
    requestAnimationFrame(() => syncRenderedRows());
  } catch {
    /* no animation frame support */
  }
  try {
    setTimeout(syncRenderedRows, 0);
  } catch {
    /* a failed timer only delays the hide */
  }
}

function isColumn(fiber: any): boolean {
  const props = fiber?.memoizedProps;
  return (
    !!props &&
    typeof props === "object" &&
    !!props.app &&
    "navRef" in props &&
    typeof fiber.type === "function" &&
    !fiber.type.prototype?.isReactComponent &&
    !fiber.type.__khChecklist
  );
}

function stillPatched(): boolean {
  const fiber = patched?.fiber;
  if (!fiber || !(fiber.type as any)?.__khChecklist) return false;
  for (let current = fiber, step = 0; current && step < 2000; current = current.return, step++) {
    if (current.tag === HOST_ROOT) return true;
  }
  return false;
}

function tryPatch(): void {
  if (fused) return;
  try {
    if (stillPatched()) return;
    const root = rootFiber();
    if (!root) return;
    const column = findFiber(root, isColumn);
    if (!column) return;
    const original = column.type;
    const wrapped = function (this: any, props: any) {
      const output = original.call(this, props);
      let injected = false;
      try {
        injected = injectRows(output, props);
      } catch {
        /* a failed injection must not touch the menu */
      }
      // No extra hook here: adding a hook to a mounted Steam component throws
      // React error #310. Hide or show the row from the DOM after the commit.
      if (injected) scheduleRowSync();
      return output;
    };
    (wrapped as any).__khChecklist = true;
    column.type = wrapped;
    if (column.alternate) column.alternate.type = wrapped;
    patched = { fiber: column, original };
  } catch {
    /* try again on the next tick */
  }
}

export function enableMenuRow(): void {
  if (timer) return;
  fused = false;
  timer = setInterval(tryPatch, RETRY_MS);
  tryPatch();
}

export function disableMenuRow(): void {
  fused = true;
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  try {
    if (patched) {
      patched.fiber.type = patched.original;
      if (patched.fiber.alternate) patched.fiber.alternate.type = patched.original;
    }
  } catch {
    /* the fiber is rebuilt anyway */
  }
  patched = null;
}
