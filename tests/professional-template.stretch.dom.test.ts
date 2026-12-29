/**
 * @jest-environment jsdom
 */
import {
  cutCards,
  fitItemsToScreen,
  flowAtHeight,
  flowFiller,
  setImageFrame,
  stretchItemTable,
  stretchPrintRules,
  type FlowUnit,
} from "../src/templates/professional-template/helpers";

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
  document.body.innerHTML = `<div class="pt-doc${classes}"><table class="pt-page-frame"><tbody><tr><td class="pt-page-frame-cell"><div class="pt-page-body"><div class="pt-items-scroll"><table class="pt-items"><tbody><tr class="pt-item-row"><td>1</td></tr><tr class="pt-filler"><td></td></tr></tbody></table></div><section class="pt-totals-row">Totals</section></div></td></tr></tbody></table></div>`;
  const doc = document.querySelector<HTMLElement>(".pt-doc") as HTMLElement;
  Object.defineProperty(doc, "offsetWidth", {
    configurable: true,
    value: 1000,
  });
  const set = (selector: string, box: DOMRect) => {
    const el = document.querySelector(selector) as HTMLElement;
    el.getBoundingClientRect = () => box;
  };
  set(".pt-doc", rect(0, end));
  set(".pt-page-body", rect(0, end));
  set(".pt-items-scroll", rect(0, itemEnd));
  set(".pt-items", rect(0, itemEnd));
  set(".pt-item-row", rect(0, itemEnd));
  set(".pt-totals-row", rect(itemEnd, end));
  const filler = doc.querySelector<HTMLElement>(".pt-filler") as HTMLElement;
  return { doc, filler };
};

const fillerHeight = (filler: HTMLElement) =>
  filler.style.getPropertyValue("--pt-filler-height");

const LAYOUT = { head: 0, foot: 0, start: 0 };
const room = (units: FlowUnit[], anchor: number, page: number) => {
  const length = flowFiller(units, anchor, { ...LAYOUT, page });
  return length ? length.c + length.k * page : undefined;
};

// The pages, simulated (user, 2026-11-01: the table runs to the foot of the page it ends on,
// one page or more).
describe("Professional Template — the stretch's pages", () => {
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

  it("sends the totals on when they fit under the table by a hair, the table running down", () => {
    // The totals fit by 10 px: Chrome lays them out a few px off and moved them on, the table
    // ending half way down with nothing under it (user, 2026-12-22). Taken as moving on.
    const units = [
      { top: 0, bottom: 700 },
      { top: 700, bottom: 990 },
    ];
    expect(room(units, 0, 1000)).toBe(276);
    // With room to spare they stay, and the space goes under them.
    expect(
      room(
        [
          { top: 0, bottom: 600 },
          { top: 600, bottom: 900 },
        ],
        0,
        1000
      )
    ).toBe(100);
  });

  it("fills the space under each page's last item row where the next item moves on whole", () => {
    const table = document.createElement("table");
    const body = table.createTBody();
    const rows = [0, 1, 2, 3].map(() => body.insertRow());
    // Four 300 px items: the fourth moves to page 2, leaving 100 px under the third.
    const units: FlowUnit[] = rows.map((row, i) => ({
      top: i * 300,
      bottom: (i + 1) * 300,
      last: row,
    }));
    const gaps: { unit: number; room: { c: number; k: number } }[] = [];
    flowFiller(units, 3, { ...LAYOUT, page: 1000 }, false, gaps);
    expect(
      gaps.map((gap) => [gap.unit, gap.room.c + gap.room.k * 1000])
    ).toEqual([[2, 100]]);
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

  // The transport card cut at page 1's foot, the item table's heading and first row joined
  // to it: the rows after it are planned from where that first row really ends on page 2.
  it("carries what joined a cut card's row below it onto the next page", () => {
    const table = document.createElement("table");
    const body = table.createTBody();
    const rows = [0, 1].map(() => body.insertRow());
    const units: FlowUnit[] = [
      {
        top: 600,
        bottom: 1250, // card 600–1050, table heading + first row 1050–1250
        last: rows[0],
        cards: [
          {
            top: 600,
            bottom: 1050,
            head: 10,
            close: 10,
            breaks: [
              { fit: 700, resume: 700 },
              { fit: 800, resume: 800 },
              { fit: 900, resume: 900 },
            ],
          },
        ],
      },
      { top: 1250, bottom: 1450, last: rows[1] },
    ];
    const gaps: { unit: number; room: { c: number; k: number } }[] = [];
    flowFiller(units, 1, { ...LAYOUT, page: 1000 }, false, gaps);
    expect(gaps).toEqual([]);
    // Page 2: the card's rest (10 + 1050 − 900) and the 200 px joined below it, then the second
    // 200 px row, leaving 1000 − 160 − 200 − 200 − foot under it.
    const pageTwo = flowFiller(units, 1, { ...LAYOUT, page: 1000 });
    expect(pageTwo && pageTwo.c + pageTwo.k * 1000).toBe(
      1000 - LAYOUT.head - 160 - 200 - 200 - LAYOUT.foot
    );
  });

  it("does not stretch where a page break cuts a row before the table ends", () => {
    const units: FlowUnit[] = [
      { top: 0, bottom: 1500, fluid: true, line: 20 },
      { top: 1500, bottom: 1600 },
    ];
    expect(flowFiller(units, 0, { ...LAYOUT, page: 1000 })).toBeUndefined();
  });

  // The space under a page's last item runs to the page's foot: there the wrapper's own closing
  // rule is hidden, and without a split totals row nothing else closed the table's last piece
  // (hidetotals, 2026-12-28: "don't miss closing cap border from anywhere").
  it("closes the table on the last item's own rule where a gap row fills the page", () => {
    const table = document.createElement("table");
    const body = table.createTBody();
    const rows = [0, 1, 2, 3].map(() => body.insertRow());
    const units: FlowUnit[] = rows.map((row, i) => ({
      top: i * 300,
      bottom: (i + 1) * 300,
      last: row,
    }));
    const css = stretchPrintRules(units, 3, LAYOUT, 1, 16);
    expect(css).toContain(
      ".pt-doc.is-stretch .pt-items-scroll:not(:has(> [data-pt-totals-split])) { border-bottom-width: 0; }"
    );
    expect(css).toContain(
      ".pt-doc.is-stretch .pt-items-scroll:not(:has(> [data-pt-totals-split])) > :last-child { margin-bottom: 0; }"
    );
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
      /@media print and \(min-height: \d+px\) and \(max-height: [\d.]+px\) \{ \.pt-doc\.is-stretch \.pt-items \.pt-filler \{ --pt-filler-height: max\(0px, calc\(1 \* 100vh \/ 1 - 616px\)\); \} \}/
    );
  });
});

// The preview always stretches, whatever the toggles (user, 2026-10-31; 2026-11-01: on the
// sheet the table ends on, one sheet or more).
describe("Professional Template — the preview's A4 sheet", () => {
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
    const filler = document.querySelector(".pt-filler") as HTMLElement;
    filler.insertAdjacentHTML(
      "beforebegin",
      '<tr class="pt-item-row pt-group-total-row"><td>Sub total</td></tr>'
    );
    stretchItemTable();
    const rows = Array.from(document.querySelectorAll(".pt-items tr"));
    expect(rows.map((row) => row.className)).toEqual([
      "pt-item-row",
      "pt-filler",
      "pt-item-row pt-group-total-row",
    ]);
  });

  it("leaves a Pageless document as it is", () => {
    media(false);
    const { doc, filler } = mount(" is-pageless");
    stretchItemTable();
    expect(fillerHeight(filler)).toBe("");
    expect(doc.classList.contains("is-filled")).toBe(false);
  });

  it("leaves the cards and grid layouts as they are", () => {
    media(false);
    Object.defineProperty(document.documentElement, "clientWidth", {
      configurable: true,
      value: 700,
    });
    const { doc, filler } = mount();
    fitItemsToScreen();
    expect(document.querySelector(".pt-items.is-grid")).not.toBeNull();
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
    expect(document.getElementById("pt-stretch-pages")?.textContent).toMatch(
      /--pt-filler-height: max\(0px, calc\(1 \* 100vh/
    );
  });
});

/*
 * An original image never taller than what a page leaves it (2026-12-26): in a browser's print
 * the every-page letterhead, footer and the table's repeated heading took more than the 20 %
 * an 80 % picture left, and Chrome cut it and left empty pieces of table; and under the
 * renderer's html zoom (Text Scale 1.2) an 80vh picture printed at 96 % of the page.
 */
describe("Professional Template — original images within a page", () => {
  const image = (natural: number) => ({
    top: 0,
    bottom: 100,
    images: [{ top: 0, measured: 100, natural }],
  });
  const imageHeight = (vh: number) => {
    const [unit] = flowAtHeight([image(5000)], vh);
    return unit.bottom - unit.top;
  };

  afterEach(() => setImageFrame(0, 1));

  it("caps a picture at 80 % of the page's vh, and at 1400 px", () => {
    setImageFrame(0, 1);
    expect(imageHeight(1000)).toBe(800);
    expect(imageHeight(1800)).toBe(1400);
  });

  it("caps it at the page less its letterhead, footer and the table's heading", () => {
    // 300 px of every-page letterhead, footer, heading and slack: 700 px left of 1000.
    setImageFrame(300, 1);
    expect(imageHeight(1000)).toBe(700);
    // Room enough: 80 % still.
    setImageFrame(100, 1);
    expect(imageHeight(1000)).toBe(800);
  });

  it("takes the renderer's html zoom out of the page's vh (Text Scale 1.2)", () => {
    // A 1200 px page at zoom 1.2 is 1000 layout px: the picture 800, not 960.
    setImageFrame(0, 1.2);
    expect(imageHeight(1200)).toBe(800);
    setImageFrame(300, 1.2);
    expect(imageHeight(1200)).toBe(700);
  });

  it("sets the page's room and the zoom on the document in print", () => {
    media(true);
    const { doc } = mount(" is-stretch");
    const zoom = document.createElement("style");
    zoom.id = "ceres-template-zoom";
    zoom.textContent = "@media print { html { zoom: 1.2 } }";
    document.head.appendChild(zoom);
    const table = doc.querySelector(".pt-items") as HTMLTableElement;
    const head = table.createTHead();
    head.innerHTML = "<tr><th>Item</th></tr>";
    head.getBoundingClientRect = () => rect(0, 60);
    const row = document.createElement("tr");
    row.className = "pt-image-row";
    row.innerHTML = '<td><img class="pt-large-image" src="big.png"></td>';
    table.tBodies[0].insertBefore(row, table.querySelector(".pt-filler"));
    stretchItemTable();
    expect(doc.style.getPropertyValue("--pt-vh-scale")).toBe("1.2");
    // 60 px heading + 40 px slack, nothing repeated in the page frame here.
    expect(doc.style.getPropertyValue("--pt-image-max")).toBe(
      "max(0px, calc(100 * var(--pt-vh, 1vh) / var(--pt-vh-scale, 1) - 100px))"
    );
    // No original image: no room set.
    row.remove();
    stretchItemTable();
    expect(doc.style.getPropertyValue("--pt-image-max")).toBe("");
    zoom.remove();
  });
});
