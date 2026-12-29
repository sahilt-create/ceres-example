/**
 * @jest-environment jsdom
 */
import { fitItemsToScreen } from "../src/templates/minimal-template/helpers";

const media = (print: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: print && query === "print",
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
};

const mount = (extra = "") => {
  document.body.innerHTML = `<div class="mn-doc"><div class="mn-items-scroll"><table class="mn-items${extra}"><tbody><tr><td>1</td></tr></tbody></table></div></div>`;
  return document.querySelector<HTMLElement>(".mn-items") as HTMLElement;
};

// jsdom lays nothing out: the screen reads 0 px wide, a phone.
describe("Minimal Template — item table on a phone or tablet screen", () => {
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
describe("Minimal Template — summary tables on a phone screen", () => {
  const mountSummary = () => {
    document.body.innerHTML = `<div class="mn-doc"><section class="mn-card mn-widget-table" data-section="hsn"><div class="ceres-table-section"><table class="ceres-table">
      <thead><tr><th>HSN</th><th>Taxable Value</th><th colspan="2">IGST</th><th>Total</th></tr><tr><th></th><th></th><th>Rate</th><th>Amount</th><th></th></tr></thead>
      <tbody><tr><td>9018</td><td>175000</td><td>5%</td><td>8750</td><td>8750</td></tr></tbody>
      <tfoot><tr><td><strong>Total</strong></td><td>175000</td><td></td><td>8750</td><td>8750</td></tr><tr><td colspan="99" class="ceres-table-words">Words</td></tr></tfoot>
    </table></div></section></div>`;
    return document.querySelector<HTMLElement>(
      ".mn-widget-table"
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

// Responsive pass (user, 2026-12-28: "nothing should overlap… responsive for all devices"):
// at 700 px a GSTIN ran 3 px out of Billed By while the details' long number held the third
// column; the cards now wrap to fewer per row, and only when measured too tight.
describe("Minimal Template — party and details cards wrap when tight", () => {
  const mountBand = () => {
    document.body.innerHTML = `<div class="mn-doc"><header class="mn-band">
      <div class="mn-band-row mn-band-parties"><div class="mn-party mn-billed-by"><div class="mn-fields"><p class="mn-field"><span class="mn-field-label">GSTIN</span><span class="mn-field-value mn-num">36ABEFB4095M1Z2</span></p></div></div><div class="mn-party mn-doc-details"></div></div>
      <div class="mn-band-row mn-band-logistics"><div class="mn-party mn-transport"></div></div>
    </header></div>`;
    return document.querySelector<HTMLElement>(".mn-band") as HTMLElement;
  };
  // The value needs 180 px; its cell is 150 px three across, 300 px two across, 120 px when the
  // page is narrower than the value (one per row on a phone).
  const layout = (band: HTMLElement, cell: (step: string) => number) => {
    const step =
      ["is-band-squeezed", "is-band-one", "is-band-two"].find((name) =>
        band.classList.contains(name)
      ) ?? "";
    return cell(step);
  };
  const fake = (band: HTMLElement, cell: (step: string) => number) => {
    document
      .querySelectorAll<HTMLElement>(
        ".mn-party, .mn-field-value, .mn-party-name"
      )
      .forEach((el) => {
        Object.defineProperty(el, "offsetParent", {
          configurable: true,
          get: () => document.body,
        });
        Object.defineProperty(el, "clientWidth", {
          configurable: true,
          get: () => layout(band, cell),
        });
        Object.defineProperty(el, "scrollWidth", {
          configurable: true,
          get: () =>
            el.classList.contains("mn-field-value") &&
            !band.classList.contains("is-band-squeezed")
              ? Math.max(180, layout(band, cell))
              : layout(band, cell),
        });
      });
  };

  it("leaves a band that fits as it is (print of such a document unchanged)", () => {
    media(false);
    const band = mountBand();
    fake(band, () => 300);
    fitItemsToScreen();
    expect(band.className).toBe("mn-band");
  });

  it("puts the details under the two parties when a value runs out of its third", () => {
    media(false);
    const band = mountBand();
    fake(band, (step) => (step === "is-band-two" ? 300 : 150));
    fitItemsToScreen();
    expect(band.classList.contains("is-band-two")).toBe(true);
    expect(band.classList.contains("is-band-one")).toBe(false);
  });

  it("goes one card per row, then breaks the value inside its card, never past its edge", () => {
    media(false);
    const band = mountBand();
    fake(band, (step) => (step === "is-band-one" ? 300 : 150));
    fitItemsToScreen();
    expect(band.classList.contains("is-band-one")).toBe(true);
    expect(band.classList.contains("is-band-squeezed")).toBe(false);

    fake(band, () => 120);
    fitItemsToScreen();
    expect(band.classList.contains("is-band-one")).toBe(true);
    expect(band.classList.contains("is-band-squeezed")).toBe(true);
  });

  it("styles each step so the third card takes the row and a squeezed value may break", () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
    const fs = require("fs") as typeof import("fs");
    const css = fs.readFileSync(
      `${__dirname}/../src/templates/minimal-template/styles.css`,
      "utf8"
    );
    expect(css).toMatch(
      /\.mn-band\.is-band-two > :is\(\.mn-band-parties, \.mn-band-logistics\) \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/
    );
    expect(css).toMatch(
      /\.mn-band\.is-band-two > \.mn-band-logistics > \.mn-transport \{\s*grid-column: 1 \/ -1;/
    );
    expect(css).toMatch(
      /\.mn-band\.is-band-one > :is\(\.mn-band-parties, \.mn-band-logistics\) \{\s*grid-template-columns: minmax\(0, 1fr\);/
    );
    expect(css).toMatch(
      /\.mn-band\.is-band-squeezed \.mn-party :is\(\.mn-field-value, \.mn-detail-value\) \{[^}]*overflow-wrap: anywhere;/
    );
  });
});

// Closing caps in print (user, 2026-12-29: "don't miss closing cap border from anywhere").
describe("Minimal Template — closing caps where the totals meet or open a page", () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
  const fs = require("fs") as typeof import("fs");
  const css = fs.readFileSync(
    `${__dirname}/../src/templates/minimal-template/styles.css`,
    "utf8"
  );

  it("draws the item totals' top rule on the items' closing rule (one line) and keeps them whole", () => {
    expect(css).toMatch(
      /\.mn-items\[data-mn-totals-split\] \{\s*margin-top: calc\(-1 \* \(var\(--mn-close-room, 2px\) \+ var\(--mn-close-rule, 1px\)\)\);\s*break-inside: avoid;\s*box-shadow: inset 0 var\(--mn-close-rule, 1px\) 0 var\(--mn-line\);/
    );
  });
});
