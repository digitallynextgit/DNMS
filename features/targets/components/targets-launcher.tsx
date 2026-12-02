"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Target } from "lucide-react"

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useTargetsSummary } from "../hooks/use-targets"

// The popup is its own chunk, fetched when the pointer or focus reaches the button.
const loadDialog = () => import("./targets-dialog")
const TargetsDialog = dynamic(() => loadDialog().then((m) => m.TargetsDialog), { ssr: false })

/** Space the button takes in the corner; the birthday replay pill moves left by it. */
const CORNER_VAR = "--targets-fab-space"
const CORNER_SPACE = "5.5rem"
/** Extra room under every page (the staff layout's <main>), so its last row clears the button. */
const CLEARANCE_VAR = "--targets-fab-clearance"
const CLEARANCE = "4.5rem"

/** The query flag the 8 PM digest's mail and notification link with: it opens the popup. */
const OPEN_PARAM = "targets"

/**
 * Opens the popup when the URL carries ?targets=1, then drops the flag so a refresh or Back
 * doesn't open it again. Its own component, under Suspense, because it reads the search params.
 */
function OpenFromLink({ onOpen }: { onOpen: () => void }) {
  const params = useSearchParams()
  const pathname = usePathname()
  const router = useRouter()
  const flagged = params.get(OPEN_PARAM) === "1"
  React.useEffect(() => {
    if (!flagged) return
    onOpen()
    const rest = new URLSearchParams(params.toString())
    rest.delete(OPEN_PARAM)
    const query = rest.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [flagged, onOpen, params, pathname, router])
  return null
}

/** The floating Targets button, mounted by the staff layout. Nothing shows without a target. */
export function TargetsLauncher() {
  const { data } = useTargetsSummary()
  const [open, setOpen] = React.useState(false)
  // Mounted from the first open on, so closing can animate.
  const [mounted, setMounted] = React.useState(false)
  const hintId = React.useId()
  const visible = data?.visible === true
  const badge = data?.badge ?? 0
  const openPopup = React.useCallback(() => {
    setMounted(true)
    setOpen(true)
  }, [])

  React.useEffect(() => {
    if (!visible) return
    const root = document.documentElement
    root.style.setProperty(CORNER_VAR, CORNER_SPACE)
    root.style.setProperty(CLEARANCE_VAR, CLEARANCE)
    return () => {
      root.style.removeProperty(CORNER_VAR)
      root.style.removeProperty(CLEARANCE_VAR)
    }
  }, [visible])

  if (!visible) return null

  const hint =
    badge > 0
      ? `${badge} ${badge === 1 ? "part has" : "parts have"} no number for today`
      : "Monthly targets and today's numbers"

  return (
    <>
      <TooltipProvider delayDuration={300}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label="My targets"
              aria-describedby={hintId}
              aria-haspopup="dialog"
              onClick={openPopup}
              onPointerEnter={() => void loadDialog()}
              onFocus={() => void loadDialog()}
              className="focus-visible:ring-offset-background fixed right-5 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 flex size-14 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/30 transition-[transform,background-color] duration-150 hover:scale-105 hover:bg-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-95 motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100 md:bottom-5"
            >
              <Target className="size-6" aria-hidden />
              {badge > 0 && (
                <span
                  aria-hidden
                  className="bg-destructive ring-background absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] leading-none font-semibold text-white ring-2"
                >
                  {badge > 99 ? "99+" : badge}
                </span>
              )}
              <span id={hintId} className="sr-only">
                {hint}
              </span>
            </button>
          </TooltipTrigger>
          <TooltipContent side="left">{badge > 0 ? `Targets: ${hint}` : "Targets"}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <React.Suspense fallback={null}>
        <OpenFromLink onOpen={openPopup} />
      </React.Suspense>
      {mounted && <TargetsDialog open={open} onOpenChange={setOpen} />}
    </>
  )
}
