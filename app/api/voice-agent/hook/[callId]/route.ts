// The voice agent service posts call results here. No session: it checks the shared service key
// and the call's one-time token (see recordCallResult). Public in proxy.ts; hidden from the AI
// connector in features/mcp/server/api-policy.ts.
import { NextResponse, type NextRequest } from "next/server"
import { recordCallResult } from "@/features/voice-agent/server/voice-hook.service"

export async function POST(req: NextRequest, ctx: { params: Promise<{ callId: string }> }) {
  try {
    const { callId } = await ctx.params
    const body = await req.json().catch(() => null)
    const res = await recordCallResult(callId, req.headers.get("authorization"), body)
    return NextResponse.json(res.body, { status: res.status })
  } catch (e) {
    console.error("[VOICE_AGENT_HOOK]", e)
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 })
  }
}
