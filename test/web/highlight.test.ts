import { describe, it, expect } from 'vitest';
import { highlightLine, langFor } from '../../src/adapters/in/preact/highlight';

describe('highlight', () => {
  it('maps extensions to languages', () => {
    expect(langFor('app/Cart.kt')).toBe('kotlin');
    expect(langFor('build.gradle.kts')).toBe('kotlin');
    expect(langFor('Cart.swift')).toBe('swift');
    expect(langFor('AndroidManifest.xml')).toBe('xml');
    expect(langFor('a.json')).toBe('json');
    expect(langFor('ci.yml')).toBe('yaml');
    expect(langFor('ci.yaml')).toBe('yaml');
    expect(langFor('README.md')).toBe('markdown');
    expect(langFor('app/build.gradle')).toBe('groovy');
    expect(langFor('weird.xyz')).toBeNull();
  });

  it('escapes HTML in unknown files', () => {
    expect(highlightLine('weird.xyz', '<b>&"x"</b>')).toBe('&lt;b&gt;&amp;&quot;x&quot;&lt;/b&gt;');
  });

  it('escapes HTML inside highlighted code too', () => {
    expect(highlightLine('A.kt', 'val s = "<script>"')).not.toContain('<script>');
  });

  it('wraps keywords for known languages and keeps one output line per input line', () => {
    const out = highlightLine('A.kt', 'val x = 1');
    expect(out).toContain('hljs-keyword');
    expect(out).not.toContain('\n');
  });

  it('keeps empty lines empty', () => {
    expect(highlightLine('A.kt', '')).toBe('');
  });
});
