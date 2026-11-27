import "server-only"

import { NextResponse } from "next/server"
import type { ActionResult } from "@/server/action-result"

/** An ActionResult as a response: the service already decided the status on failure. */
export function respond<T>(result: ActionResult<T>, tag: string): NextResponse {
  if (result.ok) return NextResponse.json({ data: result.data })
  if ((result.status ?? 500) >= 500) console.error(`[COST_${tag}]`, result.error, result.details)
  return NextResponse.json(
    { error: result.error, details: result.details },
    { status: result.status ?? 400 },
  )
}
