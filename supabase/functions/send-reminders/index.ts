// Sends the daily reminders as Web Push, so they arrive with the site closed,
// and the duel pushes (a challenge, an accepted duel, a result).
// Called every 15 minutes by pg_cron (see supabase/push-migration.sql).
//
// Secrets (supabase secrets set ...):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:you@example.com),
//   CRON_SECRET (any long random string; the cron job sends it as x-cron-secret)
// Deploy without JWT verification, since the caller is the database, not a member:
//   supabase functions deploy send-reminders --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';

const REMINDER_HOUR = 9;
// Duel pushes asked for at a time. While a batch comes back full another one
// is asked for, until DUEL_PUSH_MS into the duel pushes; the rest go out on
// the next runs.
const DUEL_PUSH_LIMIT = 200;
const DUEL_PUSH_MS = 60 * 1000;

webpush.setVapidDetails(
    Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@brotein.net',
    Deno.env.get('VAPID_PUBLIC_KEY') ?? '',
    Deno.env.get('VAPID_PRIVATE_KEY') ?? ''
);

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async (request) => {
    const secret = Deno.env.get('CRON_SECRET');
    if (!secret || request.headers.get('x-cron-secret') !== secret) {
        return new Response('Forbidden', { status: 403 });
    }

    // A failed reminders query does not hold up the duel pushes below.
    const { data, error } = await db.rpc('due_reminders', { p_hour: REMINDER_HOUR });
    if (error) console.error('due_reminders failed:', error.message);

    const reminded: string[] = [];
    const dead: string[] = [];
    let sent = 0;

    for (const row of data ?? []) {
        let delivered = row.messages.length === 0;
        for (const sub of row.subscriptions) {
            for (const message of row.messages) {
                try {
                    await webpush.sendNotification(
                        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
                        JSON.stringify(message),
                        { TTL: 60 * 60 * 12, urgency: 'normal' }
                    );
                    delivered = true;
                    sent += 1;
                } catch (err) {
                    const status = (err as { statusCode?: number }).statusCode;
                    if (status === 404 || status === 410) { dead.push(sub.endpoint); break; }
                    console.error('Push failed:', status, (err as Error).message);
                }
            }
        }
        // Retry on the next run if no device could be reached.
        if (delivered) reminded.push(row.user_id);
    }

    // Duels (supabase/duels-migration.sql): due_duel_pushes first fixes the
    // bars of the weeks that have started and settles the duels whose week has
    // locked, then lists the pushes still owed, each with its message and the
    // member's devices. A push counts once one device has taken it, and is
    // marked before the next batch is asked for; one that no device took comes
    // back on the next run.
    const duelStart = Date.now();
    let duelsDue = 0;
    let duelsPushed = 0;
    let duelFailed = false;
    for (;;) {
        const { data: duelRows, error: duelError } = await db.rpc('due_duel_pushes', { p_limit: DUEL_PUSH_LIMIT });
        if (duelError) {
            console.error('due_duel_pushes failed:', duelError.message);
            duelFailed = true;
            break;
        }
        const rows = duelRows ?? [];
        const taken: { duel_id: string; user_id: string; kind: string }[] = [];
        for (const row of rows) {
            let delivered = false;
            for (const sub of row.subscriptions ?? []) {
                if (dead.includes(sub.endpoint)) continue;
                try {
                    await webpush.sendNotification(
                        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
                        JSON.stringify(row.message),
                        { TTL: 60 * 60 * 12, urgency: 'normal' }
                    );
                    delivered = true;
                    sent += 1;
                } catch (err) {
                    const status = (err as { statusCode?: number }).statusCode;
                    if (status === 404 || status === 410) { dead.push(sub.endpoint); continue; }
                    console.error('Duel push failed:', status, (err as Error).message);
                }
            }
            if (delivered) taken.push({ duel_id: row.duel_id, user_id: row.user_id, kind: row.kind });
        }
        duelsDue += rows.length;
        if (taken.length) {
            const { error: markError } = await db.rpc('mark_duel_pushed', { p_items: taken });
            if (markError) {
                // Not marked: asking again now would send them twice.
                console.error('mark_duel_pushed failed:', markError.message);
                duelFailed = true;
                break;
            }
            duelsPushed += taken.length;
        }
        // A short batch was the last; a full one that no device took would come back the same.
        if (rows.length < DUEL_PUSH_LIMIT || !taken.length || Date.now() - duelStart > DUEL_PUSH_MS) break;
    }

    if (dead.length) await db.from('push_subscriptions').delete().in('endpoint', dead);
    if (reminded.length) await db.rpc('mark_reminded', { p_users: reminded });

    return Response.json({
        due: data?.length ?? 0, sent, reminded: reminded.length, removed: dead.length, duelsDue, duelsPushed
    }, { status: error || duelFailed ? 500 : 200 });
});
