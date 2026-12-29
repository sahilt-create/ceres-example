/**
 * @jest-environment jsdom
 */
import {
  fitBoxesToScreen,
  fitItemsToScreen,
} from "../src/templates/professional-template/helpers";

const media = (print: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: print && query === "print",
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
};

const mount = (extra = "") => {
  document.body.innerHTML = `<div class="pt-doc"><div class="pt-items-scroll"><table class="pt-items${extra}"><tbody><tr><td>1</td></tr></tbody></table></div></div>`;
  return document.querySelector<HTMLElement>(".pt-items") as HTMLElement;
};

// jsdom lays nothing out: the screen reads 0 px wide, a phone.
describe("Professional Template — item table on a phone or tablet screen", () => {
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
describe("Professional Template — summary tables on a phone screen", () => {
  const mountSummary = () => {
    document.body.innerHTML = `<div class="pt-doc"><section class="pt-card pt-widget-table" data-section="hsn"><div class="ceres-table-section"><table class="ceres-table">
      <thead><tr><th>HSN</th><th>Taxable Value</th><th colspan="2">IGST</th><th>Total</th></tr><tr><th></th><th></th><th>Rate</th><th>Amount</th><th></th></tr></thead>
      <tbody><tr><td>9018</td><td>175000</td><td>5%</td><td>8750</td><td>8750</td></tr></tbody>
      <tfoot><tr><td><strong>Total</strong></td><td>175000</td><td></td><td>8750</td><td>8750</td></tr><tr><td colspan="99" class="ceres-table-words">Words</td></tr></tfoot>
    </table></div></section></div>`;
    return document.querySelector<HTMLElement>(
      ".pt-widget-table"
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
 * Nothing overlaps or runs off a screen (user, 2026-12-28: "nothing should overlap ... make the
 * templates responsive for all devices"). jsdom lays nothing out, so each box is given the
 * sizes Chrome measured: a 37-character challan number made the Transport card 430 px wide in a
 * 360 px column (it ran under the E-Invoice card at 700-794 px), an IBAN made the bank rows
 * wider than a 320 px phone.
 */
describe("Professional Template — boxes fit the screen", () => {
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
  const mountCards = () => {
    document.body.innerHTML = `<div class="pt-doc">
      <header class="pt-header"></header>
      <div class="pt-card-flow" style="grid-template-columns: 360px 360px">
        <section class="pt-cards pt-logistics">
          <div class="pt-card pt-transport pt-col-1"><div class="pt-kv"><span class="pt-kv-value pt-num">DLCH-788429424247884294242478842942424</span></div></div>
          <div class="pt-card pt-compliance pt-col-2"></div>
        </section>
      </div>
      <div class="pt-bottom-main"><section class="pt-card pt-bank"></section></div>
    </div>`;
    const doc = document.querySelector(".pt-doc");
    box(doc, { width: 730 });
    box(document.querySelector(".pt-header"), { width: 730 });
    box(document.querySelector(".pt-bottom-main"), { width: 460 });
    box(document.querySelector(".pt-bank"), { width: 460 });
    box(document.querySelector(".pt-compliance"), { left: 370, width: 360 });
    return document.querySelector<HTMLElement>(".pt-transport") as HTMLElement;
  };

  it("gives a card too narrow for its figures the whole row", () => {
    const transport = mountCards();
    box(transport, { width: 360, scroll: 430 });
    fitBoxesToScreen(document, false);
    expect(transport.classList.contains("is-wide")).toBe(true);
    expect(
      document.querySelector(".pt-compliance")?.classList.contains("is-wide")
    ).toBe(false);
  });

  it("lets the figures break only in a box wider than the page", () => {
    const transport = mountCards();
    box(transport, { width: 360, scroll: 430 });
    box(document.querySelector(".pt-bank"), { width: 400 });
    box(document.querySelector(".pt-doc"), { width: 320 });
    box(document.querySelector(".pt-header"), { width: 320 });
    box(document.querySelector(".pt-compliance"), { width: 320 });
    fitBoxesToScreen(document, false);
    expect(
      document.querySelector(".pt-bank")?.classList.contains("is-squeezed")
    ).toBe(true);
    expect(
      document
        .querySelector(".pt-compliance")
        ?.classList.contains("is-squeezed")
    ).toBe(false);
  });

  it("leaves boxes that fit, and print, as designed", () => {
    const transport = mountCards();
    box(transport, { width: 360 });
    fitBoxesToScreen(document, false);
    expect(document.querySelectorAll(".is-wide, .is-squeezed")).toHaveLength(0);
    box(transport, { width: 360, scroll: 430 });
    fitBoxesToScreen(document, false);
    expect(transport.classList.contains("is-wide")).toBe(true);
    fitBoxesToScreen(document, true);
    expect(document.querySelectorAll(".is-wide, .is-squeezed")).toHaveLength(0);
  });
});
