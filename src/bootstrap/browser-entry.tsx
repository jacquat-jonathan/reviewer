import { render } from 'preact';
import { App } from '../adapters/in/preact/App';
import '../adapters/in/preact/theme.css';
import { api, subscribe } from '../adapters/out/http/api';
import { createSession } from '../application/session';

render(<App session={createSession({ ...api, subscribe })} />, document.getElementById('app')!);
