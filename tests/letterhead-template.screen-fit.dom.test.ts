/**
 * @jest-environment jsdom
 */
import { fitItemsToScreen } from "../src/templates/letterhead-template/helpers";

const media = (print: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: print && query === "print",
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
};

const mount = (extra = "") => {
  document.body.innerHTML = `<div class="lh-doc"><div class="lh-items-scroll"><table class="lh-items${extra}"><tbody><tr><td>1</td></tr></tbody></table></div></div>`;
  return document.querySelector<HTMLElement>(".lh-items") as HTMLElement;
};

// jsdom lays nothing out: the screen reads 0 px wide, a phone.
describe("Letterhead Template — item table on a phone or tablet screen", () => {
  it("shows the items as cards on a phone", () => {
    media(false);
    const table = mount();
    fitItemsToScreen();
    expect(table.classList.contains("is-cards")).toBe(true);
  });

  // refrens.com's own invoice pages: cards under 576 px, then the headings in a row with each
  // name across the table (user request, 2026-10-24); from the A4 width the paper table.
  it.each([
    [575, "is-cards"],
    [576, "is-grid"],
    [793, "is-grid"],
    [794, ""],
  ])("at %i px the table reads as '%s'", (width, layout) => {
    media(false);
    Object.defineProperty(document.documentElement, "clientWidth", {
      configurable: true,
      value: width,
    });
    const table = mount(" is-cards");
    fitItemsToScreen();
    expect(table.classList.contains("is-cards")).toBe(layout === "is-cards");
    expect(table.classList.contains("is-grid")).toBe(layout === "is-grid");
    Object.defineProperty(document.documentElement, "clientWidth", {
      configurable: true,
      value: 0,
    });
  });

  it("keeps the table as it is in print", () => {
    media(true);
    const table = mount(" is-cards");
    fitItemsToScreen();
    expect(table.classList.contains("is-cards")).toBe(false);
    expect(table.classList.contains("is-grid")).toBe(false);
  });
});

// The summaries on a phone (user request, 2026-10-24): each row as heading | figure pairs.
describe("Letterhead Template — summary tables on a phone screen", () => {
  const mountSummary = () => {
    document.body.innerHTML = `<div class="lh-doc"><section class="lh-card lh-widget-table" data-section="hsn"><div class="ceres-table-section"><table class="ceres-table">
      <thead><tr><th>HSN</th><th>Taxable Value</th><th colspan="2">IGST</th><th>Total</th></tr><tr><th></th><th></th><th>Rate</th><th>Amount</th><th></th></tr></thead>
      <tbody><tr><td>9018</td><td>175000</td><td>5%</td><td>8750</td><td>8750</td></tr></tbody>
      <tfoot><tr><td><strong>Total</strong></td><td>175000</td><td></td><td>8750</td><td>8750</td></tr><tr><td colspan="99" class="ceres-table-words">Words</td></tr></tfoot>
    </table></div></section></div>`;
    return document.querySelector<HTMLElement>(
      ".lh-widget-table"
    ) as HTMLElement;
  };

  it("labels each cell with its column's headings, both rows joined", () => {
    media(false);
    const section = mountSummary();
    fitItemsToScreen();
    expect(section.classList.contains("is-stacked")).toBe(true);
    const labels = Array.from(section.querySelectorAll("td")).map(
      (cell) => cell.dataset.label ?? ""
    );
    expect(labels).toEqual([
      "HSN",
      "Taxable Value",
      "IGST Rate",
      "IGST Amount",
      "Total",
      "",
      "Taxable Value",
      "IGST Rate",
      "IGST Amount",
      "Total",
      "",
    ]);
  });

  it("keeps the tables as they are on a wider screen and in print", () => {
    Object.defineProperty(document.documentElement, "clientWidth", {
      configurable: true,
      value: 576,
    });
    media(false);
    const section = mountSummary();
    fitItemsToScreen();
    expect(section.classList.contains("is-stacked")).toBe(false);
    Object.defineProperty(document.documentElement, "clientWidth", {
      configurable: true,
      value: 0,
    });
    media(true);
    fitItemsToScreen();
    expect(section.classList.contains("is-stacked")).toBe(false);
  });
});

// Responsive pass (user, 2026-12-28: "nothing should overlap… responsive for all devices"): at
// 420 px and under the bank details kept their 3/5 of the foot row and the UPI ID (and a long
// account number) ran out of the card. On screen the row now wraps: the bank details move under
// the terms when their unbroken width needs more than their share. Print keeps the 2 : 3 grid.
describe("Letterhead Template — terms and bank details stack when the bank rows do not fit", () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
  const fs = require("fs") as typeof import("fs");
  const css = fs.readFileSync(
    `${__dirname}/../src/templates/letterhead-template/styles.css`,
    "utf8"
  );
  const screen = css.slice(css.indexOf(".lh-foot-row:has(> *) {"));

  it("wraps the foot row on screen at the same 2 : 3, the bank never under its unbroken width", () => {
    expect(css).toMatch(
      /@media screen \{\s*\.lh-foot-row:has\(> \*\) \{\s*display: flex;\s*flex-wrap: wrap;/
    );
    expect(screen).toMatch(
      /\.lh-foot-row > \.lh-foot-terms \{\s*flex: 2 1 calc\(\(100% - 40px\) \* 0\.4\);/
    );
    expect(screen).toMatch(
      /\.lh-foot-row > \.lh-bank \{\s*flex: 3 1 calc\(\(100% - 40px\) \* 0\.6\);\s*min-width: min-content;/
    );
  });

  it("keeps print on the grid (an empty foot row still hidden)", () => {
    expect(css).toMatch(
      /\.lh-foot-row \{\s*display: grid;\s*grid-template-columns: minmax\(0, 2fr\) minmax\(0, 3fr\);/
    );
    expect(css).toMatch(
      /\.lh-foot-row:not\(:has\(> \*\)\) \{\s*display: none;/
    );
  });
});
