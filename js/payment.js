// Stripe's return page (payment.html) for a visitor who is not signed in
// here: the iPhone home-screen app can open Stripe in an in-app browser that
// does not share the app's sign-in. A signed-in visitor never sees it, as
// gate.js sends them on to the shop, which confirms the payment. This page
// only says what happened: it reads nothing and stores nothing. Stripe
// always sends ?checkout=done or ?checkout=back; any other visit (a typed
// or shared address) shows the plain "Payments" poster and the link.
(function () {
    const which = new URLSearchParams(location.search).get('checkout');
    const id = which === 'done' ? 'payDone' : (which === 'back' ? 'payBack' : 'payNone');
    const shown = document.getElementById(id);
    if (shown) shown.hidden = false;
    // The round mark's icon (HAVOC's own set, js/havoc-icons.js).
    if (window.HavocUI) {
        document.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = window.HavocUI.icon(el.dataset.icon); });
    }
})();
