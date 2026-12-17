"use client";

import { usePathname } from "next/navigation";

/**
 * Landing section anchors (`#pricing`) work from every public page: on `/` they stay plain
 * in-page anchors, elsewhere they point back to the landing (`/#pricing`).
 */
export function sectionHref(href: string, pathname: string | null): string {
  return href.startsWith("#") && pathname !== "/" ? `/${href}` : href;
}

export function useSectionHref(): (href: string) => string {
  const pathname = usePathname();
  return (href) => sectionHref(href, pathname);
}

export function SectionLink({ href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const toHref = useSectionHref();
  return <a href={toHref(href)} {...props} />;
}
