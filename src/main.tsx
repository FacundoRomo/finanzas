import { render } from 'preact';
import { App } from './app';
import { iniciar } from './store';
import { iniciarPWA } from './pwa';
import './styles.css';

iniciar();
iniciarPWA();
render(<App />, document.getElementById('app')!);
