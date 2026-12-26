'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

test('historical identity CLI always stops before loading configuration, credentials or a database driver', () => {
    const source = fs.readFileSync(require.resolve('../scripts/migrate-accounts-memberships.js'), 'utf8');
    for (const args of [[], ['--apply'], ['--force']]) {
        const messages = [];
        const runtime = { argv: ['node', 'migrate-accounts-memberships.js', ...args] };
        vm.runInNewContext(source, {
            process: runtime,
            console: { error: message => messages.push(message) },
            require: () => assert.fail('Retired identity migration must have no dependencies')
        });
        assert.equal(runtime.exitCode, 1);
        assert.equal(messages.length, 1);
        assert.match(messages[0], /IDENTITY_REVIEW_REQUIRED/);
    }
});
