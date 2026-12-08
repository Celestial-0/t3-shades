import type { ComponentProps, ReactNode } from "react"
import { cva } from "class-variance-authority"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export const ditherButtonVariants = cva(
  [
    "relative isolate h-auto min-h-11 cursor-pointer gap-[0.6em] overflow-hidden rounded-[0.65em] border-0 py-[0.65em] pr-[1em] pl-[1.15em] font-medium tracking-[-0.01em] whitespace-normal",
    "[--dh-dbutton-colour:var(--dh-accent,var(--primary))] [--dh-dbutton-dots:color-mix(in_oklab,var(--dh-dbutton-colour)_82%,var(--dh-on-accent,var(--primary-foreground)))]",
    "bg-[var(--dh-dbutton-colour)] text-[color:var(--dh-on-accent,var(--primary-foreground))] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--dh-dbutton-dots)_55%,transparent),0_1px_2px_rgb(0_0_0/0.2)] hover:bg-[var(--dh-dbutton-colour)]",
    "transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:border-transparent focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.97] active:not-aria-[haspopup]:translate-y-0",
    "before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:bg-[var(--dh-dbutton-dots)] before:content-['']",
    "before:[mask-image:radial-gradient(circle,#000_0.085em,transparent_0.11em),linear-gradient(90deg,transparent_29%,#000_56.5%)] before:mask-intersect before:[mask-size:0.3em_0.3em,200%_100%] before:[mask-position:0_0,0%_0]",
    "before:transition-[mask-position] before:duration-700 before:ease-[cubic-bezier(0.23,1,0.32,1)] hover:before:[mask-position:0_0,50%_0]",
    "[&>svg]:transition-transform [&>svg]:duration-350 [&>svg]:ease-[cubic-bezier(0.23,1,0.32,1)] hover:[&>svg]:translate-x-[0.2em]",
    "motion-reduce:transition-none motion-reduce:before:transition-none motion-reduce:active:scale-100 motion-reduce:[&>svg]:transition-none motion-reduce:hover:[&>svg]:translate-x-0",
  ],
  {
    variants: {
      quiet: {
        true: "bg-[color:var(--dh-raised,var(--card))] text-[color:var(--dh-fg,var(--foreground))] shadow-[0_0_0_0.5px_var(--dh-edge,var(--border)),0_1px_2px_rgb(0_0_0/0.12)] [--dh-dbutton-dots:color-mix(in_srgb,var(--dh-dbutton-colour)_34%,transparent)] hover:bg-[color:var(--dh-raised,var(--card))]",
      },
    },
  }
)

type DitherButtonProps = Omit<
  ComponentProps<typeof Button>,
  "children" | "variant"
> & {
  children: ReactNode
  quiet?: boolean
  arrow?: boolean
}

export function DitherButton({
  children,
  quiet = false,
  arrow = true,
  nativeButton = true,
  type = "button",
  className,
  ...props
}: DitherButtonProps) {
  return (
    <Button
      {...props}
      nativeButton={nativeButton}
      type={nativeButton ? type : undefined}
      data-quiet={quiet ? "" : undefined}
      className={cn(ditherButtonVariants({ quiet }), className)}
    >
      <span className="min-w-0">{children}</span>
      {arrow && (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="size-3.5"
        >
          <path d="M3 8h9.5M8.5 4l4 4-4 4" />
        </svg>
      )}
    </Button>
  )
}
