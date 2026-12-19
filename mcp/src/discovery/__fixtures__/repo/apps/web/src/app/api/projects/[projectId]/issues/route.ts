export async function GET(request: Request) {
  return fetch(`${process.env.API_URL}/v1/issues`, { headers: request.headers })
}

export const POST = async () => Response.json({ created: true })
