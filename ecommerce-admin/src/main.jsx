import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
// 1. Import the provider
import { AuthProvider } from './context/AuthContext'
import { guardDraftTraversal } from './pages/dashboard/StoreBuilder/hooks/useDraftNavigationGuard'

// BrowserRouter can unmount the editor during popstate. Give its active
// draft guard the first opportunity to cancel an in-app Back or Forward.
window.addEventListener('popstate', guardDraftTraversal, true)

createRoot(document.getElementById('root')).render(
    <StrictMode>
        {/* 2. Wrap App here */}
        <AuthProvider>
            <App />
        </AuthProvider>
    </StrictMode>,
)
