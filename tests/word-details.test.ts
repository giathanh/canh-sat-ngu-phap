import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DictionaryEntry } from '../src/shared/dictionary';
import { WordDetails } from '../src/shared/ui/WordDetails';

const speakEnglish = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../src/shared/speech', () => ({ speakEnglish }));

describe('WordDetails pronunciation', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    speakEnglish.mockClear();
    container = document.createElement('div');
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });

  const render = async (ipa: Pick<DictionaryEntry, 'ipaUs' | 'ipaUk'>) => {
    const entry: DictionaryEntry = { word: 'schedule', meanings: [], examples: [], ...ipa };
    await act(async () => root.render(createElement(WordDetails, { result: { entry } })));
    return [...container.querySelectorAll<HTMLButtonElement>('.gc-word-ipa')];
  };

  it('offers the British voice for a word without a UK transcription', async () => {
    const buttons = await render({ ipaUs: 'ˈskɛdʒul' });
    expect(buttons.map((b) => b.textContent)).toEqual(['Mỹ/ˈskɛdʒul/', 'Anh']);

    await act(async () => buttons[1]!.click());
    expect(speakEnglish).toHaveBeenCalledExactlyOnceWith('schedule', 'en-GB');
  });

  it('shows the UK transcription when the dictionary has one', async () => {
    const buttons = await render({ ipaUs: 'ˈwɔtɚ', ipaUk: 'ˈwɔːtə' });
    expect(buttons.map((b) => b.textContent)).toEqual(['Mỹ/ˈwɔtɚ/', 'Anh/ˈwɔːtə/']);
  });
});
