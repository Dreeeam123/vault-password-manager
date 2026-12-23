'use client'
import { t } from '@/lib/i18n'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, ChevronLeft, ChevronRight, KeyRound, Plus, Search, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { allTags, backupIsStale, CATEGORIES, messageOf, type Entry } from '@/lib/types'
import { backupNotice } from '@/lib/backup'
import { getHealth } from '@/lib/health'
import { loginPage, selectLogins, type LoginFilters, type LoginSort } from '@/lib/vault-list'
import type { VaultController } from '@/hooks/use-vault'
import { useMediaQuery } from '@/hooks/use-brands'
import { VaultSelect } from './vault-select'
import { LoginList, type Flag, type SwipeActions } from './login-list'
import { copySecret } from '@/lib/clipboard'
import { hapticTrash } from '@/lib/native'
import { TRASH_DAYS } from '@/lib/trash'
import { TrashDialog } from './trash-dialog'
import { ExportDialog } from './export-dialog'
import { BrandTile } from './brand-tile'
import { EntryDetail, type EntryIssues } from './entry-detail'
import type { Preset } from './entry-dialog'
import { STARTER_SERVICES } from '@/lib/presets'
import { morph } from '@/lib/morph'

const initialFilters: LoginFilters = { query: '', favorites: false, category: 'all', tag: 'all', sort: 'modified' }

export function VaultView({ vault, onAdd, onEdit, onHealth, onSettings, onImport, scope = 'all', active = true }: { vault: VaultController; active?: boolean; onSettings?: () => void; onImport: () => void; onAdd: (preset?: Preset) => void; onEdit: (entry: Entry) => void; onHealth: () => void; scope?: 'all' | 'favorites' }) {
  const [filters, setFilters] = useState<LoginFilters>({ ...initialFilters, favorites: scope === 'favorites' })
  useEffect(() => { setFilters(previous => ({ ...previous, favorites: scope === 'favorites', category: 'all' })); setPage(0) }, [scope])
  const [page, setPage] = useState(0)
  // "Later" hides the recovery reminder until the app starts again.
  const [recoveryLater, setRecoveryLater] = useState(() => { try { return sessionStorage.getItem('vault.recoveryLater') === '1' } catch { return false } })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  // The tab stays mounted in the background: close the full-screen sheet when it is left.
  if (!active && sheetOpen) setSheetOpen(false)
  const top = useRef<HTMLDivElement>(null)
  const [trashOpen, setTrashOpen] = useState(false)
  const [backupOpen, setBackupOpen] = useState(false)
  const wide = useMediaQuery('(min-width: 1024px)')
  const data = vault.data!
  const entries = data.entries
  const timeout = data.settings.clipboardTimeout
  const visible = useMemo(() => selectLogins(entries, filters), [entries, filters])
  const current = loginPage(visible, page)
  const favorites = useMemo(() => entries.filter(entry => entry.favorite).sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt)), [entries])
  const categories = useMemo(() => CATEGORIES.filter(category => entries.some(entry => entry.category === category)), [entries])
  const tags = useMemo(() => allTags(entries), [entries])
  const health = useMemo(() => getHealth(entries, Date.now(), data.settings.acceptedReuse), [entries, data.settings.acceptedReuse])
  const flags = useMemo(() => {
    const result = new Map<string, Flag>()
    for (const entry of health.old) result.set(entry.id, 'old')
    for (const entry of health.reused) result.set(entry.id, 'reused')
    for (const entry of health.weak) result.set(entry.id, 'weak')
    return result
  }, [health])
  const filtering = Boolean(filters.query || filters.favorites || filters.category !== 'all' || filters.tag !== 'all')
  // On wide screens the first login opens beside the list, so the detail pane is never empty.
  const selected = entries.find(entry => entry.id === selectedId) ?? (wide ? current.entries[0] : undefined)
  useEffect(() => { if (selectedId && !entries.some(entry => entry.id === selectedId)) { setSelectedId(null); setSheetOpen(false) } }, [entries, selectedId])
  function issuesOf(entry: Entry): EntryIssues {
    const reused = health.reused.some(item => item.id === entry.id) ? entries.filter(other => other.id !== entry.id && other.password && other.password === entry.password) : []
    return { weak: health.weak.some(item => item.id === entry.id), reused, old: health.old.some(item => item.id === entry.id) }
  }
  function updateFilters(patch: Partial<LoginFilters>) { setFilters(previous => ({ ...previous, ...patch })); setPage(0) }
  const pane = useRef<HTMLElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const source = useRef<HTMLElement | null>(null)
  // The icon and title glide from the tapped row into the detail (View Transitions where available).
  function open(entry: Entry, from?: HTMLElement) {
    source.current = from ?? null
    morph(from, () => { setSelectedId(entry.id); if (!wide) setSheetOpen(true) }, () => wide ? pane.current : sheet.current)
  }
  // …and back into the row the sheet was opened from.
  function closeSheet() {
    const row = source.current?.isConnected ? source.current : selected ? document.querySelector<HTMLElement>(`[data-entry-row="${selected.id}"]`) : null
    morph(sheet.current, () => setSheetOpen(false), () => row)
  }
  function turnPage(next: number) { setPage(next); top.current?.scrollIntoView({ block: 'start', behavior: 'instant' }) }
  const toggleFavorite = (entry: Entry) => void vault.saveEntry({ ...entry, favorite: !entry.favorite }).catch(error => toast.error(messageOf(error)))
  const detail = (entry: Entry, onBack?: () => void) => <EntryDetail entry={entry} linked={entry.signIn?.entryId ? entries.find(other => other.id === entry.signIn!.entryId) : undefined} issues={issuesOf(entry)} timeout={timeout} busy={vault.busy} onEdit={() => onEdit(entry)} onToggleFavorite={() => toggleFavorite(entry)} onBack={onBack} />
  const attention = health.affected.size
  // Phones: swipe a row right to copy its password, left to move it to the trash (with Undo).
  const swipe: SwipeActions = {
    onCopy: entry => void copySecret(entry.password, timeout, 'Password'),
    onTrash: entry => vault.deleteEntry(entry.id).then(() => {
      void hapticTrash()
      toast.success(t('Moved to trash. Recoverable for {TRASH_DAYS} days.', { TRASH_DAYS }), { action: { label: t('Undo'), onClick: () => { vault.restoreEntry(entry.id).then(() => toast.success(t('Login restored.')), error => toast.error(messageOf(error))) } } })
    }, error => { toast.error(messageOf(error)); throw error }),
  }

  return <div className="flex flex-col gap-3 lg:grid lg:h-full lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
    <section ref={top} aria-label={t('Logins')} className="pane flex min-w-0 scroll-mt-24 flex-col lg:min-h-0 lg:overflow-hidden">
      <div className="flex flex-col gap-4 lg:p-4 lg:pb-2">
        <div className="flex items-center gap-2">
          <InputGroup className="flex-1 rounded-full">
            <InputGroupInput placeholder={entries.length === 1 ? t('Search 1 login') : t('Search {n} logins', { n: entries.length })} aria-label={t('Search your vault')} value={filters.query} onChange={event => updateFilters({ query: event.target.value })} />
            <InputGroupAddon><Search /></InputGroupAddon>
            {filters.query && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-sm" aria-label={t('Clear search')} onClick={() => updateFilters({ query: '' })}><X /></InputGroupButton></InputGroupAddon>}
          </InputGroup>
          <Button className="size-12 shrink-0 rounded-full p-0 shadow-[0_10px_24px_-12px_var(--primary)] sm:w-auto sm:px-4" aria-label={t('New login')} onClick={() => onAdd()}><Plus className="size-5 sm:size-4" /><span className="hidden sm:inline">{t('New')}</span></Button>
        </div>

        {!filtering && favorites.length > 0 && <section aria-labelledby="pinned-heading" className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1"><h2 id="pinned-heading" className="text-sm font-medium">{t('Pinned')}</h2>{favorites.length > 3 && <button type="button" className="text-sm text-primary hover:underline" onClick={() => updateFilters({ favorites: true, category: 'all' })}>{t('See all')}{' '}{favorites.length}</button>}</div>
          <div className="grid grid-cols-3 gap-2">{favorites.slice(0, 3).map(entry => <button key={entry.id} type="button" onClick={event => open(entry, event.currentTarget)} className="pin-card flex min-w-0 flex-col gap-2.5 rounded-2xl border border-border bg-background/40 p-3 text-left outline-none transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-primary">
            <span data-morph="icon" className="flex self-start"><BrandTile entry={entry} size="sm" /></span><span className="flex min-w-0 flex-col"><span className="truncate text-sm font-medium"><span data-morph="title" className="inline-block max-w-full truncate align-top">{entry.title}</span></span><span className="truncate text-xs text-muted-foreground">{entry.username || entry.category}</span></span>
          </button>)}</div>
        </section>}

        {!filtering && !vault.recoveryEnabled && !recoveryLater && onSettings && <div role="note" className="flex items-center gap-3 rounded-2xl border border-border px-4 py-2.5 text-sm">
          <span className="flex-1">{vault.unlockMethod === 'pin' ? t('No recovery phrase yet. Without it, a forgotten PIN means a lost vault.') : t('No recovery phrase yet. Without it, a forgotten password means a lost vault.')}</span>
          <Button size="sm" className="rounded-full" onClick={onSettings}>{t('Set up')}</Button>
          <Button size="icon-sm" variant="ghost" className="rounded-full" aria-label={t('Remind me later')} onClick={() => { setRecoveryLater(true); try { sessionStorage.setItem('vault.recoveryLater', '1') } catch { /* fine */ } }}><X /></Button>
        </div>}

        {!filtering && attention > 0 && <button type="button" onClick={onHealth} className="flex items-center gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_28%,transparent)] bg-[color-mix(in_srgb,var(--warning)_9%,transparent)] px-4 py-2.5 text-left text-sm transition-colors hover:bg-[color-mix(in_srgb,var(--warning)_14%,transparent)]">
          <span className="size-2 shrink-0 rounded-full bg-[var(--warning)]" /><span className="flex-1">{attention === 1 ? t('1 password needs attention') : t('{attention} passwords need attention', { attention })}</span><span className="font-medium text-[var(--warning)]">{t('Review')}</span>
        </button>}

        <div className="flex items-center gap-2">
          {categories.length > 1 || favorites.length > 0
            ? <div className="no-scrollbar -mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1" role="toolbar" aria-label={t('Filter logins')}>
                <button type="button" className="chip" aria-pressed={!filters.favorites && filters.category === 'all'} onClick={() => updateFilters({ favorites: false, category: 'all' })}>{t('All')}</button>
                {favorites.length > 0 && <button type="button" className="chip" aria-pressed={filters.favorites} onClick={() => updateFilters({ favorites: !filters.favorites, category: 'all' })}>{t('Favorites')}</button>}
                {categories.length > 1 && categories.map(category => <button key={category} type="button" className="chip" aria-pressed={filters.category === category} onClick={() => updateFilters({ category: filters.category === category ? 'all' : category, favorites: false })}>{category}</button>)}
              </div>
            : <p className="flex-1 px-1 text-sm text-muted-foreground">{visible.length === 1 ? t('1 login') : t('{n} logins', { n: visible.length })}</p>}
          <VaultSelect label={t('Sort entries')} className="h-9 w-auto shrink-0 rounded-full border-transparent bg-transparent text-muted-foreground shadow-none" value={filters.sort} onChange={sort => updateFilters({ sort: sort as LoginSort })} options={[{ value: 'modified', label: 'Most recent' }, { value: 'title', label: 'A–Z' }, { value: 'created', label: 'Newest' }, { value: 'category', label: 'Category' }]} />
        </div>
        {tags.length > 0 && filters.tag !== 'all' && <button type="button" className="chip self-start" aria-pressed onClick={() => updateFilters({ tag: 'all' })}>#{filters.tag}<X className="size-3.5" /></button>}
        {tags.length > 0 && filters.tag === 'all' && filtering && <VaultSelect label={t('Filter by tag')} className="w-auto self-start" value="all" onChange={tag => updateFilters({ tag })} options={[{ value: 'all', label: 'Any tag' }, ...tags.map(tag => ({ value: tag, label: `#${tag}` }))]} />}
      </div>

      <div className="mt-2 flex flex-col gap-4 lg:mt-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-2 lg:pb-3">
        {visible.length
          ? <LoginList entries={current.entries} sort={filters.sort} timeout={timeout} selectedId={selected?.id} flags={flags} onOpen={open} swipe={wide ? undefined : swipe} />
          : <section className="flex flex-col items-center gap-5 px-6 py-14 text-center">
              <span className="icon-tile size-14 rounded-2xl">{entries.length ? <Search className="size-6 text-muted-foreground" /> : <KeyRound className="size-6 text-primary" />}</span>
              <div className="flex flex-col gap-2"><h2 className="text-xl font-semibold tracking-tight">{entries.length ? t('No matching logins') : t('No logins yet')}</h2>
              <p className="max-w-sm text-pretty text-sm leading-relaxed text-muted-foreground">{entries.length ? t('Try a different name, email, tag or category.') : t('Bring your passwords over from Bitwarden, Chrome, Apple, 1Password and others, or add one yourself.')}</p></div>
              {entries.length
                ? <Button className="rounded-full" variant="outline" onClick={() => { setFilters(initialFilters); setPage(0) }}><X data-icon="inline-start" />{t('Clear filters')}</Button>
                : <div className="flex flex-wrap justify-center gap-2"><Button className="rounded-full" onClick={onImport}><ArrowDownToLine data-icon="inline-start" />{t('Import passwords')}</Button><Button className="rounded-full" variant="outline" onClick={() => onAdd()}><Plus data-icon="inline-start" />{t('Add a login')}</Button></div>}
              {!entries.length && <div className="flex w-full flex-col gap-3 pt-4">
                <p className="text-sm text-muted-foreground">{t('Or start with one of these')}</p>
                <div className="grid grid-cols-5 gap-2">{STARTER_SERVICES.map(service => <button key={service.icon} type="button" onClick={() => onAdd({ ...service })} className="flex min-w-0 flex-col items-center gap-2 rounded-2xl p-2 outline-none transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-primary active:bg-secondary">
                  <BrandTile entry={{ ...service, category: 'Personal' }} size="lg" /><span className="w-full truncate text-xs text-muted-foreground">{service.title}</span>
                </button>)}</div>
              </div>}
            </section>}

        {current.totalPages > 1 && <nav aria-label={t('Login pages')} className="flex items-center justify-between gap-3 px-2">
          <Button variant="outline" size="sm" disabled={current.page === 0} onClick={() => turnPage(current.page - 1)}><ChevronLeft data-icon="inline-start" />{t('Previous')}</Button>
          <span className="text-sm tabular-nums text-muted-foreground">{current.page + 1} / {current.totalPages}</span>
          <Button variant="outline" size="sm" disabled={current.page + 1 === current.totalPages} onClick={() => turnPage(current.page + 1)}>{t('Next')}<ChevronRight data-icon="inline-end" /></Button>
        </nav>}

        {data.trash.length > 0 && <button type="button" onClick={() => setTrashOpen(true)} className="flex min-h-11 items-center gap-2 self-start px-3 text-sm text-muted-foreground hover:text-foreground"><Trash2 className="size-4" aria-hidden="true" />{t('Trash')}{' '}<span className="tabular-nums">{data.trash.length}</span></button>}
        {trashOpen && <TrashDialog vault={vault} onClose={() => setTrashOpen(false)} />}
        {backupOpen && <ExportDialog vault={vault} onClose={() => setBackupOpen(false)} />}

        {backupIsStale(data) && <aside aria-label={t('Backup reminder')} className="flex items-center justify-between gap-4 rounded-2xl border border-border p-4 lg:mx-1">
          <div className="flex min-w-0 items-start gap-3"><ArrowDownToLine className="mt-0.5 hidden size-5 shrink-0 text-muted-foreground sm:block" /><div><p className="text-sm font-medium">{data.settings.lastBackupAt ? t('Your backup is out of date') : t('No backup yet')}</p><p className="text-sm leading-relaxed text-muted-foreground">{t('Save an encrypted copy outside this device.')}</p></div></div>
          <div className="flex shrink-0 flex-col items-end gap-1"><Button variant="outline" size="sm" className="rounded-full" disabled={vault.busy} onClick={() => { if (vault.unlockMethod === 'pin') { setBackupOpen(true); return } void vault.exportBackup().then(saved => { if (saved) toast.success(backupNotice(saved)) }).catch(error => toast.error(messageOf(error))) }}>{t('Back up')}</Button>
          <span className="flex gap-1"><button type="button" className="min-h-8 px-1 text-xs text-muted-foreground hover:text-foreground" onClick={() => void vault.setSettings({ ...data.settings, backupSnoozedUntil: new Date(Date.now() + 30 * 86400000).toISOString() }).catch(error => toast.error(messageOf(error)))}>{t('Later')}</button><button type="button" className="min-h-8 px-1 text-xs text-muted-foreground hover:text-foreground" onClick={() => void vault.setSettings({ ...data.settings, backupReminderOff: true }).then(() => toast.success(t('Backup reminder off. Turn it back on in Settings.')), error => toast.error(messageOf(error)))}>{t('Don’t remind me')}</button></span></div>
        </aside>}
      </div>
    </section>

    {wide && <aside ref={pane} aria-label={t('Login details')} className="pane relative min-h-0 min-w-0 overflow-y-auto">
      {selected ? detail(selected) : <div className="flex h-full min-h-96 flex-col items-center justify-center gap-3 p-10 text-center text-muted-foreground"><KeyRound className="size-8" /><p>{t('Pick a login to see it here.')}</p></div>}
    </aside>}

    {!wide && sheetOpen && selected && <div ref={sheet} role="dialog" aria-modal="true" aria-label={selected.title} data-state="open" className="entry-sheet fixed inset-0 z-50 overflow-y-auto bg-background">
      <SheetEscape onClose={closeSheet} />
      <div className="mx-auto max-w-2xl pb-[calc(2rem+var(--safe-bottom))] pt-[var(--safe-top)]">{detail(selected, closeSheet)}</div>
    </div>}
  </div>
}

/** Closes the sheet on Escape and on the Android back button, which the app turns into Escape. */
function SheetEscape({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const listener = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', listener)
    const scroll = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', listener); document.documentElement.style.overflow = scroll }
  }, [onClose])
  return null
}
