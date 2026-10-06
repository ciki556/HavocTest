// Shared word filter for usernames and display names.
// Mild words are blocked only as whole words, so names like Cassandra, Hassan or Dickens pass.
// The slurs are blocked wherever they appear, even spelled with digits or spaces between letters.
(function () {
    // Base64 so the words themselves are not printed in the source.
    const encodedMild = [
        'ZnVjaw==', 'c2hpdA==', 'Yml0Y2g=', 'YXNzaG9sZQ==', 'YXNz', 'ZGFtbg==',
        'Y3JhcA==', 'ZGljaw==', 'cHVzc3k=', 'Y3VudA==', 'd2hvcmU=', 'c2x1dA=='
    ];
    const encodedSevere = ['bmlnZ2Vy', 'bmlnZ2E='];

    function decodeList(list) {
        try { return list.map((item) => atob(item)); } catch (error) { return []; }
    }

    const mild = new Set(decodeList(encodedMild));
    const severe = decodeList(encodedSevere);
    const leet = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '8': 'b' };

    // Lowercase, strip accents, undo digit spellings (sh1t), shorten long runs of a letter (fuuuck).
    function normalize(text) {
        return String(text || '')
            .toLowerCase()
            .normalize('NFKD')
            .replace(/\p{Diacritic}/gu, '')
            .replace(/[013457@$8]/g, (ch) => leet[ch] || ch);
    }

    // Split into words. Letters written one at a time (f.u.c.k, s h i t) are read as one word.
    function wordsOf(normalized) {
        const words = [];
        let run = '';
        for (const token of normalized.split(/[^a-z0-9]+/).filter(Boolean)) {
            if (token.length === 1) { run += token; continue; }
            if (run) { words.push(run); run = ''; }
            words.push(token);
        }
        if (run) words.push(run);
        return words;
    }

    function containsProfanity(text) {
        if (!text) return false;
        const normalized = normalize(text);
        for (const word of wordsOf(normalized)) {
            const squeezed = word.replace(/([a-z0-9])\1+/g, '$1');
            if (mild.has(word) || mild.has(squeezed)) return true;
            if (severe.includes(word) || severe.includes(squeezed)) return true;
        }
        const joined = normalized.replace(/[^a-z0-9]/g, '');
        return severe.some((word) => joined.includes(word));
    }

    window.containsProfanity = containsProfanity;
})();
