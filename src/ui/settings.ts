/**
 * The settings, as a plain list: the menu draws whatever is in it, in this order. To add one, add an entry.
 * `get` and `set` do the remembering; `later` marks a setting that shows once the game is opened again.
 */
export interface Setting {
  id: string;
  group: 'Sound' | 'Picture' | 'Playing';
  name: string;
  help?: string;
  /** Choices side by side, or `slide` for a slider from 0 to 1. */
  choices?: { value: string; label: string }[];
  slide?: true;
  get(): string;
  set(v: string): void;
  later?: true;
  hidden?(): boolean;
}

export const ON_OFF = [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }];
