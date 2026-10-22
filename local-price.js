(function () {
    const USD_PRICE = 7.99;
    const RATE_CACHE_KEY = 'brotein_usd_rates';
    const REGION_CURRENCY = {
        AD: 'EUR', AE: 'AED', AF: 'AFN', AL: 'ALL', AM: 'AMD', AO: 'AOA', AR: 'ARS', AT: 'EUR',
        AU: 'AUD', AZ: 'AZN', BA: 'BAM', BD: 'BDT', BE: 'EUR', BG: 'EUR', BH: 'BHD', BI: 'BIF',
        BN: 'BND', BO: 'BOB', BR: 'BRL', BS: 'BSD', BT: 'BTN', BW: 'BWP', BY: 'BYN', BZ: 'BZD',
        CA: 'CAD', CD: 'CDF', CF: 'XAF', CG: 'XAF', CH: 'CHF', CI: 'XOF', CL: 'CLP', CM: 'XAF',
        CN: 'CNY', CO: 'COP', CR: 'CRC', CV: 'CVE', CY: 'EUR', CZ: 'CZK', DE: 'EUR', DJ: 'DJF',
        DK: 'DKK', DO: 'DOP', DZ: 'DZD', EE: 'EUR', EG: 'EGP', ES: 'EUR', ET: 'ETB', FI: 'EUR',
        FJ: 'FJD', FR: 'EUR', GA: 'XAF', GB: 'GBP', GE: 'GEL', GH: 'GHS', GM: 'GMD', GN: 'GNF',
        GR: 'EUR', GT: 'GTQ', HK: 'HKD', HN: 'HNL', HR: 'EUR', HU: 'HUF', ID: 'IDR', IE: 'EUR',
        IL: 'ILS', IN: 'INR', IQ: 'IQD', IR: 'IRR', IS: 'ISK', IT: 'EUR', JM: 'JMD', JO: 'JOD',
        JP: 'JPY', KE: 'KES', KG: 'KGS', KH: 'KHR', KM: 'KMF', KR: 'KRW', KW: 'KWD', KZ: 'KZT',
        LA: 'LAK', LB: 'LBP', LK: 'LKR', LT: 'EUR', LU: 'EUR', LV: 'EUR', LY: 'LYD', MA: 'MAD',
        MD: 'MDL', ME: 'EUR', MG: 'MGA', MK: 'MKD', ML: 'XOF', MM: 'MMK', MN: 'MNT', MT: 'EUR',
        MU: 'MUR', MV: 'MVR', MW: 'MWK', MX: 'MXN', MY: 'MYR', MZ: 'MZN', NA: 'NAD', NE: 'XOF',
        NG: 'NGN', NL: 'EUR', NO: 'NOK', NP: 'NPR', NZ: 'NZD', OM: 'OMR', PA: 'PAB', PE: 'PEN',
        PG: 'PGK', PH: 'PHP', PK: 'PKR', PL: 'PLN', PT: 'EUR', PY: 'PYG', QA: 'QAR', RO: 'RON',
        RS: 'RSD', RU: 'RUB', RW: 'RWF', SA: 'SAR', SE: 'SEK', SG: 'SGD', SI: 'EUR', SK: 'EUR',
        SN: 'XOF', TH: 'THB', TJ: 'TJS', TM: 'TMT', TN: 'TND', TR: 'TRY', TW: 'TWD', TZ: 'TZS',
        UA: 'UAH', UG: 'UGX', US: 'USD', UY: 'UYU', UZ: 'UZS', VE: 'VES', VN: 'VND', XK: 'EUR',
        YE: 'YER', ZA: 'ZAR', ZM: 'ZMW'
    };

    function localCurrency() {
        const locales = navigator.languages?.length ? navigator.languages : [navigator.language];
        for (const locale of locales) {
            try {
                const region = new Intl.Locale(locale).maximize().region;
                if (region && REGION_CURRENCY[region]) return REGION_CURRENCY[region];
            } catch (error) {
                continue;
            }
        }
        return 'USD';
    }

    async function exchangeRate(currency) {
        try {
            const cached = JSON.parse(localStorage.getItem(RATE_CACHE_KEY) || 'null');
            if (cached && Date.now() - cached.savedAt < 86400000 && cached.rates?.[currency]) {
                return cached.rates[currency];
            }
        } catch (error) {
            // Storage may be unavailable; fetch a fresh rate instead.
        }

        const response = await fetch('https://open.er-api.com/v6/latest/USD');
        if (!response.ok) throw new Error('Exchange rates unavailable');
        const data = await response.json();
        const rate = Number(data.rates?.[currency]);
        if (!Number.isFinite(rate) || rate <= 0) throw new Error('Currency rate unavailable');
        try {
            localStorage.setItem(RATE_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), rates: data.rates }));
        } catch (error) {
            // Rendering still works when storage is unavailable.
        }
        return rate;
    }

    async function refresh(root = document) {
        const prices = root.querySelectorAll('[data-local-price]');
        if (!prices.length) return;

        const currency = localCurrency();
        let rate = 1;
        if (currency !== 'USD') {
            try {
                rate = await exchangeRate(currency);
            } catch (error) {
                rate = null;
            }
        }

        prices.forEach((element) => {
            const usd = Number(element.dataset.usdPrice || USD_PRICE);
            if (currency === 'USD' || rate === null) {
                element.textContent = new Intl.NumberFormat('en-US', {
                    style: 'currency', currency: 'USD'
                }).format(usd);
                return;
            }
            const amount = new Intl.NumberFormat(navigator.language, {
                style: 'currency', currency, maximumFractionDigits: 2
            }).format(usd * rate);
            element.textContent = '\u2248' + amount;
        });
    }

    window.BroteinPrice = { refresh };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => refresh());
    } else {
        refresh();
    }
})();