import { NextRequest, NextResponse } from 'next/server';
import { backendRequest, sellerToken, sessionCookie } from './server';

const responseHeaders = { 'Cache-Control': 'no-store' };

function statusResponse(status: number) {
  return NextResponse.json(
    { statusCode: status },
    { status, headers: responseHeaders },
  );
}

function endSession(response: NextResponse) {
  response.cookies.delete(sessionCookie);
  return response;
}

function canForward(request: NextRequest) {
  if (request.method === 'GET' || request.method === 'HEAD') return true;
  return (
    request.headers.get('origin') === request.nextUrl.origin ||
    request.headers.get('sec-fetch-site') === 'same-origin'
  );
}

async function fetchBackend(
  request: NextRequest,
  path: string,
  token?: string,
) {
  const { method } = request;
  const withBody = method === 'POST' || method === 'PATCH' || method === 'PUT';
  return backendRequest(
    path,
    {
      method,
      headers: withBody ? { 'Content-Type': 'application/json' } : undefined,
      body: withBody ? await request.text() : undefined,
    },
    token,
  );
}

function forwardResponse(upstream: Response) {
  const headers = new Headers(responseHeaders);
  const contentType = upstream.headers.get('content-type');
  if (contentType) headers.set('Content-Type', contentType);
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}

async function forwardSeller(request: NextRequest, path: string) {
  if (!canForward(request)) return statusResponse(403);
  const token = await sellerToken();
  if (!token) return statusResponse(401);

  try {
    const upstream = await fetchBackend(request, path, token);
    if (upstream.status === 401) return endSession(statusResponse(401));
    return forwardResponse(upstream);
  } catch {
    return statusResponse(502);
  }
}

function forwardedQuery(request: NextRequest, queryKeys: readonly string[]) {
  const query = new URLSearchParams();
  for (const key of queryKeys) {
    const value = request.nextUrl.searchParams.get(key);
    if (value) query.set(key, value);
  }
  return query.size ? `?${query}` : '';
}

export function sellerRoute(path: string, queryKeys: readonly string[] = []) {
  return (request: NextRequest) =>
    forwardSeller(request, path + forwardedQuery(request, queryKeys));
}

export function sellerStoreRoute<Params extends { storeId: string }>(
  endpoint: (params: Params) => string,
  queryKeys: readonly string[] = [],
) {
  return async (
    request: NextRequest,
    context: { params: Promise<Params> },
  ) => {
    const params = await context.params;
    if (Object.values(params).some((id) => !/^[1-9]\d*$/.test(id))) {
      return statusResponse(404);
    }

    return forwardSeller(
      request,
      endpoint(params) + forwardedQuery(request, queryKeys),
    );
  };
}

export function sellerSignIn(action: 'login' | 'register') {
  return async (request: NextRequest) => {
    if (!canForward(request)) return statusResponse(403);

    try {
      const upstream = await fetchBackend(request, `/auth/${action}`);
      if (!upstream.ok) return forwardResponse(upstream);

      const result: { accessToken?: string; user?: { type?: string } } =
        await upstream.json();
      if (result.user?.type !== 'seller' || !result.accessToken) {
        return statusResponse(403);
      }

      const response = NextResponse.json(
        { authenticated: true },
        { headers: responseHeaders },
      );
      response.cookies.set(sessionCookie, result.accessToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure:
          request.nextUrl.protocol === 'https:' ||
          request.headers.get('x-forwarded-proto') === 'https',
        path: '/',
      });
      return response;
    } catch {
      return statusResponse(502);
    }
  };
}

export function sellerSignOut(request: NextRequest) {
  if (!canForward(request)) return statusResponse(403);
  return endSession(
    new NextResponse(null, { status: 204, headers: responseHeaders }),
  );
}
