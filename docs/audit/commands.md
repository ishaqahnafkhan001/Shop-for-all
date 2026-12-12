# Central command ledger

These are the PowerShell batches submitted from the repository root in order. A command preceded by Set-Location runs at the indicated path. Exit codes apply to the complete batch. Earlier pipeline errors, partial output and reruns are identified where material. A tool request cancelled before dispatch executed nothing. Process polling collected the original exits. Temporary credential literals in test commands are synthetic fixtures only. No raw test secrets were used. This ledger is a record, not a script for unattended replay. Some batches generate audit files and depend on the original order.

Audit documents were also composed and edited directly with workspace document patches. These are documentation edits, not additional shell commands. Only the audit folder was edited in the repository. The final validation below cross-checks the source snapshot and documentation. The other three ledgers record their own local shell commands.

The only public reference reads were the [MongoDB manual](https://www.mongodb.com/docs/manual/core/index-partial/), [Cloudinary delivery guide](https://cloudinary.com/documentation/control_access_to_media), [OWASP API categories](https://owasp.org/API-Security/editions/2023/en/0x11-t10/) and [OWASP web categories](https://owasp.org/Top10/2025/), followed by in-page documentation searches for access, expiry and category names. These verified the index options and media distinction and supplied category labels. No project data was submitted to those services.

## A00 · Exit 0

Request read, branch and repository root checked. Found storefront instructions.

~~~~powershell
Get-Content -LiteralPath 'C:\Users\user\.codex\attachments\f0aa832e-9184-47d0-88df-eb9a5d57b131\Pasted text.txt' -Raw -Encoding UTF8
Get-Location
git status --short --branch
Get-ChildItem -Force | Select-Object Name,Mode,Length
rg --files --hidden -g AGENTS.md -g '!node_modules' -g '!.git'
~~~~

## A01 · Exit 0

Snapshot, tracked roots, documentation, installed tools and package directories inspected.

~~~~powershell
git rev-parse HEAD
git ls-files | Group-Object {($_ -split '/')[0]} | Select-Object Name,Count
Get-Content ecommerce-storefront/AGENTS.md
Get-ChildItem docs -Recurse -File | Select-Object -First 35 -ExpandProperty FullName
Get-ChildItem ecommerce-*,packages/* -Directory | ForEach-Object { $_.Name; Get-ChildItem $_.FullName -Name }
git ls-files '*package.json' '*lock*' '.github/*'
python --version
node --version
~~~~

## A02 · Exit 0

Created the persistent audit checklist and reviewed manifests and CI scripts.

~~~~powershell
New-Item -ItemType Directory -Path docs/audit -Force | Out-Null
@'
# Audit coverage and working checklist

Snapshot 4eec48a82ef038025ca55a5ab229d752d954af39 on ai-sug, 12 December 2026. Local read-only application review. Only audit documents may change.

- [x] Enumerate tracked tree and locate instructions, applications, packages and artifacts.
- [ ] Map services, entry points, handlers and persistence.
- [ ] Trace tenancy, sessions, policy, data and integrations.
- [ ] Audit commerce, subscriptions, storage, AI and lifecycle jobs.
- [ ] Compare dashboard, builder, shared packages and storefront.
- [ ] Review dependency locks, deployment, monitoring and scale.
- [ ] Run safe checks and record limitations.
- [ ] Recheck conclusions independently and reconcile evidence.
- [ ] Cross-check counts, references, coverage and launch criteria.
'@ | Set-Content -Encoding utf8 docs/audit/13-AUDIT-COVERAGE.md
Get-ChildItem ecommerce-backend/backend -Name
git ls-files ecommerce-backend/backend | ForEach-Object {$_ -replace 'ecommerce-backend/backend/',''} | Group-Object {($_ -split '/')[0]} | Format-Table Name,Count
Get-Content ecommerce-backend/backend/package.json,ecommerce-admin/package.json,ecommerce-storefront/package.json,packages/*/package.json,.github/workflows/ci.yml
~~~~

## A03 · Exit 0

API mounts, backend inventory, testing guidance and Vite and Next settings inspected. Long output was clipped. Follow-up commands target individual files.

~~~~powershell
Get-Content ecommerce-backend/backend/app.js
git ls-files ecommerce-backend/backend | ForEach-Object {$_ -replace 'ecommerce-backend/backend/',''} | Where-Object {$_ -notmatch '^(tests|docs)/'} 
Get-Content ecommerce-admin/vite.config.js,ecommerce-storefront/next.config.mjs
Get-Content docs/testing.md
~~~~

## A04 · Exit 0

Authentication, tenant, CSRF, permission, billing and feature guards read. Identified integration data calls.

~~~~powershell
Set-Location ecommerce-backend/backend
Get-Content middlewares/auth.js,middlewares/tenant.js,middlewares/permission.js,middlewares/csrf.js,middlewares/role.js,middlewares/billingGate.js,middlewares/featureGate.js
rg -n 'connect\(|child_process|dotenv|process\.env\.[A-Z]+_URI|\.listen\(|writeFile|\bfetch\(' tests -g '*.test.js' -g '!integration/**' | Select-Object -First 65
Get-ChildItem ../../ecommerce-admin/tests -Name
~~~~

## A05 · Exit 0

Reviewed test-side effects, production fetches and Docker and routing descriptors.

~~~~powershell
rg -n 'fetch\(|https?://|writeFile|spawn|\.listen\(|\.connect\(|createServer\(' ecommerce-admin/tests -g '*.test.mjs' | Select-Object -First 50
rg -n 'dotenv|process.env|fetch\(|axios\.|\.connect\(|\.listen\(' ecommerce-backend/backend/tests --max-depth 1 -g '*.test.js' | Select-Object -First 50
rg -n 'next/font|generateStaticParams|fetch\(|axios.create' ecommerce-storefront/src 
Get-Content ecommerce-backend/backend/Dockerfile,railway.json,ecommerce-backend/backend/railway.json,ecommerce-backend/backend/vercel.json,.dockerignore,ecommerce-admin/vercel.json
git ls-files '*route.js' '*route.jsx'
Get-ChildItem ecommerce-admin/node_modules/@babel/parser,ecommerce-storefront/node_modules/next/dist/docs -Name
~~~~

## A06 · Exit 0

Read isolated Vite cache test, Next catch-all and SSR helpers and router-wide policies.

~~~~powershell
Get-Content ecommerce-admin/tests/vite-dependency-cache.test.mjs,ecommerce-admin/tests/storefront-package-watch.test.mjs
rg -n 'dotenv|require\(.+app.\)' ecommerce-backend/backend/tests -g '*.js' --max-depth 1
Get-Content -LiteralPath 'ecommerce-storefront/src/app/api/[...path]/route.js'
Get-Content ecommerce-storefront/src/lib/storefrontServer.js,ecommerce-storefront/src/proxy.js
Get-ChildItem ecommerce-backend/backend/routes | ForEach-Object { $_.Name; (Get-Content $_.FullName | Select-String 'router\.use\(|\.route\(|\.all\(').Line }
~~~~

## A07 · Exit 0

Reviewed auth, storefront and public routes, analytics and Next framework guide. Confirmed external pricing fetch in the landing page.

~~~~powershell
Set-Location ecommerce-backend/backend
rg -n 'purchaseOrderRoutes|require\(.dotenv.|createServer\(|dotenv.config|^router\.(use|route)|^router\s*$' routes services tests -g '!tests/integration/**' | Select-Object -First 95
Get-Content routes/storefrontRoutes.js,routes/authRoutes.js,routes/publicRoutes.js,routes/promotionRoutes.js
Get-Content ../../ecommerce-storefront/node_modules/next/dist/docs/01-app/01-getting-started/*route-handlers* -TotalCount 18
Get-Content ../../ecommerce-storefront/src/app/page.jsx | Select-Object -Skip 109 -First 30
~~~~

## A08 · Exit 0

820 passed, 0 failed. Backend test summary in report 10.

~~~~powershell
Set-Location ecommerce-backend/backend
$env:NODE_ENV='test'; $env:JWT_SECRET='audit-synthetic-only'; $env:CSRF_SECRET='audit-synthetic-only'; $env:DOTENV_CONFIG_QUIET='true'
$env:THEME_PARITY_REPORT=''; $env:MONGO_URI_TEST=''; $env:REDIS_URL=''
node --test --test-concurrency=3 tests/*.test.js 2>&1 | Select-Object -Last 55
exit $LASTEXITCODE
~~~~

## A09 · Exit 1

62 passed and one active assertion mismatch. See EA-32.

~~~~powershell
Set-Location ecommerce-admin
node --test tests/*.test.mjs 2>&1 | Select-Object -Last 40
exit $LASTEXITCODE
~~~~

## A10 · Exit 0

Admin lint exited cleanly with no diagnostics.

~~~~powershell
Set-Location ecommerce-admin
node node_modules/eslint/bin/eslint.js . 2>&1 | Select-Object -Last 35
exit $LASTEXITCODE
~~~~

## A11 · Exit 0

Storefront lint exited cleanly with no diagnostics.

~~~~powershell
Set-Location ecommerce-storefront
node node_modules/eslint/bin/eslint.js . 2>&1 | Select-Object -Last 35
exit $LASTEXITCODE
~~~~

## A12 · Exit 0

Built admin into a fresh temporary destination in 1.18 seconds. Main chunk 357.74 kB.

~~~~powershell
Set-Location ecommerce-admin
$dst = Join-Path ([System.IO.Path]::GetTempPath()) ('shop-audit-vite-' + [guid]::NewGuid())
node node_modules/vite/bin/vite.js build --outDir $dst 2>&1 | Select-Object -Last 16
exit $LASTEXITCODE
~~~~

## A13 · Exit 0

Mapped route declarations, DB initialization and media options. Compared the failed activity test.

~~~~powershell
Set-Location ecommerce-backend/backend
rg -n '^(router|const .*?= (authorize|require|\[)|function )' routes/adminRoutes.js | Where-Object {$_ -notmatch 'require\('} | Select-Object -First 95
Get-Content routes/superAdminRoutes.js | Select-Object -Skip 60 -First 53
rg -n '^(const |exports\.)' controllers/authController.js | Where-Object {$_ -notmatch 'require\('}
rg -n 'getPublicShopBySubdomain|exports\.|shop_id|approvalStatus' controllers/publicController.js
rg -n 'will check for confirmation automatically|still processing' ../../ecommerce-admin/src ../../ecommerce-admin/tests/product-activity.test.mjs
Get-Content config/db.js,config/cloudinary.js
~~~~

## A14 · Exit 0

Screened account and role lookups. Output truncated, followed by line-specific excerpts.

~~~~powershell
Set-Location ecommerce-backend/backend
rg -n '^\s*(const |return |if \(|await |\$|res\.|\w+: )' controllers/authController.js | Where-Object {$_ -match '^(7[1-9]|8\d|9\d|58\d|6\d\d|7\d\d|8\d\d|9[0-3]\d|10[1-7]\d|11[4-9]\d):'} 
Get-Content controllers/publicController.js | Select-Object -Skip 57 -First 37
rg -n 'ShopMembership|sessionVersion|Account|password|status' controllers/userController.js 
rg -n 'jwt.sign\(|signSessionToken\(' -g '!tests/**' controllers services 
Get-Content models/User.js
~~~~

## A15 · Exit 0

Inspected session cookie, login, password update, logout, step-up and public selector.

~~~~powershell
Set-Location ecommerce-backend/backend
$linesForAudit = {param($f,$a,$b) $v=Get-Content -LiteralPath $f; for($i=$a;$i -le [math]::Min($b,$v.Length);$i++){ if ($v[$i-1].Trim()){"$i $($v[$i-1].Trim())"}}}
& $linesForAudit 'controllers/authController.js' 80 114
& $linesForAudit 'controllers/authController.js' 187 199
& $linesForAudit 'controllers/authController.js' 847 918
& $linesForAudit 'controllers/authController.js' 1014 1076
& $linesForAudit 'controllers/authController.js' 1149 1205
& $linesForAudit 'controllers/publicController.js' 60 93
& $linesForAudit 'controllers/userController.js' 210 286
~~~~

## A16 · Exit 0

Password/reset and purchasing globs produced Windows path warnings. Explicit directories provided the results. Read promotion, error and store controller branches.

~~~~powershell
Set-Location ecommerce-backend/backend
rg -n 'passwordHash|sessionVersion|findOneAndUpdate|findOne\(|updateMany|updateOne|resetToken|transaction' services/*eset* services -g '*eset*'
rg -n 'purchase|Purchase' routes/*.js routes -g '*.js' | Select-Object -First 35
Get-Content controllers/promotionController.js | Select-Object -First 60
rg -n 'shop_id|pre\(|immutable' models/Promotion.js
rg -n 'storefront|resolveTenant|otp' routes/analyticsEventRoutes.js routes/storeBuilderRoutes.js
Get-Content middlewares/error.js
rg -n '^(const |exports\.)' controllers/storeController.js | Select-Object -Last 40
~~~~

## A17 · Exit 0

Parsed the tracked source inventory. First pass counted 337 route pairs. Wrote audit indexes.

~~~~powershell
@'
const fs=require('fs'),path=require('path').posix,parse=require('./ecommerce-admin/node_modules/@babel/parser').parse;
const files=require('child_process').execFileSync('git',['ls-files'],{encoding:'utf8'}).trim().split('\n').map(x=>x.trim());
const b='ecommerce-backend/backend/', active=files.filter(f=>!/^(\.idea|output)\//.test(f)), scripts=active.filter(f=>/\.[cm]?jsx?$/.test(f)), docs='docs/audit/';
const read=f=>fs.readFileSync(f,'utf8'), wr=(f,s)=>fs.writeFileSync(docs+f,s+'\n'), table=(a,head)=>'| '+head.join(' | ')+' |\n|'+head.map(()=>'---').join('|')+'|\n'+a.map(r=>'| '+r.map(x=>String(x).replace(/\|/g,'&#124;').replace(/\s+/g,' ')).join(' | ')+' |').join('\n')+'\n';
let rows=[],edges={},ops=[],handlers={},midx=[],route={},allVars={},env={},sizes={},total=0,exts={},locks=[],depmissing=[],models=new Set(active.filter(f=>f.startsWith(b+'models/')).map(f=>path.basename(f,'.js')));
function resolve(f,id){
 if(id.startsWith('@scaleup/')){let parts=id.split('/');let dir='packages/'+parts[1];let ex=JSON.parse(read(dir+'/package.json')).exports;let key='.'+(parts.length>2?'/'+parts.slice(2).join('/'):'');let end=ex[key]||key+'.jsx';if(typeof end!=='string')end=f.startsWith(b)?end.require:end.import;return path.join(dir,end)}
 if(!id.startsWith('.'))return null;let pre=path.join(path.dirname(f),id);return ['','.js','.jsx','.cjs','.mjs','/index.js','/index.jsx'].map(e=>pre+e).find(x=>active.includes(x));
}
let seen=0
for(let f of active){
 const buf=fs.readFileSync(f);let binary=buf.includes(0)||/\.(?:png|webp|avif|woff2?|ico|jpe?g|gif|pdf|zip)$/i.test(f);
 let s=binary?'':buf.toString('utf8'),size=s.split(/\r?\n/).length;sizes[f]=size;
 let mode=binary?'asset metadata':scripts.includes(f)?'AST + imports':/lock.json$/.test(f)?'lock entries':/\.md$/i.test(f)?'headings / context':'text scan';
 if(!binary)total+=size;else seen++;
 rows.push([f,binary?buf.length+' B':size,mode]);
 if(/package-lock.json$/.test(f)){const j=JSON.parse(s);let p=j.packages||{},rt=p['']||{},dir=path.dirname(f);const m=fs.existsSync(dir+'/package.json')?JSON.parse(read(dir+'/package.json')):{};
 const deps={...m.dependencies,...m.devDependencies};let diff=Object.entries(deps).filter(([k,v])=>(rt.dependencies||{})[k]!==v&&(rt.devDependencies||{})[k]!==v);
 let nm=Object.values(p);locks.push([f,j.lockfileVersion,nm.length,nm.filter(x=>x.deprecated).length,nm.filter(x=>x.resolved?.startsWith('http')&&!x.integrity).length,diff.map(x=>x[0]).join(', ')||'—',Object.keys(deps).map(k=>k+'@'+(p['node_modules/'+k]?.version||'local')).join(', ')||'—'])}
 if(!scripts.includes(f))continue;
 let ast=parse(s,{sourceType:'unambiguous',plugins:['jsx'],allowReturnOutsideFunction:true}),root=ast.program.body,syms={},alias={},p=f.slice(b.length),isB=f.startsWith(b),prod=!f.includes('/tests/')&&!f.includes('/fixtures/'),txt=n=>n?s.slice(n.start,n.end):'',calls=[];
 edges[f]=[];
 function visit(n,par,fn='top level'){
 if(!n||!n.type)return;
 if(/Function/.test(n.type))fn=n.id?.name||par.id?.name||txt(par.left)||par.key?.name||fn;
 if(n.type==='ImportDeclaration'||n.type==='ExportNamedDeclaration'||n.type==='ExportAllDeclaration'||n.type==='CallExpression'&&['require','import'].includes(txt(n.callee))){
 let v=(n.source||n.arguments?.[0])?.value;if(v){let dst=resolve(f,v);if(dst&&scripts.includes(dst))edges[f].push(dst)}
 }
 if(n.type==='MemberExpression'&&txt(n.object)==='process.env'&&prod){let k=n.property.name||n.property.value;if(k)(env[k]??=new Set).add(f+':'+n.loc.start.line)}
 if(n.type==='VariableDeclarator'){
 if(n.init?.type==='CallExpression'&&txt(n.init.callee)==='require'&&n.init.arguments[0]?.value){
 let rel=resolve(f,n.init.arguments[0].value);if(rel){if(n.id.name)syms[n.id.name]=[rel,''];else for(let a of n.id.properties||[])syms[a.value?.name]=[rel,a.key?.name]}}
 if(n.init?.type==='ArrayExpression')alias[n.id.name]=n.init.elements;
 }
 if(n.type==='CallExpression'||n.type==='NewExpression'){
 let m=n.callee, met=m.property?.name,ob=txt(m.object),ln=n.loc.start.line;
 if(isB&&prod&&(/^(find|findOne|findById|findByIdAndUpdate|findByIdAndDelete|findOneAndUpdate|findOneAndReplace|findOneAndDelete|aggregate|insertMany|bulkWrite|create|deleteMany|deleteOne|updateMany|updateOne|replaceOne|distinct|countDocuments|estimatedDocumentCount|save|populate|createIndex|dropIndex|indexes|watch|bulkSave|startSession|startTransaction|withTransaction|commitTransaction|abortTransaction)$/.test(met)||n.type==='NewExpression'&&models.has(txt(m)))){
 let doc=!met||models.has(ob)||/Model$|\.collection$|^collection$|^mongoose$/.test(ob)||/^(save|populate|startTransaction|withTransaction|commitTransaction|abortTransaction)$/.test(met)||met!=='find'&&met!=='create'&&met!=='indexes';
 if(doc){let what=txt(n.arguments[met==='distinct'?1:0]);let tag=/shop_id|tenantId|shopId/.test(what)?'shop expression':/account_id|accountId/.test(what)?'account expression':/user_id|userId|req.user/.test(what)?'actor expression':/^(populate|save)$/.test(met)?'parent / document':/Transaction|Session/.test(met)?'transaction':ob==='Shop'?'shop lookup':/Id/.test(met)?'ID lookup':n.arguments.length===0?'no argument':n.arguments[0]?.type==='Identifier'?'via '+what:'indirect / global';
 ops.push([p,ln,fn.slice(0,64),!met?'new '+txt(m):(ob.length>48?'chain':ob)+'.'+met,tag,/session/i.test(txt(n))?'yes':'—'])}
 }
 if(isB&&p.startsWith('models/')&&met==='index')calls.push(ln+' '+txt(n.arguments[0]).replace(/\s+/g,' ')+(/unique:\s*true/.test(txt(n))?' U':'')+(/partialFilter/.test(txt(n))?' P':'')+(/expireAfter/.test(txt(n))?' TTL':''));
 }
 for(let k of Object.keys(n)){if(['loc','comments','extra','trailingComments','leadingComments','innerComments'].includes(k))continue;let v=n[k];if(Array.isArray(v))for(let a of v)visit(a,n,fn);else if(v&&typeof v==='object'&&v.type)visit(v,n,fn)}
 }
 visit(ast.program,{});
 if(!isB)continue;
 if(p.startsWith('models/'))midx.push([p,/\bshop_id\b/.test(s)?'shop_id':/shopId/.test(s)?'shopId':'indirect or global',[...s.matchAll(/ref:\s*['"](\w+)/g)].map(m=>m[1]).join(', ')||'—',calls.join(' · ')||'—',s.split('\n').flatMap((l,i)=>/\b(index|unique):\s*true|\bexpires:/.test(l)?[i+1]:[]).join(', ')||'—']);
 if(p==='app.js'||p.startsWith('routes/')){
 route[f]=[];
 const expand=n=>n?.type==='SpreadElement'&&alias[n.argument.name]?alias[n.argument.name].flatMap(expand):[n];
 for(let x of root){let n=x.expression;if(n?.type!=='CallExpression'||!['router','app'].includes(txt(n.callee.object)))continue;
 let method=n.callee.property.name;if(!['get','post','patch','delete','put','use','head','options'].includes(method))continue;
 let a=n.arguments.flatMap(expand),url=a[0]?.type==='StringLiteral'?a.shift().value:'',last=txt(a.at(-1)),key=last.split('.')[0],r=syms[key]||[],target=r[0]||f,fn=r[1]||last.split('.')[1]||last;
 let strings=a.map(e=>txt(e).replace(/\s+/g,' ').replaceAll("'",'')).map(v=>v.length>98?v.split('(')[0]+'(…)':v);
 route[f].push({method,url,ln:n.loc.start.line,strings,target,fn:fn.length>65?'inline':fn})
 }}
 for(let x of root){
 let fn=x.expression?.left?.property?.name||x.declarations?.[0]?.id?.name||x.id?.name;
 if(fn){let body=txt(x);(handlers[f]??={})[fn]=[x.loc.start.line,x.loc.end.line,/\.validate(Async)?\(|\.safeParse\(|\.parseAsync\(/.test(body)?'schema call':/\.isValid|isObjectId\(|validate[A-Z]|assert[A-Z]|sanitize[A-Z]|normaliz[eE]|parse[A-Z]|clean[A-Z]/.test(body)?'helper':/status\(4(00|22)\)/.test(body)?'manual 4xx':'delegated / unclear'];}
 }
}
let endpoints=[],used=new Set;
function mount(f,pref='',base=[]){used.add(f);let stack=base.slice();for(let {method,url,strings,ln,target,fn} of route[f]){
 if(method==='use'){if(route[target]&&target!==f)mount(target,pref+url,stack.concat(strings.slice(0,-1)));else if(f!==b+'app.js')stack.push(...strings);continue}
 let chain=stack.concat(strings.slice(0,-1)),full=pref+(url==='/'&&pref?'':url),h=handlers[target]?.[fn];
 let auth=chain.includes('protect')?'session':chain.includes('optionalAuth')?'optional':'open*';
 let tenant=chain.includes('resolveTenant')?'store host + route':/^\/api\/(super-admin|support)\b/.test(full)?'platform':/^\/api\/auth\b/.test(full)?'identity':/^\/api\/public\/(plans|stores)/.test(full)?'discovery':/^\/api\/public\/(shop|products|orders|track)/.test(full)?'public selector':auth==='session'?'member shop':full.includes('marketing')?'signed action':full.includes('webhooks')?'provider':full.includes('analytics')?'event selector':'global';
 let loc=target.slice(b.length),ops2=h?ops.filter(a=>a[0]===loc&&a[1]>=h[0]&&a[1]<=h[1]):[];
 endpoints.push({method:method.toUpperCase(),full,auth,tenant,chain:chain.filter(x=>x!=='protect'&&x!=='optionalAuth'&&x!=='resolveTenant'),src:f.slice(b.length)+':'+ln,fn,loc:loc+':'+(h?.[0]||ln),validation:h?.[2]||'indirect',ops:ops2.map(o=>o[1])});
 }}
mount(b+'app.js');
console.log({files:files.length,active:active.length,binary:seen,lines:total,js:scripts.length,ops:ops.length,models:midx.length,endpoints:endpoints.length,disconnected:Object.keys(route).filter(f=>!used.has(f)),unresolved:endpoints.filter(x=>x.validation==='indirect').map(x=>x.fn).slice(0,45)});
wr('file-ledger.md','# File ledger\n\nSnapshot before audit documents. Lines include a final empty line where present. Non-code files were inventoried and scanned for configuration or context. Binary content was only classified. IDE settings and the output tree were excluded.\n\n'+table(rows,['Path','Lines or size','Baseline review']));
wr('persistence.md','# Persistence and tenant matrix\n\nBackend paths are relative to ecommerce-backend/backend/. These are candidate database calls including construction, populate, document saves and transactions. The scope column reports the first argument lexically, including nested expressions. Via means a variable is passed. ID, parent, indirect and global calls require caller review. A shop expression does not establish ownership. Session means the call text mentions a session. Later chain methods and ambient sessions can also bind one. Excludes tests. Dynamic dispatch, aliasing and implicit ORM work can elude enumeration. See reports 04 and 08 for interpretation.\n\n'+table(ops,['Path','Line','Enclosing function','Call','Scope signal','Session text']));
wr('models.md','# Schema and index inventory\n\nBackend-relative paths. Explicit schema.index keys with line numbers. U indicates unique, P partial and TTL expiration. Final column lists inline index, uniqueness or expiry declarations by line. Embedded properties can also contribute. This is source evidence only.\n\n'+table(midx,['Path','Shop key signal','References','Compound or explicit declarations','Inline lines']));
wr('dependencies.md','# Lockfile inspection\n\nCounts include local links and optional platforms. No registry or advisory service was contacted.\n\n'+table(locks,['Path','Version','Entries','Deprecated flags','HTTP lacking integrity','Direct spec differences','Direct resolutions']));
wr('env.md','# Environment reference inventory\n\nNames only. Direct references in non-test source. Dynamic reads and platform-injected settings require separate deployment checks. Template comparison applies to the backend.\n\n'+table(Object.keys(env).sort().map(k=>[k,read(b+'.env.example').match(new RegExp('^\\s*'+k+'\\s*=','m'))?'yes':'—',[...env[k]].join(', ')]),['Variable','Backend example','Locations']));
wr('endpoints.json',JSON.stringify(endpoints,null,1));
let cyc=[],visited=new Set,stack=[],prod=scripts.filter(f=>!f.includes('/tests/')&&!f.includes('/fixtures/'));
function walk(f){if(stack.includes(f)){cyc.push([...stack.slice(stack.indexOf(f)),f].join(' → '));return}if(visited.has(f))return;visited.add(f);stack.push(f);for(let x of edges[f]||[])walk(x);stack.pop()}
prod.forEach(walk);
let orph=prod.filter(x=>!Object.entries(edges).some(([k,v])=>prod.includes(k)&&v.includes(x))&&/(controllers|models|src\/(components|pages|hooks)|services|routes|middlewares)\//.test(x));
console.log('back edges',cyc.length,cyc.slice(0,3),'no local incoming',orph.slice(0,22));
wr('imports.md','# Static local import review\n\nIncludes literal require and dynamic import, even delayed loads. Cycles are DFS back edges, not proof of runtime failures. Unreferenced candidates may have framework, script or computed consumers.\n\n## Cyclic paths\n\n'+(cyc.map(c=>'- '+c).join('\n')||'None seen')+'\n\n## No local production importer in selected module folders\n\n'+orph.map(x=>'- '+x).join('\n')+'\n\n## Resolved project edges\n\n'+table(prod.map(f=>[f,[...new Set(edges[f])].join(', ')||'—']),['From','To']));

'@ | node -
~~~~

## A18 · Exit 0

Checked initial policy groups, dependency summaries, route candidates, marketing actions and logging.

~~~~powershell
Get-Content docs/audit/dependencies.md
$eps=Get-Content docs/audit/endpoints.json -Raw | ConvertFrom-Json
$eps | Group-Object tenant | Select-Object Name,Count
$eps | Where-Object {$_.auth -eq "open*" -and $_.tenant -ne "store host + route"} | ForEach-Object {$_.full + " "+$_.fn}
$eps | Where-Object {$_.tenant -eq 'member shop' -and -not ($_.chain -match 'authorize')} | ForEach-Object {$_.full + " "+$_.chain}
$eps | ForEach-Object {$_.chain} | Sort-Object -Unique | Where-Object {$_ -notmatch 'require|authorize|[lL]imit|[uU]pload'}
Get-Content ecommerce-backend/backend/routes/marketingRoutes.js
rg -n 'purchase-orders|purchaseOrders|purchase-order' ecommerce-admin/src | Select-Object -First 15
rg -n '^(export (async function|const) (GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD))' ecommerce-storefront/src/app
rg -n '(\.save\(|validate\(|\$inc:|spent|attempt|token)' ecommerce-backend/backend/services/passwordResetService.js | Select-Object -Last 32
Get-Content ecommerce-backend/backend/services/logger.js | Select-Object -First 65
git status --short
~~~~

## A19 · Exit 0

Inspected request context, mounts, actor scoping and webhook and domain validation.

~~~~powershell
Set-Location ecommerce-backend/backend
Get-Content ../../ecommerce-storefront/src/app/robots.txt/route.js,../../ecommerce-storefront/src/app/sitemap.xml/route.js,middlewares/requestContext.js
rg -n 'api/|listen|health|Limiter|isProduction|OriginPattern|csrfProtection' app.js 
rg -n 'getPublicShopBySubdomain|approvalStatus|isActive|isOperational|checkout|ensureShop|session' controllers/publicController.js | Select-Object -First 24
rg -n 'shop_id|req.user|req.tenantId|userId|customerId' controllers/orderController.js | Select-Object -First 53
rg -n 'shop_id|req.user|req.tenantId' controllers/reviewController.js controllers/privacyController.js controllers/analyticsEventController.js
rg -n 'findById|\.findOne\(|sessionVersion|status:|reset|\$inc' services/registrationOtpService.js
Get-Content routes/resendWebhookRoutes.js | Select-Object -First 85
rg -n 'verified|Verified|Known|customDomain' utils/domainUtils.js
Get-ChildItem ../../docs/audit -Name
~~~~

## A20 · Exit 0

Reviewed customer queries, registration OTP, analytics intake, membership index and platform authority.

~~~~powershell
Set-Location ecommerce-backend/backend
Get-Content services/orders/orderQueryService.js | Select-Object -First 90
Get-Content services/registrationOtpService.js | Select-Object -Skip 61 -First 66
Get-Content controllers/analyticsEventController.js | Select-Object -First 113
Get-Content models/ShopMembership.js
Get-Content middlewares/platformAuthorization.js
rg -n 'customer|membership|role' controllers/orderController.js | Select-Object -First 35
rg -n 'shop|shop_id|findById|account|status' controllers/userController.js | Select-Object -First 38
rg -n 'notificationService|vendorVerificationService|subscriptionService|planAccessService|subscriptionUsageService' services/notificationService.js services/vendorVerificationService.js services/shops/featureAccessService.js services/billing/subscriptionService.js services/billing/planAccessService.js services/billing/subscriptionUsageService.js
~~~~

## A21 · Exit 0

Traced OTP increment, notification dependencies and media and ID lookups.

~~~~powershell
Set-Location ecommerce-backend/backend
rg -n 'verifyOtp|attempt|session' services -g '*tpService.js' | Select-Object -First 52
rg -n 'otpResult|abortTransaction|consumeRegistrationOtp|commitTransaction|send.*Otp' controllers/authController.js
rg -n 'featureAccessService|isVerificationSuspension' services/notificationService.js services/shops/featureAccessService.js services/billing/subscriptionService.js
rg -n 'user|\.shop_id|Shop\.find|\.lean|\.select|cache' controllers/storeController.js | Select-Object -First 37
rg -n 'shop_id|price|sort|page|skip|aggregate|filter' controllers/productController.js | Where-Object {$_ -match '^4[0-9][0-9]:'}
rg -n 'access|proof|secure|type:|destroy|url' services/returns/returnProofService.js controllers/supportController.js | Select-Object -First 32
rg -n 'findById\(|findByIdAnd' controllers | Where-Object {$_ -notmatch 'Shop.find|superAdmin|authController|Platform|Support|supportController|Account' } | Select-Object -First 65
~~~~

## A22 · Exit 0

Verified actual customer order serializers and staff onboarding.

~~~~powershell
Set-Location ecommerce-backend/backend
$linesForAudit = {param($f,$a,$b) $v=Get-Content -LiteralPath $f; for($i=$a;$i -le [math]::Min($b,$v.Length);$i++){ if ($v[$i-1].Trim()){"$i $($v[$i-1].Trim())"}}}
& $linesForAudit 'controllers/orderController.js' 185 241
& $linesForAudit 'controllers/orderController.js' 265 289
& $linesForAudit 'controllers/orderController.js' 370 405
& $linesForAudit 'controllers/orderController.js' 425 467
& $linesForAudit 'models/Order.js' 1 80
& $linesForAudit 'controllers/authController.js' 390 427
& $linesForAudit 'controllers/authController.js' 760 781
& $linesForAudit 'controllers/userController.js' 155 208
~~~~

## A23 · Exit 0

Checked enrollment, account restore, password reset, public product reads and cache keys.

~~~~powershell
Set-Location ecommerce-backend/backend
$linesForAudit = {param($f,$a,$b) $v=Get-Content -LiteralPath $f; for($i=$a;$i -le [math]::Min($b,$v.Length);$i++){ if ($v[$i-1].Trim()){"$i $($v[$i-1].Trim())"}}}
& $linesForAudit 'controllers/authController.js' 429 555
& $linesForAudit 'controllers/authController.js' 1078 1132
& $linesForAudit 'services/passwordResetService.js' 181 231
& $linesForAudit 'services/passwordResetService.js' 536 579
& $linesForAudit 'controllers/publicController.js' 737 791
& $linesForAudit 'controllers/storeController.js' 175 215
~~~~

## A24 · Exit 0

Rechecked platform plan delegation and role registry, recovery audiences and session fields.

~~~~powershell
Set-Location ecommerce-backend/backend
$linesForAudit = {param($f,$a,$b) $v=Get-Content -LiteralPath $f; for($i=$a;$i -le [math]::Min($b,$v.Length);$i++){ if ($v[$i-1].Trim()){"$i $($v[$i-1].Trim())"}}}
& $linesForAudit 'controllers/superAdminController.js' 693 747
& $linesForAudit 'controllers/superAdminController.js' 876 918
& $linesForAudit 'config/platformPermissions.js' 88 139
& $linesForAudit 'services/passwordResetService.js' 230 272
& $linesForAudit 'controllers/authController.js' 116 161
& $linesForAudit 'controllers/analyticsEventController.js' 94 113
~~~~

## A25 · Exit 0

Compared usage fields, support metadata and indirect queries. A redundant wildcard path was unnecessary.

~~~~powershell
Set-Location ecommerce-backend/backend
rg -n 'usage|status|count|staff|orders|active' services/billing/subscriptionUsageService.js services/billing/*sage* 2>$null | Select-Object -First 45
rg -n 'planAccess|permissions|role|sessionShop' controllers/authController.js | Select-Object -Last 26
rg -n 'approvalStatus|isActive|customDomain|unique:|subdomain' models/Shop.js | Select-Object -Last 34
rg -n 'customer|shop_id|type:|status|unique|\.index' models/Order.js | Select-Object -Last 31
rg -n 'access|accept|token|Attachment|secure_url|url:' services/support/supportUtils.js controllers/supportController.js | Select-Object -First 46
rg -n '^(const |exports\.)|req\.tenantId|findById|findOne|shop_id' controllers/bannerController.js | Select-Object -First 45
Get-Content ../../docs/audit/persistence.md | Select-String 'via |ID lookup' | Where-Object { $_ -notmatch 'Shop\.|test|superAdmin|billing|Auth|auth|admin|Account|migration|platform|script|support' } | Select-Object -First 38
~~~~

## A26 · Exit 0

Checked partial filters, installed media URL options and support and vendor-verification persistence.

~~~~powershell
Set-Location ecommerce-backend/backend
rg -n '\$ne:|partialFilterExpression:' models | Where-Object {$_ -match 'partialFilter|\$ne:'}
rg -n 'createSignedNidUrl|expiresAt|type: .authenticated|buildSupportUploadOptions|chunks|fileSize:|files:' config/cloudinary.js controllers/vendorVerificationController.js
rg -n 'expires_at|auth_token|^exports.url|^function url' node_modules/cloudinary/lib/utils/index.js | Select-Object -First 24
rg -n 'verification|document|signed|private' controllers/vendorVerificationController.js | Select-Object -Last 36
rg -n 'verify|role|password|status|expiry|Account|User|existing' controllers/supportController.js | Where-Object {$_ -match '^8[4-9]\d:'} 
rg -n 'approvalStatus|isActive|isOperational' services/vendorVerificationService.js 
rg -n 'shop_id|account|role|select|SupportStaff' controllers/supportController.js | Select-Object -First 43
Get-Content ../../docs/audit/models.md | Where-Object {$_ -notmatch 'shop_id|shopId'} | Select-Object -Last 26
~~~~

## A27 · Exit 0

Verified OTP composite key, shop and plan indexes, verification masking.

~~~~powershell
Set-Location ecommerce-backend/backend
$linesForAudit = {param($f,$a,$b) $v=Get-Content -LiteralPath $f; for($i=$a;$i -le [math]::Min($b,$v.Length);$i++){ if ($v[$i-1].Trim()){"$i $($v[$i-1].Trim())"}}}
& $linesForAudit 'models/OTP.js' 1 99
& $linesForAudit 'services/otpService.js' 31 57
& $linesForAudit 'services/otpService.js' 78 133
& $linesForAudit 'models/Shop.js' 267 280
& $linesForAudit 'models/Shop.js' 796 804
& $linesForAudit 'models/VendorPlan.js' 104 123
& $linesForAudit 'services/vendorVerificationPrivacyService.js' 1 72
~~~~

## A28 · Exit 0

Offline SDK and model inspection. Identical fixture outputs and 73 model exports with 422 index declarations. Missing analytics service folder lookup later resolved against controllers.

~~~~powershell
Set-Location ecommerce-backend/backend
@'
const fs = require('fs');
const sdk=require('cloudinary').v2;
sdk.config({cloud_name:'fixture',api_key:'fixture',api_secret:'fixture',secure:true});
const url = expiry => sdk.url('fixture',{type:'authenticated',resource_type:'image',sign_url:true,secure:true,expires_at:expiry, format:'webp'});
console.log('identical URLs for different expiry arguments',url(1000000000)===url(2000000000));
const mongoose=require('mongoose'); let n=0,m=0;
for(let f of fs.readdirSync('./models').filter(p=>p.endsWith('.js'))){
const model=require('./models/'+f); if(!model.schema){console.log('No exported model', f); continue}
let idx=model.schema.indexes();n++;m+=idx.length;
for(let [k,v] of idx)if(v.partialFilterExpression && (v.sparse||JSON.stringify(v.partialFilterExpression).includes('$ne')))console.log(f, JSON.stringify([k,v]));
}
console.log('exported model files',n,'indexes',m,'connection state',mongoose.connection.readyState);
'@ | node -
Get-Content ../../docs/audit/endpoints.json -Raw | ConvertFrom-Json | Where-Object { $_.tenant -eq 'member shop' -and $_.chain -match 'VendorStaff' -and $_.chain -notmatch 'requirePermission' -and -not ($_.chain -match 'requirePermission') } | ForEach-Object {$_.method+' '+$_.full+' '+$_.chain}
rg -n 'abandon|customer|actor|product|purchase|amount|order' models/AnalyticsEvent.js
rg -n '(^|\s)(shopId|shop_id)|cache\.(set|get)|cacheKey =' services/cacheService.js services/analytics -g '*.js' | Select-Object -First 26
rg -n 'cloudinary|cleanup|destroy|req.files|req.file' controllers/publicController.js controllers/supportController.js controllers/bannerController.js 
Get-Content ../../docs/audit/13-AUDIT-COVERAGE.md
~~~~

## A29 · Exit 0

Read cache behavior, support and return flow. Updated checklist.

~~~~powershell
Set-Location ecommerce-backend/backend
Get-Content services/cacheService.js | Select-Object -First 105
Get-Content routes/adminSupportRoutes.js
Get-Content controllers/publicController.js | Select-Object -Skip 1235 -First 75
rg -n 'partialFilter|unique:|sparse:' models/Account.js models/Job.js
rg -n 'platform|role' services/passwordResetService.js | Select-Object -First 20
rg -n 'mask|environment|dotenv|mock' tests/helpers/isolatedAcceptance.cjs | Select-Object -First 26
rg -n 'order_placed|AnalyticsEvent\.' services -g '*.js' | Select-Object -First 34
(Get-Content ../../docs/audit/13-AUDIT-COVERAGE.md) -replace '\[ \] (Map|Trace|Review dependency|Run safe)', '[x] $1' | Set-Content -Encoding utf8 ../../docs/audit/13-AUDIT-COVERAGE.md
Add-Content ../../docs/audit/13-AUDIT-COVERAGE.md -Value 'Initial pass inventoried 935 paths, parsed 799 source and test scripts, and mapped 337 Express operations. Offline model inspection found 73 exported schemas. The isolated admin test run has one failure. Module reviews and evidence reconciliation continue.'
~~~~

## A30 · Exit 0

Offline Express walk identified six generated branding routes absent from the 337 static entries. Mongo disconnected.

~~~~powershell
Set-Location ecommerce-backend/backend
@'
process.env.NODE_ENV='test';process.env.REDIS_URL='';
require('dotenv').config=()=>({parsed:{}});
const app=require('./app'),ops=[];
function walk(arr){for(let l of arr){if(l.route){for(let m of Object.keys(l.route.methods))ops.push([m,l.route.path])}else if(l.handle?.stack)walk(l.handle.stack)}}
walk(app.router.stack);
let eps=require('../../docs/audit/endpoints.json');
console.log("Express",ops.length,"AST",eps.length,"unique",new Set(eps.map(e=>e.method+e.full)).size);
for(let [m,p] of ops){const i=eps.findIndex(e=>e.method.toLowerCase()===m&&(p==='/'||e.full.endsWith(p)));if(i===-1)console.log("miss",m,p);else eps.splice(i,1)}
console.log("unmatched",eps.length,"DB",require("mongoose").connection.readyState);
'@ | node -
rg -n 'getRolesForAudience|VendorAdmin|SuperAdmin|Support' services/passwordResetService.js
rg -n 'returnProofUpload|orders/:orderId/returns|createTrackedReturnRequest|protect,|my-orders' routes/storefrontRoutes.js
rg -n 'order_placed|AnalyticsEvent\.' controllers | Select-Object -First 30
rg -n 'getActiveBanners|resolveTenant|router\.' routes/bannerRoutes.js
rg -n 'support|NID|nid|delete|cleanup' services/vendorVerificationPrivacyService.js
Get-Content models/checkout.js -TotalCount 7
rg -n 'selected|payout|status|role' services/billing/subscriptionAccessResolver.js | Select-Object -First 20
git status --short
~~~~

## A31 · Exit 0

Located branding loop, Growth aggregation and admin login.

~~~~powershell
Set-Location ecommerce-backend/backend
rg -n 'store-branding|brandingAsset|Branding' routes/adminRoutes.js controllers/storeBrandingController.js
rg -n '^(\s*router|const|for )' routes/adminRoutes.js | Where-Object {$_ -match '^\d+:\s+(router)|^\d+:for '}
$e = Get-Content ../../docs/audit/endpoints.json -Raw | ConvertFrom-Json; $e | Where-Object {$_.chain -match '…' -or $_.tenant -eq "global"} | Select-Object -First 20 | ForEach-Object {$_.method+' '+$_.full+' >> '+$_.chain+' '+$_.fn+' '+$_.loc}
rg -n 'shop_id|condition|amount|Order|Product|\$lookup' controllers/growthController.js | Select-Object -First 42
Get-Content ../../.github/workflows/ci.yml | Measure-Object -Line
Get-Content ../../ecommerce-admin/src/api/api.js -ErrorAction SilentlyContinue | Select-Object -First 45
rg -n 'shop|login|subdomain' ../../ecommerce-admin/src -g '*Login*' | Select-Object -First 22
Get-ChildItem -File ../../docs/audit | Select-Object Name,Length
~~~~

## A32 · Exit 0

Read generated branding guards, dashboard login and membership joins.

~~~~powershell
Set-Location ecommerce-backend/backend
$linesForAudit = {param($f,$a,$b) $v=Get-Content -LiteralPath $f; for($i=$a;$i -le [math]::Min($b,$v.Length);$i++){ if ($v[$i-1].Trim()){"$i $($v[$i-1].Trim())"}}}
& $linesForAudit 'routes/adminRoutes.js' 477 499
& $linesForAudit 'controllers/authController.js' 892 906
& $linesForAudit '../../ecommerce-admin/src/auth/LoginForm.jsx' 19 62
& $linesForAudit 'middlewares/auth.js' 42 95
& $linesForAudit 'services/billing/subscriptionUsageService.js' 6 34
~~~~

## A33 · Exit 0

Expanded loop and regenerated indexes with 343 active backend registrations.

~~~~powershell
@'
const fs=require('fs'),path=require('path').posix,parse=require('./ecommerce-admin/node_modules/@babel/parser').parse;
const files=require('child_process').execFileSync('git',['ls-files'],{encoding:'utf8'}).trim().split('\n').map(x=>x.trim());
const b='ecommerce-backend/backend/', active=files.filter(f=>!/^(\.idea|output)\//.test(f)), scripts=active.filter(f=>/\.[cm]?jsx?$/.test(f)), docs='docs/audit/';
const read=f=>fs.readFileSync(f,'utf8'), wr=(f,s)=>fs.writeFileSync(docs+f,s+'\n'), table=(a,head)=>'| '+head.join(' | ')+' |\n|'+head.map(()=>'---').join('|')+'|\n'+a.map(r=>'| '+r.map(x=>String(x).replace(/\|/g,'&#124;').replace(/\s+/g,' ')).join(' | ')+' |').join('\n')+'\n';
let rows=[],edges={},ops=[],handlers={},midx=[],route={},allVars={},env={},sizes={},total=0,exts={},locks=[],depmissing=[],models=new Set(active.filter(f=>f.startsWith(b+'models/')).map(f=>path.basename(f,'.js')));
function resolve(f,id){
 if(id.startsWith('@scaleup/')){let parts=id.split('/');let dir='packages/'+parts[1];let ex=JSON.parse(read(dir+'/package.json')).exports;let key='.'+(parts.length>2?'/'+parts.slice(2).join('/'):'');let end=ex[key]||key+'.jsx';if(typeof end!=='string')end=f.startsWith(b)?end.require:end.import;return path.join(dir,end)}
 if(!id.startsWith('.'))return null;let pre=path.join(path.dirname(f),id);return ['','.js','.jsx','.cjs','.mjs','/index.js','/index.jsx'].map(e=>pre+e).find(x=>active.includes(x));
}
let seen=0
for(let f of active){
 const buf=fs.readFileSync(f);let binary=buf.includes(0)||/\.(?:png|webp|avif|woff2?|ico|jpe?g|gif|pdf|zip)$/i.test(f);
 let s=binary?'':buf.toString('utf8'),size=s.split(/\r?\n/).length;sizes[f]=size;
 let mode=binary?'asset metadata':scripts.includes(f)?'AST + imports':/lock.json$/.test(f)?'lock entries':/\.md$/i.test(f)?'headings / context':'text scan';
 if(!binary)total+=size;else seen++;
 rows.push([f,binary?buf.length+' B':size,mode]);
 if(/package-lock.json$/.test(f)){const j=JSON.parse(s);let p=j.packages||{},rt=p['']||{},dir=path.dirname(f);const m=fs.existsSync(dir+'/package.json')?JSON.parse(read(dir+'/package.json')):{};
 const deps={...m.dependencies,...m.devDependencies};let diff=Object.entries(deps).filter(([k,v])=>(rt.dependencies||{})[k]!==v&&(rt.devDependencies||{})[k]!==v);
 let nm=Object.values(p);locks.push([f,j.lockfileVersion,nm.length,nm.filter(x=>x.deprecated).length,nm.filter(x=>x.resolved?.startsWith('http')&&!x.integrity).length,diff.map(x=>x[0]).join(', ')||'—',Object.keys(deps).map(k=>k+'@'+(p['node_modules/'+k]?.version||'local')).join(', ')||'—'])}
 if(!scripts.includes(f))continue;
 let ast=parse(s,{sourceType:'unambiguous',plugins:['jsx'],allowReturnOutsideFunction:true}),root=ast.program.body,syms={},alias={},p=f.slice(b.length),isB=f.startsWith(b),prod=!f.includes('/tests/')&&!f.includes('/fixtures/'),txt=n=>n?s.slice(n.start,n.end):'',calls=[];
 edges[f]=[];
 function visit(n,par,fn='top level'){
 if(!n||!n.type)return;
 if(/Function/.test(n.type))fn=n.id?.name||par.id?.name||txt(par.left)||par.key?.name||fn;
 if(n.type==='ImportDeclaration'||n.type==='ExportNamedDeclaration'||n.type==='ExportAllDeclaration'||n.type==='CallExpression'&&['require','import'].includes(txt(n.callee))){
 let v=(n.source||n.arguments?.[0])?.value;if(v){let dst=resolve(f,v);if(dst&&scripts.includes(dst))edges[f].push(dst)}
 }
 if(n.type==='MemberExpression'&&txt(n.object)==='process.env'&&prod){let k=n.property.name||n.property.value;if(k)(env[k]??=new Set).add(f+':'+n.loc.start.line)}
 if(n.type==='VariableDeclarator'){
 if(n.init?.type==='CallExpression'&&txt(n.init.callee)==='require'&&n.init.arguments[0]?.value){
 let rel=resolve(f,n.init.arguments[0].value);if(rel){if(n.id.name)syms[n.id.name]=[rel,''];else for(let a of n.id.properties||[])syms[a.value?.name]=[rel,a.key?.name]}}
 if(n.init?.type==='ArrayExpression')alias[n.id.name]=n.init.elements;
 }
 if(n.type==='CallExpression'||n.type==='NewExpression'){
 let m=n.callee, met=m.property?.name,ob=txt(m.object),ln=n.loc.start.line;
 if(isB&&prod&&(/^(find|findOne|findById|findByIdAndUpdate|findByIdAndDelete|findOneAndUpdate|findOneAndReplace|findOneAndDelete|aggregate|insertMany|bulkWrite|create|deleteMany|deleteOne|updateMany|updateOne|replaceOne|distinct|countDocuments|estimatedDocumentCount|save|populate|createIndex|dropIndex|indexes|watch|bulkSave|startSession|startTransaction|withTransaction|commitTransaction|abortTransaction)$/.test(met)||n.type==='NewExpression'&&models.has(txt(m)))){
 let doc=!met||models.has(ob)||/Model$|\.collection$|^collection$|^mongoose$/.test(ob)||/^(save|populate|startTransaction|withTransaction|commitTransaction|abortTransaction)$/.test(met)||met!=='find'&&met!=='create'&&met!=='indexes';
 if(doc){let what=txt(n.arguments[met==='distinct'?1:0]);let tag=/shop_id|tenantId|shopId/.test(what)?'shop expression':/account_id|accountId/.test(what)?'account expression':/user_id|userId|req.user/.test(what)?'actor expression':/^(populate|save)$/.test(met)?'parent / document':/Transaction|Session/.test(met)?'transaction':ob==='Shop'?'shop lookup':/Id/.test(met)?'ID lookup':n.arguments.length===0?'no argument':n.arguments[0]?.type==='Identifier'?'via '+what:'indirect / global';
 ops.push([p,ln,fn.slice(0,64),!met?'new '+txt(m):(ob.length>48?'chain':ob)+'.'+met,tag,/session/i.test(txt(n))?'yes':'—'])}
 }
 if(isB&&p.startsWith('models/')&&met==='index')calls.push(ln+' '+txt(n.arguments[0]).replace(/\s+/g,' ')+(/unique:\s*true/.test(txt(n))?' U':'')+(/partialFilter/.test(txt(n))?' P':'')+(/expireAfter/.test(txt(n))?' TTL':''));
 }
 for(let k of Object.keys(n)){if(['loc','comments','extra','trailingComments','leadingComments','innerComments'].includes(k))continue;let v=n[k];if(Array.isArray(v))for(let a of v)visit(a,n,fn);else if(v&&typeof v==='object'&&v.type)visit(v,n,fn)}
 }
 visit(ast.program,{});
 if(!isB)continue;
 if(p.startsWith('models/'))midx.push([p,/\bshop_id\b/.test(s)?'shop_id':/shopId/.test(s)?'shopId':'indirect or global',[...s.matchAll(/ref:\s*['"](\w+)/g)].map(m=>m[1]).join(', ')||'—',calls.join(' · ')||'—',s.split('\n').flatMap((l,i)=>/\b(index|unique):\s*true|\bexpires:/.test(l)?[i+1]:[]).join(', ')||'—']);
 if(p==='app.js'||p.startsWith('routes/')){
 route[f]=[];
 const expand=n=>n?.type==='SpreadElement'&&alias[n.argument.name]?alias[n.argument.name].flatMap(expand):[n];
 for(let x of root.flatMap(x=>x.type==='ForOfStatement'&&x.right.type==='ArrayExpression'?x.right.elements.flatMap(el=>x.body.body.map(st=>({...st,iteration:el.value}))):[x])){let n=x.expression;if(n?.type!=='CallExpression'||!['router','app'].includes(txt(n.callee.object)))continue;
 let method=n.callee.property.name;if(!['get','post','patch','delete','put','use','head','options'].includes(method))continue;
 let a=n.arguments.flatMap(expand),url=x.iteration?a.shift().quasis[0].value.raw+x.iteration:a[0]?.type==='StringLiteral'?a.shift().value:'',last=txt(a.at(-1)),key=last.split('.')[0],r=syms[key]||[],target=r[0]||f,fn=r[1]||last.split('.')[1]||last;
 let strings=a.map(e=>txt(e).replace(/\s+/g,' ').replaceAll("'",'')).map(v=>v.length>98?v.split('(')[0]+'(…)':v);
 route[f].push({method,url,ln:n.loc.start.line,strings,target,fn:!r[0]&&last.includes('=>')?'inline':fn.length>65?'inline':fn})
 }}
 for(let x of root){
 let fn=x.expression?.left?.property?.name||x.declarations?.[0]?.id?.name||x.id?.name;
 if(fn){let body=txt(x);(handlers[f]??={})[fn]=[x.loc.start.line,x.loc.end.line,/\.validate(Async)?\(|\.safeParse\(|\.parseAsync\(/.test(body)?'schema call':/\.isValid|isObjectId\(|validate[A-Z]|assert[A-Z]|sanitize[A-Z]|normaliz[eE]|parse[A-Z]|clean[A-Z]/.test(body)?'helper':/status\(4(00|22)\)/.test(body)?'manual 4xx':'delegated / unclear'];}
 }
}
let endpoints=[],used=new Set;
function mount(f,pref='',base=[]){used.add(f);let stack=base.slice();for(let {method,url,strings,ln,target,fn} of route[f]){
 if(method==='use'){if(route[target]&&target!==f)mount(target,pref+url,stack.concat(strings.slice(0,-1)));else if(f!==b+'app.js')stack.push(...strings);continue}
 let chain=stack.concat(strings.slice(0,-1)),full=pref+(url==='/'&&pref?'':url),h=handlers[target]?.[fn];
 let auth=chain.includes('protect')?'session':chain.includes('optionalAuth')?'optional':'open*';
 let tenant=chain.includes('resolveTenant')?'store host + route':/^\/api\/(super-admin|support)\b/.test(full)?'platform':/^\/api\/auth\b/.test(full)?'identity':/^\/api\/public\/(plans|stores)/.test(full)?'discovery':/^\/api\/public\/(shop|products|orders|track)/.test(full)?'public selector':auth==='session'?'member shop':full.includes('marketing')?'signed action':full.includes('webhooks')?'provider':full.includes('analytics')?'event selector':'global';
 let loc=target.slice(b.length),ops2=h?ops.filter(a=>a[0]===loc&&a[1]>=h[0]&&a[1]<=h[1]):[];
 endpoints.push({method:method.toUpperCase(),full,auth,tenant,chain:chain.filter(x=>x!=='protect'&&x!=='optionalAuth'&&x!=='resolveTenant'),src:f.slice(b.length)+':'+ln,fn,loc:loc+':'+(h?.[0]||ln),validation:h?.[2]||(full.includes('marketing')?'token':full.includes('webhooks')?'signature':full==='/'||full==='/api/health'?'no input':'indirect'),ops:ops2.map(o=>o[1])});
 }}
mount(b+'app.js');
console.log({files:files.length,active:active.length,binary:seen,lines:total,js:scripts.length,ops:ops.length,models:midx.length,endpoints:endpoints.length,disconnected:Object.keys(route).filter(f=>!used.has(f)),unresolved:endpoints.filter(x=>x.validation==='indirect').map(x=>x.fn).slice(0,45)});
wr('file-ledger.md','# File ledger\n\nSnapshot before audit documents. Lines include a final empty line where present. Non-code files were inventoried and scanned for configuration or context. Binary content was only classified. IDE settings and the output tree were excluded.\n\n'+table(rows,['Path','Lines or size','Baseline review']));
wr('persistence.md','# Persistence and tenant matrix\n\nBackend paths are relative to ecommerce-backend/backend/. These are candidate database calls including construction, populate, document saves and transactions. The scope column reports the first argument lexically, including nested expressions. Via means a variable is passed. ID, parent, indirect and global calls require caller review. A shop expression does not establish ownership. Session means the call text mentions a session. Later chain methods and ambient sessions can also bind one. Excludes tests. Dynamic dispatch, aliasing and implicit ORM work can elude enumeration. See reports 04 and 08 for interpretation.\n\n'+table(ops,['Path','Line','Enclosing function','Call','Scope signal','Session text']));
wr('models.md','# Schema and index inventory\n\nBackend-relative paths. Explicit schema.index keys with line numbers. U indicates unique, P partial and TTL expiration. Final column lists inline index, uniqueness or expiry declarations by line. Embedded properties can also contribute. This is source evidence only.\n\n'+table(midx,['Path','Shop key signal','References','Compound or explicit declarations','Inline lines']));
wr('dependencies.md','# Lockfile inspection\n\nCounts include local links and optional platforms. No registry or advisory service was contacted.\n\n'+table(locks,['Path','Version','Entries','Deprecated flags','HTTP lacking integrity','Direct spec differences','Direct resolutions']));
wr('env.md','# Environment reference inventory\n\nNames only. Direct references in non-test source. Dynamic reads and platform-injected settings require separate deployment checks. Template comparison applies to the backend.\n\n'+table(Object.keys(env).sort().map(k=>[k,read(b+'.env.example').match(new RegExp('^\\s*'+k+'\\s*=','m'))?'yes':'—',[...env[k]].join(', ')]),['Variable','Backend example','Locations']));
wr('endpoints.json',JSON.stringify(endpoints,null,1));
let cyc=[],visited=new Set,stack=[],prod=scripts.filter(f=>!f.includes('/tests/')&&!f.includes('/fixtures/'));
function walk(f){if(stack.includes(f)){cyc.push([...stack.slice(stack.indexOf(f)),f].join(' → '));return}if(visited.has(f))return;visited.add(f);stack.push(f);for(let x of edges[f]||[])walk(x);stack.pop()}
prod.forEach(walk);
let orph=prod.filter(x=>!Object.entries(edges).some(([k,v])=>prod.includes(k)&&v.includes(x))&&/(controllers|models|src\/(components|pages|hooks)|services|routes|middlewares)\//.test(x));
console.log('back edges',cyc.length,cyc.slice(0,3),'no local incoming',orph.slice(0,22));
wr('imports.md','# Static local import review\n\nIncludes literal require and dynamic import, even delayed loads. Cycles are DFS back edges, not proof of runtime failures. Unreferenced candidates may have framework, script or computed consumers.\n\n## Cyclic paths\n\n'+(cyc.map(c=>'- '+c).join('\n')||'None seen')+'\n\n## No local production importer in selected module folders\n\n'+orph.map(x=>'- '+x).join('\n')+'\n\n## Resolved project edges\n\n'+table(prod.map(f=>[f,[...new Set(edges[f])].join(', ')||'—']),['From','To']));

'@ | node -
~~~~

## A34 · Exit 0

Rechecked offline registrations. All 343 matched, no MongoDB connection.

~~~~powershell
Set-Location ecommerce-backend/backend
@'
process.env.NODE_ENV='test';process.env.REDIS_URL='';
require('dotenv').config=()=>({parsed:{}});
const app=require('./app'),ops=[];
function walk(arr){for(let l of arr){if(l.route){for(let m of Object.keys(l.route.methods))ops.push([m,l.route.path])}else if(l.handle?.stack)walk(l.handle.stack)}}
walk(app.router.stack);
let eps=require('../../docs/audit/endpoints.json');
console.log("Express",ops.length,"AST",eps.length,"unique",new Set(eps.map(e=>e.method+e.full)).size);
for(let [m,p] of ops){const i=eps.findIndex(e=>e.method.toLowerCase()===m&&(p==='/'||e.full.endsWith(p)));if(i===-1)console.log("miss",m,p);else eps.splice(i,1)}
console.log("unmatched",eps.length,"DB",require("mongoose").connection.readyState);
'@ | node -
rg -n 'getRolesForAudience|VendorAdmin|SuperAdmin|Support' services/passwordResetService.js
rg -n 'returnProofUpload|orders/:orderId/returns|createTrackedReturnRequest|protect,|my-orders' routes/storefrontRoutes.js
rg -n 'order_placed|AnalyticsEvent\.' controllers | Select-Object -First 30
rg -n 'getActiveBanners|resolveTenant|router\.' routes/bannerRoutes.js
rg -n 'support|NID|nid|delete|cleanup' services/vendorVerificationPrivacyService.js
Get-Content models/checkout.js -TotalCount 7
rg -n 'selected|payout|status|role' services/billing/subscriptionAccessResolver.js | Select-Object -First 20
git status --short
~~~~

## A35 · Exit 0

Checked event names, builder saves, storefront layout and OTP policy.

~~~~powershell
Set-Location ecommerce-backend/backend
rg -n 'order_placed|trackEvent' ..\..\ecommerce-storefront/src -g '*page.jsx'
rg -n 'models|schema|alias|\.listen|startServer|connectDB|syncSubscription' app.js
rg -n 'support-invitations|register|reset|logout' routes/authRoutes.js
Get-Content ../../docs/audit/endpoints.json -Raw | ConvertFrom-Json | Group-Object tenant | Format-Table Name,Count
rg -n 'public|shop_id|shopId|verification|cache' services/storeBuilder/storeBuilderService.js | Select-Object -Last 28
rg -n 'getStorefrontThemeRevision|cache|revalidat|revision|themeRevision' ../../ecommerce-storefront/src/app -g '*layout*' | Select-Object -First 28
Get-ChildItem ../../docs/audit | Format-Table Name,Length
rg -n '^\s*(const|function|export)' ../../ecommerce-storefront/src/api/api.js | Select-Object -First 24
Get-Content middlewares/otpRateLimiter.js | Select-Object -First 76
rg -n 'partialFilter|domain|unique' controllers/customDomainController.js | Select-Object -Last 25
~~~~

## A36 · Exit 0

Traced per-line conversion events, support invitation state and draft cleanup.

~~~~powershell
Set-Location ecommerce-backend/backend
$linesForAudit = {param($f,$a,$b) $v=Get-Content -LiteralPath $f; for($i=$a;$i -le [math]::Min($b,$v.Length);$i++){ if ($v[$i-1].Trim()){"$i $($v[$i-1].Trim())"}}}
& $linesForAudit '../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx' 326 360
& $linesForAudit 'controllers/growthController.js' 204 244
& $linesForAudit 'controllers/supportController.js' 858 897
& $linesForAudit 'services/storeBuilder/storeBuilderService.js' 497 572
& $linesForAudit 'controllers/orderController.js' 485 503
& $linesForAudit 'services/vendorVerificationPrivacyService.js' 103 120
~~~~

## A37 · Exit 0

Compared draft version fields, client CSRF, inventory and checkout coverage.

~~~~powershell
Set-Location ecommerce-backend/backend
rg -n 'expected|Draft|ublish|Revision' controllers/storeBuilderController.js services/storeBuilder/storeBuilderService.js | Where-Object {$_ -match 'expected|draftVersion|draftUpdated|publishStore|draftCleanup|ifMatch|checkDraft|assertDraft|basedOnRevision'} 
rg -n 'Product Activity will check|still processing' ../../ecommerce-admin/src/utils/productActivity.js ../../ecommerce-admin/tests/product-activity.test.mjs
rg -n 'test|lint|build' ../../.github/workflows/ci.yml 
rg -n 'delete|remove|isDeleted' controllers/orderController.js
rg -n 'MONGO|SHOP|URL|PORT|NODE_ENV|PROXY|REDIS' .env.example | ForEach-Object {($_ -split '=')[0]}
Get-Content ../../ecommerce-storefront/src/api/api.js | Select-Object -First 89
Get-Content ../../docs/audit/endpoints.json -Raw | ConvertFrom-Json | Where-Object { $_.tenant -eq 'member shop' -and $_.method -ne 'GET' -and -not ($_.chain -match 'Billing|requireShopFeature') } | ForEach-Object {$_.full + ' ' + $_.fn} | Select-Object -First 70
~~~~

## A38 · Exit 0

Reviewed manual adjustments, publish UI, frontend configuration and environment template.

~~~~powershell
Set-Location ecommerce-backend/backend
Get-Content routes/inventory.js
rg -n 'operational|Operational|billing|plan|feature|session|stock' controllers/inventory.js | Select-Object -First 42
rg -n 'expectedDraftUpdatedAt|expectedRevision|publish|saveDraft' ../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx | Select-Object -First 48
Get-Content services/storeBuilder/draftConcurrency.js
Get-Content ../../ecommerce-admin/src/api/api.js | Select-Object -Last 24 
rg -n '^\s*(import |export |const )' ../../ecommerce-storefront/src/app/layout.jsx | Select-Object -First 14
rg -n 'healthcheck|zone|worker|redis|app.js|5000|4000|back|restore|CI' ../../README.md | Select-Object -First 19
rg -n 'initialize|MONGO|JWT|CSRF|STOREFRONT_PROXY|CORS' .env.example
rg -n 'getRates|req.tenantId|quote\s*=' controllers/deliveryRatesController.js
~~~~

## A39 · Exit 0

Confirmed verification gate and subscription state checks. Worker signal handling inspected.

~~~~powershell
Set-Location ecommerce-backend/backend
Get-Content middlewares/vendorVerificationGuard.js
Get-Content controllers/inventory.js | Select-Object -First 37
rg -n 'auth|Billing|suspended|recovery|operat' ../../docs/subscription-architecture.md | Select-Object -First 14
rg -n 'isBillingSuspension|suspensionReason|isActive = false' services/billing/subscriptionService.js | Select-Object -First 18
rg -n 'product|tenantId|price|shipping' controllers/deliveryRatesController.js
rg -n 'expectedDraftUpdatedAt|expectedRevision' ../../ecommerce-admin/src -g '*Draft*' | Select-Object -First 12
rg -n 'setInterval|setTimeout|process\.on|main|start|connect|lease' workers/index.js | Select-Object -Last 26
~~~~

## A40 · Exit 0

Compared platform findings, container health, secret helpers and domain identity. A Windows wildcard lookup for the auth context failed and was corrected.

~~~~powershell
Get-ChildItem docs/audit -Name
Get-Content docs/audit/platform.json -Raw | ConvertFrom-Json | ForEach-Object {$_.id+' '+$_.title}
Get-Content ecommerce-backend/backend/railway.json
Get-Content ecommerce-backend/backend/services/billing/subscriptionAccessResolver.js | Select-Object -Skip 42 -First 58
rg -n 'getRequestedTenant|if \(forwardedHost|customDomainFromHost|\.includes\(|getTrustedStorefrontHost|routeValue|attachActiveTenant' ecommerce-backend/backend/middlewares/tenant.js 
rg -n 'API\.post|login|role|subdomain' ecommerce-storefront/src/context/AuthContext* -g '*.jsx'
Get-Content ecommerce-backend/backend/utils/secretCrypto.js | Select-Object -First 46
rg -n 'route|admin|/api' ecommerce-storefront/src/app/api -g 'route.js'
rg -n 'authorization|admin|billing|app.use|access' ecommerce-backend/backend/routes/storeBuilderRoutes.js | Select-Object -First 22
~~~~

## A41 · Exit 0

Read frontend issue titles and selected platform evidence. The guessed JSX extension for AuthContext was absent.

~~~~powershell
Get-Content docs/audit/frontend.json -Raw | ConvertFrom-Json | ForEach-Object {$_.id+' '+$_.title}
Get-Content docs/audit/platform.json -Raw | ConvertFrom-Json | Where-Object {$_.id -in @('PL-10','PL-01','PL-26')} | Select-Object id,evidence,refs,reproduction | Format-List
rg -n 'get\(|router.|require|protect' ecommerce-backend/backend/routes/storeBuilderRoutes.js | Select-Object -Last 29
Get-Content ecommerce-storefront/src/context/AuthContext.jsx | Select-Object -First 89
Get-Content ecommerce-backend/backend/services/billing/subscriptionService.js | Select-Object -Skip 22 -First 12
Get-Content ecommerce-backend/backend/controllers/orderController.js | Select-Object -Skip 605 -First 64
rg -n 'port|http|api|verification' ecommerce-backend/backend/config/ai.js | Select-Object -First 14
git diff --stat
~~~~

## A42 · Exit 0

Read actual AuthContext.js, scoped email queries, webhook logic and browser fixtures.

~~~~powershell
Get-ChildItem ecommerce-storefront/src/context -Name
Get-Content ecommerce-storefront/src/context/AuthContext* -TotalCount 91
rg -n 'async|JWT|role|check|\.verify\(|\.sign\(' ecommerce-backend/backend/controllers/superAdminRegistration.js | Select-Object -First 23
rg -n 'get.*\(|Shop\.|shop_id|tenant|actor' ecommerce-backend/backend/controllers/emailController.js | Select-Object -First 22
rg -n 'findById\(|populate\(' ecommerce-backend/backend/services -g '*.js' | Where-Object {$_ -notmatch 'Shop.findById|plan|superAdmin|auth|billing|Shop\.find|Admin' } | Select-Object -First 47
Get-Content ecommerce-backend/backend/routes/purchaseOrderRoutes.js
rg -n '^(\s*)(if|const|return|await)' ecommerce-backend/backend/services/mail/resendWebhookService.js | Select-Object -First 37
rg -n 'esbuild|playwright|baseUrl|localhost|http' ecommerce-admin/tests/*.browser.cjs ecommerce-admin/tests -g '*.browser.cjs' 2>$null | Select-Object -First 8
~~~~

## A43 · Exit 0

Rechecked media retirement, mail ownership and customer analytics. Sampled frontend evidence.

~~~~powershell
Set-Location ecommerce-backend/backend
rg -n 'assetId|Asset|shop_id|destroy' services/shops/storeBrandingService.js | Select-Object -Last 21
rg -n 'Inventory|shop_id|find|product|populate' services/orders/orderAnalyticsService.js | Select-Object -First 26
rg -n 'shopId|accountId|userId|findById' services/registrationNotificationService.js services/support/supportNotificationService.js | Select-Object -Last 30
rg -n 'Storefront|account|theme|CSRF' ../../ecommerce-admin/src/api/api.js
rg -n 'Storefront|billing|shop|merchant' ../../ecommerce-storefront/src/context/CartContext.jsx | Select-Object -First 24
Get-Content ../../docs/audit/frontend.json -Raw | ConvertFrom-Json | Select-Object -First 1 | Format-List 
Get-ChildItem ../../docs/audit -Name
~~~~

## A44 · Exit 0

Reviewed cart persistence and plan synchronization. No matching tenant helper glob was required.

~~~~powershell
Set-Location ecommerce-backend/backend
Get-Content ../../ecommerce-storefront/src/context/CartContext.jsx | Select-Object -First 104
Get-Content ../../ecommerce-storefront/src/app/layout.jsx | Select-Object -Last 38
rg -n 'sessionStorage\.|localStorage\.' ../../ecommerce-storefront/src -g '*.jsx' | Select-Object -First 39
Get-Content ../../ecommerce-storefront/src/lib/*[Tt]enant* -ErrorAction SilentlyContinue | Select-Object -First 59
rg -n '^[^#]*\$ne|sparse|partial' models/Shop.js models/VendorPlan.js
rg -n 'findOneAndUpdate|.update|.save|status|shop' scripts/sync-subscription-plans.js | Select-Object -First 29
rg -n 'export|config|origin|localhost|scaleup' ../../ecommerce-storefront/src/proxy.js
Get-Content ../../docs/audit/endpoints.json -Raw | ConvertFrom-Json | Where-Object {$_.full -match 'inventory/stock|/setup|/store-branding/logo|/promotion|/order'} | Select-Object -First 14 | ForEach-Object {$_.method+' '+$_.full+' '+$_.chain+' '+$_.fn+' '+$_.loc}
~~~~

## A45 · Exit 0

Confirmed nested providers, coupon storage, application startup and user schema.

~~~~powershell
rg -n 'CartProvider|pending_promo|\bsubdomain\b' -g '*layout*' ecommerce-storefront/src/app
rg -n 'shopforall_pending_promo|CartProvider' ecommerce-storefront/src/
Get-ChildItem docs/audit | Format-Table Name,Length
rg -n 'port|CMD|EXPOSE' ecommerce-backend/backend/Dockerfile
rg -n 'apply|HTTP|\b(status|headersSent|message)\b' ecommerce-backend/backend/middlewares/error.js
Get-Content ecommerce-backend/backend/scripts/sync-subscription-plans.js -TotalCount 58
Get-Content ecommerce-backend/backend/models/Account.js -TotalCount 85
~~~~

## A46 · Exit 0

Reviewed commerce issue portfolio and P0 evidence. Checked verified phone settings.

~~~~powershell
$co = Get-Content docs/audit/commerce.json -Raw | ConvertFrom-Json
$co | ForEach-Object {$_.id+' '+$_.severity+' '+$_.title}
$co | Where-Object {$_.severity -eq 'P0'} | Select-Object id,confidence,evidence,actual,reproduction | Format-List
Get-Content -LiteralPath 'ecommerce-storefront/src/app/[subdomain]/checkout/hooks/useCheckoutCoupon.js' | Select-Object -First 44
rg -n 'phoneVerified|existingVerifiedPhone|verifiedPhone' ecommerce-backend/backend/controllers/vendorVerificationController.js
rg -n 'findOne\(|isVerified|phoneVerified' ecommerce-backend/backend/services/vendorVerificationService.js | Select-Object -First 22
rg -n 'phoneVerified|phone:' ecommerce-backend/backend/models/Account.js
~~~~

## A47 · Exit 0

Rechecked delivery and settlement defaults, pending payment options, ownership mutation and legacy token branch.

~~~~powershell
Set-Location ecommerce-backend/backend
$linesForAudit = {param($f,$a,$b) $v=Get-Content -LiteralPath $f; for($i=$a;$i -le [math]::Min($b,$v.Length);$i++){ if ($v[$i-1].Trim()){"$i $($v[$i-1].Trim())"}}}
& $linesForAudit 'controllers/vendorVerificationController.js' 381 451
& $linesForAudit 'services/redx/redxService.js' 78 95
& $linesForAudit 'services/pathaoSyncJobService.js' 20 39
& $linesForAudit 'validations/orderValidation.js' 34 65
& $linesForAudit 'controllers/publicController.js' 377 411
& $linesForAudit 'controllers/publicController.js' 632 649
& $linesForAudit 'controllers/promotionController.js' 33 45
& $linesForAudit 'models/Promotion.js' 7 19
& $linesForAudit 'models/Promotion.js' 147 165
& $linesForAudit 'middlewares/auth.js' 91 126
~~~~

## A48 · Exit 0

Compared review headings, return allocation, shipment payload and stock calls.

~~~~powershell
Get-ChildItem docs/audit | Format-Table Name,Length
Get-Content docs/audit/*-review.md | Select-String '^#' | Select-Object -First 51
Get-Content docs/audit/commerce.json -Raw | ConvertFrom-Json | Where-Object {$_.id -in @('CO-02','CO-04','CO-18','CO-31','CO-38','CO-44','CO-49')} | Select-Object id,evidence,security | Format-List
Get-Content ecommerce-backend/backend/services/returns/returnSettlementService.js | Select-String 'inventory|refund|settled|restore|restock|Stock|buying' | Select-Object -First 28
rg -n 'collection|amount_to_collect|amountToCollect|payment.status|Paid|method ===' ecommerce-backend/backend/controllers/courierController.js ecommerce-backend/backend/controllers/orderController.js
rg -n 'shop_id|inventory|stock|change|quantity|transaction' ecommerce-backend/backend/controllers/orderController.js | Where-Object {$_ -match '^(3|5)\d\d:'} | Select-Object -First 47
git ls-files | Where-Object { $_ -match 'integration/.*test.js|\.browser.cjs' -and $_ -notmatch '^output' } | Measure-Object
rg -n 'approved|application|sessionVersion|role' ecommerce-backend/backend/config/platformPermissions.js | Select-Object -Last 12
~~~~

## A49 · Exit 0

Verified product save hook and ledger snapshot source. Initial stock filename glob was incorrect.

~~~~powershell
Set-Location ecommerce-backend/backend
rg -n 'inventory.stock|\.stock =|pre\(|post\(|stock\b' models/Product.js | Select-Object -Last 36
Get-Content services/orders/*tock* | Select-Object -First 115
rg -n 'amount|grossProfit|netProfit|revenue|Math.round|shipping' services/orders/financialFactService.js | Select-Object -First 46
Get-Content ../../docs/audit/commerce-review.md | Select-Object -First 42
Get-Content ../../docs/audit/frontend-review.md | Select-Object -Last 23
Get-Content ../../docs/audit/platform-review.md | Select-Object -Last 20
~~~~

## A50 · Exit 0

Located stock service and reporting helpers by symbol and checked integration suite inventory.

~~~~powershell
Set-Location ecommerce-backend/backend
rg -n 'decrementVariantStockAtomically|^module.exports|^const (minor|allocate|round|compute|calculate|snapshot|build)' services/orders | Where-Object {$_ -match 'decrementVariant|report|pricing|financial|Price|money' } | Select-Object -First 54
Get-Content ../../docs/audit/commerce-review.md | Select-Object -Skip 24 -First 20
rg -n 'getShopBy|shop_id|shopId|customer|payment|subtotal' services/orders/*js 2>$null | Select-Object -First 5
rg -n 'stock|reservation|condition|conflict|decrement' services -g '*[Ss]tock*' | Select-Object -First 26
Get-Content ../../docs/audit/platform.json -Raw | ConvertFrom-Json | Group-Object confidence | Format-Table Count,Name
Get-ChildItem ../../docs/audit -Name
git ls-files tests/integration | Select-Object -First 29
~~~~

## A51 · Exit 0

Read conditional stock update, monetary allocation, order pricing and reserved stock writers.

~~~~powershell
Set-Location ecommerce-backend/backend
Get-Content services/inventoryStockService.js | Select-Object -Skip 50 -First 124
Get-Content services/orders/reportingMetrics.js -TotalCount 55
Get-Content services/orders/orderPricingService.js -TotalCount 44
rg -n 'reservedStock' services controllers models | Select-Object -First 22
Get-Content ../../docs/audit/commerce.json -Raw | ConvertFrom-Json | Where-Object {$_.id -eq 'CO-20'} | Format-List
Get-ChildItem ../../docs/audit -Name
~~~~

## A52 · Exit 0

Pure fixture run confirmed rounding, 2,000 allocation sums, overstock rejection, and differing reserved-stock handling. Database disconnected.

~~~~powershell
Set-Location ecommerce-backend/backend
@'
const assert = require('node:assert/strict');
const {buildOrderLineItem}=require('./services/orders/orderPricingService');
const {orderAmounts,allocate,reportInterval}=require('./services/orders/reportingMetrics');
const {decrementVariantStockAtomically:decrement}=require('./services/inventoryStockService');
const sample=price=>buildOrderLineItem({product:{_id:'P',pricing:{sellingPrice:price,buyingPrice:4}},variant:{_id:'V'},item:{quantity:100}}).subtotal;
console.log('totals x100 at 10.49 and 10.50:',sample(10.49),sample(10.50));
const [row]=orderAmounts({items:[{total:400,buyingPrice:120,quantity:2}],pricing:{discount:40}});
console.log('net, cost, gross profit (paisa):',row.net,row.cost,row.net-row.cost);
assert.deepEqual([row.net,row.cost,row.net-row.cost],[36000,24000,12000]);
let n=0;
for(let a=0;a<500;a++){for(let w of [[1,1,1],[1,0,7],[1,3],[99,100,12]]){let result=allocate(a,w);assert.equal(result.reduce((x,y)=>x+y,0),a);n++}}
console.log(n,'allocation sums conserved');
const mock={updateOne:async q=>({matchedCount:1,modifiedCount:1})};
(async()=>{let input={ProductModel:mock,shopId:'S',product:{_id:'P',variants:[{_id:'V',stock:5,inventory:{reservedStock:4}}]},variantId:'V',quantity:2};
console.log('stock fixture, on hand 5, reserved 4, quantity 2, after:',(await decrement(input)).afterStock);
try{await decrement({...input,quantity:6});throw new Error('expected refusal')}catch(e){assert.equal(e.code,'OUT_OF_STOCK');console.log('over physical stock:',e.code)}
console.log('DB connection state',require('mongoose').connection.readyState)})()
'@ | node -
rg -n 'process.env|timeout|receiv|HMAC|cancel' services/orders/orderAccessService.js | Select-Object -First 12
Get-Content ../../docs/audit/frontend.json -Raw | ConvertFrom-Json | Group-Object confidence | Format-Table Count,Name
Get-Content ../../docs/audit/commerce-commands.md -TotalCount 10
Get-Content ../../docs/audit/frontend-commands.md -TotalCount 8
~~~~

## A53 · Exit 0

Compared severity lists, package test counts and gating.

~~~~powershell
Get-ChildItem docs/audit/engineering.json
rg -n 'getRates|auth|readAll|unavailable' docs/audit/platform-review.md | Select-Object -First 4
git ls-files 'ecommerce-backend/backend/tests/*.test.js' | Where-Object {$_ -notmatch '/integration/'} | Measure-Object
git ls-files 'ecommerce-admin/tests/*.test.mjs' | Measure-Object
git ls-files 'ecommerce-admin/tests/*.browser.cjs' | Measure-Object
git ls-files 'ecommerce-storefront/src/app/*page.jsx' | Measure-Object
git ls-files 'ecommerce-admin/src/pages/*' | Measure-Object
git status --porcelain=v1
rg -n 'load|key|owner|code|\.email' ecommerce-backend/backend/services/otpService.js | Select-Object -First 5
$joint=foreach($f in 'commerce','engineering','frontend','platform'){Get-Content "docs/audit/$f.json" -Raw | ConvertFrom-Json}
$joint | Where-Object { $_.severity -eq 'P0' -or ($_.severity -eq 'P1' -and !$_.gate)} | Select-Object id,gate,phase,severity,title | Format-Table
$joint | Group-Object severity | Format-Table Name,Count
~~~~

## A54 · Exit 0

Generated the issue register. 153 distinct IDs and 725 ranges passed preliminary checks.

~~~~powershell
@'
const fs=require('fs'),dir='docs/audit/',base='ecommerce-backend/backend/',get=f=>fs.readFileSync(f,'utf8').replace(/\r/g,''),rd=f=>get(dir+f),json=f=>JSON.parse(rd(f+'.json')),write=(f,s)=>fs.writeFileSync(dir+f,s.trim()+'\n');
const escape=s=>String(s).replaceAll('|','&#124;').replace(/\s+/g,' ').trim(),table=(heads,arr)=>'| '+heads.join(' | ')+' |\n|'+heads.map(()=>'---').join('|')+'|\n'+arr.map(row=>'| '+row.map(escape).join(' | ')+' |').join('\n')+'\n';
const issues=['engineering','commerce','platform','frontend'].flatMap(json).sort((a,b)=>a.severity.localeCompare(b.severity)||a.module.localeCompare(b.module)||a.id.localeCompare(b.id));
const group=(a,k)=>Object.groupBy(a,x=>x[k]),tot=a=>a.reduce((s,x)=>s+x.effort,0),gate=a=>a.filter(x=>x.gate),summarize=(a,k)=>Object.entries(group(a,k)).map(([k,v])=>[k,v.length,gate(v).length,tot(v),tot(gate(v))]);
const eps=json('endpoints'),ids=issues.map(x=>x.id),bad=[];
for(const item of issues){
 for(const field of 'id title module refs severity confidence cause actual evidence expected reproduction business security fix dependencies effort phase tests'.split(' '))if(!item[field])bad.push(item.id+' '+field);
 for(const ref of item.refs){
 let m=ref.match(/^(.+):(\d+)(?:-(\d+))?$/);
 if(!m||!fs.existsSync(m[1])||+m[2]<1||+(m[3]||m[2])>get(m[1]).split('\n').length||+m[2]>+(m[3]||m[2]))bad.push([item.id,ref]);
 }
}
if(bad.length)console.log('BAD',bad);
const phases=['','Critical security and tenant isolation','Business logic and data integrity','Authentication, authorization and API hardening','Frontend and storefront consistency','Database and performance','Automated regression prevention','Infrastructure and production hardening','Technical debt and maintainability'];
const newIssues=issues.map(x=>({...x,affectedFiles:[...new Set(x.refs.map(r=>r.split(':')[0]))],status:'Open',remediationStatus:'Open',acceptanceCriteria:x.expected,effortUnit:'engineer-days',phaseName:phases[x.phase],releaseGate:x.gate?'Before launch':'Deferrable with owner review'}));
write('14-ISSUES.json',JSON.stringify(newIssues,null,2));
const label=x=>'['+x.id+'](02-MASTER-ISSUE-REGISTER.md#'+x.id.toLowerCase()+')';
const rows=issues.map(x=>[label(x),x.module,x.title,x.confidence,x.gate?'Launch':'Later',x.effort]);
let register='# Master issue register\n\n'+issues.length+' distinct findings against commit 4eec48a. Sorted by severity, module and ID. A confirmed item is a demonstrated code property or local test outcome. Loss, customer impact and production access are not presumed. Reproductions are safe source walks or fixture specifications unless [report 10](10-TESTING-QA-REPORT.md) records execution. Each evidence range is relative to the repository root. Estimates include focused tests and are gross engineering days. All findings remain open.\n\n';
for(let [sev,list] of Object.entries(group(issues,'severity'))){
 register+='## '+sev+' · '+list.length+' findings\n\n';
 for(let [mod,items] of Object.entries(group(list,'module'))){
 register+='### '+mod+'\n\n';
 for(let x of items){
 register+='<a id="'+x.id.toLowerCase()+'"></a>\n\n#### '+x.id+' · '+x.title+'\n\n**'+x.severity+' · '+x.confidence+' · '+x.module+' · '+(x.gate?'Before launch':'Deferrable')+' · Phase '+x.phase+' · '+x.effort+' engineer-day'+(x.effort===1?'':'s')+'**\n\n';
 register+='**Source** '+x.refs.map(r=>'['+r+'](../../'+r.split(':')[0].replaceAll(' ','%20')+'#L'+r.split(':')[1].replace('-','-L')+')').join(' · ')+'\n\n';
 register+=table(['Review field','Assessment'],[['Evidence',x.evidence],['Root cause',x.cause],['Expected behavior',x.expected],['Observed or predicted',x.actual],['Local check',x.reproduction],['Business impact',x.business],['Security impact',x.security],['Recommended change',x.fix],['Dependencies',x.dependencies],['Regression coverage',x.tests]])+'\n';
 }}}
write('02-MASTER-ISSUE-REGISTER.md',register);
console.log('issues',ids.length,new Set(ids).size,'refs',issues.flatMap(x=>x.refs).length,'days',tot(issues),tot(gate(issues)),'launch',gate(issues).length,'sev',summarize(issues,'severity'),'confidence',summarize(issues,'confidence'),'phase',summarize(issues,'phase'));
console.log('modules',Object.keys(group(issues,'module')).length,'defer',issues.filter(x=>!x.gate&&x.severity==='P1').map(x=>x.id),'gated extra',issues.filter(x=>x.gate&&x.severity>'P1').map(x=>x.id));

'@ | node -
~~~~

## A55 · Exit 0

Offline npm listings completed with extraneous optional packages. Checked ignored configuration names, CI and billing cancellation. No environment values printed.

~~~~powershell
$apps='ecommerce-admin','ecommerce-backend/backend','ecommerce-storefront'
foreach($d in $apps){ Push-Location $d
$env:npm_config_offline='true';$env:npm_config_update_notifier='false'
$output = npm.cmd ls --offline --depth=0 --json --logs-max=0 2>$null
$code=$LASTEXITCODE; $results= $output | ConvertFrom-Json
Write-Output "$d installed tree exit $code"; $results.problems | Select-Object -First 7
Pop-Location}
git ls-files --others --exclude-standard | Where-Object {$_ -notlike 'docs/audit/*'} | Measure-Object
rg --files --hidden --no-ignore -g '!**/node_modules/**' -g '!**/.next/**' -g '!**/dist/**' -g '!**/.git/**' -g '!**/.idea/**' -g '!docs/audit/**' -g '!output/**' | Where-Object {$_ -match '(^|\\)\.env|[.]local$'}
rg -n 'cancelOrder|cancel|/orders|payment' ecommerce-backend/backend/routes/adminRoutes.js | Select-Object -First 20
rg -n 'resolve|api|registered|supported|skipped' docs/audit/commerce-review.md | Select-Object -Last 3
Get-Content docs/audit/14-ISSUES.json -Raw | ConvertFrom-Json | Where-Object { $_.id -in @('PL-10','CO-01','CO-05','CO-38','CO-31','FE-24') } | ForEach-Object {$_.id+' '+$_.refs}
Get-Content docs/audit/endpoints.json -Raw | ConvertFrom-Json | Group-Object validation | Format-Table Name,Count
Get-Content ecommerce-backend/backend/services/billing/superAdminSubscriptionTransitionService.js | Select-Object -Skip 132 -First 43
~~~~

## A56 · Exit 0

Reviewed delegated handler checks and route assignments.

~~~~powershell
@'
const a=require('./docs/audit/endpoints.json');console.log(a.filter(x=>x.validation.startsWith('delegated')&&x.method!=='GET').map(x=>x.fn).join(', '));console.log(a.filter(x=>x.full.includes("billing")).slice(-3));console.log(a.filter(x=>x.full.includes('api/admin/')&&x.auth!=='session').length);console.log(a.filter(x=>x.loc.startsWith('routes/')).map(x=>x.fn).join(', '));console.log(a.filter(x=>x.method!=='GET'&&x.tenant==='member shop'&&!x.chain.some(y=>y.includes('requirePermission')||y.includes('authorize(VendorAdmin)'))).map(x=>x.full))
'@ | node -
~~~~

## A57 · Exit 1

First helper graph traversal failed on an inherited JavaScript property. No application action.

~~~~powershell
@'
const fs=require('fs'),path=require('path').posix,parse=require('./ecommerce-admin/node_modules/@babel/parser').parse;
const files=require('child_process').execFileSync('git',['ls-files'],{encoding:'utf8'}).trim().split('\n').map(x=>x.trim());
const b='ecommerce-backend/backend/', active=files.filter(f=>!/^(\.idea|output)\//.test(f)), scripts=active.filter(f=>/\.[cm]?jsx?$/.test(f)), docs='docs/audit/';
const read=f=>fs.readFileSync(f,'utf8'), wr=(f,s)=>fs.writeFileSync(docs+f,s+'\n'), table=(a,head)=>'| '+head.join(' | ')+' |\n|'+head.map(()=>'---').join('|')+'|\n'+a.map(r=>'| '+r.map(x=>String(x).replace(/\|/g,'&#124;').replace(/\s+/g,' ')).join(' | ')+' |').join('\n')+'\n';
let rows=[],edges={},ops=[],handlers={},midx=[],route={},allVars={},env={},sizes={},total=0,exts={},locks=[],depmissing=[],models=new Set(active.filter(f=>f.startsWith(b+'models/')).map(f=>path.basename(f,'.js')));
function resolve(f,id){
 if(id.startsWith('@scaleup/')){let parts=id.split('/');let dir='packages/'+parts[1];let ex=JSON.parse(read(dir+'/package.json')).exports;let key='.'+(parts.length>2?'/'+parts.slice(2).join('/'):'');let end=ex[key]||key+'.jsx';if(typeof end!=='string')end=f.startsWith(b)?end.require:end.import;return path.join(dir,end)}
 if(!id.startsWith('.'))return null;let pre=path.join(path.dirname(f),id);return ['','.js','.jsx','.cjs','.mjs','/index.js','/index.jsx'].map(e=>pre+e).find(x=>active.includes(x));
}
let traceMap={};let seen=0
for(let f of active){
 const buf=fs.readFileSync(f);let binary=buf.includes(0)||/\.(?:png|webp|avif|woff2?|ico|jpe?g|gif|pdf|zip)$/i.test(f);
 let s=binary?'':buf.toString('utf8'),size=s.split(/\r?\n/).length;sizes[f]=size;
 let mode=binary?'asset metadata':scripts.includes(f)?'AST + imports':/lock.json$/.test(f)?'lock entries':/\.md$/i.test(f)?'headings / context':'text scan';
 if(!binary)total+=size;else seen++;
 rows.push([f,binary?buf.length+' B':size,mode]);
 if(/package-lock.json$/.test(f)){const j=JSON.parse(s);let p=j.packages||{},rt=p['']||{},dir=path.dirname(f);const m=fs.existsSync(dir+'/package.json')?JSON.parse(read(dir+'/package.json')):{};
 const deps={...m.dependencies,...m.devDependencies};let diff=Object.entries(deps).filter(([k,v])=>(rt.dependencies||{})[k]!==v&&(rt.devDependencies||{})[k]!==v);
 let nm=Object.values(p);locks.push([f,j.lockfileVersion,nm.length,nm.filter(x=>x.deprecated).length,nm.filter(x=>x.resolved?.startsWith('http')&&!x.integrity).length,diff.map(x=>x[0]).join(', ')||'—',Object.keys(deps).map(k=>k+'@'+(p['node_modules/'+k]?.version||'local')).join(', ')||'—'])}
 if(!scripts.includes(f))continue;
 let ast=parse(s,{sourceType:'unambiguous',plugins:['jsx'],allowReturnOutsideFunction:true}),root=ast.program.body,syms={},alias={},p=f.slice(b.length),isB=f.startsWith(b),prod=!f.includes('/tests/')&&!f.includes('/fixtures/'),txt=n=>n?s.slice(n.start,n.end):'',calls=[];
 edges[f]=[];
 function visit(n,par,fn='top level'){
 if(!n||!n.type)return;
 if(/Function/.test(n.type))fn=n.id?.name||par.id?.name||txt(par.left)||par.key?.name||fn;
 if(n.type==='ImportDeclaration'||n.type==='ExportNamedDeclaration'||n.type==='ExportAllDeclaration'||n.type==='CallExpression'&&['require','import'].includes(txt(n.callee))){
 let v=(n.source||n.arguments?.[0])?.value;if(v){let dst=resolve(f,v);if(dst&&scripts.includes(dst))edges[f].push(dst)}
 }
 if(n.type==='MemberExpression'&&txt(n.object)==='process.env'&&prod){let k=n.property.name||n.property.value;if(k)(env[k]??=new Set).add(f+':'+n.loc.start.line)}
 if(n.type==='VariableDeclarator'){
 if(n.init?.type==='CallExpression'&&txt(n.init.callee)==='require'&&n.init.arguments[0]?.value){
 let rel=resolve(f,n.init.arguments[0].value);if(rel){if(n.id.name)syms[n.id.name]=[rel,''];else for(let a of n.id.properties||[])syms[a.value?.name]=[rel,a.key?.name]}}
 if(n.init?.type==='ArrayExpression')alias[n.id.name]=n.init.elements;
 }
 if(n.type==='CallExpression'||n.type==='NewExpression'){
 let m=n.callee, met=m.property?.name,ob=txt(m.object),ln=n.loc.start.line;
 if(isB&&prod&&(/^(find|findOne|findById|findByIdAndUpdate|findByIdAndDelete|findOneAndUpdate|findOneAndReplace|findOneAndDelete|aggregate|insertMany|bulkWrite|create|deleteMany|deleteOne|updateMany|updateOne|replaceOne|distinct|countDocuments|estimatedDocumentCount|save|populate|createIndex|dropIndex|indexes|watch|bulkSave|startSession|startTransaction|withTransaction|commitTransaction|abortTransaction)$/.test(met)||n.type==='NewExpression'&&models.has(txt(m)))){
 let doc=!met||models.has(ob)||/Model$|\.collection$|^collection$|^mongoose$/.test(ob)||/^(save|populate|startTransaction|withTransaction|commitTransaction|abortTransaction)$/.test(met)||met!=='find'&&met!=='create'&&met!=='indexes';
 if(doc){let what=txt(n.arguments[met==='distinct'?1:0]);let tag=/shop_id|tenantId|shopId/.test(what)?'shop expression':/account_id|accountId/.test(what)?'account expression':/user_id|userId|req.user/.test(what)?'actor expression':/^(populate|save)$/.test(met)?'parent / document':/Transaction|Session/.test(met)?'transaction':ob==='Shop'?'shop lookup':/Id/.test(met)?'ID lookup':n.arguments.length===0?'no argument':n.arguments[0]?.type==='Identifier'?'via '+what:'indirect / global';
 ops.push([p,ln,fn.slice(0,64),!met?'new '+txt(m):(ob.length>48?'chain':ob)+'.'+met,tag,/session/i.test(txt(n))?'yes':'—'])}
 }
 if(isB&&p.startsWith('models/')&&met==='index')calls.push(ln+' '+txt(n.arguments[0]).replace(/\s+/g,' ')+(/unique:\s*true/.test(txt(n))?' U':'')+(/partialFilter/.test(txt(n))?' P':'')+(/expireAfter/.test(txt(n))?' TTL':''));
 }
 for(let k of Object.keys(n)){if(['loc','comments','extra','trailingComments','leadingComments','innerComments'].includes(k))continue;let v=n[k];if(Array.isArray(v))for(let a of v)visit(a,n,fn);else if(v&&typeof v==='object'&&v.type)visit(v,n,fn)}
 }
 visit(ast.program,{});
 if(!isB)continue;
 if(p.startsWith('models/'))midx.push([p,/\bshop_id\b/.test(s)?'shop_id':/shopId/.test(s)?'shopId':'indirect or global',[...s.matchAll(/ref:\s*['"](\w+)/g)].map(m=>m[1]).join(', ')||'—',calls.join(' · ')||'—',s.split('\n').flatMap((l,i)=>/\b(index|unique):\s*true|\bexpires:/.test(l)?[i+1]:[]).join(', ')||'—']);
 if(p==='app.js'||p.startsWith('routes/')){
 route[f]=[];
 const expand=n=>n?.type==='SpreadElement'&&alias[n.argument.name]?alias[n.argument.name].flatMap(expand):[n];
 for(let x of root.flatMap(x=>x.type==='ForOfStatement'&&x.right.type==='ArrayExpression'?x.right.elements.flatMap(el=>x.body.body.map(st=>({...st,iteration:el.value}))):[x])){let n=x.expression;if(n?.type!=='CallExpression'||!['router','app'].includes(txt(n.callee.object)))continue;
 let method=n.callee.property.name;if(!['get','post','patch','delete','put','use','head','options'].includes(method))continue;
 let a=n.arguments.flatMap(expand),url=x.iteration?a.shift().quasis[0].value.raw+x.iteration:a[0]?.type==='StringLiteral'?a.shift().value:'',last=txt(a.at(-1)),key=last.split('.')[0],r=syms[key]||[],target=r[0]||f,fn=r[1]||last.split('.')[1]||last;
 let strings=a.map(e=>txt(e).replace(/\s+/g,' ').replaceAll("'",'')).map(v=>v.length>98?v.split('(')[0]+'(…)':v);
 route[f].push({method,url,ln:n.loc.start.line,strings,target,fn:!r[0]&&last.includes('=>')?'inline':fn.length>65?'inline':fn})
 }}
 for(let x of root){
 let fn=x.expression?.left?.property?.name||x.declarations?.[0]?.id?.name||x.id?.name;
 if(fn){let body=txt(x);
if(!traceMap[f])traceMap[f]={};
let calls=[...body.matchAll(/\b((?:\w+\.)?\w+)\s*\(/g)].map(m=>m[1]).filter(m=>!['if','for','function','catch','while','Number','Boolean','String','Array','Date','Object'].includes(m));
let trace=calls.map(k=>{let parts=k.split('.'),rel=syms[parts[0]];return rel?[rel[0],rel[1]||parts[1]]:[f,parts.at(-1)]});
traceMap[f][fn]={trace,from:x.loc.start.line,to:x.loc.end.line,signals:[...new Set(calls.filter(k=>/validat|normaliz|parse|schema|assert|clean|check|sanitiz|verify|isValid|enforce|^require[A-Z]/i.test(k)))].slice(0,6),inputs:[...new Set([...body.matchAll(/req\.(body|params|query|file|files|user|tenantId|headers|get)\b/g)].map(m=>m[1]))]};(handlers[f]??={})[fn]=[x.loc.start.line,x.loc.end.line,/\.validate(Async)?\(|\.safeParse\(|\.parseAsync\(/.test(body)?'schema call':/\.isValid|isObjectId\(|validate[A-Z]|assert[A-Z]|sanitize[A-Z]|normaliz[eE]|parse[A-Z]|clean[A-Z]/.test(body)?'helper':/status\(4(00|22)\)/.test(body)?'manual 4xx':'delegated / unclear'];}
 }
}
let endpoints=[],used=new Set;
function mount(f,pref='',base=[]){used.add(f);let stack=base.slice();for(let {method,url,strings,ln,target,fn} of route[f]){
 if(method==='use'){if(route[target]&&target!==f)mount(target,pref+url,stack.concat(strings.slice(0,-1)));else if(f!==b+'app.js')stack.push(...strings);continue}
 let chain=stack.concat(strings.slice(0,-1)),full=pref+(url==='/'&&pref?'':url),h=handlers[target]?.[fn];
 let auth=chain.includes('protect')?'session':chain.includes('optionalAuth')?'optional':'open*';
 let tenant=chain.includes('resolveTenant')?'store host + route':/^\/api\/(super-admin|support)\b/.test(full)?'platform':/^\/api\/auth\b/.test(full)?'identity':/^\/api\/public\/(plans|stores)/.test(full)?'discovery':/^\/api\/public\/(shop|products|orders|track)/.test(full)?'public selector':auth==='session'?'member shop':full.includes('marketing')?'signed action':full.includes('webhooks')?'provider':full.includes('analytics')?'event selector':'global';
 let loc=target.slice(b.length),ops2=h?ops.filter(a=>a[0]===loc&&a[1]>=h[0]&&a[1]<=h[1]):[];
 endpoints.push({method:method.toUpperCase(),full,auth,tenant,chain:chain.filter(x=>x!=='protect'&&x!=='optionalAuth'&&x!=='resolveTenant'),src:f.slice(b.length)+':'+ln,fn,loc:loc+':'+(h?.[0]||ln),validation:h?.[2]||(full.includes('marketing')?'token':full.includes('webhooks')?'signature':full==='/'||full==='/api/health'?'no input':'indirect'),ops:ops2.map(o=>o[1])});
 }}
mount(b+'app.js');
console.log({files:files.length,active:active.length,binary:seen,lines:total,js:scripts.length,ops:ops.length,models:midx.length,endpoints:endpoints.length,disconnected:Object.keys(route).filter(f=>!used.has(f)),unresolved:endpoints.filter(x=>x.validation==='indirect').map(x=>x.fn).slice(0,45)});
wr('file-ledger.md','# File ledger\n\nSnapshot before audit documents. Lines include a final empty line where present. Non-code files were inventoried and scanned for configuration or context. Binary content was only classified. IDE settings and the output tree were excluded.\n\n'+table(rows,['Path','Lines or size','Baseline review']));
wr('persistence.md','# Persistence and tenant matrix\n\nBackend paths are relative to ecommerce-backend/backend/. These are candidate database calls including construction, populate, document saves and transactions. The scope column reports the first argument lexically, including nested expressions. Via means a variable is passed. ID, parent, indirect and global calls require caller review. A shop expression does not establish ownership. Session means the call text mentions a session. Later chain methods and ambient sessions can also bind one. Excludes tests. Dynamic dispatch, aliasing and implicit ORM work can elude enumeration. See reports 04 and 08 for interpretation.\n\n'+table(ops,['Path','Line','Enclosing function','Call','Scope signal','Session text']));
wr('models.md','# Schema and index inventory\n\nBackend-relative paths. Explicit schema.index keys with line numbers. U indicates unique, P partial and TTL expiration. Final column lists inline index, uniqueness or expiry declarations by line. Embedded properties can also contribute. This is source evidence only.\n\n'+table(midx,['Path','Shop key signal','References','Compound or explicit declarations','Inline lines']));
wr('dependencies.md','# Lockfile inspection\n\nCounts include local links and optional platforms. No registry or advisory service was contacted.\n\n'+table(locks,['Path','Version','Entries','Deprecated flags','HTTP lacking integrity','Direct spec differences','Direct resolutions']));
wr('env.md','# Environment reference inventory\n\nNames only. Direct references in non-test source. Dynamic reads and platform-injected settings require separate deployment checks. Template comparison applies to the backend.\n\n'+table(Object.keys(env).sort().map(k=>[k,read(b+'.env.example').match(new RegExp('^\\s*'+k+'\\s*=','m'))?'yes':'—',[...env[k]].join(', ')]),['Variable','Backend example','Locations']));
for(let ep of endpoints){let t=[],visited=new Set;function follow(f,fn,d){let i=traceMap[f]?.[fn],key=f+'#'+fn;if(!i||visited.has(key)||d>3||f.includes('/models/'))return;visited.add(key);
let targets=ops.filter(o=>o[0]===f.slice(b.length)&&o[1]>=i.from&&o[1]<=i.to);
t.push({file:f.slice(b.length),fn,from:i.from,to:i.to,level:d,db:targets.map(o=>o[1]),signals:i.signals,inputs:i.inputs});
for(let [dest,next] of i.trace)if(dest&&next&&dest.startsWith(b))follow(dest,next,d+1)}
follow(b+ep.loc.split(':')[0],ep.fn,0);
ep.trace=t;
}
wr('endpoints.json',JSON.stringify(endpoints,null,1));
let cyc=[],visited=new Set,stack=[],prod=scripts.filter(f=>!f.includes('/tests/')&&!f.includes('/fixtures/'));
function walk(f){if(stack.includes(f)){cyc.push([...stack.slice(stack.indexOf(f)),f].join(' → '));return}if(visited.has(f))return;visited.add(f);stack.push(f);for(let x of edges[f]||[])walk(x);stack.pop()}
prod.forEach(walk);
let orph=prod.filter(x=>!Object.entries(edges).some(([k,v])=>prod.includes(k)&&v.includes(x))&&/(controllers|models|src\/(components|pages|hooks)|services|routes|middlewares)\//.test(x));
console.log('back edges',cyc.length,cyc.slice(0,3),'no local incoming',orph.slice(0,22));
wr('imports.md','# Static local import review\n\nIncludes literal require and dynamic import, even delayed loads. Cycles are DFS back edges, not proof of runtime failures. Unreferenced candidates may have framework, script or computed consumers.\n\n## Cyclic paths\n\n'+(cyc.map(c=>'- '+c).join('\n')||'None seen')+'\n\n## No local production importer in selected module folders\n\n'+orph.map(x=>'- '+x).join('\n')+'\n\n## Resolved project edges\n\n'+table(prod.map(f=>[f,[...new Set(edges[f])].join(', ')||'—']),['From','To']));

'@ | node -
~~~~

## A58 · Exit 0

Guarded trace table access and reran successfully. Rebuilt indexes.

~~~~powershell
@'
const fs=require('fs'),path=require('path').posix,parse=require('./ecommerce-admin/node_modules/@babel/parser').parse;
const files=require('child_process').execFileSync('git',['ls-files'],{encoding:'utf8'}).trim().split('\n').map(x=>x.trim());
const b='ecommerce-backend/backend/', active=files.filter(f=>!/^(\.idea|output)\//.test(f)), scripts=active.filter(f=>/\.[cm]?jsx?$/.test(f)), docs='docs/audit/';
const read=f=>fs.readFileSync(f,'utf8'), wr=(f,s)=>fs.writeFileSync(docs+f,s+'\n'), table=(a,head)=>'| '+head.join(' | ')+' |\n|'+head.map(()=>'---').join('|')+'|\n'+a.map(r=>'| '+r.map(x=>String(x).replace(/\|/g,'&#124;').replace(/\s+/g,' ')).join(' | ')+' |').join('\n')+'\n';
let rows=[],edges={},ops=[],handlers={},midx=[],route={},allVars={},env={},sizes={},total=0,exts={},locks=[],depmissing=[],models=new Set(active.filter(f=>f.startsWith(b+'models/')).map(f=>path.basename(f,'.js')));
function resolve(f,id){
 if(id.startsWith('@scaleup/')){let parts=id.split('/');let dir='packages/'+parts[1];let ex=JSON.parse(read(dir+'/package.json')).exports;let key='.'+(parts.length>2?'/'+parts.slice(2).join('/'):'');let end=ex[key]||key+'.jsx';if(typeof end!=='string')end=f.startsWith(b)?end.require:end.import;return path.join(dir,end)}
 if(!id.startsWith('.'))return null;let pre=path.join(path.dirname(f),id);return ['','.js','.jsx','.cjs','.mjs','/index.js','/index.jsx'].map(e=>pre+e).find(x=>active.includes(x));
}
let traceMap={};let seen=0
for(let f of active){
 const buf=fs.readFileSync(f);let binary=buf.includes(0)||/\.(?:png|webp|avif|woff2?|ico|jpe?g|gif|pdf|zip)$/i.test(f);
 let s=binary?'':buf.toString('utf8'),size=s.split(/\r?\n/).length;sizes[f]=size;
 let mode=binary?'asset metadata':scripts.includes(f)?'AST + imports':/lock.json$/.test(f)?'lock entries':/\.md$/i.test(f)?'headings / context':'text scan';
 if(!binary)total+=size;else seen++;
 rows.push([f,binary?buf.length+' B':size,mode]);
 if(/package-lock.json$/.test(f)){const j=JSON.parse(s);let p=j.packages||{},rt=p['']||{},dir=path.dirname(f);const m=fs.existsSync(dir+'/package.json')?JSON.parse(read(dir+'/package.json')):{};
 const deps={...m.dependencies,...m.devDependencies};let diff=Object.entries(deps).filter(([k,v])=>(rt.dependencies||{})[k]!==v&&(rt.devDependencies||{})[k]!==v);
 let nm=Object.values(p);locks.push([f,j.lockfileVersion,nm.length,nm.filter(x=>x.deprecated).length,nm.filter(x=>x.resolved?.startsWith('http')&&!x.integrity).length,diff.map(x=>x[0]).join(', ')||'—',Object.keys(deps).map(k=>k+'@'+(p['node_modules/'+k]?.version||'local')).join(', ')||'—'])}
 if(!scripts.includes(f))continue;
 let ast=parse(s,{sourceType:'unambiguous',plugins:['jsx'],allowReturnOutsideFunction:true}),root=ast.program.body,syms={},alias={},p=f.slice(b.length),isB=f.startsWith(b),prod=!f.includes('/tests/')&&!f.includes('/fixtures/'),txt=n=>n?s.slice(n.start,n.end):'',calls=[];
 edges[f]=[];
 function visit(n,par,fn='top level'){
 if(!n||!n.type)return;
 if(/Function/.test(n.type))fn=n.id?.name||par.id?.name||txt(par.left)||par.key?.name||fn;
 if(n.type==='ImportDeclaration'||n.type==='ExportNamedDeclaration'||n.type==='ExportAllDeclaration'||n.type==='CallExpression'&&['require','import'].includes(txt(n.callee))){
 let v=(n.source||n.arguments?.[0])?.value;if(v){let dst=resolve(f,v);if(dst&&scripts.includes(dst))edges[f].push(dst)}
 }
 if(n.type==='MemberExpression'&&txt(n.object)==='process.env'&&prod){let k=n.property.name||n.property.value;if(k)(env[k]??=new Set).add(f+':'+n.loc.start.line)}
 if(n.type==='VariableDeclarator'){
 if(n.init?.type==='CallExpression'&&txt(n.init.callee)==='require'&&n.init.arguments[0]?.value){
 let rel=resolve(f,n.init.arguments[0].value);if(rel){if(n.id.name)syms[n.id.name]=[rel,''];else for(let a of n.id.properties||[])syms[a.value?.name]=[rel,a.key?.name]}}
 if(n.init?.type==='ArrayExpression')alias[n.id.name]=n.init.elements;
 }
 if(n.type==='CallExpression'||n.type==='NewExpression'){
 let m=n.callee, met=m.property?.name,ob=txt(m.object),ln=n.loc.start.line;
 if(isB&&prod&&(/^(find|findOne|findById|findByIdAndUpdate|findByIdAndDelete|findOneAndUpdate|findOneAndReplace|findOneAndDelete|aggregate|insertMany|bulkWrite|create|deleteMany|deleteOne|updateMany|updateOne|replaceOne|distinct|countDocuments|estimatedDocumentCount|save|populate|createIndex|dropIndex|indexes|watch|bulkSave|startSession|startTransaction|withTransaction|commitTransaction|abortTransaction)$/.test(met)||n.type==='NewExpression'&&models.has(txt(m)))){
 let doc=!met||models.has(ob)||/Model$|\.collection$|^collection$|^mongoose$/.test(ob)||/^(save|populate|startTransaction|withTransaction|commitTransaction|abortTransaction)$/.test(met)||met!=='find'&&met!=='create'&&met!=='indexes';
 if(doc){let what=txt(n.arguments[met==='distinct'?1:0]);let tag=/shop_id|tenantId|shopId/.test(what)?'shop expression':/account_id|accountId/.test(what)?'account expression':/user_id|userId|req.user/.test(what)?'actor expression':/^(populate|save)$/.test(met)?'parent / document':/Transaction|Session/.test(met)?'transaction':ob==='Shop'?'shop lookup':/Id/.test(met)?'ID lookup':n.arguments.length===0?'no argument':n.arguments[0]?.type==='Identifier'?'via '+what:'indirect / global';
 ops.push([p,ln,fn.slice(0,64),!met?'new '+txt(m):(ob.length>48?'chain':ob)+'.'+met,tag,/session/i.test(txt(n))?'yes':'—'])}
 }
 if(isB&&p.startsWith('models/')&&met==='index')calls.push(ln+' '+txt(n.arguments[0]).replace(/\s+/g,' ')+(/unique:\s*true/.test(txt(n))?' U':'')+(/partialFilter/.test(txt(n))?' P':'')+(/expireAfter/.test(txt(n))?' TTL':''));
 }
 for(let k of Object.keys(n)){if(['loc','comments','extra','trailingComments','leadingComments','innerComments'].includes(k))continue;let v=n[k];if(Array.isArray(v))for(let a of v)visit(a,n,fn);else if(v&&typeof v==='object'&&v.type)visit(v,n,fn)}
 }
 visit(ast.program,{});
 if(!isB)continue;
 if(p.startsWith('models/'))midx.push([p,/\bshop_id\b/.test(s)?'shop_id':/shopId/.test(s)?'shopId':'indirect or global',[...s.matchAll(/ref:\s*['"](\w+)/g)].map(m=>m[1]).join(', ')||'—',calls.join(' · ')||'—',s.split('\n').flatMap((l,i)=>/\b(index|unique):\s*true|\bexpires:/.test(l)?[i+1]:[]).join(', ')||'—']);
 if(p==='app.js'||p.startsWith('routes/')){
 route[f]=[];
 const expand=n=>n?.type==='SpreadElement'&&alias[n.argument.name]?alias[n.argument.name].flatMap(expand):[n];
 for(let x of root.flatMap(x=>x.type==='ForOfStatement'&&x.right.type==='ArrayExpression'?x.right.elements.flatMap(el=>x.body.body.map(st=>({...st,iteration:el.value}))):[x])){let n=x.expression;if(n?.type!=='CallExpression'||!['router','app'].includes(txt(n.callee.object)))continue;
 let method=n.callee.property.name;if(!['get','post','patch','delete','put','use','head','options'].includes(method))continue;
 let a=n.arguments.flatMap(expand),url=x.iteration?a.shift().quasis[0].value.raw+x.iteration:a[0]?.type==='StringLiteral'?a.shift().value:'',last=txt(a.at(-1)),key=last.split('.')[0],r=syms[key]||[],target=r[0]||f,fn=r[1]||last.split('.')[1]||last;
 let strings=a.map(e=>txt(e).replace(/\s+/g,' ').replaceAll("'",'')).map(v=>v.length>98?v.split('(')[0]+'(…)':v);
 route[f].push({method,url,ln:n.loc.start.line,strings,target,fn:!r[0]&&last.includes('=>')?'inline':fn.length>65?'inline':fn})
 }}
 for(let x of root){
 let fn=x.expression?.left?.property?.name||x.declarations?.[0]?.id?.name||x.id?.name;
 if(fn){let body=txt(x);
if(!traceMap[f])traceMap[f]={};
let calls=[...body.matchAll(/\b((?:\w+\.)?\w+)\s*\(/g)].map(m=>m[1]).filter(m=>!['if','for','function','catch','while','Number','Boolean','String','Array','Date','Object'].includes(m));
let trace=calls.map(k=>{let parts=k.split('.'),rel=syms[parts[0]];return rel?[rel[0],rel[1]||parts[1]]:[f,parts.at(-1)]});
traceMap[f][fn]={trace,from:x.loc.start.line,to:x.loc.end.line,signals:[...new Set(calls.filter(k=>/validat|normaliz|parse|schema|assert|clean|check|sanitiz|verify|isValid|enforce|^require[A-Z]/i.test(k)))].slice(0,6),inputs:[...new Set([...body.matchAll(/req\.(body|params|query|file|files|user|tenantId|headers|get)\b/g)].map(m=>m[1]))]};(handlers[f]??={})[fn]=[x.loc.start.line,x.loc.end.line,/\.validate(Async)?\(|\.safeParse\(|\.parseAsync\(/.test(body)?'schema call':/\.isValid|isObjectId\(|validate[A-Z]|assert[A-Z]|sanitize[A-Z]|normaliz[eE]|parse[A-Z]|clean[A-Z]/.test(body)?'helper':/status\(4(00|22)\)/.test(body)?'manual 4xx':'delegated / unclear'];}
 }
}
let endpoints=[],used=new Set;
function mount(f,pref='',base=[]){used.add(f);let stack=base.slice();for(let {method,url,strings,ln,target,fn} of route[f]){
 if(method==='use'){if(route[target]&&target!==f)mount(target,pref+url,stack.concat(strings.slice(0,-1)));else if(f!==b+'app.js')stack.push(...strings);continue}
 let chain=stack.concat(strings.slice(0,-1)),full=pref+(url==='/'&&pref?'':url),h=handlers[target]?.[fn];
 let auth=chain.includes('protect')?'session':chain.includes('optionalAuth')?'optional':'open*';
 let tenant=chain.includes('resolveTenant')?'store host + route':/^\/api\/(super-admin|support)\b/.test(full)?'platform':/^\/api\/auth\b/.test(full)?'identity':/^\/api\/public\/(plans|stores)/.test(full)?'discovery':/^\/api\/public\/(shop|products|orders|track)/.test(full)?'public selector':auth==='session'?'member shop':full.includes('marketing')?'signed action':full.includes('webhooks')?'provider':full.includes('analytics')?'event selector':'global';
 let loc=target.slice(b.length),ops2=h?ops.filter(a=>a[0]===loc&&a[1]>=h[0]&&a[1]<=h[1]):[];
 endpoints.push({method:method.toUpperCase(),full,auth,tenant,chain:chain.filter(x=>x!=='protect'&&x!=='optionalAuth'&&x!=='resolveTenant'),src:f.slice(b.length)+':'+ln,fn,loc:loc+':'+(h?.[0]||ln),validation:h?.[2]||(full.includes('marketing')?'token':full.includes('webhooks')?'signature':full==='/'||full==='/api/health'?'no input':'indirect'),ops:ops2.map(o=>o[1])});
 }}
mount(b+'app.js');
console.log({files:files.length,active:active.length,binary:seen,lines:total,js:scripts.length,ops:ops.length,models:midx.length,endpoints:endpoints.length,disconnected:Object.keys(route).filter(f=>!used.has(f)),unresolved:endpoints.filter(x=>x.validation==='indirect').map(x=>x.fn).slice(0,45)});
wr('file-ledger.md','# File ledger\n\nSnapshot before audit documents. Lines include a final empty line where present. Non-code files were inventoried and scanned for configuration or context. Binary content was only classified. IDE settings and the output tree were excluded.\n\n'+table(rows,['Path','Lines or size','Baseline review']));
wr('persistence.md','# Persistence and tenant matrix\n\nBackend paths are relative to ecommerce-backend/backend/. These are candidate database calls including construction, populate, document saves and transactions. The scope column reports the first argument lexically, including nested expressions. Via means a variable is passed. ID, parent, indirect and global calls require caller review. A shop expression does not establish ownership. Session means the call text mentions a session. Later chain methods and ambient sessions can also bind one. Excludes tests. Dynamic dispatch, aliasing and implicit ORM work can elude enumeration. See reports 04 and 08 for interpretation.\n\n'+table(ops,['Path','Line','Enclosing function','Call','Scope signal','Session text']));
wr('models.md','# Schema and index inventory\n\nBackend-relative paths. Explicit schema.index keys with line numbers. U indicates unique, P partial and TTL expiration. Final column lists inline index, uniqueness or expiry declarations by line. Embedded properties can also contribute. This is source evidence only.\n\n'+table(midx,['Path','Shop key signal','References','Compound or explicit declarations','Inline lines']));
wr('dependencies.md','# Lockfile inspection\n\nCounts include local links and optional platforms. No registry or advisory service was contacted.\n\n'+table(locks,['Path','Version','Entries','Deprecated flags','HTTP lacking integrity','Direct spec differences','Direct resolutions']));
wr('env.md','# Environment reference inventory\n\nNames only. Direct references in non-test source. Dynamic reads and platform-injected settings require separate deployment checks. Template comparison applies to the backend.\n\n'+table(Object.keys(env).sort().map(k=>[k,read(b+'.env.example').match(new RegExp('^\\s*'+k+'\\s*=','m'))?'yes':'—',[...env[k]].join(', ')]),['Variable','Backend example','Locations']));
for(let ep of endpoints){let t=[],visited=new Set;function follow(f,fn,d){let i=traceMap[f]?.[fn],key=f+'#'+fn;if(!i?.trace||visited.has(key)||d>3||f.includes('/models/'))return;visited.add(key);
let targets=ops.filter(o=>o[0]===f.slice(b.length)&&o[1]>=i.from&&o[1]<=i.to);
t.push({file:f.slice(b.length),fn,from:i.from,to:i.to,level:d,db:targets.map(o=>o[1]),signals:i.signals,inputs:i.inputs});
for(let [dest,next] of i.trace)if(dest&&next&&dest.startsWith(b))follow(dest,next,d+1)}
follow(b+ep.loc.split(':')[0],ep.fn,0);
ep.trace=t;
}
wr('endpoints.json',JSON.stringify(endpoints,null,1));
let cyc=[],visited=new Set,stack=[],prod=scripts.filter(f=>!f.includes('/tests/')&&!f.includes('/fixtures/'));
function walk(f){if(stack.includes(f)){cyc.push([...stack.slice(stack.indexOf(f)),f].join(' → '));return}if(visited.has(f))return;visited.add(f);stack.push(f);for(let x of edges[f]||[])walk(x);stack.pop()}
prod.forEach(walk);
let orph=prod.filter(x=>!Object.entries(edges).some(([k,v])=>prod.includes(k)&&v.includes(x))&&/(controllers|models|src\/(components|pages|hooks)|services|routes|middlewares)\//.test(x));
console.log('back edges',cyc.length,cyc.slice(0,3),'no local incoming',orph.slice(0,22));
wr('imports.md','# Static local import review\n\nIncludes literal require and dynamic import, even delayed loads. Cycles are DFS back edges, not proof of runtime failures. Unreferenced candidates may have framework, script or computed consumers.\n\n## Cyclic paths\n\n'+(cyc.map(c=>'- '+c).join('\n')||'None seen')+'\n\n## No local production importer in selected module folders\n\n'+orph.map(x=>'- '+x).join('\n')+'\n\n## Resolved project edges\n\n'+table(prod.map(f=>[f,[...new Set(edges[f])].join(', ')||'—']),['From','To']));

'@ | node -
~~~~

## A59 · Exit 0

336 named handler roots and seven inline functions. Traces include database calls for 322 entries.

~~~~powershell
@'
const e=require('./docs/audit/endpoints.json');console.log(e.filter(x=>!x.trace?.length).map(x=>x.fn));console.log(e.filter(x=>x.trace?.some(t=>t.db.length)).length,e.filter(x=>x.trace?.some(t=>t.signals.length)).length);console.log(e.find(x=>x.fn==='createOrder')?.trace?.map(x=>x.fn))
'@ | node -
~~~~

## A60 · Exit 0

Generated three linked matrices, 353 HTTP operations, no orphan issue IDs.

~~~~powershell
@'
const fs=require('fs'),dir='docs/audit/',base='ecommerce-backend/backend/',get=f=>fs.readFileSync(f,'utf8').replace(/\r/g,''),rd=f=>get(dir+f),json=f=>JSON.parse(rd(f+'.json')),write=(f,s)=>fs.writeFileSync(dir+f,s.trim()+'\n');
const escape=s=>String(s).replaceAll('|','&#124;').replace(/\s+/g,' ').trim(),table=(heads,arr)=>'| '+heads.join(' | ')+' |\n|'+heads.map(()=>'---').join('|')+'|\n'+arr.map(row=>'| '+row.map(escape).join(' | ')+' |').join('\n')+'\n';
const issues=['engineering','commerce','platform','frontend'].flatMap(json).sort((a,b)=>a.severity.localeCompare(b.severity)||a.module.localeCompare(b.module)||a.id.localeCompare(b.id));
const group=(a,k)=>Object.groupBy(a,x=>x[k]),tot=a=>a.reduce((s,x)=>s+x.effort,0),gate=a=>a.filter(x=>x.gate),summarize=(a,k)=>Object.entries(group(a,k)).map(([k,v])=>[k,v.length,gate(v).length,tot(v),tot(gate(v))]);
const eps=json('endpoints').filter(e=>!e.file),ids=issues.map(x=>x.id),bad=[];
for(const item of issues){
 for(const field of 'id title module refs severity confidence cause actual evidence expected reproduction business security fix dependencies effort phase tests'.split(' '))if(!item[field])bad.push(item.id+' '+field);
 for(const ref of item.refs){
 let m=ref.match(/^(.+):(\d+)(?:-(\d+))?$/);
 if(!m||!fs.existsSync(m[1])||+m[2]<1||+(m[3]||m[2])>get(m[1]).split('\n').length||+m[2]>+(m[3]||m[2]))bad.push([item.id,ref]);
 }
}
if(bad.length)console.log('BAD',bad);
const phases=['','Critical security and tenant isolation','Business logic and data integrity','Authentication, authorization and API hardening','Frontend and storefront consistency','Database and performance','Automated regression prevention','Infrastructure and production hardening','Technical debt and maintainability'];
const nextRoutes=['GET','POST','PUT','PATCH','DELETE'].map((m,i)=>({method:m,full:'/api/[...path]',file:'api/[...path]',ln:132+i,tenant:'forwarded',auth:'upstream',chain:['Upstream Express policy'],validation:'target, verb and headers',issues:['EA-27','EA-33','EA-37']})).concat([['robots.txt',3],['sitemap.xml',3],['[subdomain]/robots.txt',19],['[subdomain]/sitemap.xml',9],['[subdomain]/sitemaps/[name]',62]].map(([file,ln])=>({file,full:'/'+file,ln,method:'GET',tenant:file.startsWith('[')?'store SEO':'platform SEO',auth:'open',chain:['public metadata'],validation:file.startsWith('[')?'tenant metadata handler':'static URL set',issues:[]})));
const map={
 'member shop':'Session → current user and membership → shop. Verify target predicate and mutation ownership.',
 'identity':'Identifier, membership, challenge or current account depending on action. No general tenant middleware.',
 'platform':'Cross-shop administrative scope by design. Check exact capability and field policy.',
 'store host + route':'Resolve current store. For a session also compare membership. Validate dependent resources.',
 'global':'Application health or landing response.',
 'event selector':'Public store lookup. Browser event references unverified.',
 'provider':'Signed provider event → event ID and recipient/delivery scope.',
 'public selector':'Public shop identifier → active shop lookup. No common host resolver.',
 'signed action':'Signed customer and shop action via marketing service.',
 'discovery':'Public plans or searchable store directory.',
 'forwarded':'Signed host if configured. Backend owns policy and record access.',
 'store SEO':'Store rewrite and server metadata lookup. Public output only.',
 'platform SEO':'Static public site metadata.'
};
const allRoutes=[...eps,...nextRoutes],seenIds=new Set;
let paths=[],isolation=[],traces=[];
for(let [i,e] of allRoutes.entries()){
 let isN=!!e.file,r=(isN?'N':'B')+String(isN?i-eps.length+1:i+1).padStart(3,'0'),scope=e.tenant,address=e.method+' '+e.full,src=isN?'ecommerce-storefront/src/app/'+e.file+'/route.js:'+e.ln:e.src,trace=e.trace||[];
 let related=e.issues||issues.filter(x=>x.refs.some(ref=>{let [f,lines]=ref.split(':'),[a,z]=lines.split('-').map(Number);if(!f.startsWith(base))return false;f=f.slice(base.length);let [rf,rl]=src.split(':');return f===rf&&a<=+rl&&(z||a)>=+rl||trace.some(t=>t.level<2&&t.file===f&&a<=t.to&&(z||a)>=t.from)})).map(x=>x.id);
 if(!isN){
 if(e.fn==='createOrder'||e.fn==='createPublicOrder')related.push('CO-05','CO-20','CO-21','CO-44','PL-01','EA-36');
 if(['updateShopGovernance','updateShopPlan'].includes(e.fn))related.push('PL-10');
 if(e.fn==='getSignedNidDocumentUrl'||/document\/:type/.test(e.full))related.push('EA-10');
 if(e.fn==='updateStock')related.push('EA-16');
 if(e.fn==='getMyOrders')related.push('EA-21');
 if(e.fn==='createTrackedReturnRequest')related.push('EA-11','EA-12');
 if(e.full.includes('marketing/'))related.push('EA-08','EA-28');
 if(e.full.includes('support-invitations/'))related.push('EA-08');
 if(e.chain.includes('uploadAttachments'))related.push('EA-11','EA-27');
 }
 related=[...new Set(related)].sort();related.forEach(id=>seenIds.add(id));
 let loc=isN?src:e.loc,access=e.chain.join(' → ')||'—',ctrl=isN?'Next':e.fn;
 let check=e.validation,signals=[...new Set(trace.flatMap(t=>t.signals))];if(check==='delegated / unclear'&&signals.length)check='helper downstream';
 const inlineDb=e.full.includes('/marketing/')?'services/marketing/marketingPreferenceService.js':e.tenant==='provider'?'services/mail/resendWebhookService.js':'—';
 let direct=trace.filter(x=>x.db.length&&x.level===0).map(t=>t.db.join(', ')).join(' ')||'—',op=trace.filter(t=>t.db.length).map(t=>t.file+':'+t.db.join(',')).join(' · ')||inlineDb;
 paths.push([r,address,src,ctrl+' '+(isN?'':loc),e.auth,access,scope,check,related.join(', ')||'—']);
 isolation.push([r,address,e.auth,scope,ctrl,direct,related.join(', ')||'—']);
 traces.push([r,address,trace[0]?.inputs.join(', ')||'—',signals.join(', ')||check,op]);
 e.id=r;e.related=related;
}
write('endpoints.json',JSON.stringify(allRoutes,null,1));
write('handler-traces.md','# Handler and persistence cross-reference\n\nMatch B and N numbers to [API inventory](07-BACKEND-API-AUDIT.md). From each named handler the scan followed named and literal local imports up to three calls deep. It records input references, possible validation helpers and file-relative persistence lines in [the database matrix](persistence.md). A match is a candidate, including conditionally executed code. Inline marketing and webhook handlers name the service instead. Route middleware, workers, computed dispatch and hooks require separate review. A dash never proves absence. See the source for control flow.\n\n'+table(['Key','Operation','Input signals','Validation or parsing signals','Persistence candidates'],traces));
write('04-MULTI-TENANCY-AUDIT.md',"# Multi-tenancy audit\n\n**Release blocked.** CO-01 violates the shop ownership invariant for promotion edits. PL-10 permits a plan mutation under a broader platform grant. These conclusions concern server code. No live merchant access or alteration was attempted. No arbitrary foreign order, customer or financial record read was proven.\n\n## Identity flow\n\n1. **Merchant.** The Vite client uses credentialed requests (`ecommerce-admin/src/api/api.js:9-16`). The API reads a cookie first, then a bearer token. The normal path verifies the JWT, active Account and User, session version and active ShopMembership. Shop availability is checked with recovery exceptions. Staff permissions prefer a membership record scoped by shop, falling back to the active user's embedded flags (`middlewares/auth.js:10-87`, `middlewares/permission.js:5-47`). Membership shop and legacy shop must agree even after historical imports. EA-24 is conditional on inconsistent documents. EA-25 requires validating old token retirement. Vendor rights are never established merely by a React route guard.\n2. **Storefront.** `ecommerce-storefront/src/proxy.js:23-55` rewrites tenant hosts. The Next proxy and SSR helper can sign a host and timestamp. `middlewares/tenant.js:31-99` accepts a five-minute time window with a configured shared secret. A missing production secret discards the forwarded claim. Host and public route fallback remain. A signed platform subdomain must match the route. A custom domain uses the verified host instead of the route label. Domain ownership and routing verification are checked in `utils/domainUtils.js:129-146`. The shop is read afresh and verification refreshed, with plan checking for custom domains. Pending, expired, suspended and cancelled are distinct states. PL-01 and EA-16 show why active shop status is insufficient.\n3. **Customers.** Session-protected store routes resolve the tenant before the session. Normal membership mismatch rejects. The middleware checks presence of a session, not a universal Customer role. CO-36 covers staff reviews. My orders queries bind customer and shop. Customer sessions expose internal properties under EA-01. Guest checkout and the legacy public shop/product/tracking family independently select an active shop in `controllers/publicController.js:66-89`. Cross-check public discovery separately from access to private fields. Phone and order proof are scoped but guest identity linking and replay require CO-02–04.\n4. **Platform.** Platform roles are intentionally cross-shop and receive no default merchant tenant. Super-admin subrouters inherit protection and platform-role checks. Per-action capabilities and recent authentication are distinct. Support uses its own roles. Support child messages inherit a scoped parent ticket, including a vendor/internal-note distinction. Reconcile PL-10, PL-11, PL-30 and EA-23 before granting operational seats.\n5. **Asynchronous data.** Jobs must bind persisted job identity, shop, feature and the target record at execution. Registration welcome records additionally match shop, account, channel and active owner membership (`services/registrationNotificationService.js:274-279`). Review lifecycle and stale job handling in PL-14–22, CO-13–14 and CO-35. Provider webhooks verify the raw message and use correlated delivery records. Public analytics accepts browser references (EA-19). No authorized deletion cascade was evidenced (PL-24).\n6. **Caching and files.** Bootstrap keys contain shop ID, live revision, shop update timestamp, access, features, page and filters (`controllers/storeController.js:184-208`). Domain authorization is read again. Incorrect invalidation and isolated in-process caches are freshness risks, not proof of a foreign hit. The scoped cart provider shadows the root one (EA-34). Draft and essential branding paths contain shop IDs, and publish checks asset ownership. Check import exceptions (CO-26), visibility (CO-29), support media, proof retention and NID expiry (EA-10–12). A folder name alone does not authorize delivery.\n\n## Database operation matrix\n\n[All detected database operations](persistence.md) lists 1,433 static candidates in controllers, middleware, services, scripts and startup, including document methods, aggregations, references and transactions. [Handler traces](handler-traces.md) joins API rows to candidate downstream lines. [Model inventory](models.md) covers all 74 files. These are evidence indexes. They do not establish that every dynamic branch or database predicate was executed or proven safe.\n\n| Pattern | Review result and required assertion |\n|---|---|\n| Scoped selector and update | Confirm both prior and resulting owner. CO-01 fails the latter. Check related product, category and media IDs independently. |\n| Shop by ID | Accept only server session or verified public resolution for merchant paths. Platform paths require separate capability and minimal projection. |\n| Embedded and populated refs | Parent ownership is necessary. Check legacy orphan and cross-link fixtures for order customers, stock products, ticket messages, drafts and stored campaign recipients. |\n| Variables and aggregate pipelines | Follow query construction, first match, lookups, post-filtering, exports and counts. A shop variable alone is not proof of an effective predicate. |\n| Global uniqueness | Account email, shop subdomain, platform plan and provider identifiers have different scopes. Reconcile EA-13 and EA-14 before deploying constraints. |\n| Jobs and scripts | Use explicit platform authority for repair jobs. Partition scans, persist cursors, reauthorize effects and verify idempotency before any replay. |\n| Media and edge | Verify private grants expire, custom-domain reassignment evicts old state and browser storage state never becomes server authority. |\n\n## Mandatory isolation test protocol\n\nUse disposable stores A and B with equal display names, SKU and coupon codes. Include a single-shop owner, an operator in both shops, staff with disjoint permissions, a customer, a suspended membership and each platform role. For **each row** exercise permitted use, absent session where required, mismatched object scope, expired subscription, and a change of membership between enqueue and execution. Assert response fields, unchanged unrelated documents, queue, cache, audit trail, receipts and media. Scope public browsing separately. A trusted platform workflow must have a named capability and leave an attributable audit record. Test custom-domain transfer, missing proxy configuration, stale assets, an interrupted migration and concurrent plan changes. No integration test data was created.\n\n## Matrix vocabulary\n\nBackend paths in this report are relative to `ecommerce-backend/backend/`. Open* means no required user JWT in routing. Proof, signature, OTP, validation and CSRF rules may remain. Use report 07 for the exact role and permission chain."+'\n\n'+table(['Scope','Selection and obligation'],Object.entries(map))+'\n## Endpoint isolation matrix\n\nThe controller lines column identifies direct persistence lines in the corresponding handler file in [report 07](07-BACKEND-API-AUDIT.md). For indirect calls use the same ID in [handler traces](handler-traces.md). Related IDs include business issues at this boundary. Global session, storage and HTTP findings apply separately.\n\n'+table(['Key','Operation','Session','Scope','Handler','Direct DB lines','Related findings'],isolation));
write('07-BACKEND-API-AUDIT.md',"# Backend and API audit\n\nThe offline Express registration walk counted **343 unique mounted method and path pairs**. A separate syntax scan initially missed six branding operations created by a loop at `routes/adminRoutes.js:477-499`. Expanding that loop reconciled all registrations. The inventory also covers **five Next API forwarding methods** and **five robots and sitemap handlers**. This gives 348 API operations including the proxy, or 353 HTTP operations including metadata. The backend count includes root and health. Implicit HEAD and OPTIONS, pages, assets and unmounted code are excluded. Purchase order POST /, GET / and PATCH /:id/receive are local router declarations only (EA-22).\n\n## Contract interpretation\n\n- B identifiers use paths relative to `ecommerce-backend/backend/`. N identifiers show full paths. A session is a required verified JWT. Optional permits anonymous fallback. Open* means no required user JWT in routing, including invitation, OTP, signed token, tracking and webhook operations with separate proof obligations.\n- The policy column expands shared guards and array spreads in registration order. `authorize` is a role allowlist, `requirePermission` a staff capability with owner exception, `requireShopFeature` an operational and plan check. Platform grants, ticket checks, recent auth, uploads and limiters are separate. An ellipsis abbreviates an inline function or long options, whose declaration is given.\n- Shared chain in `app.js:44-182` applies request context, Helmet, 1 MiB JSON parsing, cookies, key filtering, credentialed CORS and the general limiter. Health precedes CSRF. Unsafe methods otherwise require the signed cookie and matching header, with exceptions listed in `middlewares/csrf.js:55-75`. The Resend webhook verifies raw body, ID, signature and timestamp (`services/mail/resendWebhookService.js:9-27`). Marketing confirmation uses scoped signed actions. Account login and recovery are intentionally public.\n- Validation is a **static signal**, not a pass grade. Schema call indicates a recognized parse or validation method, helper a validation or normalization symbol, manual 4xx an explicit bad input response and downstream a reachable helper. Delegated / unclear means no recognized signal in that scan. Inline routes have manual labels. The [trace table](handler-traces.md) lists input names, helper candidates and data lines. Check coercion, cross-field rules and persisted state separately.\n- Related IDs come from overlapping route, handler or direct helper evidence plus manually joined critical flows. They include consequences beyond the endpoint. A dash means no specific linked finding. EA-02, EA-08, EA-09, EA-24–29 and EA-37 are shared controls, even where a row has no explicit link. [Machine-readable routes](endpoints.json) include named call traces. [Tenant report](04-MULTI-TENANCY-AUDIT.md) explains each scope.\n\n## API decisions\n\nUse a consistent error envelope with field errors, request ID, clear retryability and a stable status contract (EA-26, CO-44). Identity changes, order placement, inventory mutations and campaign creation require idempotent outcomes bound to the original intent. Keep payment evidence separate from fulfillment (CO-05, CO-10–17). Install strict input and response schemas at each trust boundary. Give public and admin clients separate DTOs. Limit array sizes, pagination, sort and search complexity. Use bounded service deadlines and retries only for safe operations with recorded identity. Publish an API version and compatibility policy before independent clients depend on these unversioned mounts.\n\n## Inventory"+'\n\n'+table(['Key','Method and path','Declaration','Handler and location','Auth','Policy and middleware','Tenant','Validation signal','Related findings'],paths));
console.log('matrix',paths.length,'distinct issues mapped',seenIds.size,'unmatched IDs',Array.from(seenIds).filter(id=>!ids.includes(id)));

'@ | node -
~~~~

## A61 · Exit 0

Spot checked API inventory and issue estimates.

~~~~powershell
Get-Content docs/audit/07-BACKEND-API-AUDIT.md -TotalCount 29 | Select-Object -Last 9
Get-Content docs/audit/07-BACKEND-API-AUDIT.md | Select-String 'createPublicOrder|createOrder |updatePromotion |updateShopGovernance |POST /api/\[|uploadStoreBrandingAsset' | Select-Object -First 9
Get-Content docs/audit/14-ISSUES.json -Raw | ConvertFrom-Json | Where-Object {$_.id -in @('CO-05','PL-01','PL-03','CO-13','CO-04','EA-32','CO-10','PL-18')} | ForEach-Object {$_.id+' '+$_.confidence+' '+$_.title+' '+$_.effort}
Get-ChildItem docs/audit | Format-Table Name,Length
git status --short
~~~~

## A62 · Exit 1

First roadmap generator attempt lacked a label formatter. No application action.

~~~~powershell
@'
const fs=require('fs'),dir='docs/audit/',base='ecommerce-backend/backend/',get=f=>fs.readFileSync(f,'utf8').replace(/\r/g,''),rd=f=>get(dir+f),json=f=>JSON.parse(rd(f+'.json')),write=(f,s)=>fs.writeFileSync(dir+f,s.trim()+'\n');
const escape=s=>String(s).replaceAll('|','&#124;').replace(/\s+/g,' ').trim(),table=(heads,arr)=>'| '+heads.join(' | ')+' |\n|'+heads.map(()=>'---').join('|')+'|\n'+arr.map(row=>'| '+row.map(escape).join(' | ')+' |').join('\n')+'\n';
const issues=['engineering','commerce','platform','frontend'].flatMap(json).sort((a,b)=>a.severity.localeCompare(b.severity)||a.module.localeCompare(b.module)||a.id.localeCompare(b.id));
const group=(a,k)=>Object.groupBy(a,x=>x[k]),tot=a=>a.reduce((s,x)=>s+x.effort,0),gate=a=>a.filter(x=>x.gate),summarize=(a,k)=>Object.entries(group(a,k)).map(([k,v])=>[k,v.length,gate(v).length,tot(v),tot(gate(v))]);
const eps=json('endpoints').filter(e=>!e.file),ids=issues.map(x=>x.id),bad=[];
for(const item of issues){
 for(const field of 'id title module refs severity confidence cause actual evidence expected reproduction business security fix dependencies effort phase tests'.split(' '))if(!item[field])bad.push(item.id+' '+field);
 for(const ref of item.refs){
 let m=ref.match(/^(.+):(\d+)(?:-(\d+))?$/);
 if(!m||!fs.existsSync(m[1])||+m[2]<1||+(m[3]||m[2])>get(m[1]).split('\n').length||+m[2]>+(m[3]||m[2]))bad.push([item.id,ref]);
 }
}
if(bad.length)console.log('BAD',bad);
const phases=['','Critical security and tenant isolation','Business logic and data integrity','Authentication, authorization and API hardening','Frontend and storefront consistency','Database and performance','Automated regression prevention','Infrastructure and production hardening','Technical debt and maintainability'];
const intro=['',
'Secure each object owner and delegated authority first. Make the new shop of a persisted record as important as the lookup. Require approval of the merchant and platform capability matrix and private media policy. Establish safe migration preconditions before new constraints.',
'Contain CO-05 immediately alongside phase 1. Ratify the supported payment methods and currency precision, then share quotes, checkout, fulfillment, return, settlement and entitlement rules. Reconcile historical exceptions before opening the affected workflow.',
'Roll out verified invitations, credential versioning and customer projections with compatible clients. Reject legacy and inconsistent principals after a rehearsed migration. Prove that recovery paths remain accessible without operational privileges.',
'Freeze API and theme contracts first. Reconcile invalidated cart choices, fallback states, publishing and conflict messages across viewport and theme combinations. Block checkout on stale or uncertain input.',
'Capture baseline plans with a disposable, representative corpus. Sequence index/data changes with phase 1. Bound memory, records and query time. Compare results against the original financial and pagination fixtures.',
'Start these gates with phase 1 and require them before merging each fix. Keep provider doubles deterministic. The estimate here covers harness and CI work. Each row elsewhere already includes its own targeted regression work.',
'Prove environment separation, private key rotation, worker deployment, recovery, backups, alert routing and rollback with release evidence. A missing worker can be closed by documented evidence of an existing supervised deployment.',
'Remove retired surfaces only after consumer inventory and compatibility checks. Document retained exceptions with an owner and review date.'];
let out='# Remediation roadmap\n\n**Hold launch.** First contain CO-01, PL-10 and CO-05. All three require independent review even when an affected feature is disabled. An alternative to fixing an optional feature before launch is to disable it at every server entry point, remove its UI and verify the denial. Treat this as a reviewed scope change. No production changes were made.\n\nThe 108 recommended launch items total 279 gross engineer-days. The other 45 total 79. Estimates are judgment calls, not calendar commitments. The 358-day sum counts shared implementation work repeatedly and omits production-specific data repair, approvals and provider lead times. Budget by assigning dependencies to owners before scheduling. Each row is one task. A gate requires passing its acceptance check and tests, or evidence disproving the issue. Later means deferrable only if the remaining exposure is accepted and monitored.\n\n'+table(['Phase','Total tasks','Launch tasks','Gross days','Launch days'],summarize(issues,'phase').map(([i,...r])=>[i+' · '+phases[i],...r]))+'\n';
for(let i=1;i<=8;i++){
 let tasks=issues.filter(x=>x.phase===i).sort((a,b)=>Number(b.gate)-Number(a.gate)||a.severity.localeCompare(b.severity)||a.id.localeCompare(b.id));
 out+='## Phase '+i+' · '+phases[i]+'\n\n'+intro[i]+'\n\n'+table(['ID','Timing','Days','Required change','Dependencies','Acceptance criterion','Regression tests'],tasks.map(x=>[label(x),x.gate?'Launch':'Later',x.effort,x.fix,x.dependencies,x.expected,x.tests]))+'\n'
}
out+='## Release approval\n\nRequire evidence from feature owners, security, data and operations for the P0 regressions, access matrix, monetary reconciliation, concurrent stock tests, rollback rehearsal and monitoring drill. Each unresolved feature must have an explicit tested containment decision. Do not waive a critical ownership or financial invariant. Re-run the full suite on the actual release commit.';
write('12-REMEDIATION-ROADMAP.md',out);

'@ | node -
~~~~

## A63 · Exit 0

Added the formatter and generated the eight-phase roadmap.

~~~~powershell
@'
const fs=require('fs'),dir='docs/audit/',base='ecommerce-backend/backend/',get=f=>fs.readFileSync(f,'utf8').replace(/\r/g,''),rd=f=>get(dir+f),json=f=>JSON.parse(rd(f+'.json')),write=(f,s)=>fs.writeFileSync(dir+f,s.trim()+'\n');
const escape=s=>String(s).replaceAll('|','&#124;').replace(/\s+/g,' ').trim(),table=(heads,arr)=>'| '+heads.join(' | ')+' |\n|'+heads.map(()=>'---').join('|')+'|\n'+arr.map(row=>'| '+row.map(escape).join(' | ')+' |').join('\n')+'\n';
const issues=['engineering','commerce','platform','frontend'].flatMap(json).sort((a,b)=>a.severity.localeCompare(b.severity)||a.module.localeCompare(b.module)||a.id.localeCompare(b.id));
const group=(a,k)=>Object.groupBy(a,x=>x[k]),tot=a=>a.reduce((s,x)=>s+x.effort,0),gate=a=>a.filter(x=>x.gate),summarize=(a,k)=>Object.entries(group(a,k)).map(([k,v])=>[k,v.length,gate(v).length,tot(v),tot(gate(v))]);
const eps=json('endpoints').filter(e=>!e.file),ids=issues.map(x=>x.id),bad=[];
for(const item of issues){
 for(const field of 'id title module refs severity confidence cause actual evidence expected reproduction business security fix dependencies effort phase tests'.split(' '))if(!item[field])bad.push(item.id+' '+field);
 for(const ref of item.refs){
 let m=ref.match(/^(.+):(\d+)(?:-(\d+))?$/);
 if(!m||!fs.existsSync(m[1])||+m[2]<1||+(m[3]||m[2])>get(m[1]).split('\n').length||+m[2]>+(m[3]||m[2]))bad.push([item.id,ref]);
 }
}
if(bad.length)console.log('BAD',bad);
const phases=['','Critical security and tenant isolation','Business logic and data integrity','Authentication, authorization and API hardening','Frontend and storefront consistency','Database and performance','Automated regression prevention','Infrastructure and production hardening','Technical debt and maintainability'];
const label=x=>'['+x.id+'](02-MASTER-ISSUE-REGISTER.md#'+x.id.toLowerCase()+')';
const intro=['',
'Secure each object owner and delegated authority first. Make the new shop of a persisted record as important as the lookup. Require approval of the merchant and platform capability matrix and private media policy. Establish safe migration preconditions before new constraints.',
'Contain CO-05 immediately alongside phase 1. Ratify the supported payment methods and currency precision, then share quotes, checkout, fulfillment, return, settlement and entitlement rules. Reconcile historical exceptions before opening the affected workflow.',
'Roll out verified invitations, credential versioning and customer projections with compatible clients. Reject legacy and inconsistent principals after a rehearsed migration. Prove that recovery paths remain accessible without operational privileges.',
'Freeze API and theme contracts first. Reconcile invalidated cart choices, fallback states, publishing and conflict messages across viewport and theme combinations. Block checkout on stale or uncertain input.',
'Capture baseline plans with a disposable, representative corpus. Sequence index/data changes with phase 1. Bound memory, records and query time. Compare results against the original financial and pagination fixtures.',
'Start these gates with phase 1 and require them before merging each fix. Keep provider doubles deterministic. The estimate here covers harness and CI work. Each row elsewhere already includes its own targeted regression work.',
'Prove environment separation, private key rotation, worker deployment, recovery, backups, alert routing and rollback with release evidence. A missing worker can be closed by documented evidence of an existing supervised deployment.',
'Remove retired surfaces only after consumer inventory and compatibility checks. Document retained exceptions with an owner and review date.'];
let out='# Remediation roadmap\n\n**Hold launch.** First contain CO-01, PL-10 and CO-05. All three require independent review even when an affected feature is disabled. An alternative to fixing an optional feature before launch is to disable it at every server entry point, remove its UI and verify the denial. Treat this as a reviewed scope change. No production changes were made.\n\nThe 108 recommended launch items total 279 gross engineer-days. The other 45 total 79. Estimates are judgment calls, not calendar commitments. The 358-day sum counts shared implementation work repeatedly and omits production-specific data repair, approvals and provider lead times. Budget by assigning dependencies to owners before scheduling. Each row is one task. A gate requires passing its acceptance check and tests, or evidence disproving the issue. Later means deferrable only if the remaining exposure is accepted and monitored.\n\n'+table(['Phase','Total tasks','Launch tasks','Gross days','Launch days'],summarize(issues,'phase').map(([i,...r])=>[i+' · '+phases[i],...r]))+'\n';
for(let i=1;i<=8;i++){
 let tasks=issues.filter(x=>x.phase===i).sort((a,b)=>Number(b.gate)-Number(a.gate)||a.severity.localeCompare(b.severity)||a.id.localeCompare(b.id));
 out+='## Phase '+i+' · '+phases[i]+'\n\n'+intro[i]+'\n\n'+table(['ID','Timing','Days','Required change','Dependencies','Acceptance criterion','Regression tests'],tasks.map(x=>[label(x),x.gate?'Launch':'Later',x.effort,x.fix,x.dependencies,x.expected,x.tests]))+'\n'
}
out+='## Release approval\n\nRequire evidence from feature owners, security, data and operations for the P0 regressions, access matrix, monetary reconciliation, concurrent stock tests, rollback rehearsal and monitoring drill. Each unresolved feature must have an explicit tested containment decision. Do not waive a critical ownership or financial invariant. Re-run the full suite on the actual release commit.';
write('12-REMEDIATION-ROADMAP.md',out);
console.log('rows',issues.length,'phase',Object.keys(group(issues,'phase')).length); console.log(issues.filter(x=>x.confidence==='Requires runtime verification').map(x=>x.id)); console.log(issues.filter(x=>x.phase===8).map(x=>x.id));
'@ | node -
~~~~

## A64 · Exit 0

Updated progress, read service review summaries and confirmed case scope.

~~~~powershell
$file='docs/audit/13-AUDIT-COVERAGE.md'
(Get-Content $file) -replace '\[ \] (Audit commerce|Compare dashboard|Recheck conclusions)', '[x] $1' | Set-Content $file -Encoding utf8
Add-Content $file 'Reconciliation pass expanded branding loops and confirmed 343 mounted backend routes. All three module reviews received. Master register, route matrices, dependency graph and roadmap generated. Cross-report verification pending.'
Get-Content docs/audit/14-ISSUES.json -Raw | ConvertFrom-Json | Where-Object { $_.id -in @('PL-24','CO-06','PL-15','EA-35','PL-03','FE-01') } | ForEach-Object {$_.id+' '+$_.title+' '+$_.security}
rg -n '^\s*\S+\s*[:=]|^(#|//)' ecommerce-backend/backend/services/inventoryStockService.js | Select-Object -First 4
Get-Content docs/audit/frontend-review.md -TotalCount 23
Get-Content docs/audit/platform-review.md -TotalCount 21
~~~~

## A65 · Exit 0

Generated business and frontend reports with linked finding tables.

~~~~powershell
@'
const fs=require('fs'),dir='docs/audit/',base='ecommerce-backend/backend/',get=f=>fs.readFileSync(f,'utf8').replace(/\r/g,''),rd=f=>get(dir+f),json=f=>JSON.parse(rd(f+'.json')),write=(f,s)=>fs.writeFileSync(dir+f,s.trim()+'\n');
const escape=s=>String(s).replaceAll('|','&#124;').replace(/\s+/g,' ').trim(),table=(heads,arr)=>'| '+heads.join(' | ')+' |\n|'+heads.map(()=>'---').join('|')+'|\n'+arr.map(row=>'| '+row.map(escape).join(' | ')+' |').join('\n')+'\n';
const issues=['engineering','commerce','platform','frontend'].flatMap(json).sort((a,b)=>a.severity.localeCompare(b.severity)||a.module.localeCompare(b.module)||a.id.localeCompare(b.id));
const group=(a,k)=>Object.groupBy(a,x=>x[k]),tot=a=>a.reduce((s,x)=>s+x.effort,0),gate=a=>a.filter(x=>x.gate),summarize=(a,k)=>Object.entries(group(a,k)).map(([k,v])=>[k,v.length,gate(v).length,tot(v),tot(gate(v))]);
const eps=json('endpoints').filter(e=>!e.file),ids=issues.map(x=>x.id),bad=[];
for(const item of issues){
 for(const field of 'id title module refs severity confidence cause actual evidence expected reproduction business security fix dependencies effort phase tests'.split(' '))if(!item[field])bad.push(item.id+' '+field);
 for(const ref of item.refs){
 let m=ref.match(/^(.+):(\d+)(?:-(\d+))?$/);
 if(!m||!fs.existsSync(m[1])||+m[2]<1||+(m[3]||m[2])>get(m[1]).split('\n').length||+m[2]>+(m[3]||m[2]))bad.push([item.id,ref]);
 }
}
if(bad.length)console.log('BAD',bad);
const phases=['','Critical security and tenant isolation','Business logic and data integrity','Authentication, authorization and API hardening','Frontend and storefront consistency','Database and performance','Automated regression prevention','Infrastructure and production hardening','Technical debt and maintainability'];
const label=x=>'['+x.id+'](02-MASTER-ISSUE-REGISTER.md#'+x.id.toLowerCase()+')';
for(const [dest,head,subset] of [['05-BUSINESS-LOGIC-AUDIT.md',"# Business logic and financial integrity\n\n**Do not accept live orders.** Checkout recalculates prices from stored products and selects stock by tenant. This blocks simple substitution of a client total. It does not guarantee the buyer accepted the final amount. A changed catalog price, legacy shipping zone, ambiguous variant, coupon discrepancy or inconsistent rounding can change the persisted result. CO-05 means acceptance of an order does not demonstrate payment.\n\nUse the [commerce walkthrough](commerce-review.md) for individual service boundaries and amount examples. The [platform walkthrough](platform-review.md) traces trial, renewal, downgrade, capacity, manual billing verification, scheduled jobs and AI. The table following this report connects those walkthroughs to every CO and PL record.\n\n## Decisions and invariants\n\n| Flow | Evidence | Required invariant |\n|---|---|---|\n| Catalog | Normal create and edit use product validation, variant IDs, managed media and stock logs. Import, bulk and undo use other writers (CO-23–30, PL-08–09). | Same ownership, count, cost floor, visibility, image entitlement and category rules for every writer. Decide whether SKU is descriptive or unique per shop. |\n| Cart | The scoped browser cart holds snapshots. FE-01–03 and FE-24 show unresolved choices and stale state. | A line must bind an existing, published product and active variant. Validate quantity and final price again at commit. |\n| Customer identity | Signed-in checkout uses the session. Guest profiles are matched by email, while verified proof covers phone and item identifiers (CO-02–04). | A receipt, order history, delivery phone and order-management proof must be linked deliberately. A retry must return the original minimal result for the same verified intent only. |\n| Shipping and prices | Server quote for configured rates, independent merchandise pricing, dynamic discounts, coupon usage and consent. CO-06–09 and CO-20–22 affect amount or eligibility. | Validate district, basket, effective time, currency minor units and discount eligibility together. Require new consent if terms change. |\n| Stock | Conditional update uses product, shop and variant with a stock floor. Session also covers order and movement writes. Conflicts are translated to an out-of-stock result. | For N units at most N successful single-unit purchases. Each movement is unique and both stock fields agree. No sufficient-stock transaction conflict should be recorded as a stock shortage. |\n| Order status | Pending, Confirmed, Processing, Shipped, Delivered, Cancelled and Returned are represented. The generic update excludes direct cancellation and return, yet earlier status changes can regress (CO-10–11). | Enforce a transition table at the mutation. Serialize dispatch, cancellation and restoration. Introduce a separate audited correction path after delivery. |\n| Dispatch and payment | The storefront submits COD. Additional accepted methods can remain Pending. Courier defaults, operator overrides and shipment jobs are separate from financial facts. | Require verified payment or a collectible amount reconciled to the order. Store provider receipt, failed attempts and cash settlement separately from delivery. |\n| Returns | Receipt records sellable quantities and a restock fact. Refund allocations cap against delivery snapshots and past credits. CO-15–17 identify duplicate-line, concurrency and closure gaps. | Reserve eligible quantities atomically, restore only sellable goods once and require completed settlement or documented no-refund disposition at closure. |\n| Reporting | Delivery, refund and restock facts have separate dates. Legacy aggregates and current-state reports differ (CO-18, CO-37, CO-47, CO-49, PL-32). | Use one event ledger and prove cross-period reconciliation. Delivered merchandise margin is gross profit. Net profit requires actual costs including payment, courier, overhead and operating expenses. |\n| Subscription | Trial defaults and stored pricing can differ. Platform billing relies on manual review. Recovery, expiration and queued work follow distinct paths (PL-01–18, EA-16). | Define one time-based operational decision for every writer. Update payment, entitlement and plan state atomically. Recheck jobs on execution and preserve queued obligations through renewal. |\n\n## Independent checks\n\nThe current order line builder returned 1,000 and 1,100 BDT for 100 units priced at 10.49 and 10.50 respectively. Decimal totals would be 1,049 and 1,050. The first discrepancy is a loss of 49 and the second an increase of 50 under a two-decimal policy. Confirm the intended BDT precision. The local reporting function on a 400 BDT line with 40 discount and 240 cost returned 360 in net merchandise revenue and 120 gross profit. All 2,000 allocation examples conserved the requested paisa. Those checks do not prove discount eligibility or payment reconciliation. No tax regime was assumed. CO-46 covers the mismatch between stored policy and checkout.\n\nThe mock stock adapter refused six against five. With five on hand, four reserved and two requested, the code computed three remaining (EA-36). Normal product creation initializes reserved stock to zero. No assertion of active reserved stock or live overselling follows. Mongoose document saves mirror stock in `ecommerce-backend/backend/models/Product.js:262-268`. This is why a cancellation that changes only the top-level variant stock was not classified as a duplicate-field drift bug. Simultaneous MongoDB writes and unknown commit responses remain mandatory tests.\n\n## Commerce and platform findings\n",issues.filter(x=>/^(CO|PL)/.test(x.id))],['06-FRONTEND-AUDIT.md',"# Frontend, store builder and synchronization\n\n**Block the checkout and publishing workflows pending regression tests.** The most immediate buyer risk is an implicit variant choice. The most damaging editor risk is losing a saved draft when another editor publishes. The deeper [frontend walkthrough](frontend-review.md) distinguishes intentional preview adaptations from mismatches and describes the relevant component, hook and request paths.\n\n## Rendering and data flow\n\n| Step | Administration | Public storefront | What to verify |\n|---|---|---|---|\n| Settings | Vite builder edits local and remote draft snapshots. Essential branding, SEO and policy edits have separate actions. | Next tenant layout reads published settings and the homepage checks the expected revision. | Live revision and draft timestamps represent different concurrency controls (EA-17, FE-25, FE-27). |\n| Defaults | Shared theme package exports CommonJS and ESM normalization, capabilities, presets and composition. | Server plan projection can hide unavailable features. Renderer consumes normalized inputs, presentation wrappers and product data. | Both use the common schema. Sparse historical themes, custom fonts, color tokens and layout fallbacks must be compared at equal plan and revision. |\n| Preview | Preview adapts viewports, controls, sample products and draft-only state in the admin application. | Public bootstrap queries active products, scheduled banners, collections and reviews. Client interactions use actual navigation and storage. | FE-07–11, FE-28–32 show different data or actions even with common components. No pixel-parity conclusion is supported. |\n| Save and publish | Draft saves have a timestamp token. Publish and restore use the live revision and expected shop. | Store service validates ownership, stores revisions and promotes assets. Full publish cleanup is shop-wide. The watcher observes published revision. | Compare two tabs, overlapping settings writers, stale errors and interrupted cleanup. Assert exact revision IDs and explicit warnings. |\n| Cache | Editor state and local recovery data differ from server draft state. | Server helper can bypass cache for fresh/custom hosts. Backend bootstrap cache uses revision, shop, access and filters. | A changed stock balance or branding field need not advance the same version. Test immediate reload and open-tab convergence (CO-40, FE-27). |\n\n## Functional gates\n\n- A cart, checkout and order detail must use the same variant, quantity, signed quote, discount, address, supported payment option and server-confirmed receipt. Exercise stale catalog, storage denial and post-commit response loss. Preserve a completed order even if browser cleanup fails.\n- Never show successful deletion, reset or refresh from a failed or zero-change response. Check FE-12–17, FE-21 and FE-25–26 with delayed, conflicting and out-of-order responses. Separate empty, unauthorized, offline and missing states.\n- Confirm responsive layout, keyboard navigation, screen-reader labels, focus restoration and error announcements across all themes. Replay hydration with a dismissed popup. Check search coverage, metadata, updated slugs and image fallback. No browser, device or accessibility-engine measurements were made.\n- Test session restore while login or navigation is pending (EA-38), expired CSRF after a long edit (EA-29), multi-merchant selection (EA-06) and redundant root providers (EA-34). The HTML client layer remains separate from authorization enforcement.\n\n## Frontend findings\n",issues.filter(x=>x.id.startsWith('FE-')||['EA-06','EA-17','EA-29','EA-34','EA-38'].includes(x.id))]]){
write(dest,head+'\n'+table(['ID','Priority','Module','Observed or predicted effect','When'],subset.sort((a,b)=>a.id.localeCompare(b.id)).map(x=>[label(x),x.severity,x.module,x.actual,x.gate?'Before launch':'Later'])))}

'@ | node -
~~~~

## A66 · Exit 1

Checked register categories, coverage file, status and tracked diffs.

~~~~powershell
Get-Content docs/audit/13-AUDIT-COVERAGE.md
Get-Content docs/audit/14-ISSUES.json -Raw | ConvertFrom-Json | Group-Object module | Sort-Object Name | ForEach-Object {$_.Name}
Get-ChildItem docs/audit | Format-Table Name,Length
rg -n '^(\s*)("name"|\s*"(dev|start|build|test|test:integration|worker|scripts)"\s*:)' ecommerce-backend/backend/package.json
git status --short
git diff --check
git diff --cached --check
rg -n 'status|\.env|Bearer\s+[A-Za-z0-9]{15,}' docs/audit/*-commands.md 2>$null | Select-Object -First 2
~~~~

## A67 · Exit 0

Validated ranges, scopes, row counts and common credential-like patterns. No matches in the then-current report set.

~~~~powershell
@'
const fs=require('fs'),d='docs/audit/',files=fs.readdirSync(d),rd=f=>fs.readFileSync(d+f,'utf8');
const refs=JSON.parse(rd('14-ISSUES.json')).flatMap(x=>x.refs);
console.log('file refs',new Set(refs.map(x=>x.split(':')[0])).size);
const eps=JSON.parse(rd('endpoints.json'));let rows=rd('persistence.md').split('\n').filter(x=>/^\| [a-z].*\.js \|/.test(x));
console.log('rows',rows.length,'traces',eps.filter(x=>x.trace?.length).length,'file types',Object.fromEntries(['AST + imports','asset metadata','headings / context','text scan','lock entries'].map(k=>[k,rd('file-ledger.md').split('\n').filter(x=>x.includes(k)).length])));
console.log('credential pattern count only',files.map(f=>[f,(rd(f).match(/(?:[A-Za-z]+\+srv|rediss?):\/\/[^\s/]+:[^\s/@]+@|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-[a-zA-Z0-9_-]{25,}|\beyJ[a-zA-Z0-9_-]{30,}\./g)||[]).length]).filter(t=>t[1]));
console.log('coverage of db sites',new Set(rows.map(r=>r.split(' | ')[0])).size);
console.log('refs invalid',refs.filter(r=>{const [f,p]=r.split(':');return +p.split('-').pop()>fs.readFileSync(f,'utf8').trimEnd().split('\n').length}));
console.log('unexpected lines',eps.filter(x=>x.loc&&!fs.existsSync('ecommerce-backend/backend/'+x.loc.split(':')[0])).map(x=>x.loc))
console.log('base scripts',JSON.parse(rd('14-ISSUES.json')).filter(x=>x.gate&&x.confidence!=='Confirmed').map(x=>x.id));
'@ | node -
~~~~

## A68 · Exit 0

Read current checklist to apply final coverage update.

~~~~powershell
Get-Content docs/audit/13-AUDIT-COVERAGE.md -Raw
~~~~

## A69 · Exit 0

Enumerated excluded files. Detected a narrative citation extending two lines beyond the storefront proxy.

~~~~powershell
@'
const fs=require('fs'),dir='docs/audit/',base='ecommerce-backend/backend/',get=f=>fs.readFileSync(f,'utf8').replace(/\r/g,''),rd=f=>get(dir+f),json=f=>JSON.parse(rd(f+'.json')),write=(f,s)=>fs.writeFileSync(dir+f,s.trim()+'\n');
const escape=s=>String(s).replaceAll('|','&#124;').replace(/\s+/g,' ').trim(),table=(heads,arr)=>'| '+heads.join(' | ')+' |\n|'+heads.map(()=>'---').join('|')+'|\n'+arr.map(row=>'| '+row.map(escape).join(' | ')+' |').join('\n')+'\n';
const issues=['engineering','commerce','platform','frontend'].flatMap(json).sort((a,b)=>a.severity.localeCompare(b.severity)||a.module.localeCompare(b.module)||a.id.localeCompare(b.id));
const group=(a,k)=>Object.groupBy(a,x=>x[k]),tot=a=>a.reduce((s,x)=>s+x.effort,0),gate=a=>a.filter(x=>x.gate),summarize=(a,k)=>Object.entries(group(a,k)).map(([k,v])=>[k,v.length,gate(v).length,tot(v),tot(gate(v))]);
const eps=json('endpoints').filter(e=>!e.file),ids=issues.map(x=>x.id),bad=[];
for(const item of issues){
 for(const field of 'id title module refs severity confidence cause actual evidence expected reproduction business security fix dependencies effort phase tests'.split(' '))if(!item[field])bad.push(item.id+' '+field);
 for(const ref of item.refs){
 let m=ref.match(/^(.+):(\d+)(?:-(\d+))?$/);
 if(!m||!fs.existsSync(m[1])||+m[2]<1||+(m[3]||m[2])>get(m[1]).split('\n').length||+m[2]>+(m[3]||m[2]))bad.push([item.id,ref]);
 }
}
if(bad.length)console.log('BAD',bad);
const phases=['','Critical security and tenant isolation','Business logic and data integrity','Authentication, authorization and API hardening','Frontend and storefront consistency','Database and performance','Automated regression prevention','Infrastructure and production hardening','Technical debt and maintainability'];
const label=x=>'['+x.id+'](02-MASTER-ISSUE-REGISTER.md#'+x.id.toLowerCase()+')';
const tracked=require('child_process').execFileSync('git',['ls-files'],{encoding:'utf8'}).trim().split('\n').map(x=>x.trim());let exc=tracked.filter(f=>f.startsWith('output/')||f.startsWith('.idea/'));
write('excluded.md','# Excluded tracked files\n\nThe application inventory excludes '+exc.length+' tracked paths. Untracked dependencies, build output and secret files are listed as classes in report 13.\n\n'+table(['Path','Reason'],exc.map(f=>[f,f.startsWith('output/')?'Historical output, fixture or generated baseline copy':'IDE metadata'])));
const docs=fs.readdirSync(dir).filter(f=>f.endsWith('.md')&&!f.includes('commands')&&!/^02-/.test(f));let buf=[];
for(let d of docs){for(let [,ref,range] of rd(d).matchAll(/`([^\n`]*?\.[a-z]+):([\d,-]+)`/g)){const matches=tracked.filter(f=>!f.startsWith("output/")&&(f===ref||f.endsWith('/'+ref)));if(matches.length===1){let length=get(matches[0]).trimEnd().split('\n').length;if( Math.max(...range.split(/[,-]/).map(Number))>length)buf.push([d,ref,range,length])}}}
console.log('out of range narrative',buf);
console.log('excluded',exc.length,'possible command credentials by pattern',fs.readdirSync(dir).filter(f=>f.includes('commands')).map(f=>[f,rd(f).match(/(?:[A-Za-z]+\+srv|rediss?):\/\/[^\s/]+:[^\s/@]+@|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-[a-zA-Z0-9_-]{25,}|\beyJ[a-zA-Z0-9_-]{30,}\./g)?.length||0]));
console.log('coverage',rd('13-AUDIT-COVERAGE.md').slice(0,105));
console.log('evidence',rd('02-MASTER-ISSUE-REGISTER.md').split('#### ').length-1,'subjects',new Set(issues.map(x=>x.module)).size);
console.log('gate refs',issues.filter(x=>x.gate&&x.severity==='P0').map(x=>x.id));
'@ | node -
~~~~

## A70 · Exit 0

Corrected the narrative citation, checked all expected field types and primary Markdown tables.

~~~~powershell
@'
const fs=require('fs'),d='docs/audit/',read=f=>fs.readFileSync(d+f,'utf8'),write=(f,v)=>fs.writeFileSync(d+f,v);
const t='04-MULTI-TENANCY-AUDIT.md';write(t,read(t).replace('src/proxy.js:23-55','src/proxy.js:23-53'));
const c='13-AUDIT-COVERAGE.md';write(c,read(c).replace("No numerical coverage percentage","No numerical coverage percentage").replace("Numbered report names are available from the [executive summary](00-EXECUTIVE-SUMMARY.md) and this directory.","See the [executive summary](00-EXECUTIVE-SUMMARY.md) for the overall decision."));
const r='11-PRODUCTION-READINESS.md';write(r,read(r).replace('**Release decision: Critically Unsafe for Production.**','**Critically Unsafe for Production.**'));
const p='07-BACKEND-API-AUDIT.md';write(p,read(p).replace('The policy column expands','The policy column expands'));
const results=JSON.parse(read('14-ISSUES.json'));console.log('bad types',results.filter(x=>!Array.isArray(x.refs)||typeof x.effort!=='number'||typeof x.gate!=='boolean'||typeof x.phase!=='number'||typeof x.dependencies!=='string'||typeof x.tests!=='string').map(x=>x.id));
let artifacts=fs.readdirSync(d);console.log('primary',artifacts.filter(f=>/^\d\d-/.test(f)).length,'total files',artifacts.length);
for(let f of artifacts.filter(f=>/^[0-9]/.test(f)&&f.endsWith('.md'))){let rows=read(f).split('\n').filter(x=>x.startsWith('|'));let cells=0,broken=[];for(let row of read(f).split('\n')){if(!row.startsWith('|')){cells=0;continue}let n=row.split('|').length;if(cells&&cells!==n)broken.push([row.slice(0,21),n,cells]);cells=n}if(broken.length)console.log(f,broken.length,broken.slice(0,4))}
console.log('scanned');
'@ | node -
~~~~

## A71 · Cross-document verification · Exit 0

Verified 35 audit-only files, 725 source citations, 1,067 local links, 153 complete issue rows and 353 HTTP keys across three matrices. The check confirmed 108 release gates, 279 launch days and 358 gross days. No changes to tracked files or additions outside docs/audit/ were present. This documentation-only receipt records the completed run.

~~~~powershell
@'
const assert=require('node:assert/strict'),fs=require('fs'),p=require('path'),git=(...args)=>require('child_process').execFileSync('git',args,{encoding:'utf8'}).trim();
const d='docs/audit/',artifacts=fs.readdirSync(d),rd=f=>fs.readFileSync(d+f,'utf8').replace(/\r/g,''),all=JSON.parse(rd('14-ISSUES.json')),eps=JSON.parse(rd('endpoints.json')),issues=new Set(all.map(x=>x.id));
assert.equal(git('rev-parse','HEAD'),'4eec48a82ef038025ca55a5ab229d752d954af39');assert.equal(git('diff','--name-only'),'');assert.equal(git('diff','--cached','--name-only'),'');
const changed=git('status','--short','--untracked-files=all').split('\n');assert.ok(changed.every(x=>x.startsWith('?? docs/audit/')));assert.equal(changed.length,artifacts.length);
assert.equal(artifacts.filter(f=>/^\d\d-/.test(f)).length,15);assert.equal(all.length,153);assert.equal(issues.size,153);assert.equal(eps.length,353);assert.equal(new Set(eps.map(x=>x.id)).size,353);
assert.equal(eps.filter(x=>x.id.startsWith('B')).length,343);assert.equal(eps.filter(x=>x.id.startsWith('N')).length,10);
let master=rd('02-MASTER-ISSUE-REGISTER.md'),road=rd('12-REMEDIATION-ROADMAP.md'),refCount=0;
for(let x of all){
 for(let k of ['id','title','module','severity','confidence','refs','evidence','cause','expected','actual','reproduction','business','security','fix','effort','dependencies','tests','phase','remediationStatus'])assert.ok(x[k],x.id+' '+k);
 assert.equal(master.split('#### '+x.id+' · '+x.title).length,2,x.id);assert.equal(road.split('['+x.id+']').length,2,x.id);assert.equal(x.remediationStatus,'Open');
 for(let r of x.refs){let [file,range]=r.split(':'),[a,z]=range.split('-').map(Number);assert.ok(a>0&&a<=(z||a)&&(z||a)<=fs.readFileSync(file,'utf8').trimEnd().split('\n').length,r);refCount++}
}
assert.equal(refCount,725);
let mandatory=all.filter(x=>x.gate),tot=arr=>arr.reduce((s,x)=>s+x.effort,0);
assert.deepEqual([mandatory.length,tot(mandatory),tot(all)],[108,279,358]);
assert.deepEqual(['P0','P1','P2','P3'].map(s=>all.filter(x=>x.severity===s).length),[3,84,61,5]);
assert.deepEqual(['Confirmed','High-confidence finding','Suspected','Requires runtime verification'].map(s=>all.filter(x=>x.confidence===s).length),[122,27,1,3]);
for(let f of ['04-MULTI-TENANCY-AUDIT.md','07-BACKEND-API-AUDIT.md','handler-traces.md']){let table=rd(f);for(let e of eps){assert.ok(table.includes('| '+e.id+' | '+e.method+' '+e.full+' |'),f+' '+e.id);for(let id of e.related)assert.ok(issues.has(id))}}
let links=0;
for(const f of artifacts){
 const body=rd(f);if(f.endsWith('.json'))JSON.parse(body);
 if(/commands/.test(f)||!f.endsWith('.md'))continue;
 for(let [id] of body.matchAll(/\b(?:CO|PL|EA|FE)-\d\d\b/g))assert.ok(issues.has(id),f+' '+id);
 for(let [,link] of body.matchAll(/\]\(([^)\n]+)\)/g)){
 if(/^(https?:|#)/.test(link))continue;
 let [dest,anchor]=link.split('#');assert.ok(fs.existsSync(p.resolve(d,decodeURIComponent(dest))),f+' '+link);
 if(/^((co|pl|ea|fe)-\d+)$/.test(anchor||''))assert.ok(master.includes('id="'+anchor+'"'));
 links++;
 }}
assert.equal(rd('file-ledger.md').split('\n').filter(x=>x.startsWith('| ')).length-1,935);
assert.equal(rd('excluded.md').split('\n').filter(x=>x.startsWith('| ')).length-1,626);
console.log('Verified',artifacts.length,'audit-only files,',refCount,'source citations,',links,'local links,',all.length,'complete issue rows and',eps.length,'HTTP keys across three matrices.');
console.log('Release gates',mandatory.length,'days',tot(mandatory),'gross',tot(all),'tracked diffs none');
'@ | node -
~~~~
