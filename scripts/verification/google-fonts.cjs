// No network requests. Use the two fonts bundled with the locked Next package.
const path = require('node:path');
const local = name => path.resolve('node_modules/next/dist/next-devtools/server/font', name)
    .replaceAll('\\', '/').replace(/^[A-Za-z]:/, '');

module.exports = {
    'https://fonts.googleapis.com/css2?family=Geist:wght@100..900&display=swap':
        "/* latin */\n@font-face { font-family: 'Geist'; font-style: normal; font-weight: 100 900; src: url(" + local('geist-latin.woff2') + ") format('woff2'); }",
    'https://fonts.googleapis.com/css2?family=Geist+Mono:wght@100..900&display=swap':
        "/* latin */\n@font-face { font-family: 'Geist Mono'; font-style: normal; font-weight: 100 900; src: url(" + local('geist-mono-latin.woff2') + ") format('woff2'); }"
};
