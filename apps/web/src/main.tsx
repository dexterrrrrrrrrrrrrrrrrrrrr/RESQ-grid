import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './style.css';
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {
    console.warn('Offline app reload could not be enabled in this browser.');
  });
}
