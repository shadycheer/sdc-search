import '@shadycheer/sdc-ui/styles.css';
import './app.css';
import { initTheme, Toaster } from '@shadycheer/sdc-ui';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';

initTheme();

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
    <Toaster />
  </StrictMode>,
);
