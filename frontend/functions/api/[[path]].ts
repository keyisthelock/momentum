interface ApiContext {
  request: Request;
  env: { BACKEND_URL?: string };
}

export async function onRequest({ request, env }: ApiContext): Promise<Response> {
  if (!env.BACKEND_URL) return new Response('API upstream is unavailable', { status: 503 });

  const publicUrl = new URL(request.url);
  const upstreamUrl = new URL(env.BACKEND_URL);
  upstreamUrl.pathname = publicUrl.pathname;
  upstreamUrl.search = publicUrl.search;

  const forwarded = new Request(upstreamUrl, request);
  forwarded.headers.delete('Host');
  forwarded.headers.set('X-Forwarded-Host', publicUrl.host);
  forwarded.headers.set('X-Forwarded-Proto', publicUrl.protocol.slice(0, -1));

  // Return the upstream response directly so repeated Set-Cookie headers stay separate.
  return fetch(forwarded, { redirect: 'manual' });
}
