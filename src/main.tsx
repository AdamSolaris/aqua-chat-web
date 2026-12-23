import { createRoot } from 'react-dom/client';
import { createApi } from './api';
import { App } from './App';
import { createBridge, guestStore } from './bridge';
import { readConfig } from './config';
import { ChatEngine } from './engine';
import { applyTheme } from './theme';
import '@fontsource-variable/golos-text';
import '@fontsource-variable/manrope';
import './styles.css';

const config = readConfig(location.hash);
applyTheme(document.documentElement, config);
const bridge = createBridge();
const engine = new ChatEngine({
  api: (creds) => createApi('', config.key, creds),
  bridge,
  guests: guestStore(config.key),
});
const root = document.getElementById('root');
if (root) createRoot(root).render(<App engine={engine} config={config} onClose={() => bridge.close()} />);
void engine.start();
