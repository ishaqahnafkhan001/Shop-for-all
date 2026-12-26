import {lazy} from 'react';

// The browser imports one chunk for the active presentation. The editor gallery
// can request several on the same page, and each import is cached by the runtime.
function components(load,extras=[]) {
    return Object.fromEntries(['Card','Hero','Workspace','Nav',...extras].map(name=>[
        name,lazy(()=>load().then(module=>({default:module[name]})))
    ]));
}
export const modules={
    forma:components(()=>import('./Forma'),["Extra"]),
    chapter:components(()=>import('./Chapter'),['Extra','Purchase']),
    boxly:components(()=>import('./Boxly'),["Extra"]),
    pitstop:components(()=>import('./Pitstop'),['Extra','Purchase']),
    jora:components(()=>import('./Jora'),["Extra"]),
    'express-market':components(()=>import('./Market'),[]),
    'nordic-living':components(()=>import('./Nordic'),["Merchandise"]),
    'brutalist-streetwear':components(()=>import('./Street'),["Extra"]),
    'neon-gaming':components(()=>import('./Neon'),["Merchandise","Tray","Extra"]),
    'single-product':components(()=>import('./Single'),[])
};
