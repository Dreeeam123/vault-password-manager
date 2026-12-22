import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as icons from 'simple-icons'
import sharp from 'sharp'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Fingerprint } from 'lucide-react'

const root = process.cwd()
const brands = join(root, 'public', 'brands')
await mkdir(brands, { recursive: true })
import { rm } from 'node:fs/promises'
import { EXTRA_BRANDS, EXTRA_ALIASES } from './extra-brands.mjs'

// Simple Icons, plus well-known services it does not carry (drawn as simple marks or monograms).
const simple = Object.values(icons).filter(icon => icon.slug && icon.path)
const taken = new Set(simple.map(icon => icon.slug))
const catalog = [...simple.map(icon => ({ slug: icon.slug, title: icon.title, hex: icon.hex, aliases: [...(icon.aliases?.aka ?? []), ...(EXTRA_ALIASES[icon.slug] ?? [])], path: icon.path })),
  ...EXTRA_BRANDS.filter(brand => !taken.has(brand.slug))].sort((a, b) => a.title.localeCompare(b.title, 'en'))
await writeFile(join(brands, 'catalog.json'), JSON.stringify(catalog.map(({ slug, title, hex, aliases }) => ({ slug, title, hex, aliases }))))

// One small file per icon, drawn as a CSS mask. Tiles load only the icons on screen, instead of
// one multi-megabyte sprite that the WebView had to parse before the first icon appeared.
const glyphs = join(brands, 'i')
await rm(join(brands, 'catalog.svg'), { force: true })
await rm(glyphs, { recursive: true, force: true })
await mkdir(glyphs, { recursive: true })
const escape = text => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const monogram = text => `<text x="12" y="12.6" text-anchor="middle" dominant-baseline="middle" font-family="Inter,Roboto,'Segoe UI',Arial,sans-serif" font-weight="700" font-size="${[0, 17, 13, 10, 8][Math.min(text.length, 4)]}" letter-spacing="-.4">${escape(text)}</text>`
await Promise.all(catalog.map(icon => writeFile(join(glyphs, `${icon.slug}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${icon.path ? `<path d="${icon.path}"/>` : monogram(icon.text)}</svg>`)))

// One launcher icon per theme: fingerprint mark on the theme's accent. "classic" keeps the
// plain vault_launcher name for older installs; "mono" is the default after install.
const themes = JSON.parse(await readFile(join(root, 'lib', 'app-icons.json'), 'utf8'))
const marks = new Map()
function fingerprint(color) {
  if (!marks.has(color)) marks.set(color, Buffer.from(renderToStaticMarkup(createElement(Fingerprint, { size: 512, color, strokeWidth: 1.6 }))))
  return marks.get(color)
}
async function appIcon(size, { background, mark }, transparent = false) {
  const markSize = Math.round(size * (transparent ? .48 : .60))
  const glyph = await sharp(fingerprint(mark)).resize(markSize, markSize).png().toBuffer()
  return sharp({ create: { width: size, height: size, channels: 4, background: transparent ? '#00000000' : background } }).composite([{ input: glyph, gravity: 'centre' }]).png().toBuffer()
}
export const launcherName = theme => theme === 'classic' ? 'vault_launcher' : `vault_launcher_${theme}`
const densities = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 }
const adaptive = join(root, 'android/app/src/main/res/mipmap-anydpi-v26')
const previews = join(root, 'public', 'app-icons')
await mkdir(adaptive, { recursive: true })
await mkdir(previews, { recursive: true })
for (const [theme, palette] of Object.entries(themes)) {
  const name = launcherName(theme)
  for (const [density, size] of Object.entries(densities)) {
    const directory = join(root, `android/app/src/main/res/mipmap-${density}`)
    await mkdir(directory, { recursive: true })
    const legacy = await appIcon(size, palette)
    await writeFile(join(directory, `${name}.png`), legacy)
    await writeFile(join(directory, `${name}_round.png`), legacy)
    await writeFile(join(directory, `${name}_foreground.png`), await appIcon(Math.round(size * 108 / 48), palette, true))
  }
  const xml = `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/${name}_background"/>\n    <foreground android:drawable="@mipmap/${name}_foreground"/>\n    <monochrome android:drawable="@mipmap/${name}_foreground"/>\n</adaptive-icon>\n`
  await writeFile(join(adaptive, `${name}.xml`), xml)
  await writeFile(join(adaptive, `${name}_round.xml`), xml)
  await writeFile(join(previews, `${theme}.png`), await appIcon(96, palette))
}
await writeFile(join(root, 'android/app/src/main/res/values/ic_launcher_background.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${Object.entries(themes).map(([theme, palette]) => `    <color name="${launcherName(theme)}_background">${palette.background}</color>`).join('\n')}\n</resources>\n`)
await writeFile(join(root, 'public', 'vault-app-icon.png'), await appIcon(512, themes.mono))
// Windows: the same mark in a circle with transparent corners, like the round icons on Android.
const circle = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><circle cx="256" cy="256" r="248"/></svg>')
await writeFile(join(root, 'public', 'vault-app-icon-round.png'), await sharp(await appIcon(512, themes.mono)).ensureAlpha().composite([{ input: circle, blend: 'dest-in' }]).png().toBuffer())
// iOS: one opaque 1024 px icon and a plain launch screen in the app's background colour.
const iosAssets = join(root, 'ios/App/App/Assets.xcassets')
if (await readFile(join(iosAssets, 'AppIcon.appiconset/Contents.json')).then(() => true, () => false)) {
  await writeFile(join(iosAssets, 'AppIcon.appiconset/AppIcon-512@2x.png'), await sharp(await appIcon(1024, themes.mono)).flatten({ background: themes.mono.background }).png().toBuffer())
  const splash = await sharp({ create: { width: 2732, height: 2732, channels: 3, background: '#151719' } }).png().toBuffer()
  for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) await writeFile(join(iosAssets, 'Splash.imageset', name), splash)
}
console.log(`Generated ${catalog.length} offline brand icons (${EXTRA_BRANDS.length} extra) and ${Object.keys(themes).length} Android launcher icon sets.`)
