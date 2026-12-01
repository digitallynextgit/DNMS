import { respond } from "@/server/api-handler"
import { withProjectManager } from "@/features/projects/server/project-access"
import {
  deleteVoiceScript,
  updateVoiceScript,
} from "@/features/voice-agent/server/voice-agent.service"

export const PUT = withProjectManager(async (req, { params }, session) =>
  respond(await updateVoiceScript(params.id!, params.scriptId!, await req.json(), session)),
)

export const DELETE = withProjectManager(async (_req, { params }, session) =>
  respond(await deleteVoiceScript(params.id!, params.scriptId!, session)),
)
