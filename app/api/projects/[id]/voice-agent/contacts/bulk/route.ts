import { respond } from "@/server/api-handler"
import { withProjectManager } from "@/features/projects/server/project-access"
import { bulkAddVoiceContacts } from "@/features/voice-agent/server/voice-agent.service"

export const POST = withProjectManager(async (req, { params }) =>
  respond(await bulkAddVoiceContacts(params.id!, await req.json())),
)
