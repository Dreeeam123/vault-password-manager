import { Capacitor, registerPlugin } from '@capacitor/core'
import { CSV_HEADER, parseImportBackup, type ExportMode } from './transfer'

export type SelectedBackup = { name: string; text: string; size: number }
const BackupFile = registerPlugin<{
  save(options: { data: string; fileName: string }): Promise<{ saved: boolean }>
  open(): Promise<({ cancelled: false } & SelectedBackup) | { cancelled: true }>
}>('BackupFile')

export function validateSelectedBackup(file: SelectedBackup): SelectedBackup {
  if (file.size > 20_000_000) throw new Error('Backup must be smaller than 20 MB.')
  parseImportBackup(file.text)
  return file
}

export async function readBrowserBackup(file: File): Promise<SelectedBackup> {
  if (file.size > 20_000_000) throw new Error('Backup must be smaller than 20 MB.')
  return validateSelectedBackup({ name: file.name, size: file.size, text: await file.text() })
}

export async function chooseAndroidBackup(): Promise<SelectedBackup | null> {
  const result = await BackupFile.open()
  return result.cancelled ? null : validateSelectedBackup({ name: result.name, text: result.text, size: result.size })
}
export type BackupResult = 'saved' | 'download-started' | false
export const backupNotice = (result: BackupResult) => result === 'saved'
  ? 'Backup saved. Keep a copy outside this phone.'
  : 'Download started. Check that the .vault file exists and keep a copy outside this device.'

export const saveEncryptedBackup = (data: string) => saveExportFile(data, 'encrypted')

export async function saveExportFile(data: string, mode: ExportMode): Promise<BackupResult> {
  const csv = mode === 'csv'
  // The only plaintext export is the CSV for moving to another app, which the user confirms with their secret.
  if (csv ? !data.startsWith(CSV_HEADER) : mode !== 'encrypted' || parseImportBackup(data).protection !== 'password') throw new Error('Only password-protected backups can be exported. Plaintext exports are disabled for your security.')
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '-')
  const fileName = csv ? `vault-export-${stamp}.csv` : `vault-${stamp}.vault`
  if (Capacitor.getPlatform() === 'android') {
    const result = await BackupFile.save({ data, fileName })
    return result.saved ? 'saved' : false
  }
  // iOS: WKWebView ignores downloads, so write the file to the app's cache and open the share
  // sheet, where "Save to Files" puts it wherever the person wants. The cache copy is removed after.
  if (Capacitor.getPlatform() === 'ios') {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
    const { uri } = await Filesystem.writeFile({ path: fileName, data, directory: Directory.Cache, encoding: Encoding.UTF8 })
    try { await Share.share({ title: fileName, files: [uri] }) }
    catch (error) { if (/cancel/i.test(String((error as Error)?.message ?? error))) return false; throw error }
    finally { void Filesystem.deleteFile({ path: fileName, directory: Directory.Cache }).catch(() => undefined) }
    return 'saved'
  }
  const url = URL.createObjectURL(new Blob([data], { type: csv ? 'text/csv' : 'application/octet-stream' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return 'download-started'
}
