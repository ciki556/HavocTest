// @ts-check
// The words Stripe's checkout page shows for a saved week, in the app's four
// languages (the same wording as js/i18n.js; French says "vous"). Dates are
// DD/MM. The payment's description in Stripe's Dashboard stays English.

/** @typedef {'en' | 'es' | 'fr' | 'de'} Lang */

const COPY = Object.freeze({
    en: Object.freeze({
        name: 'Saved week',
        range: '{from} to {to}',
        future: 'Your saved week starts on {date}. Until then you can cancel it in the Brotein shop for a full refund.',
        today: "Your saved week starts today. By paying you ask for it to start now, so it can't be cancelled in the Brotein shop.",
    }),
    es: Object.freeze({
        name: 'Semana protegida',
        range: 'del {from} al {to}',
        future: 'Tu semana protegida empieza el {date}. Hasta entonces puedes cancelarla en la tienda de Brotein y recuperar todo.',
        today: 'Tu semana protegida empieza hoy. Al pagar pides que empiece ya, así que no se puede cancelar en la tienda de Brotein.',
    }),
    fr: Object.freeze({
        name: 'Semaine protégée',
        range: 'du {from} au {to}',
        future: 'Votre semaine protégée commence le {date}. D’ici là, vous pouvez l’annuler dans la boutique Brotein pour un remboursement complet.',
        today: 'Votre semaine protégée commence aujourd’hui. En payant, vous demandez qu’elle commence tout de suite : elle ne peut donc pas être annulée dans la boutique Brotein.',
    }),
    de: Object.freeze({
        name: 'Schutzwoche',
        range: '{from} bis {to}',
        future: 'Deine Schutzwoche beginnt am {date}. Bis dahin kannst du sie im Brotein-Shop stornieren und bekommst alles zurück.',
        today: 'Deine Schutzwoche beginnt heute. Mit der Zahlung verlangst du den sofortigen Start, deshalb kann sie nicht im Brotein-Shop storniert werden.',
    }),
});

/**
 * The app's language from a request, English for anything else.
 * @param {unknown} value
 * @returns {Lang}
 */
export function pickLang(value) {
    return value === 'es' || value === 'fr' || value === 'de' ? value : 'en';
}

/**
 * "2026-11-24" as "24/11".
 * @param {string} day
 * @returns {string}
 */
export function dayMonth(day) {
    return `${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

/**
 * "2026-11-24" as "24/11/2026".
 * @param {string} day
 * @returns {string}
 */
export function fullDate(day) {
    return `${dayMonth(day)}/${day.slice(0, 4)}`;
}

/**
 * @param {string} template
 * @param {Record<string, string>} values
 * @returns {string}
 */
function fill(template, values) {
    return template.replace(/\{(\w+)\}/g, (whole, name) => (name in values ? values[name] : whole));
}

/**
 * The product's name on Stripe's page: "Saved week".
 * @param {Lang} lang
 * @returns {string}
 */
export function productName(lang) {
    return COPY[lang].name;
}

/**
 * The product's description on Stripe's page: "24/11 to 30/11".
 * @param {Lang} lang
 * @param {string} from
 * @param {string} to
 * @returns {string}
 */
export function productDescription(lang, from, to) {
    return fill(COPY[lang].range, { from: dayMonth(from), to: dayMonth(to) });
}

/**
 * The line beside Stripe's Pay button: the cancel rule, or for a week that
 * starts today the consent to an immediate start.
 * @param {Lang} lang
 * @param {string} startsOn
 * @param {boolean} startsToday
 * @returns {string}
 */
export function submitMessage(lang, startsOn, startsToday) {
    return startsToday ? COPY[lang].today : fill(COPY[lang].future, { date: dayMonth(startsOn) });
}

/**
 * The payment's description in Stripe's Dashboard (English):
 * "Saved week 24/11/2026 to 30/11/2026".
 * @param {string} from
 * @param {string} to
 * @returns {string}
 */
export function dashboardDescription(from, to) {
    return `Saved week ${fullDate(from)} to ${fullDate(to)}`;
}
