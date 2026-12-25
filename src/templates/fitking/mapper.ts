/**
 * Fitking's data mapper: the shared normaliser plus the rules this template was
 * written against that the shared one does not carry. Kept here, not in
 * src/main, so no other template's output changes.
 */

import { normalizeInvoiceTemplateState } from "../../main/invoiceTemplateNormalization";
import type { InvoicePayloadInput } from "../../main/invoicePayloadContract";

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};

const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

const firstValue = (...values: unknown[]): unknown =>
  values.find((value) => value !== undefined && value !== null && value !== "");

// Some hosts send switches as text, where "false" must still read as off.
const isOn = (value: unknown): boolean =>
  typeof value === "string"
    ? ["true", "1", "yes", "on"].includes(value.trim().toLowerCase())
    : Boolean(value);

const summaryHasRows = (summary: unknown, listKey: string): boolean =>
  asArray(summary).length > 0 || asArray(asRecord(summary)[listKey]).length > 0;

export default function mapFitkingState(payload: InvoicePayloadInput) {
  const state = normalizeInvoiceTemplateState(payload);
  const invoice = state.invoice as unknown as UnknownRecord;
  const options = asRecord(state.advanceOptions);
  const { visibility, qr } = state.mapped;

  // A document with no invoiceType still splits its tax by name.
  let { showIgst, showCgstSgst } = visibility;
  if (!showIgst && !showCgstSgst && !invoice.invoiceType) {
    showIgst =
      Boolean(invoice.igst) ||
      (Boolean(invoice.taxName) && invoice.taxName !== "GST");
    showCgstSgst = !showIgst && invoice.taxName === "GST";
  }

  // `showDescriptionFullWidth` is the current switch, `isDescriptionFullWidth`
  // the older one.
  const showDescriptionFullWidth = isOn(
    firstValue(
      options.showDescriptionFullWidth,
      invoice.showDescriptionFullWidth,
      options.isDescriptionFullWidth,
      invoice.isDescriptionFullWidth
    )
  );

  const upi = asRecord(invoice.upi);
  const bankQr = firstValue(asRecord(invoice.bankAccount).qrCode);
  const upiQr =
    !firstValue(upi.qr, upi.qrCode) && typeof bankQr === "string"
      ? bankQr
      : qr.upi;

  return {
    ...state,
    mapped: {
      ...state.mapped,
      qr: { ...qr, upi: upiQr },
      visibility: {
        ...visibility,
        showIgst,
        showCgstSgst,
        showDescriptionFullWidth,
        isDescriptionFullWidth: showDescriptionFullWidth,
        // Each table needs its switch on and rows to print.
        showTaxTable:
          visibility.showTaxTable &&
          summaryHasRows(invoice.taxSummary, "taxList"),
        showHsnSummary:
          visibility.showHsnSummary &&
          isOn(
            firstValue(options.showHsnSummary, options.showHSNSummaryInInvoice)
          ),
        showPaymentsTable:
          isOn(invoice.showPaymentsTable) &&
          asArray(invoice.allPayments).length > 0,
      },
    },
  };
}
