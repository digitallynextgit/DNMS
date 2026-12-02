"use client"

import { useMemo, useState } from "react"
import {
  Plug,
  IndianRupee,
  Eye,
  MousePointerClick,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  Users,
  ExternalLink,
  LayoutDashboard,
  Target,
  Gauge,
  CalendarDays,
  ListChecks,
  ClipboardList,
} from "lucide-react"
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { TabsBar } from "@/components/shared/tabs-bar"
import { IntegrationDialog } from "./integration-tab"
import { StatCard } from "@/components/shared/stat-card"
import { DataTable, type DataTableColumn } from "@/components/shared/data-table"
import { TableSearch } from "@/components/shared/table-search"
import { TableViewMenu } from "@/components/shared/table-view-menu"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { ListSkeleton } from "@/components/shared/loading-skeleton"
import { TONE } from "@/lib/constants"
import { CHART_TOOLTIP_STYLE, CHART_TOOLTIP_LABEL_STYLE } from "@/lib/chart-theme"
import { FacebookIcon, inr, compact, CAMPAIGN_STATUS_COLORS, SHOPIFY_GREEN } from "./meta-shared"
import { InsightsRangeBar, useInsightsRange } from "./insights-range"
import { ShopifyInsights } from "./shopify-insights"
import { MetricsTab } from "@/features/metrics"
import { GrowthReviewTab } from "@/features/growth-review"
import { WebChecklistTab } from "./web-checklist-tab"
import { useProjectIntegration, useSyncMeta } from "../hooks/use-integration"
import {
  AnalyticsCalendars,
  AnalyticsGoals,
  AnalyticsOverview,
  AnalyticsPeople,
} from "./project-analytics"

export function InsightsTab({ projectId, canManage }: { projectId: string; canManage: boolean }) {
  const [connections, setConnections] = useState(false)
  return (
    <Tabs defaultValue="overview" className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabsBar
          spacing="none"
          variant="underline"
          className="w-auto flex-1"
          items={[
            { value: "overview", label: "Overview", icon: LayoutDashboard },
            { value: "goals", label: "Goals & growth", icon: Target },
            { value: "metrics", label: "Metrics", icon: Gauge },
            { value: "growth-review", label: "Growth review", icon: ClipboardList },
            { value: "people", label: "Teams & people", icon: Users },
            { value: "calendars", label: "Calendars", icon: CalendarDays },
            { value: "meta", label: "Meta Ads", icon: MetaAdsIcon },
            { value: "shopify", label: "Shopify", icon: ShopifyTabIcon },
            { value: "web-checklist", label: "Web analytics checklist", icon: ListChecks },
          ]}
        />
        <Button variant="outline" className="gap-1.5" onClick={() => setConnections(true)}>
          <Plug className="h-3.5 w-3.5" /> Connections
        </Button>
      </div>
      <TabsContent value="overview">
        <AnalyticsOverview projectId={projectId} canManage={canManage} />
      </TabsContent>
      <TabsContent value="goals">
        <AnalyticsGoals projectId={projectId} canManage={canManage} />
      </TabsContent>
      <TabsContent value="metrics">
        <MetricsTab projectId={projectId} />
      </TabsContent>
      <TabsContent value="growth-review">
        <GrowthReviewTab projectId={projectId} />
      </TabsContent>
      <TabsContent value="people">
        <AnalyticsPeople projectId={projectId} />
      </TabsContent>
      <TabsContent value="calendars">
        <AnalyticsCalendars projectId={projectId} />
      </TabsContent>
      <TabsContent value="meta">
        <MetaInsights projectId={projectId} canManage={canManage} />
      </TabsContent>
      <TabsContent value="shopify">
        <ShopifyInsights projectId={projectId} canManage={canManage} />
      </TabsContent>
      <TabsContent value="web-checklist">
        <WebChecklistTab projectId={projectId} />
      </TabsContent>
      <IntegrationDialog
        projectId={projectId}
        canManage={canManage}
        open={connections}
        onOpenChange={setConnections}
      />
    </Tabs>
  )
}

/** Meta blue is part of the platform's identity, so the tab icon keeps it. */
function MetaAdsIcon() {
  return <FacebookIcon className="text-[#1877F2]" />
}

function ShopifyTabIcon() {
  return <ShoppingBag style={{ color: SHOPIFY_GREEN }} />
}

const CAMPAIGN_STATUSES = [
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "completed", label: "Completed" },
] as const

function MetaInsights({ projectId, canManage }: { projectId: string; canManage: boolean }) {
  const rangeState = useInsightsRange()
  const { rangeKey } = rangeState
  const { data, isLoading } = useProjectIntegration(projectId, rangeState.range)
  const sync = useSyncMeta(projectId)

  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<"all" | string>("all")

  const allCampaigns = data?.topCampaigns ?? []
  const q = search.trim().toLowerCase()
  // Biggest spend first until someone sorts by a column heading.
  const filtered = useMemo(
    () =>
      allCampaigns
        .filter(
          (c) =>
            (statusFilter === "all" || c.status === statusFilter) &&
            (!q || c.name.toLowerCase().includes(q)),
        )
        .sort((a, b) => b.spend - a.spend),
    [allCampaigns, statusFilter, q],
  )

  if (isLoading && !data) return <ListSkeleton rows={3} height="h-24" />

  if (!data?.connected) {
    return (
      <EmptyState
        compact
        icon={ExternalLink}
        title="Meta Ads isn't connected."
        description="Connect it in the Integration tab to see performance here."
      />
    )
  }

  const t = data.totals
  const columns: DataTableColumn<(typeof allCampaigns)[number]>[] = [
    {
      header: "Campaign",
      sortValue: (c) => c.name,
      className: "max-w-[320px] truncate",
      cell: (c) => (
        <span className="font-medium" title={c.name}>
          {c.name}
        </span>
      ),
    },
    {
      header: "Status",
      sortValue: (c) => c.status,
      cell: (c) => (
        <StatusBadge
          status={c.status}
          colorMap={CAMPAIGN_STATUS_COLORS}
          size="xs"
          fallbackColor={TONE.neutral}
        />
      ),
    },
    {
      header: "Spend",
      align: "right",
      className: "tabular-nums",
      sortValue: (c) => c.spend,
      cell: (c) => inr(c.spend),
    },
    {
      header: "Impr.",
      align: "right",
      className: "tabular-nums",
      sortValue: (c) => c.impressions,
      cell: (c) => c.impressions.toLocaleString("en-IN"),
    },
    {
      header: "Clicks",
      align: "right",
      className: "tabular-nums",
      sortValue: (c) => c.clicks,
      cell: (c) => c.clicks.toLocaleString("en-IN"),
    },
    {
      header: "Purchases",
      align: "right",
      className: "tabular-nums",
      sortValue: (c) => c.purchases,
      cell: (c) => c.purchases,
    },
    {
      header: "ROAS",
      align: "right",
      className: "tabular-nums",
      sortValue: (c) => c.roas,
      cell: (c) => c.roas.toFixed(2) + "x",
    },
  ]
  const statusViews = [
    { value: "all", label: "All", count: allCampaigns.length },
    ...CAMPAIGN_STATUSES.map((s) => ({
      value: s.value,
      label: s.label,
      count: allCampaigns.filter((c) => c.status === s.value).length,
    })),
  ]

  return (
    <div className="space-y-4">
      <InsightsRangeBar
        state={rangeState}
        lastSyncedAt={data.lastSyncedAt}
        canManage={canManage}
        onSync={() => sync.mutate(undefined)}
        syncing={sync.isPending}
      />

      {data.lastSyncError && (
        <p className="text-destructive text-xs">Last sync error: {data.lastSyncError}</p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard title="Spend" value={inr(t.spend)} icon={IndianRupee} loading={isLoading} />
        <StatCard
          title="Impressions"
          value={compact(t.impressions)}
          icon={Eye}
          loading={isLoading}
        />
        <StatCard
          title="Clicks"
          value={compact(t.clicks)}
          description={`${t.ctr.toFixed(2)}% CTR`}
          icon={MousePointerClick}
          loading={isLoading}
        />
        <StatCard title="Reach" value={compact(t.reach)} icon={Users} loading={isLoading} />
        <StatCard
          title="Purchases"
          value={String(t.purchases)}
          icon={ShoppingCart}
          loading={isLoading}
        />
        <StatCard
          title="Purchase value"
          value={inr(t.purchaseValue)}
          icon={IndianRupee}
          loading={isLoading}
        />
        <StatCard
          title="ROAS"
          value={t.roas.toFixed(2) + "x"}
          icon={TrendingUp}
          iconColor={t.roas >= 1 ? "text-green-600" : "text-red-500"}
          iconBg={t.roas >= 1 ? "bg-green-500/10" : "bg-red-500/10"}
          loading={isLoading}
        />
        <StatCard
          title="Avg CPC"
          value={t.clicks > 0 ? inr(t.spend / t.clicks) : "-"}
          icon={IndianRupee}
          loading={isLoading}
        />
      </div>

      {data.daily.length > 0 && (
        <Card>
          <CardContent className="p-4">
            <p className="text-muted-foreground mb-3 text-xs font-medium tracking-wider uppercase">
              Spend vs purchase value
            </p>
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={data.daily} margin={{ left: 4, right: 8, top: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="gSpend" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#3b82f6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => String(d).slice(5)}
                  fontSize={11}
                  stroke="currentColor"
                  className="text-muted-foreground"
                />
                <YAxis
                  tickFormatter={(v) => compact(Number(v))}
                  fontSize={11}
                  stroke="currentColor"
                  className="text-muted-foreground"
                  width={44}
                />
                {/* No itemStyle: the two areas are told apart by colour alone. */}
                <Tooltip
                  formatter={(v, n) => [inr(Number(v)), n === "spend" ? "Spend" : "Purchase value"]}
                  contentStyle={CHART_TOOLTIP_STYLE}
                  labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                />
                <Area
                  type="monotone"
                  dataKey="spend"
                  stroke="#3b82f6"
                  fill="url(#gSpend)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="purchaseValue"
                  stroke="#10b981"
                  fill="url(#gRev)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {allCampaigns.length === 0 ? (
        <EmptyState
          compact
          icon={ExternalLink}
          title="No campaign data yet."
          description="Click Sync now to pull the latest from Meta."
        />
      ) : (
        // Name + index in the unfiltered list: Meta names can repeat, and ticks survive a filter change.
        <DataTable
          tableId="meta-campaigns"
          exportName="meta-campaigns"
          itemLabel="campaign"
          columns={columns}
          rows={filtered}
          rowKey={(c) => `${c.name}|${allCampaigns.indexOf(c)}`}
          showSerial
          minWidth="min-w-[760px]"
          pageKey={`${rangeKey}|${statusFilter}|${q}`}
          toolbar={
            <>
              <TableViewMenu
                label="Status"
                value={statusFilter}
                options={statusViews}
                onChange={setStatusFilter}
              />
              <TableSearch
                value={search}
                onChange={setSearch}
                placeholder="Search campaigns"
                label="Search campaigns by name"
              />
            </>
          }
          empty="No campaigns match these filters."
        />
      )}
    </div>
  )
}
