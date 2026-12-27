import './ui/fonts.css';
import './ui/tokens.css';
import './ui/app.css';
import './ui/pc.css';
import './ui/playful.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './ui/App';
import { startDevice } from './ui/device';
import { handleBackButton } from './ui/platform';
import { startTheme } from './ui/theme';

startDevice();
startTheme();
handleBackButton();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
