"use client"

import { Building2, Calculator } from "lucide-react"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { TabsBar } from "@/components/shared/tabs-bar"
import { useUrlState } from "@/hooks/use-url-state"
import { usePermissions } from "@/features/admin/hooks/use-permissions"
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/constants"
import { CostBoard } from "./cost-board"
import { FixedCostPanel } from "./fixed-cost-panel"

const MONEY_ROLES: string[] = [SYSTEM_ROLES.HR_MANAGER, SYSTEM_ROLES.ADMIN, SYSTEM_ROLES.ADMIN_]

/** Project cost, and (for HR, payroll and admins) the Fixed cost behind it. */
export function CostPage() {
  const { roles, can, isLoading } = usePermissions()
  const [tab, setTab] = useUrlState("tab", "cost")
  // The same rule as the server's canSeeMoney; the server refuses everyone else anyway.
  const money = roles.some((r) => MONEY_ROLES.includes(r)) || can(PERMISSIONS.PAYROLL_WRITE)

  if (isLoading) return null
  if (!money) return <CostBoard />

  return (
    <Tabs value={tab === "fixed" ? "fixed" : "cost"} onValueChange={setTab}>
      <TabsBar
        items={[
          { value: "cost", label: "Project cost", icon: Calculator },
          { value: "fixed", label: "Fixed cost", icon: Building2 },
        ]}
      />
      <TabsContent value="cost">
        <CostBoard />
      </TabsContent>
      <TabsContent value="fixed">
        <FixedCostPanel />
      </TabsContent>
    </Tabs>
  )
}
