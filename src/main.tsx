import { render } from 'preact';
import { App } from './app';
import { iniciar } from './store';
import './styles.css';

iniciar();
render(<App />, document.getElementById('app')!);
