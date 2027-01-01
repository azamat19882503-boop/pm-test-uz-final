import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {installChunkErrorRecovery} from './lib/chunkRecovery.ts';

installChunkErrorRecovery();

createRoot(document.getElementById('root')!).render(<App />);
