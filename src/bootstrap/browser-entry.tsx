import { render } from 'preact';
import { App } from '../adapters/in/preact/App';
import '../adapters/in/preact/theme.css';
import { createBrowserBindings } from './browser';

render(<App {...createBrowserBindings()} />, document.getElementById('app')!);
