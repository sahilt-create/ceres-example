/**
 * @jest-environment jsdom
 */
import { fitSideSpans } from "../src/templates/simple-template/helpers";

const rect = (top: number, bottom: number) =>
  ({
    top,
    bottom,
    height: bottom - top,
    left: 0,
    right: 0,
    width: 0,
    x: 0,
    y: top,
    toJSON: () => ({}),
  } as DOMRect);

describe("Simple Template — the bank's cell spans only the rows it needs in print", () => {
  it("fits the rowspan and gives the rows after it an empty right cell", () => {
    document.body.innerHTML = `
      <table class="sm-lines"><tbody>
        <tr class="r0"><td class="sm-line-cell"></td><td class="sm-bottom-side" rowspan="1000"><section class="bank"></section></td></tr>
        <tr class="r1"><td class="sm-line-cell"></td></tr>
        <tr class="r2"><td class="sm-line-cell"></td></tr>
        <tr class="r3"><td class="sm-line-cell"></td></tr>
      </tbody></table>`;
    const at = (selector: string, top: number, bottom: number) => {
      const el = document.querySelector(selector) as HTMLElement;
      el.getBoundingClientRect = () => rect(top, bottom);
    };
    at(".sm-bottom-side", 0, 400);
    at(".bank", 0, 150);
    at(".r0", 0, 100);
    at(".r1", 100, 160);
    at(".r2", 160, 300);
    at(".r3", 300, 400);
    fitSideSpans();
    const side =
      document.querySelector<HTMLTableCellElement>(".sm-bottom-side")!;
    expect(side.rowSpan).toBe(2);
    expect(
      document.querySelectorAll(".r2 .sm-side-pad, .r3 .sm-side-pad")
    ).toHaveLength(2);
    expect(document.querySelector(".r1 .sm-side-pad")).toBeNull();
    expect(
      document.querySelector(".sm-lines")!.classList.contains("has-side-cells")
    ).toBe(true);

    // Run again (a refit): the old empty cells go first, never doubled.
    fitSideSpans();
    expect(document.querySelectorAll(".sm-side-pad")).toHaveLength(2);
  });
});
