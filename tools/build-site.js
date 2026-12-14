// Builds dist/: the site exactly as the host serves it (every page, script,
// stylesheet and image at the top level; a subfolder such as photos/ranks/
// keeps its own name, so /photos/ranks/x.png is served as /ranks/x.png). The
// source folders (html/, css/, js/, photos/, data/) are only for working on
// the code; upload what is in dist/ instead of the source folders.
//
//     node tools/build-site.js
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'dist');
const FOLDERS = ['html', 'css', 'js', 'photos', 'data'];
const SKIP = new Set(['.git', 'ecosystem', '.claude', '.wrangler', 'node_modules', 'dist', 'models', 'supabase', 'tools', '.gitignore', '.gitattributes', '.DS_Store', '_redirects', 'skills-lock.json']);
const TEXT = /\.(html|js|css|json|xml|txt)$/i;

// After a space too: the second file of a srcset ("x-sm.png 96w, /photos/...").
const prefixed = new RegExp('(["\'`(=\\s])/(?:' + FOLDERS.join('|') + ')/', 'g');
const absolute = new RegExp('(https://brotein\\.net)/(?:' + FOLDERS.join('|') + ')/', 'g');
const flatten = (text) => text.replace(prefixed, '$1/').replace(absolute, '$1/');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);

const seen = new Map();
function put(file, from, sub = '') {
    const name = path.join(sub, path.basename(file));
    if (seen.has(name)) throw new Error(`${name} exists in both ${seen.get(name)} and ${from}`);
    seen.set(name, from);
    const target = path.join(out, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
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
            if (isMockup(f.name)) continue;
            if (f.isFile()) put(path.join(root, entry.name, f.name), entry.name);
            else if (f.isDirectory()) {
                // One level of subfolders keeps its name (photos/ranks/ -> ranks/).
                for (const g of fs.readdirSync(path.join(root, entry.name, f.name), { withFileTypes: true })) {
                    if (g.isFile() && !isMockup(g.name)) put(path.join(root, entry.name, f.name, g.name), entry.name + '/' + f.name, f.name);
                }
            }
        }
    }
}
console.log('dist/ ready:', seen.size, 'files');
