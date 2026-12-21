// The top three of Ranked's top 100 as a podium (html/ranked.html #rkPodium,
// the orange design): 1st in the middle and highest with a crown, 2nd on the
// left, 3rd on the right, each on a dark capsule base with the place in the
// orange gradient and the RP. ranked.js draws the rest of the list and hands
// this file its own helpers, so a row reads the same in both (the face, the
// name, the rank with its division, the label a screen reader hears).
//
//   BroteinRankedBoard.podium(rows, h)  markup for rows (the first three of
//                        the board, in place order; one or two is fine), or ''
//     h = { esc, num, t, face(row), name(row), tier(row), label(row), href(row) }
(function () {
    'use strict';

    const SIDES = [1, 0, 2];            // left to right: 2nd, 1st, 3rd
    const SLOTS = ['is-1st', 'is-2nd', 'is-3rd'];
    const ORDINALS = ['1st', '2nd', '3rd'];
    const RINGS = 4;

    // "1st" as a big number and a small ending, whatever the language makes of it.
    function placeHtml(index, h) {
        const word = h.t(ORDINALS[index]);
        const match = /^(\d+)(.*)$/.exec(word);
        if (!match) return h.esc(word);
        return h.esc(match[1]) + (match[2] ? '<small>' + h.esc(match[2]) + '</small>' : '');
    }

    function crown() {
        return window.FL_ICON ? window.FL_ICON('crown-fill', 'rk-pod-crown') : '';
    }

    function star() {
        return window.FL_ICON ? window.FL_ICON('star') : '';
    }

    function placeCard(row, index, h) {
        const cls = 'rk-pod-p ' + SLOTS[index] + (row.me ? ' is-me' : '');
        return `<div class="rk-pod-slot" role="listitem"><a class="${cls}" href="${h.esc(h.href(row))}" aria-label="${h.esc(h.label(row))}">` +
            (index === 0 ? crown() : '') +
            h.face(row) +
            `<span class="rk-pod-name" data-no-translate>${h.esc(h.name(row))}</span>` +
            `<span class="rk-pod-tier">${h.tier(row)}</span>` +
            `<span class="rk-pod-base" aria-hidden="true"><span class="k-place">${placeHtml(index, h)}</span>` +
            `<span class="k-points">${star()}${h.esc(h.num(row.rp))}</span></span></a></div>`;
    }

    function podium(rows, h) {
        const top = (Array.isArray(rows) ? rows : []).slice(0, SLOTS.length);
        if (!top.length) return '';
        const rings = '<span class="rk-pod-rings" aria-hidden="true">' + '<i></i>'.repeat(RINGS) + '</span>';
        return rings + SIDES.filter((index) => top[index]).map((index) => placeCard(top[index], index, h)).join('');
    }

    window.BroteinRankedBoard = Object.freeze({ podium });
})();
