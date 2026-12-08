"use client"

import { useState } from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import { ArrowDown01Icon } from "@hugeicons/core-free-icons"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  PageTOC,
  PageTOCItems,
  TOCProvider,
  type TableOfContents,
} from "@/components/ui/toc"
import { cn } from "@/lib/utils"

export function DocsTOC({ toc }: { toc: TableOfContents }) {
  const [open, setOpen] = useState(false)

  return (
    <TOCProvider toc={toc} single>
      <Collapsible
        open={open}
        onOpenChange={setOpen}
        render={<nav aria-label="On this page" />}
        className="min-w-0 self-start border-b pb-5 lg:sticky lg:top-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:border-0 lg:pb-0"
      >
        <PageTOC className="gap-0 lg:max-h-[calc(100svh---spacing(16))] lg:gap-3">
          <CollapsibleTrigger
            render={<Button variant="ghost" />}
            className="min-h-11 w-full justify-between px-0 hover:bg-transparent lg:hidden"
          >
            On this page
            <HugeiconsIcon
              icon={ArrowDown01Icon}
              aria-hidden="true"
              className={cn(
                "size-4 transition-transform motion-reduce:transition-none",
                open && "rotate-180"
              )}
            />
          </CollapsibleTrigger>
          <p className="hidden shrink-0 text-sm font-medium lg:block">
            On this page
          </p>
          <CollapsibleContent
            keepMounted
            // CSS keeps desktop links visible in the initial server render.
            hidden={false}
            className={cn("min-h-0 flex-col", open ? "flex" : "hidden lg:flex")}
          >
            <PageTOCItems variant="clerk" />
          </CollapsibleContent>
        </PageTOC>
      </Collapsible>
    </TOCProvider>
  )
}
