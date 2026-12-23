'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const Module = require('node:module');
const { pathToFileURL } = require('node:url');

let ui, renderGate;
test.before(async () => {
    const admin = path.resolve(__dirname, '../../../ecommerce-admin').replaceAll('\\', '/');
    const filename = admin + '/domain-access-test.cjs';
    const req = Module.createRequire(filename);
    const { rolldown } = await import(pathToFileURL(req.resolve('rolldown')));
    const bundle = await rolldown({
        input: 'virtual:domain', platform: 'node',
        external: ['react', 'react/jsx-runtime', 'react-dom', 'react-router-dom', 'lucide-react'],
        plugins: [{
            name: 'domain-access-fixture',
            resolveId(id) {
                if (id.endsWith('/context/AuthContext')) return 'virtual:auth';
                if (id.startsWith('virtual:')) return id;
            },
            load(id) {
                if (id === 'virtual:auth') return 'let user; export function setUser(value) { user = value; } export const useAuth = () => ({ user });';
                if (id === 'virtual:domain') return [
                    "export { setUser } from 'virtual:auth';",
                    "export { default as Gate } from '" + admin + "/src/components/RequireFeature.jsx';",
                    "export { filterVendorNavigation } from '" + admin + "/src/config/dashboardNavigation.jsx';"
                ].join('\n');
            }
        }]
    });
    try {
        const { output } = await bundle.generate({ format: 'cjs' });
        const compiled = new Module(filename, module);
        compiled.paths = Module._nodeModulePaths(admin);
        compiled._compile(output[0].code, filename);
        ui = compiled.exports;
    } finally { await bundle.close(); }
    const el = req('react').createElement;
    const { MemoryRouter } = req('react-router-dom');
    const { renderToStaticMarkup } = req('react-dom/server');
    renderGate = user => {
        ui.setUser(user);
        return renderToStaticMarkup(el(MemoryRouter, null,
            el(ui.Gate, { feature: 'customDomain' }, el(ui.Gate, { feature: 'storeBuilder' }, 'SETUP_FORM'))));
    };
});

const userFor = (reason, role = 'VendorAdmin') => ({
    role,
    planAccess: { featureStatuses: {
        customDomain: { reason, enabled: reason === 'enabled', planAllowed: reason !== 'plan_disabled' },
        storeBuilder: { enabled: true }
    } }
});
const domains = user => ui.filterVendorNavigation(user).flatMap(group => group.items)
    .filter(item => item.path === '/dashboard/domain');

test('Pro shops with provisioning disabled get an access explanation without an upgrade or setup form', () => {
    const owner = userFor('shop_override_disabled');
    assert.equal(domains(owner).length, 1);
    const html = renderGate(owner);
    assert.match(html, /included in your plan/i);
    assert.match(html, /href="\/dashboard\/support"/);
    assert.doesNotMatch(html, /upgrade|SETUP_FORM|mailto:/i);
});

test('plan-ineligible owners see plan information, while restricted staff have no domain navigation', () => {
    const owner = userFor('plan_disabled');
    assert.equal(domains(owner).length, 1);
    const html = renderGate(owner);
    assert.match(html, /Growth and Pro/);
    assert.match(html, /href="\/dashboard\/billing"/);
    assert.doesNotMatch(html, /SETUP_FORM/);
    for (const reason of ['enabled', 'shop_override_disabled', 'plan_disabled']) {
        const staff = userFor(reason, 'VendorStaff');
        assert.deepEqual(domains(staff), []);
        assert.doesNotMatch(renderGate(staff), /dashboard\/billing/);
    }
});

test('the setup form requires both effective decisions and fails closed without access data', () => {
    const eligible = userFor('enabled');
    assert.equal(domains(eligible).length, 1);
    assert.match(renderGate(eligible), /SETUP_FORM/);
    eligible.planAccess.featureStatuses.storeBuilder.enabled = false;
    assert.doesNotMatch(renderGate(eligible), /SETUP_FORM/);
    delete eligible.planAccess.featureStatuses.storeBuilder;
    assert.doesNotMatch(renderGate(eligible), /SETUP_FORM/);
    assert.equal(domains(eligible)[0]?.id, 'domain-access');
    assert.doesNotMatch(renderGate({ role: 'VendorAdmin' }), /SETUP_FORM/);
    assert.doesNotMatch(renderGate(userFor('subscription_inactive')), /SETUP_FORM/);
});
