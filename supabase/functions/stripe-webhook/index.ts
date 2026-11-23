// Stripe's events for saved weeks (PART2-SPEC 4.5): a checkout that was paid
// (the week is granted, or refunded when it cannot be used), a checkout that
// expired, a refund, a dispute. Every event is checked against its
// Stripe-Signature, handled once, and answered 200 only after every change
// it causes is written; on a 500 Stripe sends it again. The logic is in
// ../_shared/webhook.js, plain JavaScript, so zz-pay-fn.html can run it in a
// browser; keep this file free of type annotations for the same reason.
//
// Secrets (supabase secrets set ...; read on every request, never logged):
//   STRIPE_SECRET_KEY      the same restricted key as the checkout function
//                          (refunds the database says are owed)
//   STRIPE_WEBHOOK_SECRET  this endpoint's signing secret, whsec_...
// Without them every event answers 503 and Stripe keeps it (it retries for days).
//
// Stripe endpoint (Developers, Webhooks): https://<project ref>.supabase.co/functions/v1/stripe-webhook
// with the events checkout.session.completed, checkout.session.async_payment_succeeded,
// checkout.session.expired, charge.refunded and charge.dispute.created.
//
// Deploy ALWAYS without the platform's JWT check: Stripe calls this, not a member.
//   supabase functions deploy stripe-webhook --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleWebhook } from '../_shared/webhook.js';

// The service role stays inside this function; no session is kept or refreshed.
const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

Deno.serve((request) => handleWebhook(request, {
    env: (name) => Deno.env.get(name),
    db,
    fetch: (input, init) => fetch(input, init),
    now: () => Date.now(),
    log: (line) => (line.level === 'error' ? console.error : console.log)(JSON.stringify(line)),
}));
