import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/fonts.css';
import './styles/base.css';
import './styles/home.css';
import './styles/gallery.css';
import './styles/index-page.css';
import './styles/book-detail.css';
import './styles/glassware.css';
import './styles/about.css';
import './styles/daily.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
