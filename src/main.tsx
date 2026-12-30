import React from 'react';
import ReactDOM from 'react-dom/client';
import './i18n';
import './style.css';
import './glass.css';
import './monochrome.css';
import './controls.css';
import './journal-theme.css';
import './workspace-design.css';
import './features/archive/gallery.css';
import './workspace-v2.css';
import './brand-2.css';
import App from './App';
import { ThemeProvider } from './theme/ThemeProvider';

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ThemeProvider><App/></ThemeProvider></React.StrictMode>);
