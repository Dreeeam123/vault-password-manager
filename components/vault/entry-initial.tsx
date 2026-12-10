import type { Entry } from '@/lib/types'
import { BrandTile } from './brand-tile'

export function EntryInitial({ entry }: { entry: Entry }) {
  return <BrandTile entry={entry} />
}
