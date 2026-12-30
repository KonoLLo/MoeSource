const timestamp = /\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g

// 同一行可有多个时间标签。将不同精度的时间换成毫秒，再对齐译文。
function lines(text) {
  const result = new Map()
  for (const line of text.split(/\r?\n/)) {
    const words = line.replace(timestamp, '').trim()
    if (!words) continue
    for (const [, minutes, seconds, fraction = ''] of line.matchAll(timestamp)) {
      const time = (Number(minutes) * 60 + Number(seconds)) * 1000 + Number(fraction.padEnd(3, '0'))
      result.set(time, words)
    }
  }
  return result
}

export function lyrics({ lyric = '', tlyric = '' }) {
  const original = lines(lyric)
  const translation = lines(tlyric)
  if (!original.size && !translation.size) return lyric || tlyric
  const entries = original.size ? original : translation
  const pad = value => String(value).padStart(2, '0')
  return [...entries].sort(([a], [b]) => a - b).map(([ms, text]) => {
    const stamp = pad(Math.floor(ms / 60000)) + ':' + pad(Math.floor(ms / 1000) % 60)
    const fraction = String(ms % 1000).padStart(3, '0')
    const translated = translation.get(ms)
    const words = translated && translated !== text ? text + ' / ' + translated : text
    return '[' + stamp + '.' + fraction + ']' + words
  }).join('\n')
}
