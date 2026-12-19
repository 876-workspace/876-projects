export interface RequestInput {
  method: string
  path: string
  body?: unknown
}

export class Http {
  constructor(private readonly baseUrl: string) {}

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return (await response.json()) as T
  }

  async send<T>(input: RequestInput): Promise<T> {
    return this.request<T>(input.method, input.path, input.body)
  }
}
