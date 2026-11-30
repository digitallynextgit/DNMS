import { describe, expect, it } from "vitest"
import {
  MAX_ATTEMPTS,
  OUTAGE_STREAK,
  countsFromGroups,
  finalImportStatus,
  importPercent,
  importResultLine,
  isImportActive,
  itemUpdateFor,
  pluralize,
} from "./gallery-import"

describe("isImportActive", () => {
  it("is true only while queued or running", () => {
    expect(isImportActive("QUEUED")).toBe(true)
    expect(isImportActive("RUNNING")).toBe(true)
    for (const s of ["DONE", "FAILED", "CANCELLED", "", null, undefined]) {
      expect(isImportActive(s)).toBe(false)
    }
  })
})

describe("countsFromGroups", () => {
  it("maps item statuses to the import's counters", () => {
    expect(
      countsFromGroups([
        { status: "DONE", count: 7 },
        { status: "SKIPPED", count: 2 },
        { status: "FAILED", count: 1 },
        { status: "PENDING", count: 4 },
        { status: "SENDING", count: 1 },
      ]),
    ).toEqual({ imported: 7, skipped: 2, failed: 1, remaining: 5 })
  })

  it("is all zero for no items", () => {
    expect(countsFromGroups([])).toEqual({ imported: 0, skipped: 0, failed: 0, remaining: 0 })
  })
})

describe("finalImportStatus", () => {
  it("fails only when files failed and none came in", () => {
    expect(finalImportStatus({ imported: 0, failed: 3 })).toBe("FAILED")
    expect(finalImportStatus({ imported: 1, failed: 3 })).toBe("DONE")
    expect(finalImportStatus({ imported: 5, failed: 0 })).toBe("DONE")
    // Everything skipped (e.g. not real images) is still a finished import.
    expect(finalImportStatus({ imported: 0, failed: 0 })).toBe("DONE")
  })
})

describe("itemUpdateFor", () => {
  it("marks a copied file done with its photo", () => {
    expect(itemUpdateFor({ kind: "done", photoId: "p1" }, 1)).toEqual({
      status: "DONE",
      error: null,
      photoId: "p1",
      refundAttempt: false,
      waitBeforeRetry: false,
      pause: false,
    })
  })

  it("skips and fails with the reason, without retrying", () => {
    expect(itemUpdateFor({ kind: "skipped", reason: "Larger than 25 MB" }, 1)).toMatchObject({
      status: "SKIPPED",
      error: "Larger than 25 MB",
    })
    expect(itemUpdateFor({ kind: "failed", reason: "No access" }, 1)).toMatchObject({
      status: "FAILED",
      error: "No access",
    })
  })

  it("retries a temporary failure once, later rather than straight away, then fails it", () => {
    expect(MAX_ATTEMPTS).toBe(2)
    expect(itemUpdateFor({ kind: "retry", reason: "Timed out" }, 1)).toMatchObject({
      status: "PENDING",
      error: "Timed out",
      refundAttempt: false,
      waitBeforeRetry: true,
      pause: false,
    })
    expect(itemUpdateFor({ kind: "retry", reason: "Timed out" }, 2)).toMatchObject({
      status: "FAILED",
      error: "Timed out",
      waitBeforeRetry: false,
      pause: false,
    })
  })

  it("requeues a rate-limited file without using a try, and pauses", () => {
    expect(itemUpdateFor({ kind: "rate-limited" }, 2)).toEqual({
      status: "PENDING",
      error: null,
      photoId: null,
      refundAttempt: true,
      waitBeforeRetry: false,
      pause: true,
    })
  })

  it("treats files failing one after another as an outage: the try is handed back", () => {
    expect(OUTAGE_STREAK).toBe(2)
    const outage = {
      status: "PENDING",
      error: null,
      photoId: null,
      refundAttempt: true,
      waitBeforeRetry: false,
      pause: true,
    }
    // The first temporary failure of a run is the file's own try.
    expect(
      itemUpdateFor({ kind: "retry", reason: "Google Drive didn't answer" }, 1, 0),
    ).toMatchObject({ status: "PENDING", refundAttempt: false, pause: false })
    // The next one in a row, even on a file's last try, uses nothing up.
    expect(itemUpdateFor({ kind: "retry", reason: "Google Drive didn't answer" }, 1, 1)).toEqual(
      outage,
    )
    expect(itemUpdateFor({ kind: "retry", reason: "Could not save the photo" }, 2, 1)).toEqual(
      outage,
    )
    // A file-specific answer is never an outage, whatever came before it.
    expect(itemUpdateFor({ kind: "failed", reason: "No access" }, 1, 3)).toMatchObject({
      status: "FAILED",
      pause: false,
    })
  })
})

describe("importPercent", () => {
  it("counts every settled file", () => {
    expect(importPercent({ total: 10, imported: 3, skipped: 1, failed: 1 })).toBe(50)
    expect(importPercent({ total: 3, imported: 1, skipped: 0, failed: 0 })).toBe(33)
  })

  it("stays within 0-100", () => {
    expect(importPercent({ total: 0, imported: 0, skipped: 0, failed: 0 })).toBe(0)
    expect(importPercent({ total: 2, imported: 3, skipped: 0, failed: 0 })).toBe(100)
  })
})

describe("importResultLine", () => {
  it("leaves out zero parts", () => {
    expect(importResultLine({ imported: 480, skipped: 0, failed: 0 })).toBe("480 photos imported")
    expect(importResultLine({ imported: 1, skipped: 3, failed: 2 })).toBe(
      "1 photo imported · 3 skipped · 2 failed",
    )
  })

  it("groups thousands the Indian way", () => {
    expect(pluralize(2000, "photo")).toBe("2,000 photos")
    expect(pluralize(1, "file")).toBe("1 file")
  })
})
