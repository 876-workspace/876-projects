/** Reduced profiles use a single actionable reminder and at most one next hint. */
export function agentTrackingResult(
  result: import('./format.js').ToolResult,
  writeWithoutSession: boolean
): import('./format.js').ToolResult {
  let nextSeen = false
  const content = result.content.map((block) =>
    block.type !== 'text'
      ? block
      : {
          ...block,
          text: block.text
            .split('\n')
            .filter((line) => {
              if (!/^next:/i.test(line.trim())) return true
              if (nextSeen) return false
              nextSeen = true
              return true
            })
            .join('\n'),
        }
  )
  if (writeWithoutSession)
    content.push({
      type: 'text',
      text: 'No 876 session yet — call session_start when you begin implementation.',
    })
  return { ...result, content }
}
