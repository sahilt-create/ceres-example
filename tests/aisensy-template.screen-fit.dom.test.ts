/**
 * @jest-environment jsdom
 */
import {
  fitDetails,
  fitItemsToScreen,
} from "../src/templates/aisensy-template/helpers";

const media = (print: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: print && query === "print",
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
};

const mount = (extra = "") => {
  document.body.innerHTML = `<div class="as-doc"><div class="as-items-scroll"><table class="as-items${extra}"><tbody><tr><td>1</td></tr></tbody></table></div></div>`;
  return document.querySelector<HTMLElement>(".as-items") as HTMLElement;
};

// jsdom lays nothing out: the screen reads 0 px wide, a phone.
describe("AiSensy Template — item table on a phone or tablet screen", () => {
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
describe("AiSensy Template — summary tables on a phone screen", () => {
  const mountSummary = () => {
    document.body.innerHTML = `<div class="as-doc"><section class="as-card as-widget-table" data-section="hsn"><div class="ceres-table-section"><table class="ceres-table">
      <thead><tr><th>HSN</th><th>Taxable Value</th><th colspan="2">IGST</th><th>Total</th></tr><tr><th></th><th></th><th>Rate</th><th>Amount</th><th></th></tr></thead>
      <tbody><tr><td>9018</td><td>175000</td><td>5%</td><td>8750</td><td>8750</td></tr></tbody>
      <tfoot><tr><td><strong>Total</strong></td><td>175000</td><td></td><td>8750</td><td>8750</td></tr><tr><td colspan="99" class="ceres-table-words">Words</td></tr></tfoot>
    </table></div></section></div>`;
    return document.querySelector<HTMLElement>(
      ".as-widget-table"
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

describe("AiSensy Template — details strip rows", () => {
  it("closes the details strip's rows with empty ruled cells (user, 8 Dec: lines incomplete)", () => {
    const grid = document.createElement("div");
    grid.className = "as-details";
    const cell = (label: string, style = "") =>
      `<div class="as-detail"${
        style ? ` style="${style}"` : ""
      }><span class="as-detail-label">${label}</span><span class="as-detail-value">x</span></div>`;
    grid.innerHTML = [
      cell("Invoice No"),
      cell("Date"),
      cell("IRN", "display:none"),
      cell("PO No."),
      cell("Notes", "grid-column: 1 / -1"),
      cell("Place of Supply"),
    ].join("");
    document.body.appendChild(grid);
    const real = window.getComputedStyle;
    const spy = jest
      .spyOn(window, "getComputedStyle")
      .mockImplementation((element: Element) => {
        const style = real(element);
        if (element === grid) {
          return {
            ...style,
            gridTemplateColumns: "100px 100px 100px 100px 100px",
            columnGap: "0px",
          } as CSSStyleDeclaration;
        }
        return style;
      });
    // Notes is too long for one column: the measure gives it the whole row.
    const notes = grid.children[4] as HTMLElement;
    const value = notes.querySelector(".as-detail-value") as HTMLElement;
    Object.defineProperty(notes, "offsetParent", { get: () => grid });
    Object.defineProperty(value, "clientWidth", { get: () => 100 });
    Object.defineProperty(value, "scrollWidth", { get: () => 450 });
    try {
      fitDetails(document);
      fitDetails(document);
    } finally {
      spy.mockRestore();
    }
    expect(notes.style.getPropertyValue("grid-column")).toBe("1 / -1");
    const order = Array.from(grid.children).map((child) =>
      child.classList.contains("is-filler")
        ? "_"
        : child.querySelector(".as-detail-label")?.textContent
    );
    // Row 1: 3 details + 2 fillers; row 2: Notes (whole row); row 3: Place of Supply + 4 fillers.
    expect(order).toEqual([
      "Invoice No",
      "Date",
      "IRN",
      "PO No.",
      "_",
      "_",
      "Notes",
      "Place of Supply",
      "_",
      "_",
      "_",
      "_",
    ]);
    // Re-measuring never stacks fillers.
    expect(
      grid.querySelectorAll(".is-filler")[0].getAttribute("aria-hidden")
    ).toBe("true");
    grid.remove();
  });
});
