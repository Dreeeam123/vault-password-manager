'use client'

import { useSyncExternalStore } from 'react'
import useSWR from 'swr'
import { buildBrandIndex, type Brand } from '@/lib/brands'

async function loadBrands() {
  const response = await fetch('/brands/catalog.json')
  if (!response.ok) throw new Error('Icon library unavailable.')
  return buildBrandIndex(await response.json() as Brand[])
}

/** The offline icon library, loaded once and shared by every tile. */
export function useBrands() {
  return useSWR('/brands/catalog.json#index', loadBrands, { revalidateOnFocus: false, revalidateOnReconnect: false, shouldRetryOnError: false }).data
}

export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    notify => { const media = matchMedia(query); media.addEventListener('change', notify); return () => media.removeEventListener('change', notify) },
    () => matchMedia(query).matches,
    () => false,
  )
}
