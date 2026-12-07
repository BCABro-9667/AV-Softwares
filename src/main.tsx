import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { getPref } from './lib/cache';
import './index.css';

// Synchronously apply persisted theme from cookie / localStorage before first paint
if (getPref('avq_theme', 'light') === 'dark') {
  document.documentElement.classList.add('dark');
} else {
  document.documentElement.classList.remove('dark');
}

createRoot(document.getElementById('root')!).render(<App />);
