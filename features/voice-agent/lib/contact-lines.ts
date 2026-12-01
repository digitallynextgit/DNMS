// Pasted contact lines -> contacts. "Name, phone", "phone, Name" or a row copied from a sheet
// (tabs). What comes after the name and number is read as tags ("vip; lead"), or, with
// extra = "context", as details the agent may use ("Flame Skull, Blaze Orange, 3,499"). Client-safe.

import { normalisePhone } from "./voice-options"

export interface ParsedContact {
  name: string
  phone: string
  tags: string[]
  context: string | null
}

export interface ContactLineProblem {
  line: number
  text: string
  problem: string
}

export const MAX_BULK_CONTACTS = 2000

export function parseContactLines(
  text: string,
  extra: "tags" | "context" = "tags",
): {
  contacts: ParsedContact[]
  problems: ContactLineProblem[]
} {
  const contacts: ParsedContact[] = []
  const problems: ContactLineProblem[] = []
  const seen = new Set<string>()

  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim()
    if (!line) return
    const parts = line
      .split(line.includes("\t") ? "\t" : ",")
      .map((p) => p.trim())
      .filter(Boolean)
    const phoneAt = parts.findIndex((p) => normalisePhone(p) !== null)
    if (phoneAt === -1) {
      problems.push({ line: i + 1, text: line, problem: "No valid phone number" })
      return
    }
    const phone = normalisePhone(parts[phoneAt])!
    const rest = parts.filter((_, j) => j !== phoneAt)
    const name = rest[0]?.slice(0, 80) ?? ""
    if (!name) {
      problems.push({ line: i + 1, text: line, problem: "No name" })
      return
    }
    if (seen.has(phone)) {
      problems.push({ line: i + 1, text: line, problem: "Same number as an earlier line" })
      return
    }
    seen.add(phone)
    const after = rest.slice(1)
    if (extra === "context") {
      contacts.push({
        name,
        phone,
        tags: [],
        context: after.join(", ").slice(0, 2000) || null,
      })
      return
    }
    const tags = after
      .flatMap((p) => p.split(/[;|]/))
      .map((t) => t.trim().slice(0, 40))
      .filter(Boolean)
    contacts.push({ name, phone, tags: [...new Set(tags)].slice(0, 10), context: null })
  })

  return { contacts, problems }
}
