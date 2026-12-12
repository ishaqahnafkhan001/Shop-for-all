'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Run each pure preview hook with a small deterministic effect lifecycle.
// URL doubles make stale allocations and double revocation observable.
for (const [app, name, form] of [
    ['ecommerce-admin', 'useProductImagePreviews', 'pages/dashboard/Returns.jsx'],
    ['ecommerce-storefront', 'useReturnPreviews', 'app/[subdomain]/track/page.jsx']
]) {
    test(app + ' return previews allocate only on selection, release on removal and unmount', async () => {
        const directory = path.resolve(__dirname, '../../..', app, 'src');
        const source = fs.readFileSync(path.join(directory, 'hooks', name + '.js'), 'utf8');
        const component = fs.readFileSync(path.join(directory, form), 'utf8');
        assert.ok(component.includes(name + '('));
        assert.ok(!component.includes('URL.createObjectURL('));
        const effects = [];
        const created = [];
        const revoked = [];
        const ref = {};
        let previews = [];
        let index;
        const context = {
            queueMicrotask,
            URL: {
                createObjectURL(file) {
                    created.push(file);
                    return 'blob:synthetic-' + created.length;
                },
                revokeObjectURL(url) { revoked.push(url); }
            },
            useRef(initial) { ref.current ??= initial; return ref; },
            useState() { return [previews, next => { previews = next; }]; },
            useEffect(fn, deps) {
                const previous = effects[index];
                if (!previous || deps.some((value, n) => value !== previous.deps[n])) {
                    previous?.cleanup();
                    effects[index] = { deps, cleanup: fn() };
                }
                index++;
            }
        };
        const hook = vm.runInNewContext(source.replace(/^import .*$/m, '').replace('export const', 'const') + '\n' + name, context);
        const render = files => { index = 0; return hook(files); };
        const a = { name: 'a.png' };
        const b = { name: 'b.png' };
        const first = [a, b];
        render(first);
        await Promise.resolve();
        assert.equal(render(first).length, 2);
        render([a, b]);
        await Promise.resolve();
        assert.deepEqual(created, [a, b]);
        assert.deepEqual(revoked, []);
        const remaining = render([b]);
        assert.equal(remaining.length, 1);
        assert.equal(remaining[0].url, 'blob:synthetic-2');
        assert.deepEqual(revoked, ['blob:synthetic-1']);
        for (const effect of effects) effect.cleanup();
        assert.deepEqual(revoked, ['blob:synthetic-1', 'blob:synthetic-2']);
    });
}
