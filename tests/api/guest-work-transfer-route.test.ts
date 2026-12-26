import { beforeEach, describe, expect, it, jest } from '@jest/globals';

// A guest's finished résumé belongs to an anonymous Supabase user. Signing in
// gives a different user id, so the server moves the work, and only when the
// caller proves they hold both sessions.

const ACCOUNT = { id: '11111111-1111-4111-8111-111111111111', is_anonymous: false };
const GUEST = { id: '22222222-2222-4222-8222-222222222222', is_anonymous: true };
type User = { id: string; is_anonymous?: boolean } | null;
type AuthError = { message: string; status?: number } | null;

function loadRoute({
  account = ACCOUNT as User,
  guest = GUEST as User,
  guestError = null as AuthError,
  rpcResult = { data: { status: 'transferred', optimizations: 1 }, error: null } as {
    data: unknown;
    error: { message: string; code?: string } | null;
  },
} = {}) {
  jest.resetModules();
  jest.doMock('next/server', () => ({
    __esModule: true,
    NextResponse: {
      json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, json: async () => body }),
    },
  }));
  const rpc = jest.fn(async (_fn: string, _params: Record<string, unknown>) => rpcResult);
  const getGuest = jest.fn(async (_token: string) => ({ data: { user: guest }, error: guestError }));
  // One server client checks both tokens, each passed in by hand.
  const getUser = async (token: string) =>
    token === 'account-token' ? { data: { user: account }, error: null } : getGuest(token);
  const capture = jest.fn(async (_id: string, _event: string, _props: Record<string, unknown>) => undefined);
  jest.doMock('@/lib/supabase-server', () => ({
    __esModule: true,
    // A browser cookie for someone else: it must never pick the destination.
    createRouteHandlerClient: async () => ({
      auth: { getUser: async () => ({ data: { user: { id: 'cookie-user', is_anonymous: false } }, error: null }) },
    }),
    createServiceRoleClient: () => ({ rpc, auth: { getUser } }),
  }));
  jest.doMock('@/lib/posthog-server', () => ({ __esModule: true, captureServerEvent: capture }));
  const { POST } = require('@/app/api/v1/guest-work/transfer/route');
  const send = async (body: unknown, authorization: string | null = 'Bearer account-token') => {
    const headers = { get: (name: string) => (name.toLowerCase() === 'authorization' ? authorization : null) };
    const response = await POST({ json: async () => body, headers } as any);
    return { status: response.status, body: await response.json() };
  };
  return { send, rpc, getGuest, capture };
}

describe('POST /api/v1/guest-work/transfer', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('moves the work between the two ids proven by the two tokens', async () => {
    const { send, rpc, getGuest } = loadRoute();
    const result = await send({ guestToken: 'guest-token', guestId: 'ignored', accountId: 'ignored' });

    expect(result).toEqual({ status: 200, body: { status: 'transferred', optimizations: 1 } });
    expect(getGuest).toHaveBeenCalledWith('guest-token');
    expect(rpc).toHaveBeenCalledWith('transfer_guest_work', { p_guest_id: GUEST.id, p_account_id: ACCOUNT.id });
  });

  it('refuses a caller with no session', async () => {
    const { send, rpc } = loadRoute({ account: null });
    expect(await send({ guestToken: 'guest-token' })).toEqual({ status: 401, body: { error: 'Unauthorized' } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses a caller with only a cookie', async () => {
    const { send, rpc } = loadRoute();
    expect((await send({ guestToken: 'guest-token' }, null)).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses to move work into another guest session', async () => {
    const { send, rpc } = loadRoute({ account: { id: ACCOUNT.id, is_anonymous: true } });
    expect(await send({ guestToken: 'guest-token' })).toEqual({ status: 403, body: { error: 'account_required' } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([null, {}, { guestToken: '  ' }, { guestToken: 7 }])('refuses a request without a guest token: %j', async (body) => {
    const { send, rpc } = loadRoute();
    expect(await send(body)).toEqual({ status: 400, body: { error: 'invalid_request' } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([false, undefined])('never takes work from a real account (is_anonymous %s)', async (is_anonymous) => {
    const { send, rpc } = loadRoute({ guest: { id: GUEST.id, is_anonymous } });
    expect(await send({ guestToken: 'victim-token' })).toEqual({ status: 403, body: { error: 'guest_session_required' } });
    expect(rpc).not.toHaveBeenCalled();
  });

  // Not 401: that tells the app its account token is stale, and the account is fine.
  it('answers 410 for an expired guest session', async () => {
    const { send, rpc } = loadRoute({ guest: null, guestError: { message: 'token is expired', status: 403 } });
    expect(await send({ guestToken: 'old' })).toEqual({ status: 410, body: { error: 'guest_session_expired' } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([0, undefined, 404, 408, 429, 503])('asks for a retry when the auth server fails with status %s', async (status) => {
    const { send, rpc } = loadRoute({ guest: null, guestError: { message: 'fetch failed', status } });
    expect(await send({ guestToken: 'guest-token' })).toEqual({ status: 503, body: { error: 'transfer_unavailable' } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('asks for a retry when the database function fails or is not there yet', async () => {
    const { send, capture } = loadRoute({ rpcResult: { data: null, error: { code: 'PGRST202', message: 'no function' } } });
    expect(await send({ guestToken: 'guest-token' })).toEqual({ status: 503, body: { error: 'transfer_unavailable' } });
    expect(capture).not.toHaveBeenCalled();
  });

  it.each(['not_a_guest', 'account_required'])('turns the database refusal %s into a 403', async (status) => {
    const { send, capture } = loadRoute({ rpcResult: { data: { status, optimizations: 0 }, error: null } });
    expect((await send({ guestToken: 'guest-token' })).status).toBe(403);
    expect(capture).not.toHaveBeenCalled();
  });

  it('records a real move once, and nothing for a repeat', async () => {
    const moved = loadRoute();
    await moved.send({ guestToken: 'guest-token' });
    expect(moved.capture).toHaveBeenCalledWith(ACCOUNT.id, 'guest_work_transferred', { optimizations: 1 });

    const repeat = loadRoute({ rpcResult: { data: { status: 'nothing_to_transfer', optimizations: 0 }, error: null } });
    expect((await repeat.send({ guestToken: 'guest-token' })).status).toBe(200);
    expect(repeat.capture).not.toHaveBeenCalled();
  });
});
