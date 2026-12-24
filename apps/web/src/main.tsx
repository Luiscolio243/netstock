import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import { App } from './App';
import { ApiError } from './lib/api';
import { AuthProvider } from './lib/auth';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Do not retry client errors (404, 403...): only flaky network/server failures.
      retry: (count, err) => count < 2 && !(err instanceof ApiError && err.status >= 400 && err.status < 500),
      refetchOnWindowFocus: false,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <App />
        <Toaster
          theme="dark"
          position="top-center"
          closeButton
          toastOptions={{
            // Surfaces from the design tokens; the type only tints the icon (and the error border).
            classNames: {
              toast: 'bg-surface-2! border-border! text-text! rounded-lg! shadow-float!',
              description: 'text-text-muted!',
              closeButton: 'bg-surface-3! border-border! text-text-muted! hover:text-text!',
              success: '[&_[data-icon]]:text-success',
              error: 'border-danger/50! [&_[data-icon]]:text-danger',
              warning: '[&_[data-icon]]:text-warn',
              info: '[&_[data-icon]]:text-brand',
            },
          }}
        />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
