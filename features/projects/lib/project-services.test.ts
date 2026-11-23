import { describe, expect, it } from "vitest"

import {
  LEGACY_SERVICES,
  PROJECT_SERVICES,
  SHORT_NAME_MAX,
  isProjectService,
  normaliseServices,
  SERVICE_CATALOGUE,
  normaliseShortName,
  serviceByName,
  serviceInfo,
  servicesText,
  shortNameProblem,
} from "./project-services"

describe("project services", () => {
  it("offers the eleven services in the agreed order, each with its own calendar", () => {
    expect(PROJECT_SERVICES.map((s) => s.name)).toEqual([
      "SMO",
      "Organic: SEO | AEO | GEO",
      "Paid Ads",
      "Website and Sub Domains + Lead Forms",
      "Alliances and Partners",
      "Email, WhatsApp & SMS",
      "Media and PR",
      "BD/Offline",
      "E-commerce/Q-commerce/Marketplaces",
      "Influencers & Collaborations",
      "Data & Analytics",
    ])
    const calendars = SERVICE_CATALOGUE.map((s) => s.calendar.name)
    expect(new Set(calendars).size).toBe(calendars.length)
    expect(serviceInfo("SMO")?.calendar.tabs).toEqual(["Meta", "LinkedIn", "YouTube", "X"])
  })

  it("keeps the retired services valid but off the list on offer", () => {
    expect(LEGACY_SERVICES.map((s) => s.code)).toEqual(["CAMP", "BRAND"])
    for (const s of LEGACY_SERVICES) {
      expect(PROJECT_SERVICES.map((c) => c.code)).not.toContain(s.code)
      expect(isProjectService(s.code), s.code).toBe(true)
    }
    // A project already on a retired service keeps it when its services are saved again.
    expect(normaliseServices(["BRAND", "SMO", "CAMP"])).toEqual(["SMO", "CAMP", "BRAND"])
    // Offline folded into BD/Offline, so its old code is gone for good.
    expect(isProjectService("OFF")).toBe(false)
  })

  it("reads a tab named after a service by its old name as well as its new one", () => {
    expect(serviceByName("Social Media")?.code).toBe("SMO")
    expect(serviceByName("Offline Marketing")?.code).toBe("BD")
    expect(serviceByName("Media and PR")?.code).toBe("DPR")
    expect(serviceByName("Nothing at all")).toBeUndefined()
  })

  it("keeps known codes once, in catalogue order", () => {
    expect(normaliseServices(["WEB", "SMO", "WEB", "nope", 4, "PM"])).toEqual(["SMO", "PM", "WEB"])
  })

  it("treats anything that isn't a list as no services", () => {
    expect(normaliseServices(undefined)).toEqual([])
    expect(normaliseServices("SMO")).toEqual([])
  })

  it("recognises codes and describes them", () => {
    expect(isProjectService("DPR")).toBe(true)
    expect(isProjectService("dpr")).toBe(false)
    expect(serviceInfo("INF")?.name).toBe("Influencers & Collaborations")
  })
})

describe("short names", () => {
  it("trims and collapses spaces; empty means none", () => {
    expect(normaliseShortName("  iMET   Global ")).toBe("iMET Global")
    expect(normaliseShortName("   ")).toBeNull()
    expect(normaliseShortName(null)).toBeNull()
  })

  it("accepts the kinds of names in use", () => {
    for (const name of ["DN", "H2S", "iSocial", "Viksit Bharat", "R&D", "Next-Gen", "A.B"]) {
      expect(shortNameProblem(name)).toBeNull()
    }
  })

  it("refuses names that are too long or start oddly", () => {
    expect(shortNameProblem("x".repeat(SHORT_NAME_MAX + 1))).toMatch(/24 characters/)
    expect(shortNameProblem("-DN")).toMatch(/letters and numbers/)
    expect(shortNameProblem("DN/2")).toMatch(/letters and numbers/)
  })

  it("writes services as text with their owners, in catalogue order", () => {
    const person = (firstName: string, lastName: string) => ({
      id: firstName,
      firstName,
      lastName,
      profilePhoto: null,
    })
    expect(
      servicesText(
        ["WEB", "SEO", "SMO"],
        [
          { service: "SEO", employee: person("Priya", "Sharma") },
          { service: "SMO", employee: person("Manpreet", "") },
        ],
      ),
    ).toBe("SMO (Manpreet), Organic (Priya Sharma), Web")
    expect(servicesText([])).toBe("")
  })
})
