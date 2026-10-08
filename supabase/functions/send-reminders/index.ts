// Sends the daily reminders as Web Push, so they arrive with the site closed.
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

    const { data, error } = await db.rpc('due_reminders', { p_hour: REMINDER_HOUR });
    if (error) {
        console.error('due_reminders failed:', error.message);
        return new Response('Could not load reminders', { status: 500 });
    }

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

    if (dead.length) await db.from('push_subscriptions').delete().in('endpoint', dead);
    if (reminded.length) await db.rpc('mark_reminded', { p_users: reminded });

    return Response.json({ due: data?.length ?? 0, sent, reminded: reminded.length, removed: dead.length });
});
