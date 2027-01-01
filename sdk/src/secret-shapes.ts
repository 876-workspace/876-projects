/**
 * The one list of what a credential looks like. Everything that removes or
 * refuses secrets in text uses it: the command line, the API and the tools.
 *
 * A match is removed without its surroundings, so the name in front of a value,
 * commit ids, paths, links and Issue keys stay readable. Keys without a mark of
 * their own, such as an AWS secret access key, are only found behind a name.
 */

/** A start that is no part of a longer word; `\n` in front is an escape of JSON. */
const START = '(?<!(?<!\\\\)[A-Za-z0-9])'
/** The same without a hyphen or underscore in front, as in `docs-sk-pages`. */
const STRICT_START = '(?<!(?<!\\\\)[\\w-])'

const JWT = 'eyJ[\\w-]{8,}\\.[\\w-]{8,}\\.[\\w-]{4,}'

/** Keys that their maker marks with a prefix. */
const MARKED_KEYS = [
  // OpenAI (also project, service account and admin keys) and Anthropic.
  `${STRICT_START}sk-[\\w-]{12,}`,
  // Behind a hyphen or underscore `sk` can be a word or a language, so the key
  // has to show its maker or an unbroken run that no word has.
  '(?<=[-_])sk-(?:(?:proj|svcacct|admin|ant|or-v1|None)-[\\w-]{8,}|(?=[A-Za-z]*\\d)[A-Za-z0-9]{20,}[\\w-]*)',
  // xAI, API and management keys. A model name such as xai-grok-4 has hyphens.
  `${START}xai-(?:token-)?[A-Za-z0-9]{20,}`,
  // Google: API keys, auth keys, OAuth client secrets, access and refresh tokens.
  `${START}AIza[\\w-]{30,}`,
  `${START}AQ\\.[\\w-]{20,}`,
  `${START}GOCSPX-[\\w-]{20,}`,
  `${START}ya29\\.[\\w.-]{20,}`,
  `${START}1//0[\\w-]{20,}`,
  // AWS: long-term and temporary key ids, and the token of a temporary key.
  `${START}A(?:KIA|SIA|BIA|CCA)[A-Z0-9]{16}(?![A-Za-z0-9])`,
  `${START}(?:IQoJ|FwoG|FQoG)[A-Za-z0-9+/]{80,}={0,2}`,
  // GitHub. An installation token is ghs_<app id>_<JWT> since 2026.
  `${START}gh[pousr]_(?:[A-Za-z0-9]{12,}|\\d+_eyJ[\\w.-]{20,})`,
  `${START}github_pat_\\w{12,}`,
  // Slack: bot, user, workflow, app and rotating tokens.
  `${START}xox[a-z](?:\\.xox[a-z])?-[A-Za-z0-9-]{10,}`,
  `${START}(?:xoxe\\.)?xapp-[A-Za-z0-9-]{10,}`,
  `${START}xwfp-[A-Za-z0-9-]{10,}`,
  `${START}npm_[A-Za-z0-9]{30,}`,
  // Stripe, and others with its form.
  `${START}[srp]k_(?:org_)?(?:live|test)_\\w{10,}`,
  `${START}sk_[A-Za-z0-9]{24,}`,
  `${START}whsec_[A-Za-z0-9+/=]{20,}`,
  // Supabase. Its publishable key is public.
  `${START}sb_secret_[\\w-]{16,}`,
  `${START}sbp_\\w{20,}`,
  // 876: service keys, workers, observers, handoffs and machines.
  `${START}876_sk_[\\w-]{12,}`,
  `${START}pj(?:dt|rt|ho)_[\\w-]{16,}`,
  `${START}machine_[\\w-]{43}(?![\\w-])`,
  `${START}${JWT}`,
].join('|')

const PRIVATE_KEY =
  /-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----(?:[\s\S]{0,20000}?-----END [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----|(?:(?:\s|\\[nr])+[A-Za-z0-9+/=]{16,})*(?:(?:\s|\\[nr])+[A-Za-z0-9+/=]+$)?)/g

/** `Authorization: <scheme> <value>` holds a credential whatever its form. */
const AUTHORIZATION =
  /(authorization\\?["']?\s*[:=]\s*\\?["']?(?:bearer|basic|token|digest|apikey)\s+)(?!\[redacted\]|[<$…{]|\.{3})[^\s"'`\\]{4,}/gi
const BEARER =
  /(\bbearer\s+)(?!(?:authentication|authorization|credentials?|challenge|schemes?|requests?|headers?|tokens?)\b)[A-Za-z0-9._~+/=-]{8,}/gi

/** A Cookie header; its value runs to the quote that opened it, or to the line end. */
const QUOTED_COOKIE =
  /(cookie\\?["']?\s*[:=]\s*\\?(["']))(?=[^\s;="']{1,200}=)(?:(?!\\?\2)[^\r\n])*/gi
const COOKIE = /(cookie\s*[:=]\s*)(?=[^\s;="']{1,200}=)[^\r\n]*/gi

/** The user and password in any address, also in JSON that escapes its slashes. */
const ADDRESS_LOGIN =
  /(\b[a-z][a-z0-9+.-]{0,30}:(?:\\?\/){2})[^\s/:@"'<>]{0,300}:[^\s/?#"'<>]{1,1000}@/gi
/** People leave `/`, `?` and `#` of a database password as they are. */
const DATABASE_LOGIN =
  /(\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?):\/\/)[^\s/:@"'<>]{0,300}:[^\s"'<>`]{1,1000}@/gi
const ADDRESS_TOKEN = /(\bhttps?:(?:\\?\/){2})[^\s/:@"'<>?#]{20,1000}@/gi
const SIGNED_LINK =
  /([?&](?:key|sig|signature|auth|x-amz-(?:signature|credential|security-token))=)[^\s&"'`<>]{16,}/gi
const SLACK_HOOK =
  /(hooks\.slack\.com\/(?:services|workflows|triggers)\/)[\w/-]{10,}/gi

const word = (text: string) =>
  `${text}|${text.toUpperCase()}|${text[0]!.toUpperCase()}${text.slice(1)}`
const joined = (first: string, second: string) =>
  `(?:${word(first)})[ _-]?(?:${word(second)})`
/** Names that end a word, continue as `_x`, `-x` or `X`, or are a plural. */
const NAME_END = '(?:s|S)?(?:[_-][\\w-]{0,80}|[A-Z0-9]\\w{0,80})?'
const PASSWORD_NAMES = [
  word('password'),
  word('passwd'),
  word('passphrase'),
  word('secret'),
  joined('private', 'key'),
  joined('access', 'key'),
  '_PASS(?![A-Za-z])|_pass(?![A-Za-z])',
].join('|')
const TOKEN_NAMES = [
  word('token'),
  word('credential'),
  word('authorization'),
  word('cookie'),
  joined('api', 'key'),
].join('|')
const assignment = (names: string) =>
  new RegExp(
    `((?:${names})${NAME_END})(\\\\?["']?[ \\t]*[:=][ \\t]*)` +
      // Quoted to the closing quote, else one word; `,` and `;` may be inside.
      `(?:(\\\\?["'])([^"'\\r\\n\\\\]{4,})(?=\\\\?["'])|` +
      `\\\\?["']?((?:[^\\s"'\`,;&\\\\]|[,;](?=[^\\s"'\`\\\\])){4,}))`,
    'g'
  )
const PASSWORD_ASSIGNMENT = assignment(PASSWORD_NAMES)
const TOKEN_ASSIGNMENT = assignment(TOKEN_NAMES)

/** What stands behind such a name in code and prose without being a secret. */
const PLAIN_VALUE = [
  /^\[redacted/,
  /^(?:bearer|basic|token|digest|apikey)$/i,
  // Types, states and placeholders.
  /^(?:string|number|boolean|unknown|undefined|null|none|true|false|required|optional|missing|inherit|empty|invalid|expired|hidden|unset|not)(?:\[\])?[.,;:)|?]*$/i,
  /^(?:<[^<>]*>?|\$\{[^{}]*\}?|\$\(|\$[A-Z_][A-Z0-9_]*|\{\{.*|\*+|\.{3,}|…|x{4,})[.,;:)]*$/,
  /^(?:process\.env|import\.meta|this\.|z\.)/,
  // An Issue key, and a path to a file.
  /^[A-Z][A-Z0-9]{1,9}-\d{1,6}[.,;:)]*$/,
  /^(?:~|\.{1,2})?\/?(?:[\w.@()[\]-]+\/)+[\w.@()[\]-]*\.[a-z]{1,5}(?::\d+)*[.,;:)]*$/,
]
const PLAIN_TOKEN_VALUE = [
  // A call or a property, as in `token = await readToken(...)`.
  /^(?:await|new|typeof|function|async|const|return)$/,
  /^[A-Za-z_$][A-Za-z_$.?!]*\(/,
  /^[A-Za-z_$]+(?:[?!]?\.[A-Za-z_$]+)+[.,;:)?!]*$/,
  // A type or a variable named after what it holds, as in `token: accessToken`.
  /^[A-Za-z]*(?:Token|Credential|Key|Cookie)s?[.,;:)?|]*$/,
  // The name of a variable, as in `"apiKeyEnv": "AI_GATEWAY_API_KEY"`.
  /^[A-Z]+(?:_[A-Z]+)+$/,
]
const ID_NAME = /(?:[a-z]Id|_id|_ID)$/
const COUNT_NAME = /tokens$|token[_-]?(?:count|limit|budget|total|usage|size)/i
const COUNT = /^[~<>]?\d[\d.,_]*[kKmMbB]?[.,;:)}\]%]*$/

function assigned(tokenNames: boolean) {
  return (
    match: string,
    name: string,
    separator: string,
    quote: string | undefined,
    quoted: string | undefined,
    bare: string | undefined
  ): string => {
    const value = quoted ?? bare ?? ''
    if (PLAIN_VALUE.some((plain) => plain.test(value))) return match
    // "Tokens are secrets: store them" is a sentence, no assignment.
    const sentence =
      !quote &&
      /:[ \t]+$/.test(separator) &&
      /^[a-z]+(?:-[a-z]+)*[.,;:)]*$/.test(value)
    if (sentence && (tokenNames || name.endsWith('s'))) return match
    if (tokenNames) {
      if (ID_NAME.test(name)) return match
      if (PLAIN_TOKEN_VALUE.some((plain) => plain.test(value))) return match
      if (COUNT_NAME.test(name) && COUNT.test(value)) return match
    }
    const before = match.slice(0, match.length - value.length)
    return `${before}[redacted]`
  }
}

/** Removes every credential that the list knows and leaves the rest as it is. */
export function redactSecretShapes(text: string): string {
  return text
    .replace(PRIVATE_KEY, '[redacted private key]')
    .replace(QUOTED_COOKIE, '$1[redacted]')
    .replace(COOKIE, '$1[redacted]')
    .replace(AUTHORIZATION, '$1[redacted]')
    .replace(BEARER, '$1[redacted]')
    .replace(DATABASE_LOGIN, '$1[redacted]@')
    .replace(ADDRESS_LOGIN, '$1[redacted]@')
    .replace(ADDRESS_TOKEN, '$1[redacted]@')
    .replace(SIGNED_LINK, '$1[redacted]')
    .replace(SLACK_HOOK, '$1[redacted]')
    .replace(new RegExp(MARKED_KEYS, 'g'), '[redacted]')
    .replace(PASSWORD_ASSIGNMENT, assigned(false))
    .replace(TOKEN_ASSIGNMENT, assigned(true))
}

/** The same for every text inside a JSON value. */
export function redactSecretsIn<T>(value: T): T {
  if (typeof value === 'string') return redactSecretShapes(value) as T
  if (Array.isArray(value)) return value.map(redactSecretsIn) as T
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, redactSecretsIn(entry)])
  ) as T
}

/** Whether a text holds a credential that the list knows. */
export const hasSecretShape = (text: string): boolean =>
  redactSecretShapes(text) !== text

/** The first key with its maker's mark, private key or Bearer value in a text. */
export function findSecretShape(text: string): string | null {
  for (const shape of [
    new RegExp(MARKED_KEYS),
    /-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY/,
    /\bBearer\s+(?!<|YOUR_|EXAMPLE)[\w.-]{20,}/i,
  ]) {
    const found = shape.exec(text)
    if (found) return found[0]
  }
  return null
}
