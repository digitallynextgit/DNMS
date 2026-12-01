import { respond } from "@/server/api-handler"
import { withProjectManager } from "@/features/projects/server/project-access"
import { getVoiceCall } from "@/features/voice-agent/server/voice-agent.service"

export const GET = withProjectManager(async (_req, { params }) =>
  respond(await getVoiceCall(params.id!, params.callId!)),
)
