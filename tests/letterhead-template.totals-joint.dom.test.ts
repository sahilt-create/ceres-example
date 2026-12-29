/**
 * @jest-environment jsdom
 */
import { splitTotals } from "../src/templates/letterhead-template/helpers";

const printing = () => {
  window.matchMedia = ((query: string) => ({
    matches: /print/.test(query),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
};

const rect = (left: number, right: number, top = 0, bottom = 20) =>
  ({
    left,
    right,
    top,
    bottom,
    width: right - left,
    height: bottom - top,
    x: left,
    y: top,
  } as DOMRect);

// The item table's last row, its cells at these left/right edges, in a box 0–714 px wide.
const mount = (edges: Array<[number, number]>) => {
  const cells = edges.map(() => "<td>x</td>").join("");
  document.body.innerHTML = `<div class="lh-items-scroll"><table class="lh-items"><tbody><tr>${cells}</tr></tbody><tbody class="lh-items-total"><tr>${cells}</tr></tbody></table></div>`;
  const box = document.querySelector(".lh-items-scroll") as HTMLElement;
  box.getBoundingClientRect = () => rect(0, 714);
  const row = document.querySelector(
    ".lh-items tbody tr"
  ) as HTMLTableRowElement;
  Array.from(row.cells).forEach((cell, i) => {
    const [left, right] = edges[i];
    // eslint-disable-next-line no-param-reassign
    cell.getBoundingClientRect = () => rect(left, right);
    // eslint-disable-next-line no-param-reassign
    cell.getClientRects = () => [rect(left, right)] as unknown as DOMRectList;
  });
  return row;
};

describe("Letterhead Template — the totals' joint on a cut-off table", () => {
  it("marks both square corners when the table fits its box", () => {
    printing();
    mount([
      [0, 300],
      [300, 714],
    ]);
    const table = document.querySelector(".lh-items") as HTMLElement;
    table.getBoundingClientRect = () => rect(0, 714);
    splitTotals();
    const split = document.querySelector(
      "table[data-lh-totals-split]"
    ) as HTMLElement;
    expect(split.classList.contains("is-joint-left")).toBe(true);
    expect(split.classList.contains("is-joint-right")).toBe(true);
  });

  // User (2026-11-01): a wide table is cut off at the page edge, never shrunk. Chrome 122 let
  // the corner mark past that edge escape the cut and shrank the whole PDF page to show it.
  it("leaves out the corner that falls past the page edge", () => {
    printing();
    mount([
      [0, 500],
      [500, 954],
    ]);
    const table = document.querySelector(".lh-items") as HTMLElement;
    table.getBoundingClientRect = () => rect(0, 954);
    splitTotals();
    const split = document.querySelector(
      "table[data-lh-totals-split]"
    ) as HTMLElement;
    expect(split.classList.contains("is-joint-left")).toBe(true);
    expect(split.classList.contains("is-joint-right")).toBe(false);
  });
});

// User (2026-12-28: "don't miss closing cap border from anywhere"): the Total row alone at a page
// top printed with no top rule (tz8 p15, tz18 p17), and the corner pieces hung from the totals'
// top would print there as a stub of side rule.
describe("Letterhead Template — the totals' top edge where they open a page", () => {
  it("hangs the corner pieces from the items' last row's edge cells, not the totals' table", () => {
    printing();
    const row = mount([
      [0, 300],
      [300, 714],
    ]);
    const table = document.querySelector(".lh-items") as HTMLElement;
    table.getBoundingClientRect = () => rect(0, 714);
    splitTotals();
    const [first, last] = Array.from(row.cells);
    expect(first.classList.contains("is-joint-start")).toBe(true);
    expect(last.classList.contains("is-joint-end")).toBe(true);
    expect(first.style.getPropertyValue("--lh-joint-rule")).not.toBe("");
    expect(last.style.getPropertyValue("--lh-joint-side")).not.toBe("");
  });

  it("keeps the totals' table whole and draws its top rule under a ground cover", () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
    const fs = require("fs") as typeof import("fs");
    const css = fs.readFileSync(
      `${__dirname}/../src/templates/letterhead-template/styles.css`,
      "utf8"
    );
    expect(css).toMatch(
      /\.lh-items\[data-lh-totals-split\] \{\s*break-inside: avoid;/
    );
    expect(css).toMatch(
      /box-shadow:\s*inset 0 var\(--lh-joint-rule, 1px\) 0 var\(--lh-joint-bg, var\(--lh-zebra\)\),\s*inset 0 calc\(2 \* var\(--lh-joint-rule, 1px\)\) 0 var\(--lh-sep-color\);/
    );
    // Nothing positioned hangs from the totals' own table any more.
    expect(css).not.toMatch(
      /\.lh-items\[data-lh-totals-split\][^{,]*::(before|after)/
    );
    expect(css).toMatch(
      /td\.is-joint-end::before \{[^}]*bottom: calc\(-1 \* var\(--lh-joint-bottom, 0px\)\);/
    );
  });
});
