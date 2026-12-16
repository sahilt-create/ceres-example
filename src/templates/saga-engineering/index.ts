import template from "./template.hbs";
import { normalizeInvoiceTemplateState } from "../../main/invoiceTemplateNormalization";
import "./styles.css";

// Register widgets
import "../../widgets/invoice-status";
import "../../widgets/demo-badge";
import "../../widgets/date-time";
import "../../widgets/markdown-viewer";
import "../../widgets/tax-summary";
import "../../widgets/hsn-summary";

import registerFormatCurrencyHelper from "../../widgets/shared/registerFormatCurrencyHelper";
import {
  installSagaEngineeringFootStrip,
  registerSagaEngineeringTemplateHelpers,
} from "./helpers";

// Register custom helpers
declare const Handlebars: any;
registerFormatCurrencyHelper(Handlebars);
registerSagaEngineeringTemplateHelpers(Handlebars);

// Prints the page strip above the stamped footer band while the PDF is being made.
installSagaEngineeringFootStrip(window);

// Export template to global for main renderer to consume
window.CeresTemplateDataMapper = normalizeInvoiceTemplateState as any;
window.CeresTemplate = template;
