// A topographic contour map for the home page background.
//
// Drawn rather than shipped as an image: it costs no request, stays sharp at
// any size, and the colour is ours to change. The shapes come from fractal
// value noise traced at even heights with marching squares, which is what a
// real contour map is, so the lines nest and branch the way they should.
(function () {
    var COLS = 116;          // grid across
    var ROWS = 74;           // grid down
    var LEVELS = 17;         // how many heights to trace
    var SEED = 2026;

    // ---- value noise -----------------------------------------------------
    function hash(x, y, seed) {
        var n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177);
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
    }

    function smooth(t) { return t * t * (3 - 2 * t); }

    function noise(x, y, seed) {
        var xi = Math.floor(x), yi = Math.floor(y);
        var u = smooth(x - xi), v = smooth(y - yi);
        var a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed);
        var c = hash(xi, yi + 1, seed), d = hash(xi + 1, yi + 1, seed);
        return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    }

    // Four octaves: broad shapes with smaller folds laid over them.
    function height(x, y) {
        var total = 0, amp = 1, freq = 1, norm = 0;
        for (var o = 0; o < 4; o++) {
            total += noise(x * freq, y * freq, SEED + o * 101) * amp;
            norm += amp;
            amp *= 0.5;
            freq *= 2;
        }
        return total / norm;
    }

    // ---- marching squares ------------------------------------------------
    // Which cell edges a contour crosses, by which corners are above the line.
    // T top, R right, B bottom, L left; corners are a (top left) then clockwise.
    var CASES = [
        [], ['L', 'T'], ['T', 'R'], ['L', 'R'],
        ['R', 'B'], ['L', 'T', 'R', 'B'], ['T', 'B'], ['L', 'B'],
        ['L', 'B'], ['T', 'B'], ['T', 'R', 'L', 'B'], ['R', 'B'],
        ['L', 'R'], ['T', 'R'], ['L', 'T'], []
    ];

    function trace(field, level) {
        var parts = [];

        for (var j = 0; j < ROWS - 1; j++) {
            for (var i = 0; i < COLS - 1; i++) {
                var a = field[j][i], b = field[j][i + 1];
                var c = field[j + 1][i + 1], d = field[j + 1][i];

                var index = (a > level ? 1 : 0) | (b > level ? 2 : 0) |
                            (c > level ? 4 : 0) | (d > level ? 8 : 0);
                var edges = CASES[index];
                if (!edges.length) continue;

                // Where along each edge the contour actually crosses.
                var point = {
                    T: [i + (level - a) / (b - a), j],
                    R: [i + 1, j + (level - b) / (c - b)],
                    B: [i + (level - d) / (c - d), j + 1],
                    L: [i, j + (level - a) / (d - a)]
                };

                for (var e = 0; e < edges.length; e += 2) {
                    var from = point[edges[e]];
                    var to = point[edges[e + 1]];
                    parts.push('M' + from[0].toFixed(2) + ' ' + from[1].toFixed(2) +
                               'L' + to[0].toFixed(2) + ' ' + to[1].toFixed(2));
                }
            }
        }
        return parts.join('');
    }

    function build() {
        var field = [];
        for (var j = 0; j < ROWS; j++) {
            field[j] = [];
            for (var i = 0; i < COLS; i++) {
                field[j][i] = height(i * 0.040, j * 0.040);
            }
        }

        var paths = '';
        for (var n = 0; n < LEVELS; n++) {
            // Heights spread across the middle of the range, where the noise
            // actually lives, so every level draws something.
            var level = 0.24 + (n / (LEVELS - 1)) * 0.52;
            var d = trace(field, level);
            if (d) paths += '<path d="' + d + '"/>';
        }

        return '<svg viewBox="0 0 ' + (COLS - 1) + ' ' + (ROWS - 1) +
               '" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' + paths + '</svg>';
    }

    function draw() {
        if (document.querySelector('.topo')) return;
        var holder = document.createElement('div');
        holder.className = 'topo';
        holder.setAttribute('aria-hidden', 'true');
        holder.innerHTML = build();
        document.body.insertBefore(holder, document.body.firstChild);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', draw);
    } else {
        draw();
    }
})();
