import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Session } from "next-auth"

vi.mock("server-only", () => ({}))
vi.mock("@/lib/permissions", () => ({
  hasPermission: (s: { user: { permissions?: string[] } }, scope: string) =>
    (s.user.permissions ?? []).includes(scope),
}))
vi.mock("@/server/action-guard", () => ({ getAuditMeta: async () => ({}) }))
const audit = vi.hoisted(() => ({ calls: [] as unknown[] }))
vi.mock("@/lib/audit", () => ({
  createAuditLog: vi.fn(async (_s: unknown, input: unknown) => {
    audit.calls.push(input)
  }),
  actorStampId: (s: { user: { id: string; roles: string[] } }) =>
    s.user.roles.includes("admin_") ? null : s.user.id,
}))

type P = {
  id: string
  slug: string
  name: string
  earnings: number | null
  earningsUpdatedAt: Date | null
  earningsUpdatedById: string | null
}
const store = vi.hoisted(() => ({ projects: [] as P[] }))

vi.mock("@/features/projects/server/project-access", () => ({
  resolveProjectId: async (idOrSlug: string) =>
    store.projects.find((p) => p.id === idOrSlug || p.slug === idOrSlug)?.id ??
    (/^[0-9a-f-]{36}$/.test(idOrSlug) ? idOrSlug : null),
}))
vi.mock("@/server/db", () => ({
  db: {
    project: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const p = store.projects.find((x) => x.id === where.id)
        return p ? { ...p } : null
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<P> }) => {
        const p = store.projects.find((x) => x.id === where.id)!
        Object.assign(p, data)
        return p
      }),
    },
    employee: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === "admin1" ? { firstName: "Karan", lastName: "Joshi" } : null,
      ),
    },
  },
}))

import { getProjectEarnings, saveProjectEarnings } from "./earnings.service"

const session = (id: string, roles: string[], permissions: string[] = []) =>
  ({ user: { id, roles, permissions } }) as unknown as Session
const ADMIN = session("admin1", ["admin"])
const HIDDEN = session("root", ["admin_"])
const HR = session("hr1", ["hr_manager"])
const PAYROLL = session("pay1", ["employee"], ["payroll:write"])
const STAFF = session("e1", ["employee"])
const H2S = "11111111-1111-1111-1111-111111111111"

beforeEach(() => {
  store.projects = [
    {
      id: H2S,
      slug: "h2s",
      name: "HARD2SOFT",
      earnings: null,
      earningsUpdatedAt: null,
      earningsUpdatedById: null,
    },
  ]
  audit.calls = []
})

describe("who can see and set a project's earnings", () => {
  it("lets admins, HR and payroll see and set it", async () => {
    for (const who of [ADMIN, HIDDEN, HR, PAYROLL]) {
      const r = await getProjectEarnings(H2S, who)
      expect(r).toMatchObject({ ok: true, data: { earnings: null, canEdit: true } })
    }
    const r = await saveProjectEarnings(H2S, { earnings: 500 }, HR)
    expect(r).toMatchObject({ ok: true, data: { earnings: 500 } })
  })

  it("keeps everyone else out, and changes nothing", async () => {
    expect(await getProjectEarnings(H2S, STAFF)).toMatchObject({ ok: false, status: 403 })
    expect(await saveProjectEarnings(H2S, { earnings: 500 }, STAFF)).toMatchObject({
      ok: false,
      status: 403,
    })
    expect(store.projects[0]!.earnings).toBeNull()
    expect(audit.calls).toEqual([])
  })
})

describe("setting it", () => {
  it("saves the amount, who and when, and logs it", async () => {
    const r = await saveProjectEarnings(H2S, { earnings: 500 }, ADMIN)
    expect(r).toMatchObject({
      ok: true,
      data: { projectId: H2S, earnings: 500, updatedByName: "Karan Joshi" },
    })
    expect(r.ok && r.data.updatedAt).toBeTruthy()
    expect(audit.calls[0]).toMatchObject({
      action: "project.earnings",
      entityId: H2S,
      changes: { project: "HARD2SOFT", before: null, after: 500 },
    })
  })

  it("finds the project by its slug too", async () => {
    expect(await saveProjectEarnings("h2s", { earnings: 1200 }, ADMIN)).toMatchObject({
      ok: true,
      data: { earnings: 1200 },
    })
    expect(await getProjectEarnings("h2s", HR)).toMatchObject({ data: { earnings: 1200 } })
  })

  it("rounds to the paisa, accepts 0, and clears with null", async () => {
    expect(await saveProjectEarnings(H2S, { earnings: 499.456 }, ADMIN)).toMatchObject({
      data: { earnings: 499.46 },
    })
    expect(await saveProjectEarnings(H2S, { earnings: 0 }, ADMIN)).toMatchObject({
      data: { earnings: 0 },
    })
    expect(await saveProjectEarnings(H2S, { earnings: null }, ADMIN)).toMatchObject({
      data: { earnings: null },
    })
    expect(audit.calls[2]).toMatchObject({ changes: { before: 0, after: null } })
  })

  it("never names the hidden admin account", async () => {
    const r = await saveProjectEarnings(H2S, { earnings: 500 }, HIDDEN)
    expect(r.ok && r.data.updatedByName).toBeNull()
    expect(store.projects[0]!.earningsUpdatedById).toBeNull()
  })

  it.each([
    [{ earnings: -1 }, "below 0"],
    [{ earnings: "500" }, "number"],
    [{ earnings: 2_000_000_000 }, "too large"],
    [{}, ""],
    [null, ""],
  ])("refuses %o", async (input, message) => {
    const r = await saveProjectEarnings(H2S, input, ADMIN)
    expect(r).toMatchObject({ ok: false, status: 422 })
    if (!r.ok) expect(r.error).toContain(message)
    expect(store.projects[0]!.earnings).toBeNull()
    expect(audit.calls).toEqual([])
  })

  it("says when the project doesn't exist", async () => {
    expect(await getProjectEarnings("nope", HR)).toMatchObject({ ok: false, status: 404 })
    expect(
      await saveProjectEarnings("22222222-2222-2222-2222-222222222222", { earnings: 5 }, HR),
    ).toMatchObject({ ok: false, status: 404 })
  })
})
