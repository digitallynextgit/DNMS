import { respond } from "@/server/api-handler"
import { withProjectManager } from "@/features/projects/server/project-access"
import { createVoiceScript } from "@/features/voice-agent/server/voice-agent.service"

export const POST = withProjectManager(async (req, { params }, session) =>
  respond(await createVoiceScript(params.id!, await req.json(), session), 201),
)
