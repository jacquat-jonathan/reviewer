import type { ComponentChildren } from 'preact';
import { DEFAULT_SETTINGS, FONT_SIZES, TAB_SIZES, type Settings } from '../settings';
import { Modal } from './Modal';

function Choice<T extends string>(props: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div class="seg" role="group" aria-label={props.label}>
      {props.options.map(([value, text]) => (
        <button key={value} class={props.value === value ? 'on' : ''} aria-pressed={props.value === value} onClick={() => props.onChange(value)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function Row(props: { label: string; hint?: string; children: ComponentChildren }) {
  return (
    <div class="setting">
      <div>
        <div class="setting-label">{props.label}</div>
        {props.hint && <div class="setting-hint">{props.hint}</div>}
      </div>
      <div class="setting-control">{props.children}</div>
    </div>
  );
}

function Toggle(props: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <input type="checkbox" aria-label={props.label} checked={props.checked} onChange={(e) => props.onChange((e.target as HTMLInputElement).checked)} />;
}

export function SettingsDialog(props: { settings: Settings; onChange: (change: Partial<Settings>) => void; onClose: () => void }) {
  const { settings: s, onChange } = props;
  return (
    <Modal
      title="Settings"
      onClose={props.onClose}
      footer={
        <>
          <button class="quiet" onClick={() => onChange(DEFAULT_SETTINGS)}>Reset to defaults</button>
          <span class="spacer" />
          <button class="primary" onClick={props.onClose}>Done</button>
        </>
      }
    >
      <h3 class="setting-group">Appearance</h3>
      <Row label="Theme">
        <Choice label="Theme" value={s.theme} options={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]} onChange={(theme) => onChange({ theme })} />
      </Row>
      <Row label="Code font size">
        <select aria-label="Code font size" value={s.fontSize} onChange={(e) => onChange({ fontSize: Number((e.target as HTMLSelectElement).value) })}>
          {FONT_SIZES.map((n) => <option key={n} value={n}>{n} px</option>)}
        </select>
      </Row>
      <h3 class="setting-group">Diff</h3>
      <Row label="Layout">
        <Choice label="Diff layout" value={s.layout} options={[['unified', 'Unified'], ['split', 'Split']]} onChange={(layout) => onChange({ layout })} />
      </Row>
      <Row label="Wrap long lines" hint="Split view always wraps.">
        <Toggle label="Wrap long lines" checked={s.wrap} onChange={(wrap) => onChange({ wrap })} />
      </Row>
      <Row label="Syntax highlighting">
        <Toggle label="Syntax highlighting" checked={s.highlight} onChange={(highlight) => onChange({ highlight })} />
      </Row>
      <Row label="Tab width">
        <select aria-label="Tab width" value={s.tabSize} onChange={(e) => onChange({ tabSize: Number((e.target as HTMLSelectElement).value) })}>
          {TAB_SIZES.map((n) => <option key={n} value={n}>{n} spaces</option>)}
        </select>
      </Row>
      <h3 class="setting-group">Review</h3>
      <Row label="Collapse files marked as viewed" hint="A file opens again when it changes.">
        <Toggle label="Collapse files marked as viewed" checked={s.collapseViewed} onChange={(collapseViewed) => onChange({ collapseViewed })} />
      </Row>
    </Modal>
  );
}
