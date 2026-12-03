// Admin Documents > Employee Documents: the papers HR collects from a person, and the only file
// formats each kind may be. Shared by the upload dialog and the server. The server also reads the
// file's first bytes, so a renamed file (a .docx or .exe called "aadhaar.pdf") is refused.

export const EMPLOYEE_DOCUMENT_CATEGORY = "EMPLOYEE_DOCUMENT"

export type EmployeeDocFormat = "pdf" | "jpg" | "png"

const FORMATS: Record<
  EmployeeDocFormat,
  { label: string; mimes: readonly string[]; exts: readonly string[]; magic: readonly number[] }
> = {
  // "%PDF-"
  pdf: {
    label: "PDF",
    mimes: ["application/pdf"],
    exts: [".pdf"],
    magic: [0x25, 0x50, 0x44, 0x46, 0x2d],
  },
  jpg: {
    label: "JPG",
    mimes: ["image/jpeg", "image/jpg", "image/pjpeg"],
    exts: [".jpg", ".jpeg"],
    magic: [0xff, 0xd8, 0xff],
  },
  png: {
    label: "PNG",
    mimes: ["image/png"],
    exts: [".png"],
    magic: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  },
}

/** Scanned or photographed papers. */
const SCAN: readonly EmployeeDocFormat[] = ["pdf", "jpg", "png"]
/** Papers that are issued as PDFs. */
const PDF_ONLY: readonly EmployeeDocFormat[] = ["pdf"]

export const EMPLOYEE_DOCUMENT_TYPES = [
  { value: "AADHAAR", label: "Aadhaar card", formats: SCAN },
  { value: "CERT_10TH", label: "10th certificate", formats: SCAN },
  { value: "CERT_12TH", label: "12th certificate", formats: SCAN },
  { value: "GRADUATION", label: "Graduation certificate", formats: SCAN },
  { value: "SALARY_SLIP", label: "Salary slip", formats: PDF_ONLY },
  { value: "RELIEVING_LETTER", label: "Relieving letter (previous company)", formats: PDF_ONLY },
  { value: "OFFER_LETTER", label: "Offer letter (previous company)", formats: PDF_ONLY },
  { value: "BANK_STATEMENT", label: "Bank statement", formats: PDF_ONLY },
] as const

export type EmployeeDocType = (typeof EMPLOYEE_DOCUMENT_TYPES)[number]["value"]

/** Bytes the content check needs from the start of a file. */
export const EMPLOYEE_DOC_HEAD_BYTES = 8

function typeOf(value: unknown) {
  return EMPLOYEE_DOCUMENT_TYPES.find((t) => t.value === value) ?? null
}

export function isEmployeeDocType(value: unknown): value is EmployeeDocType {
  return typeOf(value) !== null
}

export function employeeDocTypeLabel(value: string | null | undefined): string | null {
  return typeOf(value)?.label ?? null
}

/** Longest title the upload route accepts. */
const MAX_TITLE = 200

/** What an Employee Document is filed as: "Rahul Sharma - Aadhaar card". */
export function employeeDocTitle(person: string, value: string): string {
  const label = employeeDocTypeLabel(value) ?? value
  const who = person.trim().replace(/\s+/g, " ")
  if (!who) return label
  // A long name gives way, so the kind of paper always shows.
  const room = MAX_TITLE - label.length - 3
  return `${who.slice(0, Math.max(0, room)).trim()} - ${label}`
}

/** "PDF" or "PDF, JPG or PNG". */
export function formatsLabel(value: string): string {
  const labels = (typeOf(value)?.formats ?? []).map((f) => FORMATS[f].label)
  if (labels.length <= 1) return labels[0] ?? ""
  return `${labels.slice(0, -1).join(", ")} or ${labels[labels.length - 1]}`
}

/** The file input's accept list for a kind: its extensions and MIME types. */
export function acceptFor(value: string): string {
  const formats = typeOf(value)?.formats ?? []
  return formats.flatMap((f) => [...FORMATS[f].exts, ...FORMATS[f].mimes]).join(",")
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".")
  return dot === -1 ? "" : name.slice(dot).toLowerCase()
}

/**
 * Why this file can't be filed as that kind, or null when it can. The extension, the MIME type the
 * browser reports (when it reports one) and the first bytes must all be one allowed format.
 */
export function employeeDocFileProblem(
  value: string,
  file: { name: string; type: string; head: Uint8Array },
): string | null {
  const kind = typeOf(value)
  if (!kind) return "Choose what kind of employee document this is."
  const allowed = formatsLabel(value)
  const format = kind.formats.find((f) => FORMATS[f].exts.includes(extensionOf(file.name)))
  if (!format) return `${kind.label}: upload a ${allowed} file.`
  const spec = FORMATS[format]
  if (file.type && !spec.mimes.includes(file.type.toLowerCase())) {
    return `${kind.label}: this file says it is a ${spec.label} but is not one. Upload a ${allowed} file.`
  }
  const real = spec.magic.every((byte, i) => file.head[i] === byte)
  if (!real) {
    return `${kind.label}: this is not a real ${spec.label} file (it may be renamed or damaged). Upload a ${allowed} file.`
  }
  return null
}
