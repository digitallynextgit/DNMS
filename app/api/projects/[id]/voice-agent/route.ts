import { respond } from "@/server/api-handler"
import { withProjectManager } from "@/features/projects/server/project-access"
import {
  getVoiceAgent,
  saveVoiceAgentSettings,
} from "@/features/voice-agent/server/voice-agent.service"

export const GET = withProjectManager(async (_req, { params }) =>
  respond(await getVoiceAgent(params.id!)),
)

export const PUT = withProjectManager(async (req, { params }, session) =>
  respond(await saveVoiceAgentSettings(params.id!, await req.json(), session)),
)
