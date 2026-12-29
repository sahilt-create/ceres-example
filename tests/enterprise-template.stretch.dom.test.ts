/**
 * @jest-environment jsdom
 */
import {
  cutCards,
  fitItemsToScreen,
  flowAtHeight,
  flowBreakFills,
  flowFiller,
  placeStampRoom,
  staticInter,
  stretchItemTable,
  stretchPrintRules,
  type FlowUnit,
} from "../src/templates/enterprise-template/helpers";

const media = (print: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: print && query === "print",
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
};

const rect = (top: number, bottom: number, width = 1000) =>
  ({
    top,
    bottom,
    left: 0,
    right: width,
    width,
    height: bottom - top,
    x: 0,
    y: top,
  } as DOMRect);

/*
 * jsdom lays nothing out: the document's boxes are given here. One item row ending at
 * `itemEnd`, the totals after it ending at `end` (the body's foot), 1000 px wide.
 */
const mount = (classes = "", itemEnd = 500, end = 600) => {
  document.body.innerHTML = `<div class="en-doc${classes}"><table class="en-page-frame"><tbody><tr><td class="en-page-frame-cell"><div class="en-page-body"><div class="en-items-scroll"><table class="en-items"><tbody><tr class="en-item-row"><td>1</td></tr><tr class="en-filler"><td></td></tr></tbody></table></div><section class="en-totals-row">Totals</section></div></td></tr></tbody></table></div>`;
  const doc = document.querySelector<HTMLElement>(".en-doc") as HTMLElement;
  Object.defineProperty(doc, "offsetWidth", {
    configurable: true,
    value: 1000,
  });
  const set = (selector: string, box: DOMRect) => {
    const el = document.querySelector(selector) as HTMLElement;
    el.getBoundingClientRect = () => box;
  };
  set(".en-doc", rect(0, end));
  set(".en-page-body", rect(0, end));
  set(".en-items-scroll", rect(0, itemEnd));
  set(".en-items", rect(0, itemEnd));
  set(".en-item-row", rect(0, itemEnd));
  set(".en-totals-row", rect(itemEnd, end));
  const filler = doc.querySelector<HTMLElement>(".en-filler") as HTMLElement;
  return { doc, filler };
};

const fillerHeight = (filler: HTMLElement) =>
  filler.style.getPropertyValue("--en-filler-height");

const LAYOUT = { head: 0, foot: 0, start: 0 };
const room = (units: FlowUnit[], anchor: number, page: number) => {
  const length = flowFiller(units, anchor, { ...LAYOUT, page });
  return length ? length.c + length.k * page : undefined;
};

// The pages, simulated (user, 2026-11-01: the table runs to the foot of the page it ends on,
// one page or more).
describe("Enterprise Template — the stretch's pages", () => {
  it("fills what the table and the totals after it leave of a one-page document", () => {
    const units = [
      { top: 0, bottom: 400 },
      { top: 400, bottom: 600 },
    ];
    expect(room(units, 0, 1000)).toBe(400);
  });

  it("fills the page the table ends on when the document runs longer", () => {
    // Twelve 100 px items: the eleventh moves to page 2; the totals follow on page 2.
    const items = Array.from({ length: 12 }, (_, i) => ({
      top: i * 100,
      bottom: (i + 1) * 100,
    }));
    const units = [...items, { top: 1200, bottom: 1300 }];
    // Page 2 holds items 11 and 12 (200 px) and the totals (100 px): 700 px left.
    expect(room(units, 11, 1000)).toBe(700);
  });

  it("runs the table down its page, short of the foot, when the totals move to the next page", () => {
    const units = [
      { top: 0, bottom: 900 },
      { top: 900, bottom: 1150 },
    ];
    // The totals go to page 2: 100 px left under the table, 24 kept back from the page's
    // foot (an empty table never moves to a page of its own).
    expect(room(units, 0, 1000)).toBe(76);
  });

  // The party, shipping and transport cards break between their lines in print.
  it("places a row of cards cut between its lines", () => {
    const card = (bottom: number) => ({
      top: 0,
      bottom,
      head: 50,
      close: 17,
      breaks: [
        { fit: 200, resume: 204 },
        { fit: 400, resume: 404 },
        { fit: 600, resume: 604 },
      ],
    });
    // Page end 500: each card breaks after its line ending at 400; the taller card's rest
    // (from 604 to 820, its title and top edge again) sets the row's height on page 2.
    expect(cutCards([card(700), card(820)], 500)).toEqual({
      rest: 50 + 820 - 404,
    });
    // No line fits above the bottom edge: the row moves on whole.
    expect(cutCards([card(700)], 150)).toBeUndefined();
  });

  it("does not stretch where a page break cuts a row before the table ends", () => {
    const units: FlowUnit[] = [
      { top: 0, bottom: 1500, fluid: true, line: 20 },
      { top: 1500, bottom: 1600 },
    ];
    expect(flowFiller(units, 0, { ...LAYOUT, page: 1000 })).toBeUndefined();
  });

  it("writes one print rule per range of page heights, in 100vh", () => {
    const css = stretchPrintRules(
      [
        { top: 0, bottom: 400 },
        { top: 400, bottom: 600 },
      ],
      0,
      LAYOUT,
      1,
      16
    );
    expect(css).toMatch(
      /@media print and \(min-height: \d+px\) and \(max-height: [\d.]+px\) \{ \.en-doc\.is-stretch \.en-items \.en-filler \{ --en-filler-height: max\(0px, calc\(1 \* 100vh \/ 1 - 616px\)\); \} \}/
    );
  });
});

// The preview always stretches, whatever the toggles (user, 2026-10-31; 2026-11-01: on the
// sheet the table ends on, one sheet or more).
describe("Enterprise Template — the preview's A4 sheet", () => {
  afterEach(() => {
    Object.defineProperty(document.documentElement, "clientWidth", {
      configurable: true,
      value: 0,
    });
  });

  it("gives a short document's spare height to the filler, toggles off", () => {
    media(false);
    const { doc, filler } = mount();
    stretchItemTable();
    // 1000 px wide: an A4 sheet is 1414 px tall; the document is 600.
    expect(fillerHeight(filler)).toBe("814px");
    expect(doc.classList.contains("is-filled")).toBe(true);
  });

  it("measures the same again with the filler in place (no loop)", () => {
    media(false);
    const { filler } = mount(" is-stretch");
    stretchItemTable();
    stretchItemTable();
    expect(fillerHeight(filler)).toBe("814px");
  });

  it("adds no space when the totals move to the next sheet, as in print", () => {
    media(false);
    // The item ends at 1300 px on sheet 1 (1414 px tall); the totals (400 px) move to sheet 2.
    const { doc, filler } = mount("", 1300, 1700);
    stretchItemTable();
    expect(fillerHeight(filler)).toBe("0px");
    expect(doc.classList.contains("is-filled")).toBe(false);
  });

  // User (2026-11-02): the summary rows never stretch; the space goes under the last item.
  it("puts the space above a closing Sub total row", () => {
    media(false);
    mount();
    const filler = document.querySelector(".en-filler") as HTMLElement;
    filler.insertAdjacentHTML(
      "beforebegin",
      '<tr class="en-item-row en-group-total-row"><td>Sub total</td></tr>'
    );
    stretchItemTable();
    const rows = Array.from(document.querySelectorAll(".en-items tr"));
    expect(rows.map((row) => row.className)).toEqual([
      "en-item-row",
      "en-filler",
      "en-item-row en-group-total-row",
    ]);
  });

  // Long PDF is a PDF setting: the preview stretches as for any document (user, 2026-11-18).
  it("stretches a Long PDF document's preview as any other", () => {
    media(false);
    const { doc, filler } = mount(" is-pageless");
    stretchItemTable();
    expect(fillerHeight(filler)).toBe("814px");
    expect(doc.classList.contains("is-filled")).toBe(true);
  });

  it("leaves the cards and grid layouts as they are", () => {
    media(false);
    Object.defineProperty(document.documentElement, "clientWidth", {
      configurable: true,
      value: 700,
    });
    const { doc, filler } = mount();
    fitItemsToScreen();
    expect(document.querySelector(".en-items.is-grid")).not.toBeNull();
    expect(fillerHeight(filler)).toBe("");
    expect(doc.classList.contains("is-filled")).toBe(false);
  });

  // In print the business's toggle decides; the preview's filler goes.
  it("drops the preview's filler in print without the business toggle", () => {
    media(false);
    const { doc, filler } = mount();
    stretchItemTable();
    media(true);
    stretchItemTable();
    expect(fillerHeight(filler)).toBe("");
    expect(doc.classList.contains("is-filled")).toBe(false);
    // Print ends: the preview fills its sheet again.
    media(false);
    stretchItemTable();
    expect(fillerHeight(filler)).toBe("814px");
  });

  it("stretches in print with the business toggle, by page-height rules", () => {
    media(true);
    const { doc, filler } = mount(" is-stretch");
    stretchItemTable();
    expect(doc.classList.contains("is-filled")).toBe(true);
    expect(fillerHeight(filler)).toBe("");
    expect(document.getElementById("en-stretch-pages")?.textContent).toMatch(
      /--en-filler-height: max\(0px, calc\(1 \* 100vh/
    );
  });
});

// Ported from Professional (2026-12-22).
describe("Enterprise Template — Professional's 22 Dec print fixes", () => {
  it("runs the table down its page when the block under it fits only by a hair (NEAR_FIT)", () => {
    // The totals end 10 px short of the page's foot: Chrome may move them on all the same, so
    // they are taken to move, the table running down this page short of NEXT_PAGE_KEEP.
    const units = [
      { top: 0, bottom: 900 },
      { top: 900, bottom: 990 },
    ];
    expect(room(units, 0, 1000)).toBe(76);
    // With room to spare under them the totals stay, and that room is filled.
    expect(
      room(
        [
          { top: 0, bottom: 800 },
          { top: 800, bottom: 900 },
        ],
        0,
        1000
      )
    ).toBe(100);
  });

  it("never sends the item table's own Total row on alone (NEAR_FIT)", () => {
    const units: FlowUnit[] = [
      { top: 0, bottom: 900, group: 0 },
      { top: 900, bottom: 990, group: 0 },
    ];
    expect(room(units, 0, 1000)).toBe(10);
  });

  it("caps an original image at 80 % of a page, and at the page less its repeated parts", () => {
    const units: FlowUnit[] = [
      {
        top: 0,
        bottom: 300,
        images: [{ top: 0, measured: 200, natural: 2000 }],
      },
      { top: 300, bottom: 400 },
    ];
    // 80 % of a 1000 px page: 800 px.
    expect(flowAtHeight(units, 1000)[0].bottom).toBe(900);
    // A 300 px letterhead, footer and heading on every page: 700 px left for it.
    const [image, next] = flowAtHeight(units, 1000, 300);
    expect(image.bottom).toBe(800);
    expect(next.top).toBe(800);
  });

  it("keeps a stamped letterhead off the content on A4 portrait too", () => {
    document.body.innerHTML = `<div class="en-doc" data-en-paper-width="794" data-en-side-margin="15"><table class="en-page-frame"><thead class="en-page-frame-header"><tr><td><div class="en-letterhead no-dibella"><img alt="" /></div></td></tr></thead><tfoot class="en-page-frame-footer"><tr><td><div class="en-footer-spacer no-dibella"><img alt="" /></div></td></tr></tfoot></table></div>`;
    const [lh, ft] = Array.from(document.querySelectorAll("img"));
    const size = (img: HTMLImageElement, w: number, h: number) => {
      Object.defineProperty(img, "complete", { value: true });
      Object.defineProperty(img, "naturalWidth", { value: w });
      Object.defineProperty(img, "naturalHeight", { value: h });
    };
    size(lh, 1000, 300);
    size(ft, 1000, 150);
    placeStampRoom();
    const doc = document.querySelector<HTMLElement>(".en-doc") as HTMLElement;
    // Stamped 794 × 0.3 = 238.2 px in a margin of (793.7 − 2 × 15) × 0.3 = 229.1 px: the
    // difference (no gap since 2026-12-29; the 24 px of 2026-12-28 undone) (it was 0.09 px, only paper wider than A4 counted).
    const top = parseFloat(doc.style.getPropertyValue("--en-stamp-top"));
    const bottom = parseFloat(doc.style.getPropertyValue("--en-stamp-bottom"));
    expect(top).toBeCloseTo(238.2 - 763.7 * 0.3 + 3, 0);
    expect(bottom).toBeCloseTo(119.1 - 763.7 * 0.15 + 3, 0);
  });

  it("prints a business's chosen Inter with the template's static faces", () => {
    document.body.innerHTML = `<div id="host"><div class="en-doc"></div></div>`;
    const host = document.getElementById("host") as HTMLElement;
    host.style.setProperty("--subtitle-font", "Inter, sans-serif");
    host.style.setProperty("--title-font", "'Roboto Slab'");
    staticInter();
    const doc = document.querySelector<HTMLElement>(".en-doc") as HTMLElement;
    expect(doc.style.getPropertyValue("--subtitle-font")).toBe(
      "'Ceres Inter', sans-serif"
    );
    expect(doc.style.getPropertyValue("--title-font")).toBe("");
    host.style.setProperty("--subtitle-font", "Lato");
    staticInter();
    expect(doc.style.getPropertyValue("--subtitle-font")).toBe("");
  });
});

describe("Enterprise Template — every page of the item table filled (26 Dec)", () => {
  const layout = { page: 1000, head: 0, foot: 0, start: 0 };
  const rows = (count: number, height: number, from = 0): FlowUnit[] =>
    Array.from({ length: count }, (_, n) => ({
      top: from + n * height,
      bottom: from + (n + 1) * height,
      group: 0,
      row: document.createElement("tr"),
    }));

  it("fills a break between two item rows though the row above fits by a hair", () => {
    // Four 245 px rows a page, 20 px to spare (under FLOW_DOUBT): only the first page was
    // filled before (Enterprise qq p7, Crisp every page). Both measures agree: each is filled.
    const units = rows(12, 245);
    const fills = flowBreakFills(units, 11, layout, 4);
    expect(fills.map((fill) => fill.unit)).toEqual([3, 7]);
  });

  it("keeps the doubt where the two measures part on an item row", () => {
    const units = rows(12, 245);
    const fills = flowBreakFills(units, 11, layout, 4, (upTo) => upTo < 3);
    expect(fills.map((fill) => fill.unit)).toEqual([]);
  });

  it("keeps the doubt for a block that is not a row of the table", () => {
    // The details above the table end 10 px short of the page's foot: where the rows after
    // them fall is not known, so no break after them is filled.
    const units: FlowUnit[] = [{ top: 0, bottom: 990 }, ...rows(8, 245, 990)];
    expect(flowBreakFills(units, 8, layout, 4)).toEqual([]);
  });

  it("fills the table's pages after a block known to move to the next page (28 Dec)", () => {
    // The details miss page 1 by 9 px: by the narrower measure too, so they move whatever
    // the print (moveSure), and the pages of the table after them are filled.
    const units: FlowUnit[] = [
      { top: 0, bottom: 500 },
      { top: 500, bottom: 1009 },
      ...rows(8, 160, 1009),
    ];
    expect(flowBreakFills(units, 9, layout, 4)).toEqual([]);
    const fills = flowBreakFills(
      units,
      9,
      layout,
      4,
      () => true,
      (at) => at === 1
    );
    expect(fills.map((fill) => fill.unit)).toEqual([4]);
  });
});
