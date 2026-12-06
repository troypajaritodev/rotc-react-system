import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';

/*
 * The service worker exists so the app keeps working offline — a real
 * requirement here, because duty logs are recorded in the field.
 *
 * In DEV, though, it is actively harmful: it caches the built bundle, so a page
 * keeps rendering code from before the last edit. That is how an "old" label
 * and an already-fixed message appeared to still be live when the source had
 * long been changed. Never register it while developing.
 */
if (import.meta.env.PROD) {
  registerSW({ immediate: true });
} else if ('serviceWorker' in navigator) {
  // Clear any worker left behind by an earlier build so dev always shows src/.
  void navigator.serviceWorker.getRegistrations().then((regs) => {
    regs.forEach((reg) => void reg.unregister());
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
