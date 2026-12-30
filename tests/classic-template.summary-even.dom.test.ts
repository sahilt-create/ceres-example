/**
 * @jest-environment jsdom
 */
import { evenSummaryColumns } from "../src/templates/classic-template/helpers";

describe("Classic Template — HSN / Tax Summary even columns", () => {
  it("sets the words row's colspan to the real column count and marks the table even", () => {
    document.body.innerHTML = `
      <section class="cl-widget-table" data-section="hsn"><table class="ceres-table">
        <thead><tr><th>HSN</th><th>Taxable</th><th colspan="2">IGST</th><th>Total</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td></tr>
          <tr><td class="ceres-table-words" colspan="99">words</td></tr>
        </tbody>
      </table></section>
      <section class="cl-widget-table" data-section="payments"><table class="ceres-table">
        <tbody><tr><td colspan="99">untouched</td></tr></tbody>
      </table></section>`;
    evenSummaryColumns();
    const [hsn, payments] = Array.from(document.querySelectorAll("table"));
    expect(hsn.classList.contains("is-even")).toBe(true);
    expect(
      (hsn.querySelector(".ceres-table-words") as HTMLTableCellElement).colSpan
    ).toBe(5);
    expect(payments.classList.contains("is-even")).toBe(false);
    expect((payments.querySelector("td") as HTMLTableCellElement).colSpan).toBe(
      99
    );
    // Each column's even share as a width the table may still widen (2026-12-29).
    expect((hsn.querySelector("td") as HTMLTableCellElement).style.width).toBe(
      "20%"
    );
    expect(
      (hsn.querySelector("th[colspan='2']") as HTMLTableCellElement).style.width
    ).toBe("40%");
  });
});
