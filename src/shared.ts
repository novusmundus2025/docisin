export const roles = [
  "Admin",
  "Doctor",
  "Nurse",
  "Secretary",
  "Cashier",
] as const;
export type NameParts = { firstName: string; familyName: string };
export type User = NameParts & {
  disabled?: boolean;
  id: number;
  name: string;
  username: string;
  roles: string[];
};
export type Visit = {
  pid: number;
  id: number;
  patient: string;
  doctor: string;
  doctorId: number;
  day: string;
  time: string;
  status: string;
};
export type MedicineOrder = {
  line: number;
  multiple: boolean;
  id: number;
  pid: number;
  medicine: string;
  strength: string;
  product: string;
  unit: string;
  qty: number;
  plan: string;
  outcome: string | null;
  supplied: number | null;
  author: string;
  at: string;
  closed: string | null;
  releasedBy: string | null;
  batches: string | null;
  payment: number | null;
};
export type State = {
  multiRx?: boolean;
  medicines?: MedicineOrder[];
  dispensingLots?: Lot[];
  live?: LiveInfo;
  branding?: Branding;
  printView?: PrintView;
  business?: Business;
  report?: RangeReport;
  patients?: Patient[];
  items?: Item[];
  tasks?: Task[];
  charges?: Charge[];
  selected?: number;
  audit?: AuditPage;
  clinic: string;
  user?: User;
  change?: boolean;
  staff?: User[];
  visits?: Visit[];
  doctors?: User[];
};
export type Command = { action: string; [key: string]: unknown };
export type Result = { state: State; error?: string };
declare global {
  interface Window {
    tablet?: boolean;
    clinic: (request: Command) => Promise<Result>;
  }
}
export type Patient = NameParts & {
  id: number;
  name: string;
  dob: string;
  phone: string;
  info: Record<string, string>;
};
export type Item = {
  id: number;
  pid: number;
  kind: string;
  author: string;
  at: string;
  data: Record<string, string>;
  visit: number | null;
};
export type Task = {
  id: number;
  pid: number;
  kind: string;
  due: string;
  status: string;
  assigned: string;
  details: string;
  booking: number | null;
  visit: number;
};
export type Charge = {
  category?: string;
  entryId?: number;
  id: number;
  pid: number;
  amount: number;
  description: string;
  at: string;
  author: string;
};
export const sexOptions: readonly string[] = ["Male", "Female", "Non-binary"];
export const demographics = [
  "Sex",
  "Mobile",
  "Street",
  "Barangay",
  "City / Municipality",
  "Province",
  "Emergency contact",
  "Guardian",
  "PhilHealth",
  "HMO",
  "Senior / PWD ID",
  "Email",
];
export function rxField(name: string, line: number) {
  return line === 1 ? name : line + ". " + name;
}
export const forms: Record<string, string[]> = {
  History: [
    "Allergies and reactions",
    "Conditions",
    "Current medicines",
    "Surgical history",
    "Family history",
  ],
  Vitals: [
    "Blood pressure",
    "Temperature (°C)",
    "Pulse (bpm)",
    "SpO₂ (%)",
    "Weight (kg)",
    "Height (cm)",
  ],
  Consultation: ["Chief complaint", "History and exam", "Assessment", "Plan"],
  Prescription: [
    "Medication",
    "Strength",
    "Dose",
    "Route",
    "Frequency",
    "Duration",
    "Instructions",
  ],
  Correction: ["Reason", "Correction"],
  Document: ["Title", "Notes"],
  "Lab result": ["Result"],
  Referral: ["Recipient", "Reason"],
  Certificate: ["Purpose", "Statement"],
  Contact: ["Outcome"],
};
export const code = (id: number) => "PAT-" + String(id).padStart(6, "0");

export const auditSizes: readonly number[] = [25, 50, 100];
export const auditPeriods = {
  both: "Both months",
  current: "This month",
  previous: "Last month",
  all: "All history",
};
export type AuditPage = {
  period: keyof typeof auditPeriods;
  size: number;
  page: number;
  pages: number;
  total: number;
  events: {
    id: number;
    at: string;
    action: string;
    name: string;
    username: string | null;
  }[];
};

export const serviceTypes = [
  "Consultation",
  "Follow-up consultation",
  "Prescription",
  "Medical certificate",
  "Fit-to-work certificate",
  "Referral",
  "Laboratory",
  "Procedure",
] as const;
export type Service = (typeof serviceTypes)[number];
export const certificateTypes = [
  "Medical certificate",
  "Fit-to-work certificate",
] as const;
export const clinicalService: Record<string, Service> = {
  Consultation: "Consultation",
  Prescription: "Prescription",
  Certificate: "Medical certificate",
  Referral: "Referral",
};
export type Lot = {
  pack?: string;
  packSize?: number;
  blisterSize?: number;
  packCost?: number;
  lowStock?: number | null;
  id: number;
  name: string;
  unit: string;
  remaining: number;
  cost: number;
  price: number;
  expiry: string;
  batch: string;
};
export type Business = {
  packaging?: boolean;
  fees: Partial<Record<Service, number>>;
  inventory: boolean;
  sales: boolean;
  lots?: Lot[];
};
export type ReportRow = {
  group: string;
  label: string;
  count: number;
  amount: number | null;
};
export type RangeReport = {
  from: string;
  to: string;
  rows: ReportRow[];
  billed: number;
  received: number;
  stockCost?: number;
  medicineProfit?: number;
  expenses?: number;
  salaries?: number;
  generated: string;
};
export const pesos = (cents: number) =>
  new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(
    cents / 100,
  );

export const documentTypes = [
  "Payment receipt",
  "Statement",
  "Prescription",
  "Certificate",
  "Referral",
  "Clinical note",
] as const;
export type DocumentType = (typeof documentTypes)[number];
export type Credentials = {
  qualification: string;
  specialty: string;
  prc: string;
  ptr: string;
};
export type Branding = {
  name: string;
  registered: string;
  address: string;
  contact: string;
  email: string;
  website: string;
  header: string;
  footer: string;
  logo: string;
  stamp: string;
  position: "Left" | "Center" | "Right";
  size: "Small" | "Medium" | "Large";
  templates: Record<
    DocumentType,
    {
      logo: boolean;
      stamp: boolean;
      stampSide: "Left" | "Right";
      watermark: boolean;
      paper: "A4" | "A5" | "80 mm" | "58 mm";
    }
  >;
  doctors: Record<string, Credentials>;
};
export const emptyCredentials: Credentials = {
  qualification: "",
  specialty: "",
  prc: "",
  ptr: "",
};
export function defaultBranding(name: string): Branding {
  return {
    name,
    registered: "",
    address: "",
    contact: "",
    email: "",
    website: "",
    header: "",
    footer: "",
    logo: "",
    stamp: "",
    position: "Left",
    size: "Medium",
    doctors: {},
    templates: Object.fromEntries(
      documentTypes.map((t) => [
        t,
        {
          logo: true,
          stamp: false,
          stampSide: "Left",
          watermark: false,
          paper: t === "Prescription" ? "A5" : "A4",
        },
      ]),
    ) as Branding["templates"],
  };
}
export type PrintData = {
  type: DocumentType;
  id: number;
  pid: number;
  patient: string;
  dob?: string;
  at: string;
  author: string;
  rxItems?: Record<string, string>[];
  attendingDoctor?: string;
  credentials?: Credentials;
  data?: Record<string, string>;
  balance?: number;
  lines?: Pick<Charge, "description" | "at" | "amount">[];
  visit?: number;
};
export type PrintView = {
  doc: PrintData;
  brand: Branding;
  reprint: boolean;
  request: Command;
};

export type LiveInfo = {
  mode: "local" | "hosting" | "joined" | "disconnected";
  revision: number;
  ip?: string;
  addresses?: string[];
  advertising?: boolean;
  backup?: boolean;
  route?: "lan" | "bluetooth" | "local";
  notes?: { at: string; text: string }[];
  localUntil?: number;
  storageError?: boolean;
  ports?: string[];
  saved?: { id: string; name: string; ip: string }[];
  nearby?: { name: string; ip: string }[];
  invite?: string;
  androidQR?: string;
  pending?: { id: string; name: string; code: string; until: number };
  expires?: number;
  devices?: { id: string; name: string }[];
};
