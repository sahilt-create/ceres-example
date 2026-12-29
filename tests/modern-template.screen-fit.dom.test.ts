/**
 * @jest-environment jsdom
 */
import {
  fitBoxesToScreen,
  fitDetails,
  fitItemsToScreen,
} from "../src/templates/modern-template/helpers";

const media = (print: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: print && query === "print",
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
};

const mount = (extra = "") => {
  document.body.innerHTML = `<div class="mo-doc"><div class="mo-items-scroll"><table class="mo-items${extra}"><tbody><tr><td>1</td></tr></tbody></table></div></div>`;
  return document.querySelector<HTMLElement>(".mo-items") as HTMLElement;
};

// jsdom lays nothing out: the screen reads 0 px wide, a phone.
describe("Modern Template — item table on a phone or tablet screen", () => {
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
describe("Modern Template — summary tables on a phone screen", () => {
  const mountSummary = () => {
    document.body.innerHTML = `<div class="mo-doc"><section class="mo-card mo-widget-table" data-section="hsn"><div class="ceres-table-section"><table class="ceres-table">
      <thead><tr><th>HSN</th><th>Taxable Value</th><th colspan="2">IGST</th><th>Total</th></tr><tr><th></th><th></th><th>Rate</th><th>Amount</th><th></th></tr></thead>
      <tbody><tr><td>9018</td><td>175000</td><td>5%</td><td>8750</td><td>8750</td></tr></tbody>
      <tfoot><tr><td><strong>Total</strong></td><td>175000</td><td></td><td>8750</td><td>8750</td></tr><tr><td colspan="99" class="ceres-table-words">Words</td></tr></tfoot>
    </table></div></section></div>`;
    return document.querySelector<HTMLElement>(
      ".mo-widget-table"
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

/*
 * Nothing runs off a screen (user, 2026-12-28: "nothing should overlap ... make the templates
 * responsive for all devices"). jsdom lays nothing out, so each box is given the sizes Chrome
 * measured at 320-375 px: a 47-character document number, a 37-character challan number and an
 * IBAN ran past the page, and the bank rows took the terms and notes under them along.
 */
const box = (
  el: Element | null,
  size: { left?: number; width?: number; scroll?: number } = {}
) => {
  const { left = 0, width = 300 } = size;
  const scroll = size.scroll ?? width;
  const target = el as HTMLElement;
  Object.defineProperty(target, "offsetParent", {
    configurable: true,
    get: () => document.body,
  });
  Object.defineProperty(target, "clientWidth", {
    configurable: true,
    value: width,
  });
  Object.defineProperty(target, "scrollWidth", {
    configurable: true,
    value: scroll,
  });
  target.getBoundingClientRect = () =>
    ({
      left,
      right: left + width,
      top: 0,
      bottom: 10,
      width,
      height: 10,
      x: left,
      y: 0,
    } as DOMRect);
};

describe("Modern Template — boxes fit the screen", () => {
  const mountBoxes = () => {
    document.body.innerHTML = `<div class="mo-doc">
      <div class="mo-party mo-transport"><div class="mo-fields"><p class="mo-field"><span class="mo-field-value mo-num">DLCH-788429424247884294242478842942424</span></p></div></div>
      <div class="mo-bottom-main"><section class="mo-card mo-bank"></section><section class="mo-card mo-terms"></section></div>
    </div>`;
    box(document.querySelector(".mo-doc"), { width: 320 });
    box(document.querySelector(".mo-transport"), { width: 288 });
    box(document.querySelector(".mo-bottom-main"), { width: 288 });
    box(document.querySelector(".mo-bank"), { width: 288 });
    box(document.querySelector(".mo-terms"), { width: 288 });
  };

  it("lets the figures break only in a box wider than the page", () => {
    mountBoxes();
    box(document.querySelector(".mo-transport"), { width: 402 });
    box(document.querySelector(".mo-bank"), { width: 288, scroll: 354 });
    fitBoxesToScreen(document, false);
    expect(
      document
        .querySelector(".mo-transport")
        ?.classList.contains("is-fit-squeezed")
    ).toBe(true);
    expect(
      document.querySelector(".mo-bank")?.classList.contains("is-fit-squeezed")
    ).toBe(true);
    expect(
      document.querySelector(".mo-terms")?.classList.contains("is-fit-squeezed")
    ).toBe(false);
  });

  it("leaves boxes that fit, and print, as designed", () => {
    mountBoxes();
    fitBoxesToScreen(document, false);
    expect(document.querySelectorAll(".is-fit-squeezed")).toHaveLength(0);
    box(document.querySelector(".mo-transport"), { width: 402 });
    fitBoxesToScreen(document, false);
    expect(document.querySelectorAll(".is-fit-squeezed")).toHaveLength(1);
    fitBoxesToScreen(document, true);
    expect(document.querySelectorAll(".is-fit-squeezed")).toHaveLength(0);
  });
});

describe("Modern Template — a document number wider than the details strip", () => {
  const mountDetails = (columns: string, longCell: boolean) => {
    document.body.innerHTML = `<div class="mo-details" style="grid-template-columns: ${columns}; column-gap: 16px"><div class="mo-detail${
      longCell ? " is-long" : ""
    }"><span class="mo-detail-label">Invoice No</span><span class="mo-detail-value mo-num">MMS/INV/2026-27/EXPORT/DENTAL/000083/REVISED-02</span></div></div>`;
    const grid = document.querySelector(".mo-details");
    const cell = document.querySelector<HTMLElement>(
      ".mo-detail"
    ) as HTMLElement;
    return { grid, cell, value: cell.querySelector(".mo-detail-value") };
  };

  it("breaks it when it already spans the strip (is-long) and still does not fit", () => {
    const { grid, cell, value } = mountDetails("136px 136px", true);
    box(grid, { width: 288 });
    box(cell, { width: 288 });
    box(value, { width: 288, scroll: 371 });
    fitDetails(document);
    expect(cell.classList.contains("is-squeezed")).toBe(true);
  });

  it("breaks it on a one-column strip", () => {
    const { grid, cell, value } = mountDetails("288px", false);
    box(grid, { width: 288 });
    box(cell, { width: 288 });
    box(value, { width: 288, scroll: 371 });
    fitDetails(document);
    expect(cell.classList.contains("is-squeezed")).toBe(true);
  });

  it("only widens a one-column cell that fits two columns", () => {
    const { grid, cell, value } = mountDetails("136px 136px", false);
    box(grid, { width: 288 });
    box(cell, { width: 136 });
    box(value, { width: 136, scroll: 200 });
    fitDetails(document);
    expect(cell.style.gridColumn).toBe("1 / -1");
    expect(cell.classList.contains("is-squeezed")).toBe(false);
  });
});
