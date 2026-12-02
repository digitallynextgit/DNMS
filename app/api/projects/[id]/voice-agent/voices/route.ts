import { respond } from "@/server/api-handler"
import { withProjectManager } from "@/features/projects/server/project-access"
import { listProviderVoices } from "@/features/voice-agent/server/voice-agent.service"

export const GET = withProjectManager(async (req) =>
  respond(await listProviderVoices(req.nextUrl.searchParams.get("provider") ?? "elevenlabs")),
)
