import hljs from 'highlight.js/lib/core';
import kotlin from 'highlight.js/lib/languages/kotlin';
import swift from 'highlight.js/lib/languages/swift';
import xml from 'highlight.js/lib/languages/xml';
import json from 'highlight.js/lib/languages/json';
import yaml from 'highlight.js/lib/languages/yaml';
import markdown from 'highlight.js/lib/languages/markdown';
import groovy from 'highlight.js/lib/languages/groovy';

hljs.registerLanguage('kotlin', kotlin);
hljs.registerLanguage('swift', swift);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('json', json);
hljs.registerLanguage('yaml', yaml);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('groovy', groovy);

const BY_EXT: Record<string, string> = {
  kt: 'kotlin', kts: 'kotlin', swift: 'swift', xml: 'xml', json: 'json',
  yml: 'yaml', yaml: 'yaml', md: 'markdown', gradle: 'groovy',
};

export function langFor(path: string): string | null {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return BY_EXT[ext] ?? null;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Highlight a single line of code (HTML-safe). Lines are highlighted on their own, so a
 *  token that spans several lines, such as a block comment, is only coloured per line. */
export function highlightLine(path: string, text: string): string {
  if (!text) return '';
  const language = langFor(path);
  if (!language) return escapeHtml(text);
  try {
    return hljs.highlight(text, { language, ignoreIllegals: true }).value;
  } catch {
    return escapeHtml(text);
  }
}
