import { respond } from "@/server/api-handler"
import { withProjectManager } from "@/features/projects/server/project-access"
import { listVoiceCalls, placeVoiceCall } from "@/features/voice-agent/server/voice-agent.service"

export const GET = withProjectManager(async (req, { params }) => {
  const q = req.nextUrl.searchParams
  return respond(
    await listVoiceCalls(params.id!, {
      page: q.get("page"),
      status: q.get("status"),
      mode: q.get("mode"),
    }),
  )
})

export const POST = withProjectManager(async (req, { params }, session) =>
  respond(await placeVoiceCall(params.id!, await req.json(), session)),
)
