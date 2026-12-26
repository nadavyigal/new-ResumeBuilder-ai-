import { NextRequest, NextResponse } from 'next/server';
import { captureServerEvent } from '@/lib/posthog-server';
import { createServiceRoleClient } from '@/lib/supabase-server';

/**
 * POST /api/v1/guest-work/transfer: moves a guest's work to the account they
 * just signed in to.
 *
 * An iOS guest works inside an anonymous Supabase session. Signing in returns a
 * different user id, so without this their finished résumé stays unreadable.
 * The caller proves both identities with live tokens: the account in the
 * Authorization header, the guest in the body. No user id is read from the
 * request.
 *
 * The app keeps the guest token and retries on 5xx; 4xx is final. An expired
 * guest token answers 410, not 401: a 401 tells the app its account token is
 * stale.
 */
export async function POST(request: NextRequest) {
  // The bearer token only: createRouteHandlerClient also accepts a cookie, and a
  // stale cookie could send the work to someone else's account.
  const accountToken = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!accountToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const serviceRole = createServiceRoleClient();
  const {
    data: { user: account },
    error: accountError,
  } = await serviceRole.auth.getUser(accountToken);
  if (accountError || !account) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (account.is_anonymous) {
    return NextResponse.json({ error: 'account_required' }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const guestToken = typeof body?.guestToken === 'string' ? body.guestToken.trim() : '';
  if (!guestToken) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }

  const {
    data: { user: guest },
    error: guestError,
  } = await serviceRole.auth.getUser(guestToken);
  if (guestError || !guest) {
    // Only a clear refusal from the auth server means the token is dead.
    const status = guestError?.status ?? 0;
    if ([400, 401, 403, 404].includes(status)) {
      return NextResponse.json({ error: 'guest_session_expired' }, { status: 410 });
    }
    console.error('Guest session check failed', { status });
    return NextResponse.json({ error: 'transfer_unavailable' }, { status: 503 });
  }
  if (guest.is_anonymous !== true) {
    return NextResponse.json({ error: 'guest_session_required' }, { status: 403 });
  }

  const { data, error } = await (serviceRole as any).rpc('transfer_guest_work', {
    p_guest_id: guest.id,
    p_account_id: account.id,
  });
  const status = (data as { status?: unknown } | null)?.status;
  if (!error && (status === 'not_a_guest' || status === 'account_required')) {
    return NextResponse.json({ error: status }, { status: 403 });
  }
  if (error || (status !== 'transferred' && status !== 'nothing_to_transfer')) {
    // Includes PGRST202: the migration is not applied yet.
    console.error('transfer_guest_work failed', { code: error?.code, message: error?.message });
    return NextResponse.json({ error: 'transfer_unavailable' }, { status: 503 });
  }

  const optimizations = Number((data as { optimizations?: unknown }).optimizations) || 0;
  if (status === 'transferred') {
    await captureServerEvent(account.id, 'guest_work_transferred', { optimizations });
  }
  return NextResponse.json({ status, optimizations });
}
