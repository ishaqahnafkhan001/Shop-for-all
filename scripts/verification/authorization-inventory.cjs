'use strict';

// Offline source index. Indirect predicates require manual review.
const fs = require('node:fs');
const path = require('node:path');
const base = path.resolve(__dirname, '../../ecommerce-backend/backend');
const parser = require(require.resolve('@babel/parser', { paths: [path.resolve(base, '../../ecommerce-admin')] }));
const output = path.resolve(base, '../../docs/remediation/batch-04');
const routes = [], services = [];
const read = file => fs.readFileSync(path.join(base, file), 'utf8').replaceAll('\r', '');
const app = read('app.js');
const mounts = { superAdminBillingRoutes: '/api/super-admin/billing', superAdminBadgeRoutes: '/api/super-admin/badges' };
const refs = Object.fromEntries([...app.matchAll(/const (\w+) = require\('.\/routes\/(\w+)'\)/g)].map(m => [m[1],m[2]]));
for (const [,url,name] of app.matchAll(/app.use\('([^']+)',[^;\n]*?(\w+)\);/g)) {
    if (!refs[name]) throw Error('Review mount ' + name);
    mounts[refs[name]] = url;
}
function walk(node, fn) {
    if (!node || typeof node !== 'object') return;
    if (node.type) fn(node);
    for (const key of Object.keys(node)) if (!['loc','leadingComments','trailingComments','extra'].includes(key)) walk(node[key],fn);
}
const methods = new Set(['find','findOne','findById','findOneAndUpdate','findOneAndDelete','findByIdAndUpdate',
    'findByIdAndDelete','updateOne','updateMany','deleteOne','deleteMany','countDocuments','distinct','aggregate',
    'populate','insertMany','bulkWrite','save','create','replaceOne','findOneAndReplace','exists','findOneAndRemove']);
function category(mount,route,op,chain) {
    if (mount === '[unmounted]') return 'unmounted';
    if (route.includes('/finance/')) return 'finance';
    if (mount.startsWith('/api/super-admin') || mount === '/api/support') return 'platform';
    if (mount === '/api/auth') return 'identity';
    if (route.includes('/webhooks/')) return 'provider';
    if (mount === '/api/storefront' && /checkout|access/.test(route)) return 'customer/proof';
    if (mount === '/api/storefront' && (op !== 'get' || chain.includes('protect'))) return 'customer';
    if (route.includes('/storefront/') || mount === '/api/storefront' || mount.startsWith('/api/public') || mount === '/api/analytics' ||
        !mount || (mount === '/api/store-builder' && !route.includes('/admin'))) return op === 'get' ? 'public read' : 'public submission';
    if (/\/(vendor-verification|billing|support|privacy|notifications)(\/|$)/.test(route)) return 'recovery/service';
    if (/\/returns|\/orders\/:id\/(status|cancel)$/.test(route)) return 'obligation';
    return 'merchant';
}
for (const dir of ['routes','controllers','services','middlewares','workers','models','scripts','.']) {
    const files = dir === '.' ? ['app.js'] : fs.readdirSync(path.join(base,dir),{recursive:true})
        .filter(p => p.endsWith('.js') || p.endsWith('.cjs')).map(p => path.posix.join(dir,p.replaceAll('\\','/')));
    for (const file of files.sort()) {
        const src = read(file);
        const ast = parser.parse(src,{sourceType:'unambiguous'});
        const name = path.basename(file,'.js');
        const mount = dir === '.' ? '' : mounts[name] || '[unmounted]';
        const common = name.startsWith('superAdmin') && name !== 'superAdminRoutes' ? ['protect','requirePlatformRole'] : [];
        const short = n => src.slice(n.start,n.end).replace(/\s+/g,' ').replaceAll('|','/');
        const arrays = {}, loops = {};
        const notes = [];
        walk(ast, n => {
            if (n.type === 'ForOfStatement' && n.right?.type === 'ArrayExpression' && n.left.declarations) {
                loops[n.left.declarations[0].id.name] = n.right.elements;
            }
            if (n.type === 'VariableDeclarator' && n.init?.type === 'ArrayExpression') arrays[n.id.name] = n.init.elements.filter(Boolean).map(short);
            if (n.type !== 'CallExpression' || n.callee.type !== 'MemberExpression') return;
            const op = n.callee.property.name;
            const root = n.callee.object.name;
            const line = n.loc.start.line;
            if (['app','router'].includes(root) && ['get','use','post','put','delete','patch','head','options'].includes(op)) {
                if (op === 'use' && (root === 'app' || n.arguments[0]?.type === 'StringLiteral')) return;
                const guards = n.arguments.slice(op === 'use' ? 0 : 1).flatMap(a => a.type === 'SpreadElement'
                    ? arrays[a.argument.name] || [short(a)] : ['ArrowFunctionExpression','FunctionExpression'].includes(a.type)
                        ? ['inline@'+a.loc.start.line] : [short(a).slice(0,105)]);
                if (op === 'use') { common.push(...guards);return; }
                const pattern = n.arguments[0];
                const targets = pattern.type === 'TemplateLiteral' && pattern.expressions.length === 1 &&
                    loops[pattern.expressions[0].name]?.map(target => ({ type:'StringLiteral',
                        value:pattern.quasis[0].value.cooked + target.value + pattern.quasis[1].value.cooked }));
                for (const node of targets || pattern.elements || [pattern]) {
                    if (node.type !== 'StringLiteral') throw Error('Unclassified path '+file+' '+line);
                    const route = mount + node.value;
                    const chain = [...common,...guards];
                    routes.push({file,line,method:op.toUpperCase(),route,kind:category(mount,route,op,chain),chain:chain.join(' → ')});
                }
            }
            if (!methods.has(op) || (op === 'find' && n.arguments[0]?.type === 'ArrowFunctionExpression')) return;
            const args = n.arguments.map(short).join(' ');
            const label = /\b(shop_id|shopId|tenantId|tenant_id|resourceShop|shop|scopeShop)\b/.test(args) ? 'T' :
                /\b(accountId|account_id|legacyUser_id|membershipId|customerId|userId|recipientId|actorId)\b/.test(args) ? 'A' :
                op === 'populate' ? 'P' : op === 'save' ? 'S' : 'R';
            notes.push({line,model:root || 'chain',op,label});
        });
        if (notes.length) services.push({file,notes});
    }
}
const records = services.flatMap(r => r.notes);
const counts = list => list.reduce((acc,k) => ({...acc,[k]:(acc[k]||0)+1}),{});
const summary = {routes:routes.length, classes:counts(routes.map(r=>r.kind)), files:services.length,
    calls:records.length, markers:counts(records.map(r=>r.label))};
const lines = [
    '# HTTP policy and service ownership index','',
    'Regenerate with node scripts/verification/authorization-inventory.cjs from a clean installation. These are source locations and handler chains. Inline guards, delegated filters and model middleware require separate review. The index does not prove runtime enforcement. See 04, 05, 07, 08 and 11.','',
    '## HTTP declarations','',
    'Includes inherited router guards. Application-wide origin handling, request limits, CSRF and shared session policy are described separately. The plan-change logging pre-handler points to the same paths as enforcing handlers. The purchase-order router stays unmounted.','',
    '|Method and path|Class|Source|Checks and handler, in order|','|---|---|---|',
    ...routes.map(r=>'|'+r.method+' '+r.route+'|'+r.kind+'|'+r.file+':'+r.line+'|'+r.chain+'|'),
    '', '## Database and service calls','',
    'Each entry gives line, receiver, operation and a lexical marker. T means tenant vocabulary in arguments. A means an identity field. S means document save. P means population without visible tenant language. R includes indirect predicates, platform and global operations, chained queries, and JavaScript methods with matching names. Neither T nor A establishes ownership. Dynamic code and raw driver access require manual inspection.','',
    'Shared Account and platform identity, plan definitions, global operational settings, queue schedulers and migration ledgers are global by design. A shop root uses its own identifier. Tenant resources, nested references and recipients require a matching scope even after a parent lookup.','',
    '|Backend file|Operations|','|---|---|',
    ...services.map(s=>'|'+s.file+'|'+s.notes.map(n=>n.line+' '+n.model+'.'+n.op+' '+n.label).join(' · ')+'|'),
    ''
];
fs.writeFileSync(path.join(output,'06-ROUTE-PERMISSION-MATRIX.md'),lines.join('\n'));
console.log(JSON.stringify(summary));
