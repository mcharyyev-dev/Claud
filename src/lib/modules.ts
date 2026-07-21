// Config-driven module registry: every entity in the spec gets full CRUD
// (list + search + filter, create, edit, soft-delete/restore, CSV import/export)
// from the generic pages in src/app/m/[module]/.

export type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "float"
  | "date"
  | "bool"
  | "select"
  | "fk";

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  options?: string[]; // select
  ref?: string; // fk -> module key
  required?: boolean;
  list?: boolean; // show in list view
}

export interface ModuleDef {
  key: string;
  model: string; // prisma model (camelCase client property)
  label: string;
  group: string;
  labelField: string; // field used when shown as an FK option
  fields: Field[];
  global?: boolean; // not tenant-scoped (Super Admin area)
  readOnly?: boolean;
}

const S = (key: string, label: string, list = false): Field => ({ key, label, type: "text", list });
const status = (opts: string[]): Field => ({ key: "status", label: "Status", type: "select", options: opts, list: true });

export const MODULES: ModuleDef[] = [
  {
    key: "companies", model: "company", label: "Companies", group: "Platform", labelField: "name", global: true,
    fields: [
      { key: "name", label: "Legal name", type: "text", required: true, list: true },
      S("tradeName", "Trade name"), S("country", "Country", true), S("baseCity", "Base city"),
      S("timezone", "Timezone"), { key: "currency", label: "Currency", type: "text", list: true },
      S("contactName", "Contact person"), S("contactPhone", "Contact phone"), S("contactEmail", "Contact email"),
      { key: "plan", label: "Plan", type: "select", options: ["Trial", "Standard", "Pro", "Enterprise"], list: true },
      { key: "planStart", label: "Subscription start", type: "date" },
      { key: "renewalDate", label: "Renewal date", type: "date" },
      { key: "maxUsers", label: "Max users", type: "number" },
      { key: "maxVehicles", label: "Max vehicles", type: "number" },
      status(["TRIAL", "ACTIVE", "SUSPENDED", "CANCELLED"]),
    ],
  },
  {
    key: "users", model: "user", label: "Users & Roles", group: "Platform", labelField: "fullName",
    fields: [
      { key: "fullName", label: "Full name", type: "text", required: true, list: true },
      { key: "email", label: "Email", type: "text", required: true, list: true },
      S("phone", "Phone", true),
      { key: "role", label: "Role", type: "select", options: ["COMPANY_ADMIN", "ACCOUNTANT", "OPERATIONS", "DRIVER", "GUIDE"], list: true },
      { key: "driverId", label: "Linked driver", type: "fk", ref: "drivers" },
      { key: "guideId", label: "Linked guide", type: "fk", ref: "guides" },
      status(["ACTIVE", "INACTIVE", "LOCKED"]),
    ],
  },
  {
    key: "customers", model: "customer", label: "Customers", group: "Directory", labelField: "name",
    fields: [
      { key: "name", label: "Name / Company", type: "text", required: true, list: true },
      { key: "type", label: "Type", type: "select", options: ["INDIVIDUAL", "CORPORATE", "AGENCY"], list: true },
      S("country", "Country"), S("cityName", "City"), S("contactPerson", "Contact person"),
      S("phone", "Phone", true), S("email", "Email", true), S("taxNumber", "Trade license / VAT no."),
      S("language", "Preferred language"),
      { key: "creditLimit", label: "Credit limit", type: "float" },
      S("paymentTerms", "Payment terms"),
      status(["ACTIVE", "INACTIVE"]),
      { key: "notes", label: "Notes", type: "textarea" },
    ],
  },
  {
    key: "suppliers", model: "supplier", label: "Suppliers", group: "Directory", labelField: "name",
    fields: [
      { key: "name", label: "Name", type: "text", required: true, list: true },
      { key: "type", label: "Type", type: "select", options: ["VEHICLE", "GUIDE", "HOTEL", "SUBCONTRACTOR", "OTHER"], list: true },
      S("contactPerson", "Contact person"), S("phone", "Phone", true), S("email", "Email"),
      S("category", "Service category"), S("bankDetails", "Bank / payment details"), S("paymentTerms", "Payment terms"),
      { key: "rating", label: "Rating (0-5)", type: "number" },
      status(["ACTIVE", "INACTIVE"]),
    ],
  },
  {
    key: "cities", model: "city", label: "Cities", group: "Master Data", labelField: "name",
    fields: [
      { key: "name", label: "City name", type: "text", required: true, list: true },
      S("country", "Country", true), S("timezone", "Timezone"),
      status(["ACTIVE", "INACTIVE"]),
    ],
  },
  {
    key: "regions", model: "region", label: "Regions", group: "Master Data", labelField: "name",
    fields: [
      { key: "name", label: "Region name", type: "text", required: true, list: true },
      { key: "cityId", label: "City", type: "fk", ref: "cities", required: true, list: true },
      status(["ACTIVE", "INACTIVE"]),
    ],
  },
  {
    key: "vehicle-types", model: "vehicleType", label: "Vehicle Types", group: "Master Data", labelField: "name",
    fields: [
      { key: "name", label: "Name", type: "text", required: true, list: true },
      { key: "capacity", label: "Passenger capacity", type: "number", list: true },
      { key: "luggage", label: "Luggage capacity", type: "number" },
      { key: "description", label: "Description", type: "textarea" },
      status(["ACTIVE", "INACTIVE"]),
    ],
  },
  {
    key: "program-types", model: "programType", label: "Program Types", group: "Master Data", labelField: "name",
    fields: [
      { key: "name", label: "Name", type: "text", required: true, list: true },
      { key: "description", label: "Description", type: "textarea" },
      { key: "durationUnit", label: "Duration unit", type: "select", options: ["HOURS", "DAYS"] },
      { key: "guideRequired", label: "Guide required by default", type: "bool", list: true },
      status(["ACTIVE", "INACTIVE"]),
    ],
  },
  {
    key: "guide-types", model: "guideType", label: "Tour Guide Types", group: "Master Data", labelField: "name",
    fields: [
      { key: "name", label: "Name", type: "text", required: true, list: true },
      { key: "description", label: "Description", type: "textarea" },
      { key: "certRequired", label: "Certification required", type: "bool", list: true },
      status(["ACTIVE", "INACTIVE"]),
    ],
  },
  {
    key: "expense-types", model: "expenseType", label: "Expense Types", group: "Master Data", labelField: "name",
    fields: [
      { key: "name", label: "Name", type: "text", required: true, list: true },
      { key: "category", label: "Category", type: "select", options: ["OPERATIONAL", "ADMINISTRATIVE", "HR", "VEHICLE"], list: true },
      { key: "requiresApproval", label: "Requires approval", type: "bool", list: true },
      status(["ACTIVE", "INACTIVE"]),
    ],
  },
  {
    key: "vehicles", model: "vehicle", label: "Vehicles", group: "Fleet", labelField: "plateNumber",
    fields: [
      { key: "plateNumber", label: "Plate number", type: "text", required: true, list: true },
      { key: "vehicleTypeId", label: "Vehicle type", type: "fk", ref: "vehicle-types", list: true },
      S("make", "Make", true), S("model", "Model"),
      { key: "year", label: "Year", type: "number" },
      S("color", "Color"), S("vin", "Chassis / VIN"), S("registrationNo", "Registration (Mulkiya) no."),
      { key: "registrationExp", label: "Registration expiry", type: "date", list: true },
      S("insuranceCo", "Insurance company"), S("policyNo", "Policy number"),
      { key: "insuranceExp", label: "Insurance expiry", type: "date" },
      { key: "ownership", label: "Ownership", type: "select", options: ["OWNED", "RENTED", "SUBCONTRACTED"] },
      { key: "supplierId", label: "Supplier (if not owned)", type: "fk", ref: "suppliers" },
      { key: "baseCityId", label: "Base city", type: "fk", ref: "cities" },
      { key: "odometer", label: "Odometer (km)", type: "number" },
      status(["ACTIVE", "MAINTENANCE", "OUT_OF_SERVICE", "RETIRED"]),
    ],
  },
  {
    key: "drivers", model: "driver", label: "Drivers", group: "Fleet", labelField: "fullName",
    fields: [
      { key: "fullName", label: "Full name", type: "text", required: true, list: true },
      S("nationality", "Nationality"), S("idNumber", "ID / Passport no."),
      S("licenseNo", "License no.", true), S("licenseClass", "License class"),
      { key: "licenseExp", label: "License expiry", type: "date", list: true },
      S("phone", "Phone", true), S("address", "Address"),
      { key: "baseCityId", label: "Base city", type: "fk", ref: "cities" },
      { key: "joinedAt", label: "Joining date", type: "date" },
      S("employmentType", "Employment type"), S("languages", "Languages"),
      { key: "eligibleTypeIds", label: "Eligible vehicle type IDs (comma-sep)", type: "text" },
      { key: "eligibleCityIds", label: "Eligible city IDs (comma-sep)", type: "text" },
      { key: "defaultVehicleId", label: "Default vehicle", type: "fk", ref: "vehicles" },
      status(["ACTIVE", "ON_LEAVE", "SUSPENDED", "INACTIVE"]),
      { key: "rating", label: "Rating (0-5)", type: "number" },
    ],
  },
  {
    key: "fuel", model: "fuelLog", label: "Fuel Details", group: "Fleet", labelField: "id",
    fields: [
      { key: "vehicleId", label: "Vehicle", type: "fk", ref: "vehicles", required: true, list: true },
      { key: "date", label: "Date", type: "date", required: true, list: true },
      { key: "odometer", label: "Odometer", type: "number" },
      { key: "liters", label: "Liters", type: "float", list: true },
      { key: "cost", label: "Cost", type: "float", list: true },
      S("station", "Station / vendor"), S("paymentMethod", "Payment method"),
      { key: "driverId", label: "Driver", type: "fk", ref: "drivers" },
      { key: "operationId", label: "Operation", type: "fk", ref: "operations" },
    ],
  },
  {
    key: "maintenance", model: "maintenance", label: "Maintenance", group: "Fleet", labelField: "id",
    fields: [
      { key: "vehicleId", label: "Vehicle", type: "fk", ref: "vehicles", required: true, list: true },
      { key: "type", label: "Type", type: "select", options: ["SERVICE", "REPAIR", "TIRES", "INSPECTION", "OTHER"], list: true },
      { key: "dueDate", label: "Due date", type: "date", list: true },
      { key: "dueOdometer", label: "Due odometer", type: "number" },
      { key: "lastDate", label: "Last serviced", type: "date" },
      S("provider", "Workshop / provider"),
      { key: "cost", label: "Cost", type: "float", list: true },
      status(["UPCOMING", "DUE", "OVERDUE", "COMPLETED"]),
      S("recurrence", "Recurrence (e.g. 10000 km / 6 months)"),
    ],
  },
  {
    key: "guides", model: "guide", label: "Tour Guides", group: "People", labelField: "fullName",
    fields: [
      { key: "fullName", label: "Full name", type: "text", required: true, list: true },
      S("nationality", "Nationality"), S("idNumber", "ID / Passport no."),
      S("licenseNo", "Guide license no."),
      { key: "licenseExp", label: "License expiry", type: "date", list: true },
      { key: "guideTypeId", label: "Guide type", type: "fk", ref: "guide-types", list: true },
      S("languages", "Languages", true), S("phone", "Phone"),
      { key: "baseCityId", label: "Base city", type: "fk", ref: "cities" },
      { key: "eligibleCityIds", label: "Eligible city IDs (comma-sep)", type: "text" },
      { key: "joinedAt", label: "Joining date", type: "date" },
      status(["ACTIVE", "ON_LEAVE", "INACTIVE"]),
      { key: "rating", label: "Rating (0-5)", type: "number" },
    ],
  },
  {
    key: "employees", model: "employee", label: "HR / Employees", group: "People", labelField: "fullName",
    fields: [
      { key: "fullName", label: "Full name", type: "text", required: true, list: true },
      S("position", "Position", true), S("department", "Department", true),
      { key: "employmentType", label: "Employment type", type: "select", options: ["FULL_TIME", "PART_TIME", "CONTRACT"] },
      S("nationality", "Nationality"), S("idNumber", "ID / Passport no."),
      { key: "visaExp", label: "Visa expiry", type: "date", list: true },
      { key: "passportExp", label: "Passport expiry", type: "date" },
      { key: "joinedAt", label: "Date of joining", type: "date" },
      S("manager", "Reporting manager"), S("baseLocation", "Base location"),
      S("phone", "Phone"), S("email", "Email"), S("emergencyContact", "Emergency contact"),
      { key: "driverId", label: "Linked driver profile", type: "fk", ref: "drivers" },
      { key: "guideId", label: "Linked guide profile", type: "fk", ref: "guides" },
      status(["ACTIVE", "RESIGNED", "TERMINATED"]),
    ],
  },
  {
    key: "offdays", model: "offDay", label: "Off-Day Schedule", group: "People", labelField: "id",
    fields: [
      { key: "driverId", label: "Driver", type: "fk", ref: "drivers", list: true },
      { key: "guideId", label: "Tour guide", type: "fk", ref: "guides", list: true },
      { key: "startDate", label: "From", type: "date", required: true, list: true },
      { key: "endDate", label: "To", type: "date", required: true, list: true },
      { key: "type", label: "Type", type: "select", options: ["WEEKLY", "ANNUAL", "SICK", "EMERGENCY"], list: true },
      status(["REQUESTED", "APPROVED", "REJECTED"]),
      S("approvedBy", "Approved by"),
      { key: "notes", label: "Notes", type: "textarea" },
    ],
  },
  {
    key: "programs", model: "program", label: "Programs", group: "Catalog", labelField: "name",
    fields: [
      { key: "name", label: "Program name", type: "text", required: true, list: true },
      { key: "programTypeId", label: "Program type", type: "fk", ref: "program-types", list: true },
      { key: "originCityId", label: "Origin city", type: "fk", ref: "cities", list: true },
      { key: "destCityId", label: "Destination city", type: "fk", ref: "cities", list: true },
      S("route", "Route / stops"),
      { key: "durationHours", label: "Duration (hours)", type: "float" },
      { key: "distanceKm", label: "Distance (km)", type: "float" },
      { key: "allowedTypeIds", label: "Allowed vehicle type IDs (comma-sep)", type: "text" },
      { key: "guideRequired", label: "Tour guide required", type: "bool", list: true },
      { key: "inclusions", label: "Inclusions / itinerary notes", type: "textarea" },
      status(["ACTIVE", "INACTIVE"]),
    ],
  },
  {
    key: "program-prices", model: "programPrice", label: "Program Prices", group: "Catalog", labelField: "id",
    fields: [
      { key: "programId", label: "Program", type: "fk", ref: "programs", required: true, list: true },
      { key: "vehicleTypeId", label: "Vehicle type", type: "fk", ref: "vehicle-types", required: true, list: true },
      { key: "price", label: "Standard price", type: "float", list: true },
    ],
  },
  {
    key: "contracts", model: "contract", label: "Contracts", group: "Catalog", labelField: "reference",
    fields: [
      { key: "reference", label: "Contract reference", type: "text", required: true, list: true },
      { key: "type", label: "Type", type: "select", options: ["CUSTOMER_B2B", "CUSTOMER_B2C", "SUPPLIER"], list: true },
      { key: "customerId", label: "Customer", type: "fk", ref: "customers", list: true },
      { key: "supplierId", label: "Supplier", type: "fk", ref: "suppliers" },
      { key: "startDate", label: "Start date", type: "date" },
      { key: "endDate", label: "End date", type: "date", list: true },
      { key: "autoRenew", label: "Auto-renew", type: "bool" },
      S("currency", "Currency"), S("paymentTerms", "Payment terms"),
      { key: "creditLimit", label: "Credit limit", type: "float" },
      status(["DRAFT", "ACTIVE", "EXPIRED", "TERMINATED"]),
    ],
  },
  {
    key: "contract-items", model: "contractItem", label: "Contract Line Items", group: "Catalog", labelField: "id",
    fields: [
      { key: "contractId", label: "Contract", type: "fk", ref: "contracts", required: true, list: true },
      { key: "programId", label: "Program", type: "fk", ref: "programs", required: true, list: true },
      { key: "vehicleTypeId", label: "Vehicle type", type: "fk", ref: "vehicle-types", required: true, list: true },
      { key: "price", label: "Price", type: "float", list: true },
      { key: "priceUnit", label: "Price unit", type: "select", options: ["TRIP", "HOUR", "DAY", "KM"] },
      { key: "minCharge", label: "Minimum charge", type: "float" },
      { key: "guideFee", label: "Tour guide fee", type: "float" },
    ],
  },
  {
    key: "operations", model: "operation", label: "Programs Operation", group: "Operations", labelField: "id",
    fields: [
      { key: "programId", label: "Program", type: "fk", ref: "programs", required: true, list: true },
      { key: "scheduledAt", label: "Scheduled date", type: "date", required: true, list: true },
      { key: "customerId", label: "Customer", type: "fk", ref: "customers", list: true },
      { key: "subSupplierId", label: "Subcontracted to supplier", type: "fk", ref: "suppliers" },
      { key: "pax", label: "Passengers", type: "number" },
      S("pickup", "Pickup location"), S("dropoff", "Drop-off location"),
      { key: "destCityId", label: "Destination city", type: "fk", ref: "cities" },
      { key: "reqTypeId", label: "Required vehicle type", type: "fk", ref: "vehicle-types" },
      { key: "vehicleId", label: "Vehicle", type: "fk", ref: "vehicles", list: true },
      { key: "driverId", label: "Driver", type: "fk", ref: "drivers", list: true },
      { key: "guideId", label: "Tour guide", type: "fk", ref: "guides" },
      status(["DRAFT", "SCHEDULED", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "NO_SHOW"]),
      { key: "price", label: "Price", type: "float", list: true },
      { key: "payStatus", label: "Payment", type: "select", options: ["UNPAID", "INVOICED", "PAID"] },
      S("contact", "On-site contact"),
      { key: "remarks", label: "Remarks", type: "textarea" },
    ],
  },
  {
    key: "salaries", model: "salary", label: "Salary Structures", group: "Finance", labelField: "id",
    fields: [
      { key: "employeeId", label: "Employee", type: "fk", ref: "employees", required: true, list: true },
      { key: "type", label: "Salary type", type: "select", options: ["MONTHLY", "DAILY", "PER_TRIP", "COMMISSION"], list: true },
      { key: "basic", label: "Basic salary", type: "float", list: true },
      { key: "allowances", label: "Allowances", type: "float" },
      { key: "deductions", label: "Deductions", type: "float" },
      { key: "overtimeRate", label: "Overtime rate", type: "float" },
      { key: "effectiveFrom", label: "Effective from", type: "date" },
    ],
  },
  {
    key: "payroll", model: "payroll", label: "Payroll Runs", group: "Finance", labelField: "id",
    fields: [
      { key: "employeeId", label: "Employee", type: "fk", ref: "employees", required: true, list: true },
      { key: "period", label: "Period (e.g. 2026-07)", type: "text", required: true, list: true },
      { key: "basic", label: "Basic", type: "float" },
      { key: "allowances", label: "Allowances", type: "float" },
      { key: "deductions", label: "Deductions", type: "float" },
      { key: "overtime", label: "Overtime", type: "float" },
      { key: "netPay", label: "Net pay", type: "float", list: true },
      status(["PENDING", "PAID"]),
      { key: "paidAt", label: "Payment date", type: "date" },
      S("paymentMethod", "Payment method"),
    ],
  },
  {
    key: "expenses", model: "expense", label: "Expenses", group: "Finance", labelField: "id",
    fields: [
      { key: "expenseTypeId", label: "Expense type", type: "fk", ref: "expense-types", list: true },
      { key: "date", label: "Date", type: "date", required: true, list: true },
      { key: "amount", label: "Amount", type: "float", list: true },
      S("vendor", "Vendor / payee", true), S("description", "Description"),
      { key: "vehicleId", label: "Vehicle (cost attribution)", type: "fk", ref: "vehicles" },
      { key: "operationId", label: "Operation (cost attribution)", type: "fk", ref: "operations" },
      S("paymentMethod", "Payment method"), S("approvedBy", "Approved by"),
      status(["PENDING", "APPROVED", "REJECTED", "PAID"]),
    ],
  },
  {
    key: "invoices", model: "invoice", label: "Customer Invoices", group: "Finance", labelField: "id",
    fields: [
      { key: "customerId", label: "Customer", type: "fk", ref: "customers", required: true, list: true },
      { key: "contractId", label: "Contract", type: "fk", ref: "contracts" },
      { key: "invoiceDate", label: "Invoice date", type: "date", required: true, list: true },
      { key: "dueDate", label: "Due date", type: "date", list: true },
      { key: "subtotal", label: "Subtotal", type: "float" },
      { key: "taxPct", label: "VAT %", type: "float" },
      { key: "total", label: "Total", type: "float", list: true },
      { key: "amountPaid", label: "Amount paid", type: "float", list: true },
      status(["DRAFT", "SENT", "PARTIAL", "PAID", "OVERDUE"]),
    ],
  },
  {
    key: "invoice-items", model: "invoiceItem", label: "Invoice Line Items", group: "Finance", labelField: "id",
    fields: [
      { key: "invoiceId", label: "Invoice", type: "fk", ref: "invoices", required: true, list: true },
      { key: "description", label: "Description", type: "text", required: true, list: true },
      { key: "qty", label: "Qty", type: "float" },
      { key: "unitPrice", label: "Unit price", type: "float", list: true },
      { key: "total", label: "Total", type: "float", list: true },
      { key: "operationId", label: "Operation", type: "fk", ref: "operations" },
    ],
  },
  {
    key: "bills", model: "bill", label: "Supplier Bills", group: "Finance", labelField: "id",
    fields: [
      { key: "supplierId", label: "Supplier", type: "fk", ref: "suppliers", required: true, list: true },
      { key: "contractId", label: "Contract", type: "fk", ref: "contracts" },
      { key: "billDate", label: "Bill date", type: "date", required: true, list: true },
      { key: "dueDate", label: "Due date", type: "date", list: true },
      { key: "total", label: "Total", type: "float", list: true },
      { key: "amountPaid", label: "Amount paid", type: "float" },
      status(["DRAFT", "RECEIVED", "PARTIAL", "PAID", "OVERDUE"]),
    ],
  },
  {
    key: "audit", model: "auditLog", label: "History / Audit Log", group: "Governance", labelField: "id", global: true, readOnly: true,
    fields: [
      { key: "at", label: "Timestamp", type: "date", list: true },
      S("userName", "User", true), S("module", "Module", true),
      { key: "recordId", label: "Record ID", type: "number", list: true },
      S("action", "Action", true), S("detail", "Detail", true),
    ],
  },
];

export const moduleByKey = (key: string): ModuleDef | undefined => MODULES.find((m) => m.key === key);

export const NAV_GROUPS = ["Platform", "Directory", "Master Data", "Fleet", "People", "Catalog", "Operations", "Finance", "Governance"];
