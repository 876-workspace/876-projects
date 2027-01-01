/** How long a hook waits for a payload that has begun to arrive. */
const ARRIVING_MS = 1500

/**
 * Follows the nesting of a JSON text part by part, without parsing what has
 * already arrived again. True once its outermost object or list has closed.
 */
function documentClose() {
  let depth = 0
  let inString = false
  let escaped = false
  return (part: string): boolean => {
    for (const char of part) {
      if (escaped) escaped = false
      else if (inString) {
        if (char === '\\') escaped = true
        else if (char === '"') inString = false
      } else if (char === '"') inString = true
      else if (char === '{' || char === '[') depth++
      else if ((char === '}' || char === ']') && --depth === 0) return true
    }
    return false
  }
}

/**
 * Reads the hook payload from stdin without waiting on a harness that leaves it
 * open: until the input ends or its document closes, for `idleMs` when nothing
 * arrives and for 1.5 seconds in all once something has.
 */
export function readHookStdin(
  stream: NodeJS.ReadableStream = process.stdin,
  idleMs = 300
): Promise<string> {
  return new Promise((resolve) => {
    let data = ''
    const started = Date.now()
    const closes = documentClose()
    const done = () => {
      clearTimeout(timer)
      resolve(data)
    }
    let timer = setTimeout(done, idleMs)
    timer.unref?.()
    stream.setEncoding('utf8')
    stream.on('data', (chunk) => {
      if (!data) {
        clearTimeout(timer)
        timer = setTimeout(done, ARRIVING_MS - (Date.now() - started))
        timer.unref?.()
      }
      data += chunk
      if (closes(String(chunk))) done()
    })
    stream.on('end', done)
    stream.on('error', done)
  })
}
