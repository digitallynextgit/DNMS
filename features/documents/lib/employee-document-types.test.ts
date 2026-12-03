import { describe, expect, it } from "vitest"

import {
  EMPLOYEE_DOCUMENT_TYPES,
  acceptFor,
  employeeDocFileProblem,
  employeeDocTitle,
  employeeDocTypeLabel,
  formatsLabel,
  isEmployeeDocType,
} from "./employee-document-types"

const PDF = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46])
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const ZIP = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]) // .docx inside
const EXE = Uint8Array.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00])

describe("the employee document kinds", () => {
  it("has the eight kinds HR collects", () => {
    expect(EMPLOYEE_DOCUMENT_TYPES.map((t) => t.label)).toEqual([
      "Aadhaar card",
      "10th certificate",
      "12th certificate",
      "Graduation certificate",
      "Salary slip",
      "Relieving letter (previous company)",
      "Offer letter (previous company)",
      "Bank statement",
    ])
    expect(isEmployeeDocType("AADHAAR")).toBe(true)
    expect(isEmployeeDocType("PASSPORT")).toBe(false)
    expect(employeeDocTypeLabel("BANK_STATEMENT")).toBe("Bank statement")
    expect(employeeDocTypeLabel(null)).toBeNull()
  })

  it("takes scans for identity and certificates, and PDFs for issued papers", () => {
    expect(formatsLabel("AADHAAR")).toBe("PDF, JPG or PNG")
    expect(formatsLabel("GRADUATION")).toBe("PDF, JPG or PNG")
    expect(formatsLabel("SALARY_SLIP")).toBe("PDF")
    expect(formatsLabel("BANK_STATEMENT")).toBe("PDF")
    expect(acceptFor("SALARY_SLIP")).toBe(".pdf,application/pdf")
    expect(acceptFor("AADHAAR")).toContain(".png")
  })
})

describe("the strict file check", () => {
  it("accepts a real file of an allowed format", () => {
    expect(
      employeeDocFileProblem("AADHAAR", { name: "a.pdf", type: "application/pdf", head: PDF }),
    ).toBeNull()
    expect(
      employeeDocFileProblem("AADHAAR", { name: "a.JPEG", type: "image/jpeg", head: JPG }),
    ).toBeNull()
    expect(
      employeeDocFileProblem("CERT_10TH", { name: "c.png", type: "image/png", head: PNG }),
    ).toBeNull()
    expect(
      employeeDocFileProblem("SALARY_SLIP", {
        name: "nov.pdf",
        type: "application/pdf",
        head: PDF,
      }),
    ).toBeNull()
    // Some browsers send no MIME type; the extension and the bytes still decide.
    expect(
      employeeDocFileProblem("OFFER_LETTER", { name: "offer.pdf", type: "", head: PDF }),
    ).toBeNull()
  })

  it("refuses a format the kind does not take", () => {
    expect(
      employeeDocFileProblem("SALARY_SLIP", { name: "slip.jpg", type: "image/jpeg", head: JPG }),
    ).toMatch(/upload a PDF file/)
    expect(
      employeeDocFileProblem("AADHAAR", { name: "a.docx", type: "application/msword", head: ZIP }),
    ).toMatch(/PDF, JPG or PNG/)
    expect(
      employeeDocFileProblem("BANK_STATEMENT", { name: "statement", type: "", head: PDF }),
    ).toMatch(/upload a PDF file/)
  })

  it("refuses a renamed file whose bytes are not what its name says", () => {
    expect(
      employeeDocFileProblem("RELIEVING_LETTER", {
        name: "letter.pdf",
        type: "application/pdf",
        head: EXE,
      }),
    ).toMatch(/not a real PDF/)
    expect(
      employeeDocFileProblem("AADHAAR", { name: "a.jpg", type: "image/jpeg", head: PNG }),
    ).toMatch(/not a real JPG/)
  })

  it("refuses a file whose reported type disagrees with its name", () => {
    expect(
      employeeDocFileProblem("SALARY_SLIP", { name: "slip.pdf", type: "image/png", head: PDF }),
    ).toMatch(/says it is a PDF but is not one/)
  })

  it("refuses an unknown kind", () => {
    expect(
      employeeDocFileProblem("PASSPORT", { name: "p.pdf", type: "application/pdf", head: PDF }),
    ).toMatch(/Choose what kind/)
  })
})

describe("employeeDocTitle", () => {
  it("files each paper as the person's name and its kind", () => {
    expect(employeeDocTitle("Rahul Sharma", "AADHAAR")).toBe("Rahul Sharma - Aadhaar card")
    expect(employeeDocTitle("  Rahul   Sharma ", "SALARY_SLIP")).toBe("Rahul Sharma - Salary slip")
  })

  it("falls back to the kind alone without a name", () => {
    expect(employeeDocTitle("   ", "CERT_10TH")).toBe("10th certificate")
  })

  it("keeps the kind in view when a long name would pass the title limit", () => {
    const title = employeeDocTitle("A".repeat(300), "RELIEVING_LETTER")
    expect(title.length).toBeLessThanOrEqual(200)
    expect(title.endsWith(" - Relieving letter (previous company)")).toBe(true)
  })
})
