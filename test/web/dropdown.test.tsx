// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { Dropdown } from '../../src/adapters/in/preact/components/Dropdown';

afterEach(cleanup);

describe('Dropdown', () => {
  const groups = [
    { label: 'Local', options: [{ value: 'main', label: 'main', badge: 'default' }, { value: 'feat/a', label: 'feat/a' }] },
    { label: 'Remote', options: [{ value: 'origin/main', label: 'origin/main', hint: 'remote' }] },
  ];

  it('opens, filters, navigates with keyboard, and selects an option', () => {
    const onChange = vi.fn();
    render(<Dropdown label="Base" value="main" groups={groups} searchable onChange={onChange} />);
    const trigger = screen.getByRole('combobox', { name: 'Base' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox', { name: 'Base' })).toBeTruthy();

    const search = screen.getByRole('searchbox', { name: 'Search Base' });
    fireEvent.input(search, { target: { value: 'feat' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);

    fireEvent.keyDown(search, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('feat/a');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('supports ArrowUp/ArrowDown wrap, Escape, click-outside, empty state, and footer action', () => {
    const onChange = vi.fn();
    const onFooter = vi.fn();
    render(
      <div>
        <button type="button">Outside</button>
        <Dropdown label="Base" value="main" groups={groups} searchable onChange={onChange} footerAction={{ label: '+ Add', onClick: onFooter }} />
      </div>,
    );
    const trigger = screen.getByRole('combobox', { name: 'Base' });
    fireEvent.click(trigger);
    fireEvent.keyDown(trigger, { key: 'ArrowUp' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();

    fireEvent.click(trigger);
    fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(screen.getByText('No matches')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '+ Add' }));
    expect(onFooter).toHaveBeenCalledOnce();

    fireEvent.click(trigger);
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
