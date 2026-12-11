import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
// The game's typeface, bundled so it works offline and looks the same on every laptop.
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/700.css';
import '@fontsource/rubik/800.css';
import '@fontsource/rubik/900.css';
import './ui/styles.css';
import './ui/winter.css';

createRoot(document.getElementById('root')!).render(<App />);
