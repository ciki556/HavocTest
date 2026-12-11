-- Ranked Part 2: ranks replace levels, duels pay rank points, nothing pays
-- XP, and the paid saved week. Run in the Supabase SQL editor after
-- duels-migration.sql and ranked-migration.sql. Safe to run again. Built by
-- tools/build-ranked-part2-migration.sh from schema.sql: edit schema.sql and
-- rebuild.
--
-- In this file, in order: the saved week (the payments, the switch and the
-- functions the two edge functions call); the hooks (workouts and duels pay
-- rank points, nothing pays XP); the shop; the calendar guard (a done
-- workout can be taken back on the day only, so Ranked's placement and
-- charges stand). The ranked rules, the walk and the duel award are in
-- ranked-migration.sql alone: the walk reads tables only that file makes.
-- Re-running an older migration afterwards (streaks, daily tasks, referrals,
-- food plan, duels, ranked) changes nothing: they hold the same text.

-- ==========================================================================
-- Saved week and payments
-- ==========================================================================
-- The shop sells one thing for money: a saved week, 7 days in a row on which
-- the streak waits and skipped days cost no rank points. Stripe takes the
-- payment on its own checkout page; Brotein never sees card details. Two
-- edge functions (checkout, stripe-webhook) call the service functions below
-- with the member's id from a verified token; members never call them.
--
-- A paid week is a holiday row in shop_purchases (item 'holiday', days 7,
-- cost 0) with its payment_id, so streak_for() and ranked_walk() read it as
-- they read any holiday. payments keeps one row per checkout:
--   pending     held while the member is on Stripe's page (until hold_until)
--   expired     the hold lapsed, was released or replaced, or Stripe's page
--               expired; nothing was paid
--   paid        granted: the holiday row exists
--   refund_due  paid but not usable (the month or the days already taken, a
--               mismatch, a deleted account): the edge functions refund it
--   refunded    refunded; before its start that also ends the week
--   disputed    the bank took the money back; buying is paused until an
--               admin sets the row to 'paid' (won) or 'refunded' (lost)
-- One a calendar month, by the start day's month in the member's own dates:
-- a hold while it lasts, a paid or disputed week and a week refunded after it
-- started claim their month (uses_month); old XP holidays never count. A week
-- starts from today to 60 days ahead, never yesterday; it can be cancelled
-- for a full refund before its start day and is never taken back once it has
-- started. A member who cancelled 3 weeks in the last 30 days books again
-- once the third of them is 30 days old (saved_week_book_from); cancelling
-- is never limited. Payment rows outlive the account (user_id becomes null);
-- the holiday row goes with it.
--
-- Locks: a payment's settle and its refund and dispute records first take a
-- lock on its payment intent (one payment at a time); then always the
-- member's profiles row, then the payments row, so two requests for one
-- member run one after the other and never deadlock.
-- The switch, flipped in the SQL editor: payments_config.saved_week is 'off'
-- (nothing on sale), 'test' (admins only, Stripe test keys) or 'live'
-- (everyone, live keys). The price lives in saved_week_rules().
-- Also in ranked-part2-migration.sql.

create table if not exists public.payments (
    id bigint generated always as identity primary key,
    user_id uuid references auth.users (id) on delete set null,   -- null once the account is deleted
    product text not null check (product in ('saved_week')),       -- Premium adds its products later
    status text not null default 'pending'
        check (status in ('pending', 'expired', 'paid', 'refund_due', 'refunded', 'disputed')),
    uses_month boolean not null default true,       -- counts for "one a month"
    amount_cents integer not null check (amount_cents > 0),
    currency text not null check (currency ~ '^[a-z]{3}$'),
    livemode boolean not null,                      -- Stripe live (true) or test (false)
    starts_on date,
    ends_on date,
    month date,                                     -- first day of starts_on's month
    starts_today boolean not null default false,    -- consented to an immediate start
    hold_until timestamptz,                         -- a pending row lapses after this
    checkout_session text unique,                   -- cs_...
    checkout_url text,
    payment_intent text unique,                     -- pi_..., set when paid
    refunded_cents integer not null default 0 check (refunded_cents >= 0),
    dispute_id text,
    reason text,                                    -- why it expired or was refunded
    checked_at timestamptz,                         -- last Stripe read by confirm
    cancel_asked_at timestamptz,                    -- last cancel let through to Stripe (one at a time)
    created_at timestamptz not null default now(),
    paid_at timestamptz,
    closed_at timestamptz,
    check (product <> 'saved_week' or (
        starts_on is not null and ends_on = starts_on + 6
        and month = starts_on - (extract(day from starts_on)::integer - 1)))
);
-- Added after the first version of this section (11/11/2026).
alter table public.payments add column if not exists cancel_asked_at timestamptz;
create unique index if not exists payments_saved_week_month_idx
    on public.payments (user_id, month) where product = 'saved_week' and uses_month;
create unique index if not exists payments_pending_idx
    on public.payments (user_id) where status = 'pending';
create index if not exists payments_user_idx on public.payments (user_id, created_at desc);

-- What Stripe told us: one row per event, so a retry is answered at once. No
-- payloads: Stripe's events carry names, emails and addresses.
create table if not exists public.stripe_events (
    id text primary key check (id ~ '^evt_[A-Za-z0-9]+$'),
    type text not null,
    livemode boolean not null,
    object_id text,                  -- cs_..., ch_..., dp_...
    payment_intent text,             -- a refund or dispute that arrives before its payment
    attempts integer not null default 1,
    received_at timestamptz not null default now(),
    handled_at timestamptz,          -- set only after every side effect succeeded
    outcome text,
    amount_refunded integer check (amount_refunded >= 0)  -- a refund that arrives before its payment: Stripe's refunded total
);
alter table public.stripe_events add column if not exists amount_refunded integer check (amount_refunded >= 0);
create index if not exists stripe_events_intent_idx on public.stripe_events (payment_intent)
    where payment_intent is not null;

-- The switch. One row; off until Stripe is set up.
create table if not exists public.payments_config (
    id boolean primary key default true check (id),
    saved_week text not null default 'off' check (saved_week in ('off', 'test', 'live'))
);
insert into public.payments_config (id) values (true) on conflict (id) do nothing;

-- Members reach none of these; the service functions below do.
alter table public.payments enable row level security;
alter table public.stripe_events enable row level security;
alter table public.payments_config enable row level security;
revoke all privileges on table public.payments, public.stripe_events, public.payments_config from public, anon, authenticated;
revoke all privileges on sequence public.payments_id_seq from public, anon, authenticated;

-- A saved week's holiday row points at its payment.
alter table public.shop_purchases
    add column if not exists payment_id bigint references public.payments (id) on delete set null;
create unique index if not exists shop_purchases_payment_idx
    on public.shop_purchases (payment_id) where payment_id is not null;

-- Every number a saved week uses, in one place. days is also fixed by the
-- payments check (ends_on = starts_on + 6): changing the length means changing
-- both. Changing the price is this function only (Stripe is sent the hold's
-- own amount). opening_seconds: how long a new hold waits for its Stripe page
-- before another request may let it go (a start makes the page in about 10 s
-- at most).
create or replace function public.saved_week_rules()
returns jsonb
language sql
immutable
set search_path = ''
as $$
    select '{"cents": 399, "currency": "usd", "days": 7, "ahead": 60,
             "session_minutes": 31, "hold_extra_minutes": 5,
             "tries_an_hour": 10, "read_every_seconds": 2,
             "opening_seconds": 60}'::jsonb;
$$;
revoke execute on function public.saved_week_rules() from public, anon;

-- The first holiday or saved week of a member (not cancelled) that meets the
-- days p_from to p_to: {from, to, kind 'holiday' | 'saved_week'}, or null.
create or replace function public.saved_week_taken(p_user uuid, p_from date, p_to date)
returns jsonb
language sql
stable
security definer set search_path = ''
as $$
    select jsonb_build_object('from', sp.starts_on, 'to', sp.starts_on + sp.days - 1,
                              'kind', case when sp.payment_id is not null then 'saved_week' else 'holiday' end)
      from public.shop_purchases sp
     where sp.user_id = p_user and sp.item = 'holiday' and sp.cancelled_at is null
       and sp.starts_on <= p_to and p_from <= sp.starts_on + sp.days - 1
     order by sp.starts_on, sp.id
     limit 1;
$$;

revoke execute on function public.saved_week_taken(uuid, date, date) from public, anon, authenticated;

-- The cancel cap: the day a member who cancelled 3 saved weeks in the shop in
-- the last 30 days may book again (the UTC date the third most recent of
-- those cancels was made, plus 30), or null while they may book now. A
-- cancel counts on the 30 UTC days from the one it was made on, so booking
-- opens at 00:00 UTC on that day. Only the shop's own cancels count (refunded,
-- reason 'cancelled'), and only those paid in the Stripe mode asked about
-- (p_livemode): test payments never limit live ones. Refunds owed back or
-- made in Stripe's Dashboard do not count. The shop's copy names both
-- numbers: change it with them.
create or replace function public.saved_week_book_from(p_user uuid, p_livemode boolean)
returns date
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    cancels_allowed constant integer := 3;
    days_counted constant integer := 30;
    third date;
begin
    select (x.closed_at at time zone 'utc')::date into third
      from public.payments x
     where x.user_id = p_user and x.product = 'saved_week' and x.status = 'refunded' and x.reason = 'cancelled'
       and x.livemode = p_livemode
       and (x.closed_at at time zone 'utc')::date > (now() at time zone 'utc')::date - days_counted
     order by x.closed_at desc, x.id desc
    offset cancels_allowed - 1
     limit 1;
    return third + days_counted;
end;
$$;

revoke execute on function public.saved_week_book_from(uuid, boolean) from public, anon, authenticated;

-- How the webhook and the shop's confirm hear about a session they settled:
-- {outcome, payment_id, status, starts_on, ends_on, refund, expire_sessions}.
-- refund is set while the row is refund_due: {payment_intent, amount_cents,
-- reason, stripe_reason}; stripe_reason is 'duplicate' when the month or the
-- days were taken. expire_sessions: other checkout pages to close.
create or replace function public.saved_week_answer(p_payment bigint, p_outcome text, p_expire text[])
returns jsonb
language sql
stable
security definer set search_path = ''
as $$
    select jsonb_build_object(
        'outcome', p_outcome,
        'payment_id', x.id,
        'status', x.status,
        'starts_on', x.starts_on,
        'ends_on', x.ends_on,
        'refund', case when x.status = 'refund_due' then jsonb_build_object(
                      'payment_intent', x.payment_intent, 'amount_cents', x.amount_cents, 'reason', x.reason,
                      'stripe_reason', case when x.reason in ('month_used', 'overlap') then 'duplicate' end) end,
        'expire_sessions', to_jsonb(coalesce(p_expire, '{}'::text[])))
      from public.payments x
     where x.id = p_payment;
$$;

revoke execute on function public.saved_week_answer(bigint, text, text[]) from public, anon, authenticated;


-- Starts a checkout: holds the week for the member while they pay. In order:
-- the switch and the key's mode, a saved account, no dispute, fewer than 3
-- cancels in 30 days, at most tries_an_hour checkouts an hour, the start in
-- the window, old holds lapsed, an open hold resumed or handed back, the
-- month and the days free; then a pending row. Answers {ok: true, payment:
-- {id, amount_cents, currency, starts_on, ends_on, starts_today}}, {ok: true,
-- resume_url, payment} or {ok: false, code, ...}: coming_soon, save_account,
-- paused, cancel_limit {book_from}, too_many, bad_date, busy (another request
-- is still making a page for the member's open hold: try again in a moment),
-- pending_other {payment, session}, month_used {month}, overlap {from, to,
-- kind}, server_error.
-- The window runs from today to ahead days on. A page's "today" is trusted
-- to a day behind the server's, but never before the earliest date on Earth,
-- and a week never starts before the day before the member's own date: a
-- page that forges its date reaches one of their days back at most.
create or replace function public.saved_week_hold(p_user uuid, p_start date, p_today date, p_livemode boolean)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    rules jsonb := public.saved_week_rules();
    extra integer := (rules ->> 'hold_extra_minutes')::integer;
    today date;
    sales text;
    admin boolean;
    hold record;
    v_month date;
    clash jsonb;
    book_from date;
    new_id bigint;
begin
    select coalesce(p.is_admin, false) into admin from public.profiles p where p.id = p_user for update;
    if not found then return jsonb_build_object('ok', false, 'code', 'server_error'); end if;
    today := greatest(public.caller_today(p_user, p_today), public.earliest_today());

    sales := coalesce((select c.saved_week from public.payments_config c), 'off');
    if sales = 'off' or (sales = 'test' and not admin) then
        return jsonb_build_object('ok', false, 'code', 'coming_soon');
    end if;
    if p_livemode is distinct from (sales = 'live') then
        raise warning 'saved_week_hold: mode_mismatch (sales %, livemode %)', sales, p_livemode;
        return jsonb_build_object('ok', false, 'code', 'coming_soon');
    end if;
    if coalesce((select u.is_anonymous from auth.users u where u.id = p_user), false) then
        return jsonb_build_object('ok', false, 'code', 'save_account');
    end if;
    if exists (select 1 from public.payments x where x.user_id = p_user and x.status = 'disputed') then
        return jsonb_build_object('ok', false, 'code', 'paused');
    end if;
    book_from := public.saved_week_book_from(p_user, p_livemode);
    if book_from is not null then
        return jsonb_build_object('ok', false, 'code', 'cancel_limit', 'book_from', book_from);
    end if;
    if (select count(*) from public.payments x where x.user_id = p_user and x.created_at > now() - interval '1 hour')
       >= (rules ->> 'tries_an_hour')::integer then
        return jsonb_build_object('ok', false, 'code', 'too_many');
    end if;
    if p_start is null or p_start < today or p_start < public.member_today(p_user) - 1
       or p_start > today + (rules ->> 'ahead')::integer then
        return jsonb_build_object('ok', false, 'code', 'bad_date');
    end if;

    -- Holds past their time lapse.
    update public.payments x
       set status = 'expired', uses_month = false, reason = 'lapsed', closed_at = now(), hold_until = null
     where x.user_id = p_user and x.status = 'pending' and coalesce(x.hold_until <= now(), true);

    -- A hold still open: the same week with time left on Stripe's page is
    -- resumed; one with a page is handed back to be closed. One without a
    -- page is being given one by another request for opening_seconds (busy);
    -- after that its checkout never got that far, and it lapses.
    select x.id, x.starts_on, x.ends_on, x.checkout_session, x.checkout_url, x.hold_until, x.created_at into hold
      from public.payments x where x.user_id = p_user and x.status = 'pending' for update;
    if found then
        if hold.checkout_session is null
           and hold.created_at > now() - make_interval(secs => (rules ->> 'opening_seconds')::integer) then
            return jsonb_build_object('ok', false, 'code', 'busy');
        elsif hold.checkout_session is null then
            update public.payments x
               set status = 'expired', uses_month = false, reason = 'lapsed', closed_at = now(), hold_until = null
             where x.id = hold.id;
        elsif hold.starts_on = p_start and hold.checkout_url is not null
              and hold.hold_until - make_interval(mins => extra) >= now() + interval '5 minutes' then
            return jsonb_build_object('ok', true, 'resume_url', hold.checkout_url,
                'payment', jsonb_build_object('id', hold.id, 'starts_on', hold.starts_on, 'ends_on', hold.ends_on));
        else
            return jsonb_build_object('ok', false, 'code', 'pending_other',
                'payment', jsonb_build_object('id', hold.id, 'starts_on', hold.starts_on, 'ends_on', hold.ends_on),
                'session', hold.checkout_session);
        end if;
    end if;

    v_month := p_start - (extract(day from p_start)::integer - 1);
    if exists (select 1 from public.payments x
                where x.user_id = p_user and x.product = 'saved_week' and x.uses_month and x.month = v_month) then
        return jsonb_build_object('ok', false, 'code', 'month_used', 'month', v_month);
    end if;
    clash := public.saved_week_taken(p_user, p_start, p_start + 6);
    if clash is not null then
        return jsonb_build_object('ok', false, 'code', 'overlap') || clash;
    end if;

    begin
        insert into public.payments (user_id, product, status, uses_month, amount_cents, currency, livemode,
                                     starts_on, ends_on, month, starts_today, hold_until)
        values (p_user, 'saved_week', 'pending', true, (rules ->> 'cents')::integer, rules ->> 'currency', p_livemode,
                p_start, p_start + 6, v_month, p_start = today,
                now() + make_interval(mins => (rules ->> 'session_minutes')::integer + extra))
        returning id into new_id;
    exception when unique_violation then
        return jsonb_build_object('ok', false, 'code', 'month_used', 'month', v_month);
    end;
    return jsonb_build_object('ok', true, 'payment', jsonb_build_object(
        'id', new_id, 'amount_cents', (rules ->> 'cents')::integer, 'currency', rules ->> 'currency',
        'starts_on', p_start, 'ends_on', p_start + 6, 'starts_today', p_start = today));
end;
$$;

-- The checkout page Stripe made for a hold. The hold then lasts while the
-- page does, and a little longer. Raises when the row is no longer waiting
-- for a page (the edge function then closes the page it made).
create or replace function public.saved_week_attach(p_payment bigint, p_session text, p_url text, p_expires_at timestamptz)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    v_user uuid;
begin
    if p_session is null or p_session !~ '^cs_[A-Za-z0-9_]+$' or p_url is null or p_url !~ '^https://'
       or p_expires_at is null then
        raise exception 'A checkout needs its session, its page and when it expires';
    end if;
    select x.user_id into v_user from public.payments x where x.id = p_payment;
    perform 1 from public.profiles p where p.id = v_user for update;
    update public.payments x
       set checkout_session = p_session, checkout_url = p_url,
           hold_until = p_expires_at + make_interval(mins => (public.saved_week_rules() ->> 'hold_extra_minutes')::integer)
     where x.id = p_payment and x.status = 'pending';
    if not found then
        raise exception 'This payment is no longer waiting for a checkout';
    end if;
end;
$$;

-- The member's newest saved-week payment of the last day, for the shop's
-- confirm: {payment: {id, status, starts_on, ends_on, reason, checkout_session,
-- payment_intent, amount_cents, currency, livemode, opening} or null,
-- may_read}. may_read: Stripe has not been asked about it in the last
-- read_every_seconds (and from now on counts as asked). opening: a hold with
-- no page yet, made in the last opening_seconds (its start is still making
-- the page, so confirm and release leave it alone).
create or replace function public.saved_week_latest(p_user uuid)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    x record;
    may boolean;
begin
    perform 1 from public.profiles p where p.id = p_user for update;
    select x2.* into x from public.payments x2
     where x2.user_id = p_user and x2.product = 'saved_week' and x2.created_at > now() - interval '1 day'
     order by x2.created_at desc, x2.id desc
     limit 1
       for update;
    if not found then
        return jsonb_build_object('payment', null, 'may_read', false);
    end if;
    may := x.checked_at is null
           or x.checked_at < now() - make_interval(secs => (public.saved_week_rules() ->> 'read_every_seconds')::integer);
    if may then
        update public.payments x2 set checked_at = now() where x2.id = x.id;
    end if;
    return jsonb_build_object(
        'payment', jsonb_build_object(
            'id', x.id, 'status', x.status, 'starts_on', x.starts_on, 'ends_on', x.ends_on, 'reason', x.reason,
            'checkout_session', x.checkout_session, 'payment_intent', x.payment_intent,
            'amount_cents', x.amount_cents, 'currency', x.currency, 'livemode', x.livemode,
            'opening', coalesce(x.status = 'pending' and x.checkout_session is null
                and x.created_at > now() - make_interval(secs => (public.saved_week_rules() ->> 'opening_seconds')::integer), false)),
        'may_read', may);
end;
$$;

-- Lets go of a member's hold (back from Stripe, replaced, a Stripe error):
-- {released: true}, or {released: false, status} when it was not pending
-- (status null when it is not theirs).
create or replace function public.saved_week_release(p_user uuid, p_payment bigint, p_reason text)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    st text;
begin
    perform 1 from public.profiles p where p.id = p_user for update;
    select x.status into st from public.payments x where x.id = p_payment and x.user_id = p_user for update;
    if not found or st <> 'pending' then
        return jsonb_build_object('released', false, 'status', st);
    end if;
    update public.payments x
       set status = 'expired', uses_month = false, closed_at = now(), hold_until = null,
           reason = left(coalesce(nullif(btrim(p_reason), ''), 'released'), 40)
     where x.id = p_payment;
    return jsonb_build_object('released', true);
end;
$$;

-- A Checkout Session Stripe says is complete (the webhook, or the shop's
-- confirm reading it): the grant, or the refund the edge function then makes.
-- In order: not a saved week, ignored; this session's row (by its id, else by
-- the payment id in its metadata when that row has no session yet; with no
-- row, a refund_due row is made from the metadata so the money still goes
-- back); not paid yet, wait; settled already, the same answer again; the
-- payment must be the one the hold asked for (member, start, mode, livemode,
-- currency, amount), else refund_due 'mismatch'; a deleted account,
-- 'account_deleted'; a refund in full or a dispute Stripe reported before
-- this payment is applied instead of granting or refunding it, and a partial
-- refund is recorded; the month or the days taken by anything but the
-- member's own holds, 'month_used' / 'overlap'. Then the member's own
-- holds that claim the month or meet the days are let go ('superseded': real
-- money beats a reservation; their pages are handed back to be closed), and
-- the week is granted. A late payment keeps the dates chosen at checkout.
create or replace function public.saved_week_settle(p_session jsonb)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    meta jsonb := case when jsonb_typeof(p_session -> 'metadata') = 'object' then p_session -> 'metadata' else '{}'::jsonb end;
    sid text := p_session ->> 'id';
    intent text := p_session ->> 'payment_intent';
    paid_now boolean := coalesce(p_session ->> 'status' = 'complete' and p_session ->> 'payment_status' = 'paid', false);
    cur text := lower(coalesce(p_session ->> 'currency', ''));
    total integer;
    live boolean;
    meta_id bigint;
    meta_start date;
    meta_user uuid;
    client uuid;
    row_id bigint;
    row_user uuid;
    new_reason text := 'unknown';
    x record;
    why text;
    charged integer;
    early_refund integer;
    early_dispute boolean;
    dispute_obj text;
    applied jsonb;
    hold record;
    expire text[] := '{}';
begin
    if meta ->> 'product' is distinct from 'saved_week' or sid is null then
        return jsonb_build_object('outcome', 'ignored');
    end if;
    -- One payment at a time: its refund and dispute records wait for this
    -- settle, and it for them. Always the first lock taken.
    if intent is not null then
        perform pg_advisory_xact_lock(hashtextextended('payment:' || intent, 0));
    end if;
    -- Stripe's own fields, read with care: a value that does not parse is a
    -- mismatch, never an error.
    begin total := (p_session ->> 'amount_total')::integer; exception when others then total := null; end;
    begin live := (p_session ->> 'livemode')::boolean; exception when others then live := null; end;
    begin meta_id := (meta ->> 'payment_id')::bigint; exception when others then meta_id := null; end;
    begin meta_start := (meta ->> 'starts_on')::date; exception when others then meta_start := null; end;
    begin meta_user := (meta ->> 'user_id')::uuid; exception when others then meta_user := null; end;
    begin client := (p_session ->> 'client_reference_id')::uuid; exception when others then client := null; end;

    select x2.id, x2.user_id into row_id, row_user from public.payments x2 where x2.checkout_session = sid;
    if not found and meta_id is not null then
        select x2.id, x2.user_id, case when x2.checkout_session is null and x2.payment_intent is null then 'ours' end
          into row_id, row_user, why
          from public.payments x2 where x2.id = meta_id and x2.product = 'saved_week';
        if found and why is null then
            -- That hold belongs to another checkout: this payment is not its.
            row_id := null;
            new_reason := 'mismatch';
        end if;
        why := null;
    end if;

    if row_id is null then
        if not paid_now then return jsonb_build_object('outcome', 'wait'); end if;
        if intent is null or coalesce(total, 0) <= 0 then
            raise warning 'saved_week_settle: paid session % has no payment or amount', sid;
            return jsonb_build_object('outcome', 'ignored');
        end if;
        row_user := (select u.id from auth.users u where u.id = client);
        perform 1 from public.profiles p where p.id = row_user for update;
        insert into public.payments (user_id, product, status, uses_month, amount_cents, currency, livemode,
                                     starts_on, ends_on, month, checkout_session, payment_intent, reason, paid_at)
        values (row_user, 'saved_week', 'refund_due', false, total,
                case when cur ~ '^[a-z]{3}$' then cur else 'usd' end, coalesce(live, false),
                coalesce(meta_start, current_date), coalesce(meta_start, current_date) + 6,
                coalesce(meta_start, current_date) - (extract(day from coalesce(meta_start, current_date))::integer - 1),
                sid, intent, new_reason, now())
        on conflict do nothing
        returning id into row_id;
        if row_id is null then
            -- Another request made it first.
            select x2.id into row_id from public.payments x2 where x2.checkout_session = sid;
            return public.saved_week_answer(row_id, 'refund_due', null);
        end if;
        return public.saved_week_answer(row_id, 'refund_due', null);
    end if;

    if not paid_now then
        return public.saved_week_answer(row_id, 'wait', null);
    end if;
    perform 1 from public.profiles p where p.id = row_user for update;
    select x2.* into x from public.payments x2 where x2.id = row_id for update;

    if x.status = 'refund_due' then
        return public.saved_week_answer(x.id, 'refund_due', null);
    elsif x.status in ('paid', 'refunded', 'disputed') then
        return public.saved_week_answer(x.id, 'already', null);
    end if;

    why := case when x.user_id is not null and client is distinct from x.user_id then 'mismatch'
                when client is distinct from meta_user then 'mismatch'
                when meta_start is distinct from x.starts_on then 'mismatch'
                when p_session ->> 'mode' is distinct from 'payment' then 'mismatch'
                when live is distinct from x.livemode then 'mismatch'
                when cur is distinct from x.currency then 'mismatch'
                when total is distinct from x.amount_cents then 'mismatch'
                when x.user_id is null then 'account_deleted'
           end;

    -- A refund or a dispute Stripe sent before this payment was settled,
    -- whatever else is wrong with it. A refund in full or a dispute is
    -- applied instead of granting or refunding; a partial refund is recorded
    -- and the payment goes on. amount_refunded is Stripe's running total, so
    -- the largest counts; a refund logged without one counts as in full.
    charged := case when total > 0 then total else x.amount_cents end;
    select max(case when e.type = 'charge.refunded' then coalesce(e.amount_refunded, charged) end),
           bool_or(e.type = 'charge.dispute.created'),
           (array_agg(e.object_id order by e.received_at) filter (where e.type = 'charge.dispute.created'))[1]
      into early_refund, early_dispute, dispute_obj
      from public.stripe_events e
     where e.payment_intent = intent and e.type in ('charge.refunded', 'charge.dispute.created');
    if early_refund >= charged or early_dispute then
        update public.payments x2
           set payment_intent = intent, paid_at = coalesce(x2.paid_at, now()), hold_until = null,
               checkout_session = coalesce(x2.checkout_session, sid), amount_cents = charged,
               currency = case when cur ~ '^[a-z]{3}$' then cur else x2.currency end,
               refunded_cents = greatest(x2.refunded_cents, coalesce(early_refund, 0))
         where x2.id = x.id;
        if early_refund >= charged then
            applied := public.payments_record_refund(jsonb_build_object(
                'payment_intent', intent, 'amount', charged, 'amount_refunded', early_refund), null);
        else
            applied := public.payments_record_dispute(jsonb_build_object(
                'id', dispute_obj, 'payment_intent', intent, 'amount', charged, 'reason', 'unknown'));
        end if;
        return public.saved_week_answer(x.id, coalesce(applied ->> 'outcome', 'already'), null);
    end if;
    if early_refund > 0 then
        update public.payments x2 set refunded_cents = greatest(x2.refunded_cents, early_refund) where x2.id = x.id;
    end if;

    if why is null then
        if exists (select 1 from public.payments x2
                    where x2.user_id = x.user_id and x2.product = 'saved_week' and x2.uses_month
                      and x2.month = x.month and x2.id <> x.id and x2.status <> 'pending') then
            why := 'month_used';
        elsif public.saved_week_taken(x.user_id, x.starts_on, x.ends_on) is not null then
            why := 'overlap';
        end if;
    end if;

    if why is not null then
        update public.payments x2
           set status = 'refund_due', uses_month = false, reason = why, payment_intent = intent,
               paid_at = coalesce(x2.paid_at, now()), hold_until = null,
               checkout_session = coalesce(x2.checkout_session, sid),
               amount_cents = case when total > 0 then total else x2.amount_cents end,
               currency = case when cur ~ '^[a-z]{3}$' then cur else x2.currency end
         where x2.id = x.id;
        return public.saved_week_answer(x.id, 'refund_due', null);
    end if;

    for hold in
        select x2.id, x2.checkout_session from public.payments x2
         where x2.user_id = x.user_id and x2.status = 'pending' and x2.id <> x.id
           and (x2.month = x.month or (x2.starts_on <= x.ends_on and x.starts_on <= x2.ends_on))
           for update
    loop
        update public.payments x2
           set status = 'expired', uses_month = false, reason = 'superseded', closed_at = now(), hold_until = null
         where x2.id = hold.id;
        if hold.checkout_session is not null then expire := expire || hold.checkout_session; end if;
    end loop;

    update public.payments x2
       set status = 'paid', uses_month = true, payment_intent = intent, paid_at = now(), hold_until = null,
           checkout_session = coalesce(x2.checkout_session, sid), reason = null
     where x2.id = x.id;
    insert into public.shop_purchases (user_id, item, cost, bought_on, starts_on, days, payment_id)
    values (x.user_id, 'holiday', 0, public.member_today(x.user_id), x.starts_on, 7, x.id)
    on conflict (payment_id) where payment_id is not null do nothing;
    return public.saved_week_answer(x.id, 'granted', expire);
end;
$$;

-- Stripe's page for a hold expired: {outcome: 'expired', payment_id}, or
-- {outcome: 'ignored'} when there was no hold waiting on it.
create or replace function public.saved_week_expired(p_session jsonb)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    meta jsonb := case when jsonb_typeof(p_session -> 'metadata') = 'object' then p_session -> 'metadata' else '{}'::jsonb end;
    sid text := p_session ->> 'id';
    meta_id bigint;
    row_id bigint;
    row_user uuid;
    st text;
begin
    if meta ->> 'product' is distinct from 'saved_week' or sid is null then
        return jsonb_build_object('outcome', 'ignored');
    end if;
    begin meta_id := (meta ->> 'payment_id')::bigint; exception when others then meta_id := null; end;
    select x.id, x.user_id into row_id, row_user from public.payments x where x.checkout_session = sid;
    if not found then
        select x.id, x.user_id into row_id, row_user from public.payments x
         where x.id = meta_id and x.checkout_session is null and x.product = 'saved_week';
    end if;
    if row_id is null then return jsonb_build_object('outcome', 'ignored'); end if;
    perform 1 from public.profiles p where p.id = row_user for update;
    select x.status into st from public.payments x where x.id = row_id for update;
    if st <> 'pending' then
        return jsonb_build_object('outcome', 'ignored', 'payment_id', row_id, 'status', st);
    end if;
    update public.payments x
       set status = 'expired', uses_month = false, reason = 'expired', closed_at = now(), hold_until = null
     where x.id = row_id;
    return jsonb_build_object('outcome', 'expired', 'payment_id', row_id);
end;
$$;

-- May this paid week be cancelled for a full refund? Answers {ok: true,
-- payment_intent, amount_cents}, or {ok: false, code}: not_found (not the
-- member's), not_paid, started (on or before the member's today, never
-- earlier than the earliest date anywhere on Earth), wrong_mode (paid in the
-- other Stripe mode than the key the function holds), busy (a cancel of this
-- week was let through in the last read_every_seconds: one refund request at
-- a time). Writes only cancel_asked_at, when it lets a cancel through.
create or replace function public.saved_week_cancel_check(p_user uuid, p_payment bigint, p_today date, p_livemode boolean)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    x record;
begin
    perform 1 from public.profiles p where p.id = p_user for update;
    select x2.status, x2.starts_on, x2.livemode, x2.payment_intent, x2.amount_cents, x2.cancel_asked_at into x
      from public.payments x2
     where x2.id = p_payment and x2.user_id = p_user and x2.product = 'saved_week'
       for update;
    if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
    if x.status <> 'paid' then return jsonb_build_object('ok', false, 'code', 'not_paid'); end if;
    if x.starts_on <= greatest(public.caller_today(p_user, p_today), public.earliest_today()) then
        return jsonb_build_object('ok', false, 'code', 'started');
    end if;
    if x.livemode is distinct from p_livemode then
        return jsonb_build_object('ok', false, 'code', 'wrong_mode');
    end if;
    if x.cancel_asked_at >= now() - make_interval(secs => (public.saved_week_rules() ->> 'read_every_seconds')::integer) then
        return jsonb_build_object('ok', false, 'code', 'busy');
    end if;
    update public.payments x2 set cancel_asked_at = now() where x2.id = p_payment;
    return jsonb_build_object('ok', true, 'payment_intent', x.payment_intent, 'amount_cents', x.amount_cents);
end;
$$;

-- The day a refund or a dispute made at p_at (null: now) counts on for a
-- member: their own date then, but never later than UTC's. A clock set ahead
-- in my_streak cannot make a week look started; one set behind only ends
-- the member's own week, and nothing on a day is charged before it is over.
create or replace function public.payment_event_day(p_user uuid, p_at timestamptz)
returns date
language sql
stable
security definer set search_path = ''
as $$
    select least(((coalesce(p_at, now()) at time zone 'utc') + make_interval(mins => coalesce(
                     (select p.utc_offset_minutes from public.profiles p where p.id = p_user), 0)::integer))::date,
                 (coalesce(p_at, now()) at time zone 'utc')::date);
$$;

revoke execute on function public.payment_event_day(uuid, timestamptz) from public, anon, authenticated;

-- A refund of a payment ({payment_intent, amount, amount_refunded,
-- refunded_at}, Stripe's charge, and when Stripe made the refund in epoch
-- seconds when the caller knows it): ours when cancelled or owed, or one made
-- in Stripe's Dashboard. In full, the row is refunded; the week ends with it
-- when it was cancelled, had not started when the refund was made, or was
-- never granted, and only then is its month free again (a week that started
-- is never taken back). Partial refunds are only recorded. A refund of a
-- payment not settled yet leaves its amount on the logged event for
-- saved_week_settle(). Outcomes: refunded, partial, already, unknown_payment.
create or replace function public.payments_record_refund(p_charge jsonb, p_reason text default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    intent text := p_charge ->> 'payment_intent';
    refunded integer;
    made_at timestamptz;
    row_id bigint;
    row_user uuid;
    x record;
    cover_id bigint;
    ends boolean;
begin
    if intent is not null then
        perform pg_advisory_xact_lock(hashtextextended('payment:' || intent, 0));
    end if;
    begin refunded := greatest(coalesce((p_charge ->> 'amount_refunded')::integer, 0), 0);
    exception when others then refunded := 0;
    end;
    begin made_at := to_timestamp((p_charge ->> 'refunded_at')::double precision);
    exception when others then made_at := null;
    end;
    select x2.id, x2.user_id into row_id, row_user from public.payments x2 where x2.payment_intent = intent;
    if row_id is null then
        if refunded > 0 then
            update public.stripe_events e set amount_refunded = greatest(coalesce(e.amount_refunded, 0), refunded)
             where e.payment_intent = intent and e.type = 'charge.refunded';
        end if;
        return jsonb_build_object('outcome', 'unknown_payment');
    end if;
    perform 1 from public.profiles p where p.id = row_user for update;
    select x2.* into x from public.payments x2 where x2.id = row_id for update;
    if x.status = 'refunded' then
        return jsonb_build_object('outcome', 'already', 'payment_id', x.id, 'status', x.status);
    end if;
    if refunded < x.amount_cents then
        update public.payments x2 set refunded_cents = greatest(x2.refunded_cents, refunded) where x2.id = x.id;
        return jsonb_build_object('outcome', 'partial', 'payment_id', x.id, 'status', x.status);
    end if;

    -- A refund time that cannot be this payment's (before its checkout, or
    -- ahead of now) is not believed.
    if made_at is null or made_at < x.created_at or made_at > now() then
        made_at := now();
    end if;
    select sp.id into cover_id from public.shop_purchases sp
     where sp.payment_id = x.id and sp.cancelled_at is null
       for update;
    ends := coalesce(p_reason = 'cancelled', false) or cover_id is null
            or x.starts_on > public.payment_event_day(x.user_id, made_at);
    if ends and cover_id is not null then
        update public.shop_purchases sp set cancelled_at = now() where sp.id = cover_id;
    end if;
    update public.payments x2
       set status = 'refunded', refunded_cents = greatest(x2.refunded_cents, refunded), closed_at = now(),
           hold_until = null,
           reason = case when x.status = 'refund_due' then x.reason
                         else left(coalesce(nullif(btrim(p_reason), ''), 'dashboard'), 40) end,
           uses_month = case when ends then false else x2.uses_month end
     where x2.id = x.id;
    return jsonb_build_object('outcome', 'refunded', 'payment_id', x.id, 'status', 'refunded', 'week_ended', ends);
end;
$$;

-- The bank took a payment back ({id, payment_intent, amount, reason}, Stripe's
-- dispute): the row is disputed and the member cannot buy until an admin
-- clears it; a week that has not started (payment_event_day) ends, its
-- month stays used. An unknown payment stays logged in stripe_events with its
-- intent, and saved_week_settle() applies it when the payment arrives.
-- Outcomes: disputed, already, unknown_payment.
create or replace function public.payments_record_dispute(p_dispute jsonb)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    intent text := p_dispute ->> 'payment_intent';
    dispute text := p_dispute ->> 'id';
    row_id bigint;
    row_user uuid;
    x record;
begin
    if intent is not null then
        perform pg_advisory_xact_lock(hashtextextended('payment:' || intent, 0));
    end if;
    select x2.id, x2.user_id into row_id, row_user from public.payments x2 where x2.payment_intent = intent;
    if row_id is null then return jsonb_build_object('outcome', 'unknown_payment'); end if;
    perform 1 from public.profiles p where p.id = row_user for update;
    select x2.* into x from public.payments x2 where x2.id = row_id for update;
    if x.status = 'disputed' and x.dispute_id is not distinct from dispute then
        return jsonb_build_object('outcome', 'already', 'payment_id', x.id, 'status', x.status);
    end if;
    if x.starts_on > public.payment_event_day(x.user_id, null) then
        update public.shop_purchases sp set cancelled_at = now()
         where sp.payment_id = x.id and sp.cancelled_at is null;
    end if;
    update public.payments x2
       set status = 'disputed', dispute_id = dispute, closed_at = now(), hold_until = null,
           reason = left('disputed:' || coalesce(nullif(btrim(p_dispute ->> 'reason'), ''), 'unknown'), 60)
     where x2.id = x.id;
    return jsonb_build_object('outcome', 'disputed', 'payment_id', x.id, 'status', 'disputed');
end;
$$;

-- An event from Stripe arrived: logged, or its attempts counted. True when it
-- was handled already (the webhook answers 200 at once).
create or replace function public.stripe_event_seen(p_id text, p_type text, p_livemode boolean, p_object text,
                                                    p_payment_intent text)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
    seen boolean;
begin
    insert into public.stripe_events (id, type, livemode, object_id, payment_intent)
    values (p_id, p_type, p_livemode, p_object, p_payment_intent)
    on conflict (id) do update
        set attempts = public.stripe_events.attempts + 1,
            object_id = coalesce(public.stripe_events.object_id, excluded.object_id),
            payment_intent = coalesce(public.stripe_events.payment_intent, excluded.payment_intent)
    returning handled_at is not null into seen;
    return seen;
end;
$$;

-- Every side effect of an event succeeded.
create or replace function public.stripe_event_done(p_id text, p_outcome text)
returns void
language sql
security definer set search_path = ''
as $$
    update public.stripe_events set handled_at = now(), outcome = left(p_outcome, 40) where id = p_id;
$$;

-- The service functions: the edge functions only (service role), never a
-- member and never anon.
revoke execute on function public.saved_week_hold(uuid, date, date, boolean) from public, anon, authenticated;
revoke execute on function public.saved_week_attach(bigint, text, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.saved_week_latest(uuid) from public, anon, authenticated;
revoke execute on function public.saved_week_release(uuid, bigint, text) from public, anon, authenticated;
revoke execute on function public.saved_week_settle(jsonb) from public, anon, authenticated;
revoke execute on function public.saved_week_expired(jsonb) from public, anon, authenticated;
revoke execute on function public.saved_week_cancel_check(uuid, bigint, date, boolean) from public, anon, authenticated;
revoke execute on function public.payments_record_refund(jsonb, text) from public, anon, authenticated;
revoke execute on function public.payments_record_dispute(jsonb) from public, anon, authenticated;
revoke execute on function public.stripe_event_seen(text, text, boolean, text, text) from public, anon, authenticated;
revoke execute on function public.stripe_event_done(text, text) from public, anon, authenticated;
grant execute on function public.saved_week_hold(uuid, date, date, boolean) to service_role;
grant execute on function public.saved_week_attach(bigint, text, text, timestamptz) to service_role;
grant execute on function public.saved_week_latest(uuid) to service_role;
grant execute on function public.saved_week_release(uuid, bigint, text) to service_role;
grant execute on function public.saved_week_settle(jsonb) to service_role;
grant execute on function public.saved_week_expired(jsonb) to service_role;
grant execute on function public.saved_week_cancel_check(uuid, bigint, date, boolean) to service_role;
grant execute on function public.payments_record_refund(jsonb, text) to service_role;
grant execute on function public.payments_record_dispute(jsonb) to service_role;
grant execute on function public.stripe_event_seen(text, text, boolean, text, text) to service_role;
grant execute on function public.stripe_event_done(text, text) to service_role;

-- Dates are the server's in UTC whatever time zone a request asks for
-- (PostgREST sets one from a "Prefer: timezone" header): these read the
-- server's date for a member. schema.sql, streaks-migration.sql and
-- ranked-migration.sql now make them pinned; this covers a database they
-- made before.
alter function public.guard_calendar_log() set timezone = 'UTC';
alter function public.guard_calendar_reschedule() set timezone = 'UTC';
alter function public.record_training_layout(uuid) set timezone = 'UTC';
alter function public.caller_today(uuid, date) set timezone = 'UTC';
alter function public.ranked_settle(uuid, date) set timezone = 'UTC';
alter function public.ranked_settle_top(integer, integer, integer) set timezone = 'UTC';

-- End of saved week (also in ranked-part2-migration.sql)


-- ==========================================================================
-- The hooks: workouts and duels pay rank points; nothing pays XP
-- ==========================================================================

-- Stamps one achievement if its condition holds and it is not stamped yet.
-- Returns the achievement as a one-element array, or an empty one. It pays
-- nothing since 10/11/2026: p_xp is ignored and the answer says xp 0.
create or replace function public.award_achievement(
    p_user uuid, p_key text, p_title text, p_xp integer, p_earned boolean
)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
begin
    if not p_earned then
        return '[]'::jsonb;
    end if;

    update public.profiles
        set achievements = achievements || jsonb_build_object(p_key, to_jsonb(now()))
        where id = p_user
        and not (achievements ? p_key);

    if not found then
        return '[]'::jsonb;
    end if;

    return jsonb_build_array(jsonb_build_object('key', p_key, 'title', p_title, 'xp', 0));
end;
$$;

revoke execute on function public.award_achievement(uuid, text, text, integer, boolean) from public, anon, authenticated;

-- Achievement: "A new beginning", creating your first workout plan: stamped
-- once. It pays nothing since 10/11/2026.
create or replace function public.grant_first_plan_xp()
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'You must be logged in';
    end if;

    update public.profiles
        set achievements = achievements || jsonb_build_object('first_workout_plan', to_jsonb(now()))
        where id = auth.uid()
        and not (achievements ? 'first_workout_plan');
end;
$$;

revoke execute on function public.grant_first_plan_xp() from public, anon;
grant execute on function public.grant_first_plan_xp() to authenticated;

-- Achievement: creating your first food plan: stamped once. It pays nothing
-- since 10/11/2026.
create or replace function public.grant_first_food_plan_xp()
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'You must be logged in';
    end if;

    update public.profiles
        set achievements = achievements || jsonb_build_object('first_food_plan', to_jsonb(now()))
        where id = auth.uid()
        and not (achievements ? 'first_food_plan');
end;
$$;

revoke execute on function public.grant_first_food_plan_xp() from public, anon;
grant execute on function public.grant_first_food_plan_xp() to authenticated;

-- Which days have been paid, kept apart from calendar_logs: that row belongs
-- to the member, who could delete it and tick the day again.
create table if not exists public.xp_day_awards (
    user_id uuid not null references auth.users (id) on delete cascade,
    log_date date not null,
    created_at timestamptz not null default now(),
    primary key (user_id, log_date)
);

alter table public.xp_day_awards enable row level security;
revoke all privileges on table public.xp_day_awards from public, anon, authenticated;

insert into public.xp_day_awards (user_id, log_date)
select c.user_id, c.log_date from public.calendar_logs c where c.xp_awarded
on conflict do nothing;

-- A workout day: 8 rank points with sets logged, 1 when only ticked off, 20
-- more on the day that keeps the week (Ranked section). The day is recorded
-- once in xp_day_awards; the RP is worked out from the logs by
-- ranked_settle(), so ticking first and logging sets later the same day tops
-- it up. Returns {xp, base, bonus, streak, best_before, best}: xp is what
-- this settle added to the season's earned RP; best_before and best are the
-- season's best rank before and after it (the "New rank" toast).
drop function if exists public.grant_workout_done_xp(date);
create function public.grant_workout_done_xp(p_log_date date)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    today date;
    yr integer;
    before_rp integer;
    after_rp integer;
    before_best text;
    after_best text;
    streak integer;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if not exists (select 1 from public.calendar_logs c
                    where c.user_id = me and c.log_date = p_log_date and c.workout_done) then
        return jsonb_build_object('xp', 0, 'base', 0, 'bonus', 0, 'streak', 0, 'best_before', null, 'best', null);
    end if;
    insert into public.xp_day_awards (user_id, log_date) values (me, p_log_date) on conflict do nothing;
    update public.calendar_logs set xp_awarded = true
     where user_id = me and log_date = p_log_date and not xp_awarded;

    today := public.caller_today(me, null);
    yr := extract(isoyear from today)::integer;
    select m.earned, m.best into before_rp, before_best
      from public.ranked_members m where m.user_id = me and m.season = yr;
    begin
        perform public.ranked_settle(me, today);
    exception when others then
        raise warning 'ranked_settle failed for %: %', me, sqlerrm;
    end;
    select m.earned, m.best into after_rp, after_best
      from public.ranked_members m where m.user_id = me and m.season = yr;
    streak := coalesce((public.streak_for(me, p_log_date) ->> 'current')::integer, 0);
    return jsonb_build_object(
        'xp', greatest(0, coalesce(after_rp, 0) - coalesce(before_rp, 0)),
        'base', greatest(0, coalesce(after_rp, 0) - coalesce(before_rp, 0)),
        'bonus', 0, 'streak', streak,
        'best_before', coalesce(before_best, 'unranked'), 'best', coalesce(after_best, 'unranked'));
end;
$$;

revoke execute on function public.grant_workout_done_xp(date) from public, anon;
grant execute on function public.grant_workout_done_xp(date) to authenticated;

-- A full week is recorded (two achievements and public profiles count
-- them) and pays nothing.
create or replace function public.grant_week_complete_xp(p_week_start date)
returns void
language plpgsql
security definer set search_path = ''
set timezone = 'UTC'
as $$
declare
    layout boolean[];
    planned integer := 0;
    i integer;
begin
    if auth.uid() is null then
        raise exception 'You must be logged in';
    end if;

    -- A Monday, this week or last, measured against the plan each day had.
    if p_week_start is null or extract(isodow from p_week_start) <> 1
       or p_week_start > current_date + 1 or p_week_start < current_date - 14 then
        return;
    end if;

    for i in 1..7 loop
        layout := public.layout_on(auth.uid(), p_week_start + (i - 1));
        if layout is not null and layout[i] then
            planned := planned + 1;
            if not exists (
                select 1 from public.calendar_logs c
                 where c.user_id = auth.uid() and c.log_date = p_week_start + (i - 1) and c.workout_done
            ) then
                return;
            end if;
        end if;
    end loop;
    if planned = 0 then return; end if;

    insert into public.xp_week_awards (user_id, week_start)
    values (auth.uid(), p_week_start)
    on conflict do nothing;
end;
$$;

revoke execute on function public.grant_week_complete_xp(date) from public, anon;
grant execute on function public.grant_week_complete_xp(date) to authenticated;

-- In the order the page shows them. goal and step are for counted tasks
-- ("0 / 2 L", +0.25 a tap); a task without a goal is a plain tick.
create or replace function public.daily_task_list()
returns jsonb
language sql
immutable
set search_path = ''
as $$
    select '[
        {"task": "sleep", "goal": null, "step": null, "xp": 0},
        {"task": "water", "goal": 2, "step": 0.25, "xp": 0}
    ]'::jsonb;
$$;

revoke execute on function public.daily_task_list() from public, anon;
grant execute on function public.daily_task_list() to authenticated;

-- Ticks, skips or un-ticks a task, or sets a counted task's amount. A counted
-- task is kept in whole steps between 0 and its goal: done means full, and a
-- task that is not done never shows full. Returns what was saved:
-- {day, task, status, progress, xp}, xp always 0 (tasks pay nothing).
create or replace function public.set_daily_task(
    p_task text,
    p_status text,
    p_progress numeric default null,
    p_today date default null
)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    d date;
    spec jsonb;
    goal numeric;
    step numeric;
    amount numeric := 0;
    paid integer := 0;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    select l.value into spec
      from jsonb_array_elements(public.daily_task_list()) as l(value)
     where l.value ->> 'task' = p_task;
    if spec is null then raise exception 'Unknown task'; end if;
    if p_status is null or p_status not in ('todo', 'done', 'skipped') then
        raise exception 'Unknown status';
    end if;

    d := public.caller_today(me, p_today);
    goal := (spec ->> 'goal')::numeric;
    step := (spec ->> 'step')::numeric;
    if goal is not null then
        amount := least(goal, greatest(0, floor(coalesce(p_progress, 0) / step) * step));
        if p_status = 'done' then
            amount := goal;
        elsif amount >= goal then
            amount := goal - step;
        end if;
    end if;

    insert into public.daily_tasks (user_id, day, task, status, progress, updated_at)
    values (me, d, p_task, p_status, amount, now())
    on conflict (user_id, day, task) do update
        set status = excluded.status, progress = excluded.progress, updated_at = now();

    if p_status = 'done' then
        insert into public.daily_task_awards (user_id, day, task)
        values (me, d, p_task)
        on conflict do nothing;
        if found then
            paid := (spec ->> 'xp')::integer;
        end if;
    end if;

    return jsonb_build_object('day', d, 'task', p_task, 'status', p_status, 'progress', amount, 'xp', paid);
end;
$$;

revoke execute on function public.set_daily_task(text, text, numeric, date) from public, anon;
grant execute on function public.set_daily_task(text, text, numeric, date) to authenticated;

-- Your own streak. The page also says how far ahead of UTC its clock is,
-- which is remembered for the times the server has to guess your "today".
drop function if exists public.my_streak(date);
create or replace function public.my_streak(p_today date default null, p_utc_offset integer default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;

    if p_utc_offset is not null then
        update public.profiles
           set utc_offset_minutes = greatest(-720, least(840, p_utc_offset))
         where id = auth.uid()
           and utc_offset_minutes is distinct from greatest(-720, least(840, p_utc_offset));
    end if;

    -- Skipped days cost rank points. Every page that shows your streak asks
    -- for it first (Home on every visit), so they are settled here. A
    -- problem there must never take the streak down with it.
    begin
        perform public.ranked_settle(auth.uid(), public.caller_today(auth.uid(), p_today));
    exception when others then
        raise warning 'ranked_settle failed for %: %', auth.uid(), sqlerrm;
    end;

    return public.streak_for(auth.uid(), p_today);
end;
$$;

revoke execute on function public.my_streak(date, integer) from public, anon;
grant execute on function public.my_streak(date, integer) to authenticated;

-- A rank this season (or 150 XP from before ranks) opens a referral code.
create or replace function public.create_referral_code()
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    my_username text;
    my_xp integer;
    existing_code text;
    candidate text;
    attempt integer := 0;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    select p.username, p.xp
      into my_username, my_xp
      from public.profiles p
     where p.id = me
     for update;
    if not found then raise exception 'Your profile could not be found'; end if;
    -- A rank this season (3 workouts), or 150 XP earned before ranks (what
    -- level 4 took), opens a code.
    if coalesce(my_xp, 0) < 150 and not coalesce(public.ranked_is_placed(me), false) then
        raise exception 'Get your first rank to create a code. Finish % workouts this season.',
            public.ranked_rules() ->> 'placement';
    end if;
    if my_username is null or my_username !~ '^[A-Za-z0-9_]{3,30}$' then
        raise exception 'Set a valid username before creating a referral code';
    end if;

    select rc.code into existing_code
      from public.referral_codes rc
     where rc.referrer_id = me;
    if found then return existing_code; end if;

    loop
        attempt := attempt + 1;
        if attempt > 100 then raise exception 'Could not generate a unique referral code'; end if;
        candidate := my_username || 'Brotein' || lpad(floor(random() * 1000)::integer::text, 3, '0');
        insert into public.referral_codes (code, referrer_id)
        values (candidate, me)
        on conflict (code) do nothing;
        if found then return candidate; end if;
    end loop;
end;
$$;

revoke execute on function public.create_referral_code() from public, anon;
grant execute on function public.create_referral_code() to authenticated;

-- Duel rank points live in ranked_rules(); duel_rules() has no XP left.
create or replace function public.duel_rules()
returns jsonb
language sql
immutable
set search_path = ''
as $$
    select '{
        "window_weeks": 4, "jump": 10, "typo": 100, "counted": 3, "min_workouts": 2,
        "bar_top": 4.5, "bar_power": 1.4, "level_cap": 2, "strength_weeks": 8,
        "level_max": 2.6, "time_weeks": 26, "women": 0.62, "bar_step": 0.1,
        "age_from": 40, "age_decline": 0.008, "ref_bw": 75, "allometric": 0.67,
        "bw_default_men": 100, "bw_default_women": 85, "lb": 2.20462,
        "bw_min": 30, "bw_max": 300, "age_max": 120, "kg_min": 0.001,
        "lock_days": 8,
        "challenges_a_day": 10, "cron_seconds": 10
    }'::jsonb;
$$;

-- THE reward function, once per side (keyed on duel_awards). Rank points come
-- from ranked_duel_award() (Ranked section) with all 9 arguments: a duel pays
-- only when both sides finished. duel_awards.xp keeps the RP paid (the
-- column name is from the XP days). Both sides are settled afterwards, in
-- user id order; a problem there never undoes the duel's settle.
create or replace function public.award_duel_result(p_duel uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    d record;
    me record;
    them record;
    side uuid;
    other uuid;
    result text;
    rp integer;
    paid uuid[] := '{}';
begin
    select x.* into d from public.duels x where x.id = p_duel and x.status = 'settled';
    if not found then return; end if;
    foreach side in array array[least(d.challenger_id, d.opponent_id), greatest(d.challenger_id, d.opponent_id)] loop
        other := case when side = d.challenger_id then d.opponent_id else d.challenger_id end;
        select s.* into me from public.duel_sides s where s.duel_id = p_duel and s.user_id = side;
        select s.* into them from public.duel_sides s where s.duel_id = p_duel and s.user_id = other;
        result := case when d.outcome in ('draw', 'none') then d.outcome
                       when (d.outcome = 'challenger') = (side = d.challenger_id) then 'won'
                       else 'lost' end;
        insert into public.duel_awards (duel_id, user_id, result, xp)
        values (p_duel, side, result, 0)
        on conflict (duel_id, user_id) do nothing;
        if found then
            rp := public.ranked_duel_award(side, p_duel::text, d.week_start + 6, other,
                      coalesce(me.score, 0), coalesce(them.score, 0), coalesce(me.qualified, false),
                      result = 'won', coalesce(them.qualified, false));
            if rp > 0 then
                update public.duel_awards set xp = rp where duel_id = p_duel and user_id = side;
            end if;
            paid := paid || side;
        end if;
    end loop;
    foreach side in array paid loop
        begin
            perform public.ranked_settle(side, public.member_today(side));
        exception when others then
            raise warning 'ranked_settle after duel % failed for %: %', p_duel, side, sqlerrm;
        end;
    end loop;
end;
$$;


-- ==========================================================================
-- The shop: one thing for money, a saved week; nothing for points
-- ==========================================================================

-- Everything the shop page shows: the saved week (whether it is on sale, its
-- price, the booking window, the months and days already taken, a suggested
-- start, a payment still open, the weeks booked), the savers held and the
-- holidays bought with XP. why_not 'cancel_limit' (3 weeks cancelled in 30
-- days) comes with book_from, the day booking opens again. xp, spent,
-- balance and prices are kept for a shop page cached before 10/11/2026: 0,
-- so its buy buttons stay off. Writes nothing.
create or replace function public.shop_state(p_today date default null)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    rules jsonb := public.saved_week_rules();
    today date;
    latest date;
    s jsonb;
    sales text;
    admin boolean;
    why text;
    book_from date;
    used date[];
    taken jsonb;
    suggested date;
    pend jsonb;
    weeks jsonb;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    today := public.caller_today(me, p_today);
    latest := today + (rules ->> 'ahead')::integer;
    s := public.streak_for(me, today);
    sales := coalesce((select c.saved_week from public.payments_config c), 'off');
    admin := coalesce((select p.is_admin from public.profiles p where p.id = me), false);
    book_from := public.saved_week_book_from(me, sales = 'live');
    why := case when sales = 'off' or (sales = 'test' and not admin) then 'coming_soon'
                when coalesce((select u.is_anonymous from auth.users u where u.id = me), false) then 'save_account'
                when exists (select 1 from public.payments x where x.user_id = me and x.status = 'disputed') then 'paused'
                when book_from is not null then 'cancel_limit'
           end;

    -- The months already claimed, from this one on (a hold only while it lasts).
    select coalesce(array_agg(distinct x.month order by x.month), '{}') into used
      from public.payments x
     where x.user_id = me and x.product = 'saved_week' and x.uses_month
       and (x.status <> 'pending' or x.hold_until > now())
       and x.month >= today - (extract(day from today)::integer - 1);

    -- Every holiday and saved week going on now or still to come.
    select coalesce(jsonb_agg(jsonb_build_object(
               'from', sp.starts_on, 'to', sp.starts_on + sp.days - 1,
               'kind', case when sp.payment_id is not null then 'saved_week' else 'holiday' end)
             order by sp.starts_on, sp.id), '[]'::jsonb)
      into taken
      from public.shop_purchases sp
     where sp.user_id = me and sp.item = 'holiday' and sp.cancelled_at is null
       and sp.starts_on + sp.days - 1 >= today;

    -- The first free week from tomorrow (a week booked ahead can still be
    -- cancelled), else today when that is free.
    select g.d into suggested
      from (select today + i as d, i = 0 as is_today from generate_series(0, latest - today) i) g
     where not ((g.d - (extract(day from g.d)::integer - 1)) = any(used))
       and not exists (select 1 from public.shop_purchases sp
                        where sp.user_id = me and sp.item = 'holiday' and sp.cancelled_at is null
                          and sp.starts_on <= g.d + 6 and g.d <= sp.starts_on + sp.days - 1)
     order by g.is_today, g.d
     limit 1;

    select jsonb_build_object('id', x.id, 'starts_on', x.starts_on, 'ends_on', x.ends_on, 'hold_until', x.hold_until)
      into pend
      from public.payments x
     where x.user_id = me and x.status = 'pending' and x.hold_until > now()
     order by x.created_at desc, x.id desc
     limit 1;

    -- Paid weeks not over yet, and refunds and disputes of the last 30 days.
    select coalesce(jsonb_agg(jsonb_build_object(
               'id', x.id, 'starts_on', x.starts_on, 'ends_on', x.ends_on,
               'status', case when x.status = 'paid' and x.starts_on > today then 'upcoming'
                              when x.status = 'paid' then 'active'
                              when x.status = 'refund_due' then 'refunding'
                              else x.status end,
               'can_cancel', x.status = 'paid' and x.starts_on > greatest(today, public.earliest_today()),
               'amount_cents', x.amount_cents, 'currency', x.currency, 'test', not x.livemode, 'reason', x.reason)
             order by x.starts_on, x.id), '[]'::jsonb)
      into weeks
      from public.payments x
     where x.user_id = me and x.product = 'saved_week'
       and ((x.status = 'paid' and x.ends_on >= today)
            or (x.status in ('refund_due', 'refunded', 'disputed')
                and greatest(x.created_at, x.paid_at, x.closed_at) >= now() - interval '30 days'));

    return jsonb_build_object(
        'today', today,
        'streak', coalesce((s ->> 'current')::integer, 0),
        'earned_savers', coalesce((s ->> 'shields')::integer, 0),
        'bought_savers', coalesce((s ->> 'savers')::integer, 0),
        'xp', 0,
        'spent', 0,
        'balance', 0,
        'prices', public.shop_prices(),
        'holidays', (
            select coalesce(jsonb_agg(jsonb_build_object(
                       'id', sp.id,
                       'starts_on', sp.starts_on,
                       'ends_on', sp.starts_on + sp.days - 1,
                       'days', sp.days,
                       'cost', sp.cost,
                       'status', case when sp.starts_on > today then 'upcoming'
                                      when sp.starts_on + sp.days - 1 >= today then 'active'
                                      else 'past' end)
                   order by sp.starts_on), '[]'::jsonb)
              from public.shop_purchases sp
             where sp.user_id = me and sp.item = 'holiday' and sp.cancelled_at is null
               and sp.payment_id is null
               and sp.starts_on + sp.days - 1 >= today - 30),
        'saved_week', jsonb_build_object(
            'sales', sales,
            'test', sales = 'test' and admin,
            'why_not', why,
            'price_cents', (rules ->> 'cents')::integer,
            'currency', rules ->> 'currency',
            'days', (rules ->> 'days')::integer,
            'earliest', today,
            'latest', latest,
            'months_used', to_jsonb(used),
            'taken', taken,
            'suggested', suggested,
            'pending', pend,
            'weeks', weeks)
          || case when why = 'cancel_limit' then jsonb_build_object('book_from', book_from) else '{}'::jsonb end
    );
end;
$$;

revoke execute on function public.shop_state(date) from public, anon;
grant execute on function public.shop_state(date) to authenticated;

-- Savers and holidays were sold for XP until 10/11/2026. These three keep
-- their signatures and grants for a shop page cached before then, which may
-- call them once; holidays bought with XP run their course (no cancelling).
create or replace function public.buy_streak_saver(p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;
    raise exception 'The shop has changed. Reload the page.';
end;
$$;

revoke execute on function public.buy_streak_saver(date) from public, anon;
grant execute on function public.buy_streak_saver(date) to authenticated;


create or replace function public.buy_holiday(p_days integer, p_start date, p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;
    raise exception 'The shop has changed. Reload the page.';
end;
$$;

revoke execute on function public.buy_holiday(integer, date, date) from public, anon;
grant execute on function public.buy_holiday(integer, date, date) to authenticated;


create or replace function public.cancel_holiday(p_id bigint, p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;
    raise exception 'The shop has changed. Reload the page.';
end;
$$;

revoke execute on function public.cancel_holiday(bigint, date) from public, anon;
grant execute on function public.cancel_holiday(bigint, date) to authenticated;


-- ==========================================================================
-- The calendar guard: a done workout is taken back on the day only
-- ==========================================================================

create or replace function public.guard_calendar_log()
returns trigger
language plpgsql
set search_path = ''
set timezone = 'UTC'
as $$
begin
    -- A done workout is taken back (unticked, or its day deleted) in the
    -- window a tick has and no later: Ranked's placement day and its skipped-
    -- day charges are worked out from the done days, so taking an old one
    -- back would move the placement and undo the charges since. A deleted
    -- account's rows go by cascade, run as the table's owner: not checked.
    if tg_op = 'DELETE' then
        if current_user in ('authenticated', 'anon') and old.workout_done
           and (old.log_date < current_date - 1 or old.log_date > current_date + 1) then
            raise exception 'A workout can only be unticked on the day';
        end if;
        return old;
    end if;

    if current_user in ('authenticated', 'anon') then
        if tg_op = 'INSERT' then
            new.xp_awarded := false;
        elsif new.xp_awarded is distinct from old.xp_awarded then
            raise exception 'XP is awarded by the server';
        elsif new.log_date <> old.log_date or new.user_id <> old.user_id then
            raise exception 'A logged day cannot be moved to another date';
        end if;

        -- Only a fresh tick is checked. The pages save with an upsert, which
        -- arrives here as an INSERT even when the day is already there, so a
        -- weigh-in on an old day that was done long ago must still go through.
        -- A weigh-in outside 20 to 400 kg can only be a typo.
        if new.weight_kg is not null and (new.weight_kg < 20 or new.weight_kg > 400) then
            raise exception 'Enter a weight between 20 and 400 kg';
        end if;

        if new.workout_done
           and (new.log_date < current_date - 1 or new.log_date > current_date + 1)
           and (case when tg_op = 'INSERT'
                     then not exists (select 1 from public.calendar_logs c
                                       where c.user_id = new.user_id and c.log_date = new.log_date and c.workout_done)
                     else not old.workout_done end) then
            raise exception 'A workout can only be ticked off on the day';
        end if;

        -- An untick arrives as an UPDATE, the pages' upsert too (by its
        -- conflict path), so the INSERT half of an upsert is never refused
        -- for it.
        if tg_op = 'UPDATE' and old.workout_done and not new.workout_done
           and (old.log_date < current_date - 1 or old.log_date > current_date + 1) then
            raise exception 'A workout can only be unticked on the day';
        end if;

        -- Eaten meals (food-plan.html) count only on the day too, but the
        -- menu also lets you tick yesterday, and on an evening west of UTC
        -- (Texas after about 19:00) yesterday is two days back by the
        -- server's clock, hence the - 2. An INSERT with an empty list is not
        -- checked: the workout and weight upserts arrive as an INSERT with
        -- the default '{}' even when the day has meals, and their DO UPDATE
        -- leaves meals_done alone.
        if (new.log_date < current_date - 2 or new.log_date > current_date + 1)
           and (case when tg_op = 'INSERT'
                     then cardinality(new.meals_done) > 0
                          and new.meals_done is distinct from coalesce(
                              (select c.meals_done from public.calendar_logs c
                                where c.user_id = new.user_id and c.log_date = new.log_date), '{}')
                     else new.meals_done is distinct from old.meals_done end) then
            raise exception 'Meals can only be ticked off on the day';
        end if;
    end if;

    -- updated_at is when the workout or the weigh-in was logged (the friend
    -- feed shows a training day at that time), so ticking off a meal alone
    -- leaves it where it was.
    if tg_op = 'UPDATE'
       and new.meals_done is distinct from old.meals_done
       and (new.workout_done, new.weight_kg, new.xp_awarded) is not distinct from (old.workout_done, old.weight_kg, old.xp_awarded) then
        new.updated_at := old.updated_at;
    else
        new.updated_at := now();
    end if;
    return new;
end;
$$;

drop trigger if exists guard_calendar_log on public.calendar_logs;
create trigger guard_calendar_log
    before insert or update on public.calendar_logs
    for each row execute function public.guard_calendar_log();

-- Deletes have a trigger of their own, so that running an older file again
-- (it makes the one above, for inserts and updates) leaves it in place.
drop trigger if exists guard_calendar_log_delete on public.calendar_logs;
create trigger guard_calendar_log_delete
    before delete on public.calendar_logs
    for each row execute function public.guard_calendar_log();


notify pgrst, 'reload schema';
