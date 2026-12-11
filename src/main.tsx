import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { applySiteColorToDocument, loadSavedSiteColorFromLocal } from './utils/siteColorTheme.ts';
import { applySiteLanguageToDocument, getSavedSiteLanguage } from './utils/siteLanguageEngine.ts';

// Apply persisted site color synchronously before first paint (covers Loading Screen & Login Gate)
const cachedColor = loadSavedSiteColorFromLocal();
if (cachedColor) {
  applySiteColorToDocument(cachedColor, false);
}

// Apply persisted site language synchronously
applySiteLanguageToDocument(getSavedSiteLanguage(), false);

createRoot(document.getElementById('root')!).render(<App />);
