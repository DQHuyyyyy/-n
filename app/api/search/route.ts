export const runtime = 'nodejs';

type SearchReq = {
  q: string;
  k?: number;
};

export async function POST(req: Request) {
  const { q, k }: SearchReq = await req.json();
  if (!q || typeof q !== 'string') {
    return new Response(JSON.stringify({ error: 'q is required' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  const baseUrl = process.env.RETRIEVAL_API_URL ?? 'http://127.0.0.1:8000';
  const url = `${baseUrl.replace(/\/$/, '')}/search`;

  const upstream = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ q, k: k ?? 5 }),
  });

  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: { 'content-type': 'application/json' },
  });
}


