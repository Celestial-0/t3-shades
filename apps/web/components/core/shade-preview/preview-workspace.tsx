import type { ReactNode } from "react"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon"
import ArrowLeft02Icon from "@hugeicons/core-free-icons/ArrowLeft02Icon"
import ArrowRight02Icon from "@hugeicons/core-free-icons/ArrowRight02Icon"
import ArrowUp02Icon from "@hugeicons/core-free-icons/ArrowUp02Icon"
import Attachment01Icon from "@hugeicons/core-free-icons/Attachment01Icon"
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon"
import ChartColumnIcon from "@hugeicons/core-free-icons/ChartColumnIcon"
import CheckmarkCircle02Icon from "@hugeicons/core-free-icons/CheckmarkCircle02Icon"
import Clock01Icon from "@hugeicons/core-free-icons/Clock01Icon"
import CloudUploadIcon from "@hugeicons/core-free-icons/CloudUploadIcon"
import CommandLineIcon from "@hugeicons/core-free-icons/CommandLineIcon"
import Copy01Icon from "@hugeicons/core-free-icons/Copy01Icon"
import Edit01Icon from "@hugeicons/core-free-icons/Edit01Icon"
import FileDiffIcon from "@hugeicons/core-free-icons/FileDiffIcon"
import Folder01Icon from "@hugeicons/core-free-icons/Folder01Icon"
import GitBranchIcon from "@hugeicons/core-free-icons/GitBranchIcon"
import GitPullRequestIcon from "@hugeicons/core-free-icons/GitPullRequestIcon"
import Hammer01Icon from "@hugeicons/core-free-icons/Hammer01Icon"
import ListViewIcon from "@hugeicons/core-free-icons/ListViewIcon"
import Mic01Icon from "@hugeicons/core-free-icons/Mic01Icon"
import MinusSignIcon from "@hugeicons/core-free-icons/MinusSignIcon"
import PanelBottomIcon from "@hugeicons/core-free-icons/PanelBottomIcon"
import PanelLeftIcon from "@hugeicons/core-free-icons/PanelLeftIcon"
import PanelLeftCloseIcon from "@hugeicons/core-free-icons/PanelLeftCloseIcon"
import PanelRightIcon from "@hugeicons/core-free-icons/PanelRightIcon"
import RefreshIcon from "@hugeicons/core-free-icons/RefreshIcon"
import Search01Icon from "@hugeicons/core-free-icons/Search01Icon"
import ServerStack01Icon from "@hugeicons/core-free-icons/ServerStack01Icon"
import Settings01Icon from "@hugeicons/core-free-icons/Settings01Icon"
import ShieldOffIcon from "@hugeicons/core-free-icons/ShieldOffIcon"
import { cn } from "@/lib/utils"

// Read-only adaptation of T3 Code's sidebar, DraftHeroProjectHeading,
// ComposerSurface, ChatComposer, BranchToolbar and ThreadDetailsCard.
// Source: pingdotgg/t3code @ dacdfb101324cd1d2d378937c3bc5782126a4daa.
// Copyright (c) 2026 T3 Tools Inc. MIT; see THIRD_PARTY_NOTICES.md.
// Dimensions use the supplied 1532 × 850 desktop reference (1 px = 0.065274cqw).
function PreviewIcon({
  icon,
  className,
}: {
  icon: IconSvgElement
  className?: string
}) {
  return (
    <HugeiconsIcon
      icon={icon}
      aria-hidden="true"
      strokeWidth={1.75}
      className={cn("size-[1.0444cqw] shrink-0", className)}
    />
  )
}

const threads = [
  { project: "T3 Shades", title: "Refine the gallery previews", done: true },
  { project: "Portfolio", title: "Revamp the portfolio layout", done: true },
  {
    project: "T3 Shades",
    title: "T3 Shades marketplace — plan and implementation",
    time: "1m",
  },
  {
    project: "Design system",
    title: "Components and theme foundations",
    time: "19m",
  },
  {
    project: "Skills",
    title: "Audit against reference libraries",
    time: "19h",
  },
  {
    project: "Workspace",
    title: "Pull the latest project changes",
    time: "1d",
  },
  {
    project: "Workspace",
    title: "Explore the new workspace architecture",
    time: "1d",
  },
  { project: "Research", title: "Review the research notes", time: "1d" },
  { project: "Portfolio", title: "Build the site and studio", time: "1d" },
] as const

function ProjectMark({ name = "T3 Shades" }: { name?: string }) {
  return (
    <span className="flex size-[0.9138cqw] shrink-0 items-center justify-center rounded-[0.1305cqw] bg-(--preview-sidebar-control) text-[0.5875cqw] leading-none font-bold text-primary">
      {name === "T3 Shades" ? "S" : name.slice(0, 1)}
    </span>
  )
}

function PreviewSidebar() {
  return (
    <div
      data-slot="preview-sidebar"
      className="relative flex min-w-0 flex-col border-r-[0.0653cqw] border-(--preview-sidebar-border) bg-sidebar text-sidebar-foreground"
    >
      <div className="flex h-[2.611cqw] shrink-0 items-center gap-[0.7833cqw] px-[1.175cqw]">
        <PreviewIcon
          icon={PanelLeftCloseIcon}
          className="text-(--preview-sidebar-muted)"
        />
        <span className="ml-[0.2611cqw] font-semibold tracking-[-0.025em]">
          T3 Code
        </span>
        <PreviewIcon
          icon={ArrowLeft02Icon}
          className="size-[0.8486cqw] text-(--preview-sidebar-muted)"
        />
        <PreviewIcon
          icon={ArrowRight02Icon}
          className="size-[0.8486cqw] text-(--preview-sidebar-muted) opacity-50"
        />
      </div>
      <div className="flex h-[3.1332cqw] shrink-0 items-center gap-[0.5222cqw] px-[1.0444cqw] text-(--preview-sidebar-muted)">
        <PreviewIcon icon={Search01Icon} />
        <span>Search</span>
        <PreviewIcon icon={Folder01Icon} className="ml-auto" />
        <PreviewIcon icon={Edit01Icon} className="ml-[0.2611cqw]" />
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden [mask-image:linear-gradient(#000_calc(100%-1.5666cqw),transparent)] px-[0.5222cqw]">
        {threads.map((thread) => (
          <div
            key={thread.title}
            className="flex h-[5.482cqw] flex-col justify-center gap-[0.2611cqw] rounded-[0.3916cqw] px-[0.6527cqw] py-[0.5222cqw]"
          >
            <div className="flex items-center gap-[0.3916cqw] text-[0.7833cqw] leading-[1.175cqw] text-(--preview-sidebar-muted)">
              <ProjectMark name={thread.project} />
              <span className="truncate">{thread.project}</span>
              {"done" in thread ? (
                <span className="ml-auto flex items-center gap-[0.2611cqw] text-emerald-500">
                  <PreviewIcon
                    icon={CheckmarkCircle02Icon}
                    className="size-[0.9138cqw]"
                  />
                  Done
                </span>
              ) : (
                <span className="ml-auto tabular-nums">{thread.time}</span>
              )}
            </div>
            <span className="truncate text-[0.9138cqw] leading-[1.3055cqw]">
              {thread.title}
            </span>
            <div className="flex items-center gap-[0.3916cqw] text-[0.7833cqw] leading-[1.0444cqw] text-(--preview-sidebar-muted)">
              <PreviewIcon
                icon={ServerStack01Icon}
                className="size-[0.9138cqw]"
              />
              <span>Local workspace</span>
              <PreviewIcon
                icon={PanelLeftIcon}
                className="ml-auto size-[0.9138cqw]"
              />
            </div>
          </div>
        ))}
      </div>
      <div className="flex h-[2.0888cqw] shrink-0 items-center gap-[1.0444cqw] px-[1.0444cqw] text-(--preview-sidebar-muted)">
        <PreviewIcon icon={Settings01Icon} />
        <PreviewIcon icon={GitPullRequestIcon} />
        <PreviewIcon icon={Clock01Icon} />
        <PreviewIcon icon={ChartColumnIcon} />
        <PreviewIcon icon={RefreshIcon} className="ml-auto" />
      </div>
    </div>
  )
}

function PreviewProjectPanel() {
  return (
    <div
      data-slot="preview-project-panel"
      className="absolute top-[0.7833cqw] right-[0.7833cqw] w-[18.2768cqw] overflow-hidden rounded-[1.0444cqw] border-[0.0653cqw] border-(--preview-toolbar-border) bg-(--preview-overlay)/85 text-foreground shadow-[0_1.0444cqw_2.611cqw_-0.5222cqw_#0004] backdrop-blur-[1.3055cqw]"
    >
      <div className="p-[0.5222cqw]">
        {[
          { icon: ServerStack01Icon, label: "Local workspace", folder: true },
          { icon: CommandLineIcon, label: "Open in editor" },
          { icon: Hammer01Icon, label: "Build Registry Index" },
        ].map(({ icon, label, ...row }) => (
          <div
            key={label}
            className="flex h-[2.0888cqw] items-center gap-[0.6527cqw] px-[0.5222cqw] text-[0.8486cqw] font-medium"
          >
            <PreviewIcon icon={icon} className="text-(--preview-muted)" />
            <span>{label}</span>
            {"folder" in row ? (
              <PreviewIcon
                icon={Folder01Icon}
                className="ml-auto text-(--preview-muted)"
              />
            ) : null}
            <PreviewIcon
              icon={ArrowDown01Icon}
              className={cn(
                "size-[0.7833cqw] text-(--preview-muted)",
                "folder" in row ? "ml-[0.2611cqw]" : "ml-auto"
              )}
            />
          </div>
        ))}
      </div>
      <div className="border-t-[0.0653cqw] border-(--preview-toolbar-border) p-[0.5222cqw]">
        {[
          { icon: GitBranchIcon, label: "main" },
          { icon: CloudUploadIcon, label: "Commit & push" },
          { icon: FileDiffIcon, label: "Changes", changes: true },
        ].map(({ icon, label, ...row }) => (
          <div
            key={label}
            className="flex h-[2.0888cqw] items-center gap-[0.6527cqw] px-[0.5222cqw] text-[0.8486cqw] font-medium"
          >
            <PreviewIcon icon={icon} className="text-(--preview-muted)" />
            <span>{label}</span>
            {"changes" in row ? (
              <span className="ml-auto flex gap-[0.3916cqw] text-[0.7833cqw] tabular-nums">
                <span className="text-emerald-500">+128</span>
                <span className="text-(--preview-muted)">−12</span>
              </span>
            ) : (
              <PreviewIcon
                icon={ArrowDown01Icon}
                className="ml-auto size-[0.7833cqw] text-(--preview-muted)"
              />
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function PreviewComposer() {
  return (
    <div className="mt-[1.3055cqw]">
      <div
        data-slot="preview-composer"
        className="relative flex h-[13.8381cqw] flex-col overflow-hidden rounded-[1.0444cqw] border-[0.0653cqw] border-(--preview-composer-outline) bg-(--preview-raised)/80 text-foreground shadow-(--preview-composer-shadow) backdrop-blur-[1.3055cqw]"
      >
        <div className="px-[1.175cqw] pt-[1.175cqw]">
          <div
            data-slot="preview-attachment"
            className="relative flex size-[4.1775cqw] flex-col gap-[0.2611cqw] overflow-hidden rounded-[0.5222cqw] border-[0.0653cqw] border-black/10 bg-zinc-50 p-[0.5222cqw] text-zinc-700"
          >
            <span className="text-[0.3916cqw] leading-[0.5222cqw] font-semibold">
              T3 Shades
            </span>
            <div className="grid flex-1 grid-cols-[1fr_2fr] gap-[0.2611cqw]">
              <div className="rounded-[0.1305cqw] bg-zinc-200" />
              <div className="flex flex-col gap-[0.2611cqw] pt-[0.2611cqw]">
                <span className="h-[0.1958cqw] bg-zinc-300" />
                <span className="h-[0.1958cqw] w-4/5 bg-zinc-200" />
                <span className="mt-[0.2611cqw] h-[0.7833cqw] rounded-[0.1305cqw] border-[0.0653cqw] border-zinc-200" />
              </div>
            </div>
            <span className="absolute top-[0.2611cqw] right-[0.2611cqw] flex size-[1.5666cqw] items-center justify-center rounded-full bg-zinc-800/70 text-white">
              <PreviewIcon icon={Cancel01Icon} className="size-[0.9138cqw]" />
            </span>
          </div>
          <p className="mt-[0.7833cqw] text-[0.9138cqw] leading-[1.435cqw] whitespace-normal">
            I want you to refine the Shade preview cards and the main preview to
            match this workspace. Keep the layout, spacing, and theme colors
            consistent.
          </p>
          <div className="flex items-center gap-[0.2611cqw] text-[0.9138cqw] leading-[1.3055cqw] text-primary">
            <span className="size-[0.7833cqw] rounded-[0.1958cqw] bg-white/90" />
            <span>reference.png</span>
            <span className="text-[0.6527cqw]">326 KB</span>
          </div>
        </div>
        <div className="mt-auto flex h-[2.611cqw] shrink-0 items-center gap-[0.7833cqw] px-[0.6527cqw] pb-[0.5222cqw] text-(--preview-muted)">
          <PreviewIcon icon={Attachment01Icon} className="ml-[0.3916cqw]" />
          <span className="ml-auto flex items-center gap-[0.3916cqw] text-[0.9138cqw] leading-none">
            <PreviewIcon icon={PanelLeftIcon} className="text-foreground" />
            <span>
              6.1 Sol <span className="text-(--preview-muted)">Extra High</span>
            </span>
          </span>
          <PreviewIcon icon={Mic01Icon} />
          <span
            data-slot="preview-send"
            className="flex size-[2.0888cqw] items-center justify-center rounded-full bg-(--preview-action) text-(--preview-action-foreground)"
          >
            <PreviewIcon icon={ArrowUp02Icon} className="size-[1.0444cqw]" />
          </span>
        </div>
      </div>
      <div className="mt-[0.5222cqw] flex h-[1.5666cqw] items-center gap-[0.3916cqw] px-[0.7833cqw] text-[0.7833cqw] leading-none text-(--preview-muted)">
        <PreviewIcon icon={ServerStack01Icon} className="size-[0.8486cqw]" />
        <span>Local workspace</span>
        <span className="mx-[0.3916cqw] h-[0.7833cqw] w-[0.0653cqw] bg-(--preview-border)" />
        <PreviewIcon icon={Folder01Icon} className="size-[0.8486cqw]" />
        <span>Current checkout</span>
        <PreviewIcon
          icon={GitBranchIcon}
          className="ml-auto size-[0.8486cqw]"
        />
        <span>main</span>
        <PreviewIcon
          icon={ShieldOffIcon}
          className="ml-[0.3916cqw] size-[0.8486cqw]"
        />
        <span>Full access</span>
      </div>
    </div>
  )
}

/** Full desktop composition, scaled uniformly without breakpoint substitutions. */
export function PreviewWorkspace({ children }: { children: ReactNode }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 grid grid-cols-[23.2376%_minmax(0,1fr)] font-(family-name:--font-preview) text-[0.9138cqw] leading-normal font-normal tracking-normal break-normal whitespace-nowrap select-none"
      style={{ WebkitTextSizeAdjust: "none", textSizeAdjust: "none" }}
    >
      <PreviewSidebar />
      <div className="flex min-w-0 flex-col">
        <div
          data-slot="preview-titlebar"
          className="flex h-[2.611cqw] shrink-0 items-center gap-[0.7833cqw] border-b-[0.0653cqw] border-(--preview-toolbar-border) bg-(--preview-toolbar) px-[1.3055cqw] text-(--preview-toolbar-foreground)"
        >
          <ProjectMark />
          <span className="text-(--preview-muted)">T3 Shades</span>
          <span className="text-(--preview-muted)">/</span>
          <span className="font-semibold">New thread</span>
          <span className="ml-auto flex size-[1.8277cqw] items-center justify-center rounded-[0.5222cqw] bg-(--preview-toolbar-control) text-(--preview-toolbar-control-foreground)">
            <PreviewIcon icon={ListViewIcon} className="size-[0.9138cqw]" />
          </span>
          <PreviewIcon
            icon={PanelBottomIcon}
            className="text-(--preview-muted)"
          />
          <PreviewIcon
            icon={PanelRightIcon}
            className="text-(--preview-muted)"
          />
          <PreviewIcon
            icon={MinusSignIcon}
            className="ml-[1.5666cqw] size-[0.8486cqw] text-(--preview-muted)"
          />
          <PreviewIcon
            icon={Copy01Icon}
            className="ml-[1.0444cqw] size-[0.8486cqw] text-(--preview-muted)"
          />
          <PreviewIcon
            icon={Cancel01Icon}
            className="ml-[1.0444cqw] size-[0.9138cqw] text-(--preview-muted)"
          />
        </div>
        <div
          data-slot="preview-conversation"
          className="relative isolate min-h-0 flex-1"
        >
          {children}
          <PreviewProjectPanel />
          <div
            data-slot="preview-draft"
            className="absolute top-[30.8642%] left-[9.6939%] w-[62.585%]"
          >
            <p className="text-center text-[1.9582cqw] leading-[2.35cqw] font-normal tracking-[-0.025em]">
              What should we build in{" "}
              <span className="font-medium">T3 Shades</span>?
            </p>
            <p className="mt-[0.5222cqw] text-center text-[0.9138cqw] leading-[1.3055cqw] text-(--preview-muted)">
              or start without a project
            </p>
            <PreviewComposer />
          </div>
        </div>
      </div>
    </div>
  )
}
