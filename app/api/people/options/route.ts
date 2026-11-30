import { NextRequest } from "next/server"
import { withSession, respond } from "@/server/api-handler"
import { listPeopleOptions } from "@/features/employees/server/people-options.queries"

// Colleagues for the project, client, campaign and lead pickers: id, name, code, designation and
// photo only. Any one of employee:read, project:write, project:view_all or client:write (checked
// by the service), so a Project Controller can pick people without the HR directory.
// ?search=<name or code>&limit=<1-500, default 20>
export const GET = withSession(async (req: NextRequest, _ctx, session) =>
  respond(await listPeopleOptions(Object.fromEntries(req.nextUrl.searchParams), session)),
)
