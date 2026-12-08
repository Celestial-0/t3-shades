"use client"

import type { ComponentProps } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

type SiteNavLinkProps = Omit<
  ComponentProps<typeof Link>,
  "href" | "aria-current"
> & {
  href: string
}

export function SiteNavLink({ href, ...props }: SiteNavLinkProps) {
  const pathname = usePathname()
  const current = pathname.replace(/\/$/, "") === href.replace(/\/$/, "")

  return (
    <Link {...props} href={href} aria-current={current ? "page" : undefined} />
  )
}
