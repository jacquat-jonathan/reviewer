import { render } from 'preact';
import { App } from '../adapters/in/preact/App';
import '../adapters/in/preact/theme.css';
import { api, subscribe } from '../adapters/out/http/api';

render(<App client={{ ...api, subscribe }} />, document.getElementById('app')!);
