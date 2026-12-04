"use client"

import { Building2, Calculator } from "lucide-react"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { TabsBar } from "@/components/shared/tabs-bar"
import { useUrlState } from "@/hooks/use-url-state"
import { useCanSeeMoney } from "../hooks/use-can-see-money"
import { CostBoard } from "./cost-board"
import { FixedCostPanel } from "./fixed-cost-panel"

/** Project cost, and (for HR, payroll and admins) the Fixed cost behind it. */
export function CostPage() {
  const { money, isLoading } = useCanSeeMoney()
  const [tab, setTab] = useUrlState("tab", "cost")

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
