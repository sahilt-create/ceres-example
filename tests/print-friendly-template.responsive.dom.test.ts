/**
 * @jest-environment jsdom
 */
import fs from "fs";
import path from "path";
import { fitNumbersToScreen } from "../src/templates/print-friendly-template/helpers";

const CSS = fs.readFileSync(
  path.join(__dirname, "../src/templates/print-friendly-template/styles.css"),
  "utf8"
);

type Box = { left: number; right: number; width: number };
const boxes = new Map<Element, Box>();
const place = (el: Element, left: number, right: number, scroll = 0) => {
  boxes.set(el, { left, right, width: right - left });
  Object.defineProperty(el, "scrollWidth", {
    configurable: true,
    value: scroll || right - left,
  });
  Object.defineProperty(el, "offsetParent", {
    configurable: true,
    value: document.body,
  });
};

beforeAll(() => {
  Element.prototype.getBoundingClientRect = function rect(this: Element) {
    const b = boxes.get(this) || { left: 0, right: 0, width: 0 };
    return {
      ...b,
      top: 0,
      bottom: 10,
      height: 10,
      x: b.left,
      y: 0,
      toJSON: () => b,
    } as DOMRect;
  };
});

// A phone, 375 px wide: the Challan number (305 px) beside its label runs past the Transport
// card (0-343 px), the Transporter ID fits (user, 2026-12-28: nothing overlaps or is cut off).
const mount = () => {
  document.body.innerHTML = `
    <div class="pf-doc"><div class="pf-band"><div class="pf-party pf-transport"><div class="pf-fields">
      <span class="pf-field-label">Challan Number</span><span class="pf-field-value pf-num" id="long">DLCH-788429424247884294242478842942424</span>
      <span class="pf-field-label">Transporter ID</span><span class="pf-field-value pf-num" id="short">01AABCD3611Q1ZW</span>
    </div></div></div>
    <div class="pf-items-section"><span class="pf-num" id="item">1,23,45,67,890.00</span></div></div>`;
  place(document.querySelector(".pf-doc") as Element, 0, 343);
  place(document.querySelector(".pf-party") as Element, 0, 343);
  place(document.getElementById("long") as Element, 80, 385);
  place(document.getElementById("short") as Element, 80, 214);
  place(document.getElementById("item") as Element, 0, 600);
};

describe("PrintFriendly Template — figures on a narrow screen", () => {
  it("breaks only a figure that runs past its card, never one that fits or an item figure", () => {
    mount();
    fitNumbersToScreen(document, false);
    expect(
      document.getElementById("long")?.classList.contains("pf-num-wrap")
    ).toBe(true);
    expect(
      document.getElementById("short")?.classList.contains("pf-num-wrap")
    ).toBe(false);
    expect(
      document.getElementById("item")?.classList.contains("pf-num-wrap")
    ).toBe(false);
  });

  it("breaks a figure whose block runs past the page edge (the details beside a long document number)", () => {
    mount();
    place(document.querySelector(".pf-party") as Element, 0, 450);
    place(document.getElementById("long") as Element, 80, 300, 420);
    fitNumbersToScreen(document, false);
    expect(
      document.getElementById("long")?.classList.contains("pf-num-wrap")
    ).toBe(true);
  });

  it("never breaks a figure in print", () => {
    mount();
    fitNumbersToScreen(document, false);
    fitNumbersToScreen(document, true);
    expect(document.querySelectorAll(".pf-num-wrap")).toHaveLength(0);
  });

  it("lets a marked figure break inside its column on screen only", () => {
    const rule = CSS.match(
      /@media screen \{\s*\.pf-doc \.pf-num\.pf-num-wrap \{([^}]*)\}/
    );
    expect(rule).not.toBeNull();
    expect(rule?.[1]).toMatch(/white-space:\s*normal/);
    expect(rule?.[1]).toMatch(/overflow-wrap:\s*anywhere/);
  });

  // A wrapping column flexbox sized its one line to the notes' longest word: the bottom part
  // ran 400 px past a 375 px phone. Stacked on screen it is a single line.
  it("keeps the stacked bottom part to the screen's width", () => {
    expect(CSS).toMatch(
      /@media screen \{\s*@container pf-doc \(width < 600px\) \{\s*\.pf-bottom \{\s*flex-wrap: nowrap;/
    );
  });
});
