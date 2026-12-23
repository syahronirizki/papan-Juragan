import '@fontsource/bagel-fat-one/latin-400.css';
import '@fontsource-variable/plus-jakarta-sans/wght.css';
import { render } from 'preact';
import { App } from './app';
import './style.css';

render(<App />, document.getElementById('app')!);
