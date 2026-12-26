import template from "./template.hbs";
import mapFitkingState from "./mapper";
import "./styles.css";

// Register widgets
import "../../widgets/date-time";
import "../../widgets/markdown-viewer";
import "../../widgets/subtotal";

import { registerFitkingTemplateHelpers } from "./helpers";
import { qrSrc } from "./qrCode";

// Register custom helpers
declare const Handlebars: any;
registerFitkingTemplateHelpers(Handlebars);
Handlebars.registerHelper("qrSrc", (value: unknown) => qrSrc(value));

// Export template to global for main renderer to consume
window.CeresTemplateDataMapper = mapFitkingState as any;
window.CeresTemplate = template;
