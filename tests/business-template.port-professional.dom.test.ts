/**
 * @jest-environment jsdom
 */
import {
  flowAtHeight,
  flowBreakFills,
  flowFiller,
  hairFits,
  keptLineAlone,
  placeStampRoom,
  setImageFrame,
  staticFonts,
  stretchPrintRules,
  type FlowUnit,
} from "../src/templates/business-template/helpers";

// Professional's 22 Dec print changes, ported to the template (user, 2026-12-22).
const LAYOUT = { head: 0, foot: 0, start: 0 };
const at = (length: { c: number; k: number } | undefined, page: number) =>
  length ? length.c + length.k * page : undefined;

describe("Business Template — stretch at every page foot (Professional's port)", () => {
  it("sends the totals on when they fit under the table by a hair, the table running down", () => {
    // The totals fit by 10 px: Chrome lays them out a few px off and moved them on, the table
    // ending half way down with nothing under it. Taken as moving on.
    expect(
      at(
        flowFiller(
          [
            { top: 0, bottom: 700 },
            { top: 700, bottom: 990 },
          ],
          0,
          { ...LAYOUT, page: 1000 }
        ),
        1000
      )
    ).toBe(276);
    // With room to spare they stay, and the space goes under them.
    expect(
      at(
        flowFiller(
          [
            { top: 0, bottom: 600 },
            { top: 600, bottom: 900 },
          ],
          0,
          { ...LAYOUT, page: 1000 }
        ),
        1000
      )
    ).toBe(100);
  });

  const rows = (count: number) => {
    const body = document.createElement("table").createTBody();
    return Array.from({ length: count }, () => body.insertRow());
  };

  it("fills the page above a tall original image that moves on alone", () => {
    const [a, b, c, image] = rows(4);
    // Three 300 px items, then an image row 980 px tall: it moves to page 2 and ends 20 px
    // short of its foot (too near to know where what follows prints), yet the break above it
    // is sure: the third item's page is filled (100 px).
    const units: FlowUnit[] = [
      { top: 0, bottom: 300, group: 0, row: a },
      { top: 300, bottom: 600, group: 0, row: b },
      { top: 600, bottom: 900, group: 0, row: c },
      { top: 900, bottom: 1880, group: 0, row: image },
    ];
    const fills = flowBreakFills(units, 3, { ...LAYOUT, page: 1000 });
    expect(fills.map((fill) => [fill.unit, at(fill.room, 1000)])).toEqual([
      [2, 100],
    ]);
  });

  it("fills the table's page breaks though the text after the table wraps differently when wider", () => {
    const [a, b, c, d] = rows(4);
    const table: FlowUnit[] = [
      { top: 0, bottom: 400, group: 0, row: a },
      { top: 400, bottom: 800, group: 0, row: b },
      { top: 800, bottom: 1200, group: 0, row: c },
      { top: 1200, bottom: 1300, group: 0, row: d },
    ];
    const lines = (count: number): FlowUnit[] =>
      Array.from({ length: count }, (_, n) => ({
        top: 1300 + n * 20,
        bottom: 1320 + n * 20,
        fluid: true,
        line: 20,
      }));
    // The narrow measure's terms run five lines, the wide one's four.
    const css = stretchPrintRules(
      [...table, ...lines(5)],
      3,
      LAYOUT,
      1,
      16,
      undefined,
      [...table, ...lines(4)]
    );
    expect(css).toMatch(/tr\[data-bz-break="1"\] > td::after/);
  });

  it("caps original images at 80 % of the page's height", () => {
    const [unit] = flowAtHeight(
      [
        {
          top: 0,
          bottom: 2000,
          images: [{ top: 0, measured: 2000, natural: 2000 }],
        },
      ],
      1000
    );
    expect(unit.bottom).toBe(800);
  });
});

describe("Business Template — stamped letterhead room (Professional's port)", () => {
  const mount = (paperWidth: number, side = 15) => {
    document.body.innerHTML = `<div class="bz-doc" data-bz-paper-width="${paperWidth}" data-bz-side-margin="${side}"><table class="bz-page-frame"><thead class="bz-page-frame-header"><tr><td><div class="bz-letterhead no-dibella"><img></div></td></tr></thead><tfoot class="bz-page-frame-footer"><tr><td><div class="bz-footer-spacer no-dibella"><img></div></td></tr></tfoot></table></div>`;
    document.querySelectorAll("img").forEach((img, n) => {
      Object.defineProperty(img, "complete", { value: true });
      Object.defineProperty(img, "naturalWidth", { value: 1000 });
      Object.defineProperty(img, "naturalHeight", { value: n ? 150 : 300 });
    });
    placeStampRoom();
    const doc = document.querySelector<HTMLElement>(".bz-doc") as HTMLElement;
    return [
      parseFloat(doc.style.getPropertyValue("--bz-stamp-top")),
      parseFloat(doc.style.getPropertyValue("--bz-stamp-bottom")),
    ];
  };

  it("keeps the stamp's overhang free on A4 portrait too: margin = image at A4 less both side margins", () => {
    // 794 px paper, 0.3 letterhead: stamp 238.2, margin 0.3 × (793.7 − 30) = 229.1; + 4 px.
    const [top, bottom] = mount(793.7);
    expect(top).toBeCloseTo(0.3 * 60 + 4, 1);
    expect(bottom).toBeCloseTo(0.15 * 60 + 4, 1);
  });

  it("keeps more on a wider page, and more with wider side margins", () => {
    const [wide] = mount(1122.5);
    expect(wide).toBeCloseTo(0.3 * (1122.5 - 793.7 + 60) + 4, 1);
    const [margins] = mount(793.7, 60);
    expect(margins).toBeCloseTo(0.3 * 120 + 4, 1);
  });
});

describe("Business Template — a business's chosen font as static faces", () => {
  // The renderer sets them on the page (html); jsdom does not inherit custom properties, so
  // the document's parent carries them here.
  const host = () => document.body.style;

  it("swaps a saved Open Sans or Inter for the template's static faces, leaves others", () => {
    document.body.innerHTML = '<div class="bz-doc"></div>';
    host().setProperty("--title-font", "'Inter'");
    host().setProperty("--subtitle-font", '"Open Sans", sans-serif');
    staticFonts();
    const doc = document.querySelector<HTMLElement>(".bz-doc") as HTMLElement;
    expect(doc.style.getPropertyValue("--title-font")).toBe(
      "'Ceres Inter', sans-serif"
    );
    expect(doc.style.getPropertyValue("--subtitle-font")).toBe(
      "'Ceres Open Sans', sans-serif"
    );
    host().setProperty("--title-font", "Lato");
    host().setProperty("--subtitle-font", "Lato");
    staticFonts();
    expect(doc.style.getPropertyValue("--title-font")).toBe("");
    expect(doc.style.getPropertyValue("--subtitle-font")).toBe("");
  });
});

describe("Business Template — the enquiry line and rows that fit by a hair (2026-12-26)", () => {
  const rows = (count: number) => {
    const body = document.createElement("table").createTBody();
    return Array.from({ length: count }, () => body.insertRow());
  };

  it("sends the bank and totals row over with the enquiry line when the line does not fit under it", () => {
    const [a, b] = rows(2);
    // Items to 500, the row 520–900, the enquiry line 910–960 on a 940 px page: Chrome finds no
    // break inside the row, so the whole row goes over with the line; the table runs down
    // page 1 (room under the last item less the 24 px kept back).
    const units: FlowUnit[] = [
      { top: 0, bottom: 300, group: 0, row: a },
      { top: 300, bottom: 500, group: 0, row: b },
      { top: 520, bottom: 900 },
      { top: 910, bottom: 960, keepRow: 2 },
    ];
    expect(at(flowFiller(units, 1, { ...LAYOUT, page: 940 }), 940)).toBe(416);
    // Where the line fits, the space goes under the line.
    expect(at(flowFiller(units, 1, { ...LAYOUT, page: 1000 }), 1000)).toBe(40);
  });

  it("moves the row's last box over where the line would print alone under a row that opens its page", () => {
    // The row opens page 2 (a tall image before it) and fills it: the line goes on alone; the
    // row's last box (top 1700) goes over with it where the two fit a page.
    const units: FlowUnit[] = [
      { top: 0, bottom: 1000 },
      { top: 1000, bottom: 1990 },
      { top: 2000, bottom: 2040, keepRow: 1, keepLast: 1700 },
    ];
    expect(keptLineAlone(units, { ...LAYOUT, page: 1000 })).toBe(true);
    expect(keptLineAlone(units, { ...LAYOUT, page: 1100 })).toBe(false);
    // No box to move (one box in the row): nothing to do.
    expect(
      keptLineAlone(
        [units[0], units[1], { top: 2000, bottom: 2040, keepRow: 1 }],
        { ...LAYOUT, page: 1000 }
      )
    ).toBe(false);
  });

  it("sends a line item that fits its page by a hair over, the row above it filling the break", () => {
    const [a, b, c] = rows(3);
    const units: FlowUnit[] = [
      { top: 0, bottom: 400, group: 0, row: a },
      { top: 400, bottom: 900, group: 0, row: b },
      { top: 900, bottom: 995, group: 0, row: c },
    ];
    const layout = { ...LAYOUT, page: 1000 };
    // 5 px left under the third item: whether it prints there is not known; sent over.
    const sent = hairFits(units, 2, layout, 40);
    expect([...sent]).toEqual([2]);
    expect(
      flowBreakFills(units, 2, layout, 40, () => true, sent).map((fill) => [
        fill.unit,
        at(fill.room, 1000),
      ])
    ).toEqual([[1, 100]]);
    // 20 px left: it stays (it printed there, 2026-12-26).
    expect([...hairFits(units, 2, { ...LAYOUT, page: 1015 }, 40)]).toEqual([]);
  });

  it("knows where the rows after a page-tall image print", () => {
    const [a, image, c, d] = rows(4);
    // The image opens page 2 and ends 10 px short of its foot: the 300 px row after it goes to
    // page 3 either way, so the break before the image and the one after it are both filled.
    const units: FlowUnit[] = [
      { top: 0, bottom: 600, group: 0, row: a },
      { top: 600, bottom: 1590, group: 0, row: image },
      { top: 1590, bottom: 1890, group: 0, row: c },
      { top: 1890, bottom: 2190, group: 0, row: d },
    ];
    expect(
      flowBreakFills(units, 3, { ...LAYOUT, page: 1000 }).map(
        (fill) => fill.unit
      )
    ).toEqual([0, 1]);
  });
});

/*
 * An original image never taller than what a page leaves it (2026-12-28, as Professional): under
 * an every-page letterhead, footer and the table's repeated heading an 80 % picture was cut by
 * the page break and left empty pieces of table; under the renderer's html zoom (Text Scale
 * 1.2) an 80vh picture printed taller than the page.
 */
describe("Business Template — original images within a page", () => {
  const imageHeight = (vh: number) => {
    const [unit] = flowAtHeight(
      [
        {
          top: 0,
          bottom: 100,
          images: [{ top: 0, measured: 100, natural: 5000 }],
        },
      ],
      vh
    );
    return unit.bottom - unit.top;
  };

  afterEach(() => setImageFrame(0, 1));

  it("caps a picture at 80 % of the page's vh, and at 1400 px", () => {
    setImageFrame(0, 1);
    expect(imageHeight(1000)).toBe(800);
    expect(imageHeight(1800)).toBe(1400);
  });

  it("caps it at the page less its letterhead, footer and the table's heading", () => {
    setImageFrame(300, 1);
    expect(imageHeight(1000)).toBe(700);
    setImageFrame(100, 1);
    expect(imageHeight(1000)).toBe(800);
  });

  it("takes the renderer's html zoom out of the page's vh (Text Scale 1.2)", () => {
    setImageFrame(0, 1.2);
    expect(imageHeight(1200)).toBe(800);
    setImageFrame(300, 1.2);
    expect(imageHeight(1200)).toBe(700);
  });
});
