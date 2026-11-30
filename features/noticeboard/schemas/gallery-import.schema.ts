import { z } from "zod"

const driveLink = z
  .string()
  .trim()
  .min(1, "Paste the link of a Google Drive folder")
  .max(2000, "That link is too long")

/** Blank (no date) or a yyyy-MM-dd day, as the date picker sends it. */
const optionalDay = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid date")
  .optional()
  .or(z.literal(""))

export const drivePreviewSchema = z.object({
  url: driveLink,
  includeSubfolders: z.boolean().default(false),
})
export type DrivePreviewInput = z.input<typeof drivePreviewSchema>

export const driveImportSchema = z.object({
  url: driveLink,
  /** Blank = the folder's name. */
  title: z.string().trim().max(150).optional().or(z.literal("")),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
  eventDate: optionalDay,
  includeSubfolders: z.boolean().default(false),
})
export type DriveImportInput = z.input<typeof driveImportSchema>
