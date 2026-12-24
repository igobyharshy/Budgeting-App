import '@fontsource-variable/anek-latin/wdth.css';
import './ui/tokens.css';
import './ui/app.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './ui/App';
import { handleBackButton } from './ui/platform';
import { startTheme } from './ui/theme';

startTheme();
handleBackButton();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
