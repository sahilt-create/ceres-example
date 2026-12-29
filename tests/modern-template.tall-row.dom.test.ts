/**
 * @jest-environment jsdom
 */
import {
  flowFiller,
  tallRowRules,
  type FlowUnit,
} from "../src/templates/modern-template/helpers";

// jsdom lays nothing out: the rows' heights are given here.
const mount = (heights: number[]) => {
  document.body.innerHTML = `<table class="mo-items"><thead><tr><th>Item</th></tr></thead><tbody>${heights
    .map(() => "<tr><td>1</td></tr>")
    .join("")}<tr class="mo-filler"><td></td></tr></tbody></table>`;
  const table = document.querySelector<HTMLTableElement>(
    ".mo-items"
  ) as HTMLTableElement;
  const size = (el: Element, height: number) => {
    // eslint-disable-next-line no-param-reassign
    el.getBoundingClientRect = () =>
      ({ top: 0, bottom: height, height, width: 100 } as DOMRect);
  };
  size(table.tHead as HTMLTableSectionElement, 40);
  Array.from(table.tBodies[0].rows).forEach((row, at) =>
    size(row, heights[at] ?? 0)
  );
  return table;
};

const FLOW = { layout: { head: 100, foot: 60, start: 0 }, scale: 1 };

// A line item taller than a page printed cut like a picture, its rest without the table's
// rules (2026-12-28: "don't miss closing cap border from anywhere").
describe("Modern Template — an item taller than a page", () => {
  it("lets a row break inside on a page too short for it, by the page's height", () => {
    const table = mount([30, 500]);
    const css = tallRowRules(table, FLOW, 0.8);
    // 500 + 100 + 60 + 40 + 8 slack, at the 0.8 zoom: 566.4 px.
    expect(css).toBe(
      '@media print and (max-height: 567px) { .mo-doc .mo-items > tbody > tr[data-mo-tall="1"] { break-inside: auto; } }'
    );
    expect(table.tBodies[0].rows[1].getAttribute("data-mo-tall")).toBe("1");
  });

  it("writes nothing for rows that fit on any page, nor for the filler", () => {
    const table = mount([30, 40]);
    expect(tallRowRules(table, FLOW, 1)).toBe("");
    expect(table.querySelector("[data-mo-tall]")).toBeNull();
  });
});

describe("Modern Template — an item breaking over pages keeps its box", () => {
  // eslint-disable-next-line global-require, @typescript-eslint/no-var-requires
  const fs = require("fs") as typeof import("fs");
  // eslint-disable-next-line global-require, @typescript-eslint/no-var-requires
  const path = require("path") as typeof import("path");
  const css = fs.readFileSync(
    path.join(__dirname, "../src/templates/modern-template/styles.css"),
    "utf8"
  );
  it("lets the lines in an item's cells break one by one in print", () => {
    expect(css).toMatch(
      /\.mo-items > tbody > tr > td,\s*\.mo-items > tbody > tr > td \* \{\s*orphans: 1;\s*widows: 1;/
    );
  });
});

describe("Modern Template — the stretch's pages with an item taller than a page", () => {
  it("breaks it where the page ends, as print does, so nothing after it is stretched", () => {
    const row = document.createElement("tr");
    const layout = { head: 0, foot: 0, start: 0, page: 1000 };
    // A short item, then one taller than a page: it starts on page 1 and runs on.
    const units: FlowUnit[] = [
      { top: 0, bottom: 100, row },
      { top: 100, bottom: 1300, row },
      { top: 1300, bottom: 1400 },
    ];
    expect(flowFiller(units, 2, layout)).toBeUndefined();
    // One that fits a page still moves whole, and the page it ends on is filled.
    const fits: FlowUnit[] = [
      { top: 0, bottom: 100, row },
      { top: 100, bottom: 1050, row },
      { top: 1050, bottom: 1060 },
    ];
    expect(flowFiller(fits, 2, layout)).toBeDefined();
  });
});
