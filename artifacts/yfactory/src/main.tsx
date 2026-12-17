import { createRoot } from 'react-dom/client';

import './i18n';
import '@/locales';
import { hydrateAllAppPreferences } from '@/lib/appPreferences';
import { initLanguageDirectionSync } from '@/lib/languages';
import App from './App';
import { initNativeLifecycle } from '@/lib/platform/nativeLifecycle';
import { ErrorBoundary } from '@/components/error-boundary';

import './index.css';
import './theme.css';
import './native-motion.css';

hydrateAllAppPreferences();
initLanguageDirectionSync();
void initNativeLifecycle();

createRoot(document.getElementById('root')!, {
  // Keeps caught errors off reportError(), which would raise the dev overlay.
  onCaughtError: () => undefined,
}).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);