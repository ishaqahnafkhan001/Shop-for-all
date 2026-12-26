import {createRoot} from 'react-dom/client';
import {StorefrontPreviewFrame} from '../../src/pages/dashboard/StoreBuilder/StorefrontPreviewFrame';
import {StorefrontPreviewContent} from '../../src/pages/dashboard/StoreBuilder/StorefrontPreview';
import '../../src/index.css';

const {width,props}=window.fixture;
createRoot(document.querySelector('#root')).render(<div style={{width:width+36,margin:'20px auto',padding:18,background:'white',border:'1px solid #cad0df'}}>
    <h1 style={{font:'bold 14px Inter, sans-serif',paddingBottom:16}}>Store Builder / {props.shopName} · {width} px</h1>
    <StorefrontPreviewFrame width={width} height={width===390?844:900} zoom={1} title="Store Builder">
        <StorefrontPreviewContent {...props} readOnly cartCount={0}/>
    </StorefrontPreviewFrame>
</div>);
