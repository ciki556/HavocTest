// The shop's payment function for saved weeks (PART2-SPEC 4.3): the member's
// actions start (open Stripe's checkout page), confirm (what became of the
// payment), release (back without paying) and cancel (a full refund before
// the week starts). The logic is in ../_shared/checkout.js, plain JavaScript,
// so zz-pay-fn.html can run it in a browser; keep this file free of type
// annotations for the same reason.
//
// Secrets (supabase secrets set ...; read on every request, never logged):
//   STRIPE_SECRET_KEY      a restricted key: rk_test_... while testing, rk_live_... live
//   STRIPE_WEBHOOK_SECRET  the webhook endpoint's signing secret, whsec_...
//                          (nothing is sold while the webhook cannot be verified)
//   SITE_ORIGINS           optional: the sites allowed to call this, comma separated
//                          (default https://brotein.net)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set by the platform. Without
// the two Stripe secrets every action answers 503 coming_soon and the shop
// says "Saved weeks are coming soon."
//
// Deploy ALWAYS without the platform's JWT check: this function checks the
// member's token itself, and the site's sb_publishable_ key is not a JWT.
//   supabase functions deploy checkout --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleCheckout } from '../_shared/checkout.js';

// The service role stays inside this function; no session is kept or refreshed.
const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

Deno.serve((request) => handleCheckout(request, {
    env: (name) => Deno.env.get(name),
    db,
    fetch: (input, init) => fetch(input, init),
    now: () => Date.now(),
    log: (line) => (line.level === 'error' ? console.error : console.log)(JSON.stringify(line)),
}));
