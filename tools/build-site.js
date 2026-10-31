// Builds dist/: the site exactly as the host serves it (every page, script,
// stylesheet and image at the top level). The source folders (html/, css/,
// js/, photos/, data/) are only for working on the code; upload what is in
// dist/ instead of the source folders.
//
//     node tools/build-site.js
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'dist');
const FOLDERS = ['html', 'css', 'js', 'photos', 'data'];
const SKIP = new Set(['.git', '.claude', '.wrangler', 'node_modules', 'dist', 'models', 'supabase', 'tools', '.gitignore', '.gitattributes', '.DS_Store', '_redirects', 'skills-lock.json']);
const TEXT = /\.(html|js|css|json|xml|txt)$/i;

const prefixed = new RegExp('(["\'`(=])/(?:' + FOLDERS.join('|') + ')/', 'g');
const absolute = new RegExp('(https://brotein\\.net)/(?:' + FOLDERS.join('|') + ')/', 'g');
const flatten = (text) => text.replace(prefixed, '$1/').replace(absolute, '$1/');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);

const seen = new Map();
function put(file, from) {
    const name = path.basename(file);
    if (seen.has(name)) throw new Error(`${name} exists in both ${seen.get(name)} and ${from}`);
    seen.set(name, from);
    const target = path.join(out, name);
    if (TEXT.test(name)) fs.writeFileSync(target, flatten(fs.readFileSync(file, 'utf8')));
    else fs.copyFileSync(file, target);
}

// zz- files are git-ignored mockups and prototype pages, never part of the site.
const isMockup = (name) => name.startsWith('zz-');

for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (SKIP.has(entry.name) || isMockup(entry.name)) continue;
    if (entry.isFile()) put(path.join(root, entry.name), 'root');
    else if (FOLDERS.includes(entry.name)) {
        for (const f of fs.readdirSync(path.join(root, entry.name), { withFileTypes: true })) {
            if (f.isFile() && !isMockup(f.name)) put(path.join(root, entry.name, f.name), entry.name);
        }
    }
}
console.log('dist/ ready:', seen.size, 'files');
