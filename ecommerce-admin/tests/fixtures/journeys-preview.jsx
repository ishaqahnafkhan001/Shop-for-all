import {createRoot} from 'react-dom/client';
import {StorefrontPreviewFrame} from '../../src/pages/dashboard/StoreBuilder/StorefrontPreviewFrame';
import {StorefrontPreviewContent} from '../../src/pages/dashboard/StoreBuilder/StorefrontPreview';
import '../../src/index.css';

import StudioEditor from '../../src/pages/dashboard/StoreBuilder/editors/StudioEditor';
import {useState} from 'react';

const {width,props}=window.fixture;
export function MeasuredPreview(){
    const [theme,setTheme]=useState(props.theme);
    return <div style={{display:'flex',gap:16,padding:16}}>
        <div className="rounded-xl bg-white p-5" style={{width:310}}>
            <strong>Store Builder / Layout</strong><hr className="my-5"/>
            <StudioEditor theme={theme} setTheme={setTheme} group="layout" products={props.availableProducts} onProducts={()=>{}}/>
        </div>
        <div className="rounded-xl bg-white p-2"><h1 className="p-2 text-sm font-semibold">{props.shopName} · {width} px</h1>
        <StorefrontPreviewFrame width={width} height={width===390?844:900} zoom={1} title="Store Builder">
            <StorefrontPreviewContent {...props} theme={theme} readOnly cartCount={0}/>
        </StorefrontPreviewFrame></div>
    </div>;
}
createRoot(document.querySelector('#root')).render(<MeasuredPreview/>);
