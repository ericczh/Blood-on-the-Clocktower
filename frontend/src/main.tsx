import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import { AdminPasswordProvider } from './components/AdminPassword'
import { ConfirmProvider } from './components/Confirm'
import './index.css'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } },
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AdminPasswordProvider>
          <ConfirmProvider>
            <App />
          </ConfirmProvider>
        </AdminPasswordProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
)
