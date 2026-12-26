-- Moves a guest's work to the account they sign in to.
--
-- NOT applied to production yet: applying it needs the founder's explicit yes.
-- Never `db push` before the migration-history repair described in
-- supabase/migrations_archive/README.md.
--
-- Why: an iOS guest works inside a Supabase anonymous session. Signing in with
-- Apple or email returns a different user id, so the finished résumé stayed
-- with the anonymous user and RLS hid it from the account.
--
-- The route (/api/v1/guest-work/transfer) proves the caller holds both
-- sessions. This function trusts its arguments, so only service_role may run it
-- (tasks/lessons.md, 2026-10-22). It checks again that the source is anonymous
-- and the target is not, so it can never take work from a real account.
--
-- Moves in one transaction: all of it or none of it. Deliberately left behind:
-- profile, credits, grants, subscriptions, consent, device tokens and logs.
-- scripts/tests/guest-work-transfer-local-db.mjs fails when a new user-owned
-- table is in neither list.
create or replace function public.transfer_guest_work(p_guest_id uuid, p_account_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_table text;
  v_rows integer;
  v_total integer := 0;
  v_optimizations integer := 0;
begin
  -- Two calls for the same guest run one after the other, so the work can
  -- never be split between two accounts.
  perform pg_advisory_xact_lock(hashtextextended('guest_work:' || p_guest_id::text, 0));

  if not exists (select 1 from auth.users where id = p_guest_id and is_anonymous is true) then
    return jsonb_build_object('status', 'not_a_guest', 'optimizations', 0);
  end if;
  if not exists (select 1 from auth.users where id = p_account_id and is_anonymous is not true) then
    return jsonb_build_object('status', 'account_required', 'optimizations', 0);
  end if;

  -- resume_design_assignments references profiles(user_id). 0 credits is how
  -- every new account starts; ensure_welcome_grant gives the free exports.
  insert into public.profiles (id, user_id, plan_type, optimizations_used, credit_balance)
  values (gen_random_uuid(), p_account_id, 'free', 0, 0)
  on conflict (user_id) do nothing;

  foreach v_table in array array[
    'resumes',
    'job_descriptions',
    'optimizations',
    'optimization_review_runs',
    'applications',
    'application_expert_reports',
    'expert_workflow_runs',
    'chat_sessions',
    'ai_threads',
    'content_modifications',
    'design_assignments',
    'resume_design_assignments',
    'style_customization_history',
    'saved_resumes',
    'export_unlocks',
    'anonymous_ats_scores'
  ]
  loop
    execute format('update public.%I set user_id = $1 where user_id = $2', v_table)
      using p_account_id, p_guest_id;
    get diagnostics v_rows = row_count;
    v_total := v_total + v_rows;
    if v_table = 'optimizations' then
      v_optimizations := v_rows;
    end if;
  end loop;

  return jsonb_build_object(
    'status', case when v_total > 0 then 'transferred' else 'nothing_to_transfer' end,
    'optimizations', v_optimizations
  );
end;
$$;

revoke all on function public.transfer_guest_work(uuid, uuid) from public, anon, authenticated;
grant execute on function public.transfer_guest_work(uuid, uuid) to service_role;
