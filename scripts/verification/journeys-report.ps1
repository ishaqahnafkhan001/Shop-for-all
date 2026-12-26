# PowerShell 7. Build the readable offline report from its tracked Markdown.
$ErrorActionPreference = 'Stop'
$dir = Join-Path $PSScriptRoot '../../reports/journeys'
$report = ConvertFrom-Markdown -LiteralPath (Join-Path $dir 'report.md')
$body = $report.Html.Replace('<table>','<div class="matrix" tabindex="0"><table>').Replace('</table>','</table></div>')
$document = @"
<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ScaleUp · Storefront verification</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f7f7f1;color:#132f27;font:16px/1.55 system-ui,sans-serif}
header{background:#132f27;color:white;display:flex;justify-content:space-between;align-items:center;padding:15px 5vw;gap:30px}
header strong{font-size:23px}header a{color:#d5fa7a}
main{margin:auto;max-width:1310px;padding:28px 5vw 80px}
h1{font-size:clamp(32px,5vw,64px);line-height:1.05;letter-spacing:-.04em;margin:14px 0 24px}
h2{margin:42px 0 12px;letter-spacing:-.02em}
p,li{max-width:91ch;overflow-wrap:anywhere}
li{margin:9px 0}
a{color:#145535;text-underline-offset:3px}
:focus-visible{outline:3px solid #2285c5;outline-offset:3px}
.matrix{overflow:auto;margin:22px 0}
table{width:100%;border-collapse:collapse;background:white;font-size:14px;line-height:1.4;font-variant-numeric:tabular-nums}
th,td{text-align:left;vertical-align:top;padding:13px 10px;border-bottom:1px solid #d2d9d1}
th{background:#132f27;color:white;white-space:nowrap}
td:first-child{font-weight:650;min-width:112px}
tr:nth-child(2n){background:#eff4ec}
td{min-width:75px}
td:last-child{min-width:170px}
@media print{header{display:none}main{padding:0}h1{font-size:34px}body{font-size:12px}.matrix{overflow:visible}table{font-size:10px}td,th{min-width:0!important;padding:5px;white-space:normal;color:black}tr,h2{break-inside:avoid}h2{break-after:avoid}}
</style></head>
<body><header><strong>ScaleUp</strong><a href="index.html">Open comparison gallery ↗</a></header>
<main>$body</main></body></html>
"@
[IO.File]::WriteAllText((Join-Path $dir 'report.html'), $document, [Text.UTF8Encoding]::new($false))
