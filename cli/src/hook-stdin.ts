/** Reads the hook payload from stdin without waiting on a harness that leaves it open. */
export function readHookStdin(
  stream: NodeJS.ReadableStream = process.stdin,
  waitMs = 300
): Promise<string> {
  return new Promise((resolve) => {
    let data = ''
    const done = () => resolve(data)
    const timer = setTimeout(done, waitMs)
    timer.unref?.()
    stream.setEncoding('utf8')
    stream.on('data', (chunk) => {
      data += chunk
      // A hook payload is one JSON document; stop as soon as it parses.
      try {
        JSON.parse(data)
        clearTimeout(timer)
        done()
      } catch {
        /* keep reading */
      }
    })
    stream.on('end', () => {
      clearTimeout(timer)
      done()
    })
    stream.on('error', () => {
      clearTimeout(timer)
      done()
    })
  })
}
