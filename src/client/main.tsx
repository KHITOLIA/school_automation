import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { initPwaInstallCapture, isPwaStandalone } from './lib/api';
import './index.css';

initPwaInstallCapture();

if ('serviceWorker' in navigator && !isPwaStandalone() && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
