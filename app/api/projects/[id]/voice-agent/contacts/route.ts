import { respond } from "@/server/api-handler"
import { withProjectManager } from "@/features/projects/server/project-access"
import { createVoiceContact } from "@/features/voice-agent/server/voice-agent.service"

export const POST = withProjectManager(async (req, { params }) =>
  respond(await createVoiceContact(params.id!, await req.json()), 201),
)
