import type { ReactNode } from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import { ArrowDown01Icon } from "@hugeicons/core-free-icons"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { cn } from "@/lib/utils"

/** Shared disclosure styling; Base UI owns expansion, IDs and keyboard activation. */
export function Disclosure({
  title,
  children,
  className,
  contentClassName,
}: {
  title: string
  children: ReactNode
  className?: string
  contentClassName?: string
}) {
  return (
    <Collapsible className={cn("min-w-0", className)}>
      <CollapsibleTrigger
        render={<Button variant="ghost" />}
        className="group/disclosure h-auto min-h-11 w-full justify-between gap-4 px-0 py-2 text-left text-sm leading-6 whitespace-normal hover:bg-transparent hover:text-muted-foreground"
      >
        {title}
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          aria-hidden="true"
          className="size-4 transition-transform group-aria-expanded/disclosure:rotate-180 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsibleContent keepMounted className={contentClassName}>
        {children}
      </CollapsibleContent>
    </Collapsible>
  )
}
