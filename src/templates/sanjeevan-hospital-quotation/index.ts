import template from "./template.hbs";
import "./styles.css";

type UnknownRecord = Record<string, any>;

type RoleInput = {
  name?: string;
  days?: number;
  quantity?: number;
  basicPay?: number;
  da?: number;
  hra?: number;
  specialAllowance?: number;
  gratuity?: number;
  trainingCharges?: number;
  healthCheckup?: number;
  uniformAllowance?: number;
};

const DEFAULT_ROLES: RoleInput[] = [
  {
    name: "SUPERVISOR",
    days: 26,
    quantity: 1,
    basicPay: 11632,
    da: 3250,
    hra: 744.1,
    specialAllowance: 2000,
    uniformAllowance: 200,
  },
  {
    name: "Housekeeping",
    days: 26,
    quantity: 1,
    basicPay: 10021,
    da: 3250,
    hra: 663.55,
    specialAllowance: 1044,
    uniformAllowance: 100,
  },
];

const DEFAULT_TERMS = [
  "Costs are subject to present minimum wages. Any notification in revision of Minimum Wages in contract period will cause pro rata revision in the rates of cost per person.",
  "Compliance documents: PF/ESIC/PT/MLWF challan and paid receipt will be submitted along with the bill from the second month onwards from the date service starts.",
  "Staff will work six days a week in an 8-hour shift. CTC is for 26 days. Four National Holidays are applicable as per norms.",
  "GST - As per government norms @18%",
  "Any service rendered beyond the stipulated time shall be applicable for overtime as per prevailing statutory norms.",
  "Infrastructure such as workstation, computers, internet, telephone, printer and stationery is to be provided by the client if required.",
  "Change room and washroom facilities for all contract staff.",
  "Cleaning equipment will be provided by the client. If required, the vendor will provide it on a rental basis.",
  "Cleaning material will be provided by the client. If required, the vendor will provide it at actual cost or as a package according to the price list.",
  "Lockable storage space for tools, tackles, equipment and consumables.",
  "Payment Terms: Within 7 days of bill submission.",
  "Management Fee: 12% (on total billing).",
];

const asRecord = (value: any): UnknownRecord =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};

const finiteNumber = (value: any, fallback = 0): number => {
  const normalized = String(value ?? "").replace(/[^0-9.+-]/g, "");
  if (!normalized) return fallback;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const round = (value: number, decimals = 4): number => {
  const scale = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * scale) / scale;
};

const displayNumber = (value: number, decimals = 4): string =>
  String(round(value, decimals));

const displayWhole = (value: number): string => String(Math.round(value));

const firstText = (...values: any[]): string =>
  values.map((value) => String(value ?? "").trim()).find(Boolean) || "";

const roleCalculations = (roleValue: RoleInput, rates: UnknownRecord) => {
  const role = asRecord(roleValue);
  const basicPay = finiteNumber(role.basicPay);
  const da = finiteNumber(role.da);
  const hra = finiteNumber(role.hra);
  const specialAllowance = finiteNumber(role.specialAllowance);
  const wageBase = basicPay + da;
  const grossSalary = basicPay + da + hra + specialAllowance;
  const employeePf = wageBase * (finiteNumber(rates.employeePf, 12) / 100);
  const employeeEsic =
    wageBase * (finiteNumber(rates.employeeEsic, 0.75) / 100);
  const professionalTax = finiteNumber(
    role.professionalTax,
    finiteNumber(rates.professionalTax, 200)
  );
  const totalDeduction = employeePf + employeeEsic + professionalTax;
  const netSalary = grossSalary - totalDeduction;
  const employerPf = wageBase * (finiteNumber(rates.employerPf, 13) / 100);
  const employerEsic =
    wageBase * (finiteNumber(rates.employerEsic, 3.25) / 100);
  const bonus = wageBase * (finiteNumber(rates.bonus, 8.33) / 100);
  const lwf = finiteNumber(role.lwf, finiteNumber(rates.lwf, 12.5));
  const leaveAllowance =
    wageBase * (finiteNumber(rates.leaveAllowance, 6.75) / 100);
  const gratuity = finiteNumber(role.gratuity);
  const trainingCharges = finiteNumber(role.trainingCharges);
  const healthCheckup = finiteNumber(role.healthCheckup);
  const uniformAllowance = finiteNumber(role.uniformAllowance);
  const netCompanyCharges =
    employerPf +
    employerEsic +
    bonus +
    lwf +
    leaveAllowance +
    gratuity +
    trainingCharges +
    healthCheckup +
    uniformAllowance;
  const totalCtc = grossSalary + netCompanyCharges;
  const quantity = finiteNumber(role.quantity, 1);
  const managementFee =
    totalCtc * (finiteNumber(rates.managementFee, 12) / 100);
  const finalTotal = (totalCtc + managementFee) * quantity;

  return {
    heading: `${firstText(role.name, "ROLE")} ${finiteNumber(
      role.days,
      26
    )} days`,
    quantity,
    finalTotal,
    values: {
      basicPay,
      da,
      hra,
      specialAllowance,
      grossSalary,
      employeePf,
      employeeEsic,
      professionalTax,
      totalDeduction,
      netSalary,
      employerPf,
      employerEsic,
      bonus,
      lwf,
      leaveAllowance,
      gratuity,
      trainingCharges,
      healthCheckup,
      uniformAllowance,
      netCompanyCharges,
      totalCtc,
      quantity,
      managementFee,
      finalTotal,
    },
  };
};

const row = (
  label: string,
  roles: ReturnType<typeof roleCalculations>[],
  key: keyof ReturnType<typeof roleCalculations>["values"],
  options: {
    strong?: boolean;
    red?: boolean;
    whole?: boolean;
    decimals?: number;
  } = {}
) => ({
  label,
  className: [options.strong ? "is-strong" : "", options.red ? "is-red" : ""]
    .filter(Boolean)
    .join(" "),
  values: roles.map((role) => ({
    value: options.whole
      ? displayWhole(role.values[key])
      : displayNumber(role.values[key], options.decimals),
  })),
});

const mapQuotation = (payloadValue: any) => {
  const root = asRecord(payloadValue);
  const invoice = asRecord(root.invoice);
  const source = Object.keys(invoice).length ? invoice : root;
  const quotation = asRecord(
    source.staffingQuotation ?? source.quotation ?? root.staffingQuotation
  );
  const rates = asRecord(quotation.rates);
  const roleInputs =
    Array.isArray(quotation.roles) && quotation.roles.length
      ? quotation.roles
      : DEFAULT_ROLES;
  const roles = roleInputs.map((roleValue: RoleInput) =>
    roleCalculations(roleValue, rates)
  );
  const terms =
    Array.isArray(quotation.terms) && quotation.terms.length
      ? quotation.terms
      : DEFAULT_TERMS;

  return {
    companyName: firstText(
      quotation.companyName,
      asRecord(source.billedBy).name,
      "KMPP FS"
    ),
    logoUrl: firstText(quotation.logoUrl, asRecord(source.billedBy).logo),
    address: firstText(
      quotation.address,
      asRecord(source.billedBy).address,
      "OFFICE NO.103, FIRST FLOOR, ORIENT PLAZA, SRPF ROAD, HADAPSAR, PUNE -13"
    ),
    title: firstText(
      quotation.title,
      "Rates are as per Statutory Compliance Rule Minimum Wages"
    ),
    clientName: firstText(
      quotation.clientName,
      asRecord(source.billedTo).name,
      "Sanjeevan Hospital Pune"
    ),
    roles,
    roleColumnSpan: roles.length,
    rows: [
      row("BASIC PAY", roles, "basicPay"),
      row("DA", roles, "da"),
      row("H.R.A.", roles, "hra"),
      row("SPECIAL ALLOWANCE", roles, "specialAllowance"),
      row("Gross Salary", roles, "grossSalary", { strong: true, red: true }),
      row(
        `PROVIDENT FUND ${finiteNumber(rates.employeePf, 12)}%`,
        roles,
        "employeePf"
      ),
      row(
        `E.S.I.C. ${finiteNumber(rates.employeeEsic, 0.75)}%`,
        roles,
        "employeeEsic"
      ),
      row("PT", roles, "professionalTax"),
      row("TOTAL DEDUCTION", roles, "totalDeduction", { strong: true }),
      row("NET SALARY", roles, "netSalary", { strong: true, red: true }),
      row(
        `PROVIDENT FUND ${finiteNumber(rates.employerPf, 13)}%`,
        roles,
        "employerPf"
      ),
      row(
        `E.S.I.C. ${finiteNumber(rates.employerEsic, 3.25)}%`,
        roles,
        "employerEsic"
      ),
      row(`BONUS ${finiteNumber(rates.bonus, 8.33)}%`, roles, "bonus", {
        decimals: 2,
      }),
      row("LWF", roles, "lwf"),
      row(
        `LEAVE ALLOWANCE ${finiteNumber(rates.leaveAllowance, 6.75)}%`,
        roles,
        "leaveAllowance"
      ),
      row("Gratuity", roles, "gratuity"),
      row("TRAINING CHARGES", roles, "trainingCharges"),
      row("HEALTH CHECKUP", roles, "healthCheckup"),
      row("UNIFORM ALLOWANCE", roles, "uniformAllowance"),
      row("NET CHARGES TO COMPANY", roles, "netCompanyCharges", {
        whole: true,
      }),
      row("Total CTC", roles, "totalCtc", {
        strong: true,
        red: true,
        whole: true,
      }),
      row("QUANTITY", roles, "quantity"),
      row(
        `MANAGEMENT FEE @ ${finiteNumber(rates.managementFee, 12)}%`,
        roles,
        "managementFee",
        { whole: true }
      ),
      row("Total (FOR 26 DAYS)", roles, "finalTotal", {
        strong: true,
        whole: true,
      }),
    ],
    monthlyBilling: displayWhole(
      roles.reduce((sum, roleValue) => sum + roleValue.finalTotal, 0)
    ),
    terms: terms.map((term: any, index: number) => ({
      number: index + 1,
      text: typeof term === "string" ? term : firstText(term.text, term.value),
      className: [3, 10, 11].includes(index) ? "is-red is-strong" : "",
    })),
  };
};

window.CeresTemplateDataMapper = mapQuotation;
window.CeresTemplate = template;
