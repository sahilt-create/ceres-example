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
} from "../src/templates/letterhead-template/helpers";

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
  document.body.innerHTML = `<div class="lh-doc${classes}"><table class="lh-page-frame"><tbody><tr><td class="lh-page-frame-cell"><div class="lh-page-body"><div class="lh-items-scroll"><table class="lh-items"><tbody><tr class="lh-item-row"><td>1</td></tr><tr class="lh-filler"><td></td></tr></tbody></table></div><section class="lh-totals-row">Totals</section></div></td></tr></tbody></table></div>`;
  const doc = document.querySelector<HTMLElement>(".lh-doc") as HTMLElement;
  Object.defineProperty(doc, "offsetWidth", {
    configurable: true,
    value: 1000,
  });
  const set = (selector: string, box: DOMRect) => {
    const el = document.querySelector(selector) as HTMLElement;
    el.getBoundingClientRect = () => box;
  };
  set(".lh-doc", rect(0, end));
  set(".lh-page-body", rect(0, end));
  set(".lh-items-scroll", rect(0, itemEnd));
  set(".lh-items", rect(0, itemEnd));
  set(".lh-item-row", rect(0, itemEnd));
  set(".lh-totals-row", rect(itemEnd, end));
  const filler = doc.querySelector<HTMLElement>(".lh-filler") as HTMLElement;
  return { doc, filler };
};

const fillerHeight = (filler: HTMLElement) =>
  filler.style.getPropertyValue("--lh-filler-height");

const LAYOUT = { head: 0, foot: 0, start: 0 };
const room = (units: FlowUnit[], anchor: number, page: number) => {
  const length = flowFiller(units, anchor, { ...LAYOUT, page });
  return length ? length.c + length.k * page : undefined;
};

// The pages, simulated (user, 2026-11-01: the table runs to the foot of the page it ends on,
// one page or more).
describe("Letterhead Template — the stretch's pages", () => {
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

  // Professional 42b20b6 (2026-12-22): totals that fit under the table only by a hair are
  // taken to move on, the table running down its page.
  it("runs the table down its page when the totals fit under it only by a hair", () => {
    // 10 px left under the totals (< 24): the table takes the page less 24 kept back.
    expect(
      room(
        [
          { top: 0, bottom: 800 },
          { top: 800, bottom: 990 },
        ],
        0,
        1000
      )
    ).toBe(176);
    // 30 px left: the totals stay, the table fills only that.
    expect(
      room(
        [
          { top: 0, bottom: 800 },
          { top: 800, bottom: 970 },
        ],
        0,
        1000
      )
    ).toBe(30);
    // Text after the table (it breaks line by line) never counts as moving on.
    expect(
      room(
        [
          { top: 0, bottom: 800 },
          { top: 800, bottom: 990, fluid: true, line: 20 },
        ],
        0,
        1000
      )
    ).toBe(10);
  });

  // Professional c789762 (2026-12-22): original images print up to 80 % of a page's height.
  it("sizes original images to 80 % of the page's height, 1400 px at most", () => {
    const units: FlowUnit[] = [
      {
        top: 0,
        bottom: 520,
        images: [{ top: 10, measured: 500, natural: 3000 }],
      },
    ];
    expect(flowAtHeight(units, 1000)[0].bottom).toBe(820);
    expect(flowAtHeight(units, 2000)[0].bottom).toBe(1420);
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
      /@media print and \(min-height: \d+px\) and \(max-height: [\d.]+px\) \{ \.lh-doc\.is-stretch \.lh-items \.lh-filler \{ --lh-filler-height: max\(0px, calc\(1 \* 100vh \/ 1 - 616px\)\); \} \}/
    );
  });
});

// The preview always stretches, whatever the toggles (user, 2026-10-31; 2026-11-01: on the
// sheet the table ends on, one sheet or more).
describe("Letterhead Template — the preview's A4 sheet", () => {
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
    const filler = document.querySelector(".lh-filler") as HTMLElement;
    filler.insertAdjacentHTML(
      "beforebegin",
      '<tr class="lh-item-row lh-group-total-row"><td>Sub total</td></tr>'
    );
    stretchItemTable();
    const rows = Array.from(document.querySelectorAll(".lh-items tr"));
    expect(rows.map((row) => row.className)).toEqual([
      "lh-item-row",
      "lh-filler",
      "lh-item-row lh-group-total-row",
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
    expect(document.querySelector(".lh-items.is-grid")).not.toBeNull();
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
    expect(document.getElementById("lh-stretch-pages")?.textContent).toMatch(
      /--lh-filler-height: max\(0px, calc\(1 \* 100vh/
    );
  });
});

describe("Letterhead Template — original images within a page (Professional, 28 Dec)", () => {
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
    setImageFrame(300, 1);
    expect(imageHeight(1000)).toBe(700);
    setImageFrame(100, 1);
    expect(imageHeight(1000)).toBe(800);
  });

  it("takes 80 % of the page less a browser print's repeated letterhead and footer", () => {
    setImageFrame(0, 1, 200);
    expect(imageHeight(1000)).toBe(640);
  });

  it("takes the renderer's html zoom out of the page's vh (Text Scale 1.2)", () => {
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
    const table = doc.querySelector(".lh-items") as HTMLTableElement;
    const head = table.createTHead();
    head.innerHTML = "<tr><th>Item</th></tr>";
    head.getBoundingClientRect = () => rect(0, 60);
    const row = document.createElement("tr");
    row.className = "lh-image-row";
    row.innerHTML = '<td><img class="lh-large-image" src="big.png"></td>';
    table.tBodies[0].insertBefore(row, table.querySelector(".lh-filler"));
    stretchItemTable();
    expect(doc.style.getPropertyValue("--lh-vh-scale")).toBe("1.2");
    expect(doc.style.getPropertyValue("--lh-image-max")).toBe(
      "max(0px, calc(100 * var(--lh-vh, 1vh) / var(--lh-vh-scale, 1) - 100px))"
    );
    row.remove();
    stretchItemTable();
    expect(doc.style.getPropertyValue("--lh-image-max")).toBe("");
    zoom.remove();
    media(false);
  });
});
