'use client'

import type { CSSProperties } from 'react'
import { useBrands } from '@/hooks/use-brands'
import { brandFor, brandInk, type Brand } from '@/lib/brands'
import type { Entry } from '@/lib/types'
import { cn } from '@/lib/utils'

const SIZES = { sm: 'size-9 rounded-[10px] text-sm', md: 'size-10 rounded-[11px] text-base', lg: 'size-14 rounded-2xl text-xl', xl: 'size-[72px] rounded-[20px] text-[28px]' } as const

export function useEntryBrand(entry: Pick<Entry, 'icon' | 'url' | 'title' | 'category'>): Brand | null {
  return brandFor(entry, useBrands())
}

/** The login's service icon on its brand colour, or its first letter when no icon matches. */
export function BrandTile({ entry, size = 'md', glow = false, className }: { entry: Pick<Entry, 'icon' | 'url' | 'title' | 'category'>; size?: keyof typeof SIZES; glow?: boolean; className?: string }) {
  const brand = useEntryBrand(entry)
  if (!brand) return <span aria-hidden="true" className={cn('brand-tile flex shrink-0 items-center justify-center bg-secondary font-semibold text-foreground', SIZES[size], className)}>{[...entry.title.trim()][0]?.toUpperCase() ?? '?'}</span>
  const style = { '--brand': `#${brand.hex}`, background: `#${brand.hex}`, color: brandInk(brand.hex) } as CSSProperties
  return <span aria-hidden="true" data-glow={glow || undefined} className={cn('brand-tile flex shrink-0 items-center justify-center', SIZES[size], className)} style={style}>
    <BrandGlyph slug={brand.slug} className="size-[52%]" />
  </span>
}

/** One brand icon from the offline library, drawn in the current text colour. */
export function BrandGlyph({ slug, className }: { slug: string; className?: string }) {
  return <span aria-hidden="true" className={cn('brand-glyph block', className)} style={{ '--glyph': `url(/brands/i/${slug}.svg)` } as CSSProperties} />
}
