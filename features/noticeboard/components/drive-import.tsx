"use client"

/** Photo Gallery "Import from Google Drive": the dialog that starts an import, and the banner on
 *  the album page while it runs. The copying itself happens on the server (scheduler). */

import * as React from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  Ban,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  FolderInput,
  FolderOpen,
  Info,
  TriangleAlert,
  X,
} from "lucide-react"

import { apiFetch } from "@/lib/api-fetch"
import { useTenantPath } from "@/components/tenant-link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/shared/spinner"
import { DateField } from "@/components/shared/date-field"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import {
  MAX_FOLDER_DEPTH,
  MAX_IMPORT_FILES,
  importPercent,
  importResultLine,
  isImportActive,
  pluralize,
} from "../lib/gallery-import"

interface Availability {
  /** False for a company without Drive: the button is hidden. */
  available: boolean
  connected: boolean
  connectedEmail: string | null
  message: string | null
}

interface Preview {
  folderId: string
  folderName: string
  imageCount: number
  skippedCount: number
  tooLargeCount: number
  subfolderCount: number
  includeSubfolders: boolean
  truncated: boolean
  connectedEmail: string
}

/** GET /api/gallery/albums/[albumId] latestImport: counters only, visible to everyone, sent while
 *  the import runs and for a week after it ends. */
export interface LatestImport {
  id: string
  status: string
  folderName: string
  total: number
  imported: number
  skipped: number
  failed: number
  unsupported: number
  truncated: boolean
  error: string | null
  createdAt: string
  finishedAt: string | null
}

interface ImportStatusView extends LatestImport {
  remaining: number
  problems: { name: string; status: string; error: string | null }[]
}

const JSON_HEADERS = { "Content-Type": "application/json" }
/** Re-read the photo grid at most this often while photos arrive. */
const ALBUM_REFRESH_MS = 6_000

const dismissKey = (id: string) => `dnms:gallery-import-dismissed:${id}`

function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange)
  return () => document.removeEventListener("visibilitychange", onChange)
}

/** False while the tab is in the background. */
function usePageVisible(): boolean {
  return React.useSyncExternalStore(
    subscribeVisibility,
    () => !document.hidden,
    () => true,
  )
}

function readDismissed(id: string): boolean {
  try {
    return window.localStorage.getItem(dismissKey(id)) === "1"
  } catch {
    return false
  }
}

function writeDismissed(id: string): void {
  try {
    window.localStorage.setItem(dismissKey(id), "1")
  } catch {
    // Private mode or blocked storage: it just shows again next time.
  }
}

/** "3 files will be left out: ..." for the preview, or null when nothing is. */
function leftOutLine(p: Preview): string | null {
  const other = p.skippedCount - p.tooLargeCount
  if (p.skippedCount === 0) return null
  if (other === 0) {
    return `${pluralize(p.tooLargeCount, "photo")} larger than 25 MB will be left out.`
  }
  const kinds = "not JPG, PNG, WEBP or GIF (for example HEIC, RAW or videos)"
  if (p.tooLargeCount === 0) {
    return `${pluralize(other, "file")} ${other === 1 ? "is" : "are"} ${kinds} and will be left out.`
  }
  return `${pluralize(p.skippedCount, "file")} will be left out: ${other} ${kinds}, ${p.tooLargeCount} larger than 25 MB.`
}

/** "Import from Google Drive" next to "New album". Hidden where the company has no Drive. */
export function DriveImportButton() {
  const [open, setOpen] = React.useState(false)
  const { data } = useQuery({
    queryKey: ["gallery", "drive-import", "availability"],
    queryFn: async () =>
      (await apiFetch<{ data: { data: Availability } }>("/api/gallery/drive-import")).data.data,
    staleTime: 5 * 60_000,
  })

  if (!data?.available) return null
  return (
    <>
      <Button variant="outline" className="gap-1.5" onClick={() => setOpen(true)}>
        <FolderInput className="h-4 w-4" />
        Import from Google Drive
      </Button>
      {open && <DriveImportDialog availability={data} onClose={() => setOpen(false)} />}
    </>
  )
}

function DriveImportDialog({
  availability,
  onClose,
}: {
  availability: Availability
  onClose: () => void
}) {
  const router = useRouter()
  const tp = useTenantPath()
  const queryClient = useQueryClient()

  const [url, setUrl] = React.useState("")
  const [includeSubfolders, setIncludeSubfolders] = React.useState(false)
  const [preview, setPreview] = React.useState<Preview | null>(null)
  /** From the last good check of this link; the subfolder switch shows only when there are some. */
  const [subfolderCount, setSubfolderCount] = React.useState(0)
  const [checkError, setCheckError] = React.useState<string | null>(null)
  const [title, setTitle] = React.useState("")
  // Until the person types a name, each check fills in the folder's.
  const [titleEdited, setTitleEdited] = React.useState(false)
  const [eventDate, setEventDate] = React.useState("")
  const [description, setDescription] = React.useState("")
  // Only the latest check may set the preview; an edit to the link outdates any in flight.
  const checkSeq = React.useRef(0)

  const check = useMutation({
    mutationFn: async (vars: { url: string; includeSubfolders: boolean; seq: number }) =>
      (
        await apiFetch<{ data: { data: Preview } }>("/api/gallery/drive-import/preview", {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ url: vars.url, includeSubfolders: vars.includeSubfolders }),
        })
      ).data.data,
    onSuccess: (p, vars) => {
      if (vars.seq !== checkSeq.current) return
      setPreview(p)
      setSubfolderCount(p.subfolderCount)
      setCheckError(null)
      if (!titleEdited) setTitle(p.folderName.slice(0, 150))
    },
    onError: (e: Error, vars) => {
      if (vars.seq !== checkSeq.current) return
      setPreview(null)
      setCheckError(e.message)
    },
  })

  const runCheck = (withSubfolders: boolean) => {
    if (!url.trim()) return
    checkSeq.current += 1
    setCheckError(null)
    check.mutate({ url: url.trim(), includeSubfolders: withSubfolders, seq: checkSeq.current })
  }

  const start = useMutation({
    mutationFn: async () =>
      (
        await apiFetch<{
          data: { data: { albumId: string; slug: string; importId: string; total: number } }
        }>("/api/gallery/drive-import", {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({
            url: url.trim(),
            includeSubfolders,
            title,
            description,
            eventDate,
          }),
        })
      ).data.data,
    onSuccess: (r) => {
      toast.success(
        `Importing ${pluralize(r.total, "photo")}. It carries on even if you leave the page.`,
      )
      queryClient.invalidateQueries({ queryKey: ["gallery", "albums"] })
      onClose()
      router.push(tp(`/gallery/${r.slug}`))
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const checking = check.isPending
  const busy = checking || start.isPending
  const leftOut = preview ? leftOutLine(preview) : null
  const canImport = !!preview && preview.imageCount > 0 && title.trim().length >= 2 && !busy

  return (
    <Dialog open onOpenChange={(o) => !o && !start.isPending && onClose()}>
      <DialogContent className="max-w-lg lg:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-sm">Import from Google Drive</DialogTitle>
          <DialogDescription className="text-xs">
            Copies the photos in a Drive folder into a new album. Videos and other files are left
            out.
          </DialogDescription>
        </DialogHeader>

        {!availability.connected ? (
          <p className="text-muted-foreground bg-muted/40 rounded-sm border p-3 text-sm">
            {availability.message}
          </p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label required htmlFor="drive-import-link" className="text-xs">
                Google Drive folder link
              </Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="drive-import-link"
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value)
                    // A different link needs a fresh check.
                    checkSeq.current += 1
                    setPreview(null)
                    setSubfolderCount(0)
                    setCheckError(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault()
                      runCheck(includeSubfolders)
                    }
                  }}
                  placeholder="https://drive.google.com/drive/folders/..."
                  className="h-9 text-sm"
                  disabled={start.isPending}
                />
                <Button
                  variant="outline"
                  loading={checking}
                  disabled={!url.trim() || start.isPending}
                  onClick={() => runCheck(includeSubfolders)}
                >
                  Check folder
                </Button>
              </div>
              {checkError && <p className="text-destructive text-xs">{checkError}</p>}
              <p className="text-muted-foreground flex items-start gap-1.5 text-xs">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  DNMS opens the folder as{" "}
                  <span className="text-foreground font-medium">{availability.connectedEmail}</span>
                  . Share the folder with that account (Viewer is enough), or set it to &quot;Anyone
                  with the link&quot;.
                </span>
              </p>
            </div>

            {preview && (
              <div
                className={cn(
                  "bg-muted/40 space-y-1 rounded-sm border p-3",
                  checking && "opacity-60",
                )}
              >
                <p className="flex min-w-0 items-center gap-2 text-sm font-medium">
                  <FolderOpen className="text-muted-foreground h-4 w-4 shrink-0" />
                  <span className="truncate">{preview.folderName}</span>
                </p>
                <p className="text-sm">
                  {preview.imageCount > 0
                    ? `${pluralize(preview.imageCount, "photo")} to import`
                    : "No JPG, PNG, WEBP or GIF photos found"}
                  {preview.includeSubfolders && preview.subfolderCount > 0
                    ? ", subfolders included"
                    : ""}
                </p>
                {leftOut && <p className="text-muted-foreground text-xs">{leftOut}</p>}
                {!preview.includeSubfolders && preview.subfolderCount > 0 && (
                  <p className="text-muted-foreground text-xs">
                    It has {pluralize(preview.subfolderCount, "folder")} inside. Turn on Include
                    subfolders to import their photos too.
                  </p>
                )}
                {preview.truncated && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    The folder holds more than one import takes. Only the first{" "}
                    {MAX_IMPORT_FILES.toLocaleString("en-IN")} photos
                    {preview.includeSubfolders
                      ? `, from up to ${MAX_FOLDER_DEPTH} levels of subfolders,`
                      : ""}{" "}
                    are imported.
                  </p>
                )}
              </div>
            )}

            {/* Outside the preview, so a failed re-check can still be switched back. */}
            {subfolderCount > 0 && (
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <Label htmlFor="drive-import-subfolders" className="text-xs">
                    Include subfolders
                  </Label>
                  <p className="text-muted-foreground text-xs">
                    Photos from the folders inside it go into the same album.
                  </p>
                </div>
                <Switch
                  id="drive-import-subfolders"
                  checked={includeSubfolders}
                  disabled={busy}
                  onCheckedChange={(v) => {
                    setIncludeSubfolders(v)
                    // The count depends on it, so check again.
                    runCheck(v)
                  }}
                />
              </div>
            )}

            {preview && (
              <>
                <div className="space-y-1.5">
                  <Label required htmlFor="drive-import-title" className="text-xs">
                    Album name
                  </Label>
                  <Input
                    id="drive-import-title"
                    value={title}
                    maxLength={150}
                    onChange={(e) => {
                      setTitle(e.target.value)
                      setTitleEdited(true)
                    }}
                    className="h-9 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Event date</Label>
                  <DateField value={eventDate} onChange={setEventDate} modal />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="drive-import-description" className="text-xs">
                    Description
                  </Label>
                  <Textarea
                    id="drive-import-description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                    maxLength={1000}
                    className="text-sm"
                  />
                </div>
              </>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={start.isPending}>
            {availability.connected ? "Cancel" : "Close"}
          </Button>
          {availability.connected && (
            <Button disabled={!canImport} loading={start.isPending} onClick={() => start.mutate()}>
              {preview && preview.imageCount > 0
                ? `Import ${pluralize(preview.imageCount, "photo")}`
                : "Import photos"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The album's Drive import: live progress while it runs (everyone), then a summary with the files
 * that didn't come in (gallery:write, for a week, dismissible). Writers poll the import every 3s;
 * the album itself is re-read as photos arrive.
 */
export function AlbumImportBanner({
  summary,
  canManage,
  onPhotosChanged,
}: {
  summary: LatestImport
  canManage: boolean
  onPhotosChanged: () => void
}) {
  const [stopping, setStopping] = React.useState(false)
  const [showProblems, setShowProblems] = React.useState(false)
  // Client-only: the banner first renders after the album loads in the browser. The parent keys
  // this component by import id, so a newer import starts undismissed.
  const [dismissed, setDismissed] = React.useState(() => readDismissed(summary.id))

  const { data: status, refetch } = useQuery({
    queryKey: ["gallery", "drive-import", summary.id],
    queryFn: async () =>
      (
        await apiFetch<{ data: { data: ImportStatusView } }>(
          `/api/gallery/drive-import/${summary.id}`,
        )
      ).data.data,
    enabled: canManage,
    refetchInterval: (q) =>
      isImportActive(q.state.data?.status ?? summary.status) ? 3_000 : false,
    // Keep polling in a background tab, or the bar freezes until you come back.
    refetchIntervalInBackground: true,
  })

  // Refresh the photo grid as the count grows (throttled), and once more when the import ends.
  // Not in a background tab: the counters keep moving there, and the grid catches up on return.
  const pageVisible = usePageVisible()
  const lastRefresh = React.useRef({ imported: summary.imported, status: summary.status, at: 0 })
  React.useEffect(() => {
    if (!status || !pageVisible) return
    const last = lastRefresh.current
    const ended = status.status !== last.status
    const grew = status.imported > last.imported && Date.now() - last.at >= ALBUM_REFRESH_MS
    if (ended || grew) {
      lastRefresh.current = { imported: status.imported, status: status.status, at: Date.now() }
      onPhotosChanged()
    }
  }, [status, pageVisible, onPhotosChanged])

  const cancel = useMutation({
    mutationFn: () => apiFetch(`/api/gallery/drive-import/${summary.id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Import stopped. Photos already copied stay in the album.")
      setStopping(false)
      refetch()
      onPhotosChanged()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const view: LatestImport = status ?? summary
  const active = isImportActive(view.status)
  const settled = view.imported + view.skipped + view.failed
  const percent = importPercent(view)

  if (active) {
    // No live region: the figures change every few seconds for hours, and would be read out each time.
    return (
      <div className="bg-card space-y-3 rounded-sm border p-4">
        {/* On a phone the percent and Stop import drop below the title rather than overlap it. */}
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 sm:flex-nowrap">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <Spinner size="sm" className="text-muted-foreground shrink-0" />
            <span className="font-medium sm:shrink-0">Importing from Google Drive</span>
            <span className="text-muted-foreground hidden truncate sm:inline">
              {view.folderName}
            </span>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-3">
            <span className="text-sm font-semibold tabular-nums">{percent}%</span>
            {canManage && (
              <Button variant="outline" onClick={() => setStopping(true)}>
                Stop import
              </Button>
            )}
          </div>
        </div>
        <Progress
          value={percent}
          indeterminate={view.status === "QUEUED" && settled === 0}
          aria-label="Google Drive import progress"
        />
        <p className="text-muted-foreground text-xs tabular-nums">
          {view.status === "QUEUED" && settled === 0
            ? "Starting..."
            : `${settled.toLocaleString("en-IN")} of ${pluralize(view.total, "photo")} done.`}{" "}
          You can leave this page; the import carries on.
        </p>

        <ConfirmDialog
          open={stopping}
          onOpenChange={(o) => !o && setStopping(false)}
          title="Stop this import?"
          description="Photos already copied stay in the album. The rest are not imported."
          confirmLabel="Stop import"
          variant="destructive"
          isLoading={cancel.isPending}
          onConfirm={() => cancel.mutate()}
        />
      </div>
    )
  }

  // Finished: only gallery:write sees the summary, until dismissed (the album stops sending
  // latestImport a week after the import ends).
  if (!canManage || dismissed) return null

  const problems = status?.problems ?? []
  const clean = view.status === "DONE" && view.failed === 0 && !view.error
  const headline =
    view.status === "CANCELLED"
      ? "Google Drive import stopped"
      : view.status === "FAILED"
        ? "Google Drive import could not finish"
        : clean
          ? "Imported from Google Drive"
          : "Imported from Google Drive, with some problems"
  const Icon = view.status === "CANCELLED" ? Ban : clean ? CircleCheck : TriangleAlert

  return (
    <div className="bg-card space-y-2 rounded-sm border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <Icon
            className={cn(
              "mt-0.5 h-4 w-4 shrink-0",
              view.status === "CANCELLED"
                ? "text-muted-foreground"
                : clean
                  ? "text-green-600 dark:text-green-400"
                  : "text-amber-600 dark:text-amber-400",
            )}
          />
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-medium">{headline}</p>
            <p className="text-muted-foreground text-xs">
              {importResultLine(view)}
              {view.total > settled
                ? ` · ${(view.total - settled).toLocaleString("en-IN")} not imported`
                : ""}
            </p>
            {view.error && <p className="text-destructive text-xs">{view.error}</p>}
            {view.unsupported > 0 && (
              <p className="text-muted-foreground text-xs">
                {pluralize(view.unsupported, "file")} in the folder{" "}
                {view.unsupported === 1 ? "was" : "were"} left out: not JPG, PNG, WEBP or GIF, or
                larger than 25 MB.
              </p>
            )}
            {view.truncated && (
              <p className="text-muted-foreground text-xs">
                The folder held more than one import takes (
                {MAX_IMPORT_FILES.toLocaleString("en-IN")} photos, {MAX_FOLDER_DEPTH} levels of
                subfolders), so some of it was not imported.
              </p>
            )}
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Dismiss"
          className="text-muted-foreground shrink-0"
          onClick={() => {
            writeDismissed(view.id)
            setDismissed(true)
          }}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {problems.length > 0 && (
        <div className="pl-6">
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs"
            aria-expanded={showProblems}
            onClick={() => setShowProblems((v) => !v)}
          >
            {showProblems ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
            {showProblems ? "Hide" : "Show"} {pluralize(problems.length, "file")} that didn&apos;t
            come in
          </button>
          {showProblems && (
            <ul className="mt-2 max-h-64 divide-y overflow-y-auto rounded-sm border text-xs">
              {problems.map((p, i) => (
                <li
                  key={`${p.name}-${i}`}
                  // Stacked on a phone, so a long reason can't squeeze the file name away.
                  className="flex flex-col gap-0.5 px-3 py-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3"
                >
                  <span className="min-w-0 truncate">{p.name}</span>
                  <span
                    className={cn(
                      "sm:max-w-[60%] sm:shrink-0 sm:text-right",
                      p.status === "FAILED" ? "text-destructive" : "text-muted-foreground",
                    )}
                  >
                    {p.error}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
