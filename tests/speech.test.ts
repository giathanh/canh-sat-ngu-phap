import { describe, expect, it } from 'vitest';
import { pickLocalVoice } from '../src/shared/speech';

const voice = (name: string, lang: string, localService = true, isDefault = false) =>
  ({ name, lang, localService, default: isDefault }) as SpeechSynthesisVoice;

describe('pickLocalVoice', () => {
  it('never picks a voice that runs on a server', () => {
    const remote = voice('Google US English', 'en-US', false);
    expect(pickLocalVoice([remote], 'en-US')).toBeNull();
    expect(pickLocalVoice([remote, voice('Samantha', 'en-US')], 'en-US')?.name).toBe('Samantha');
  });

  it('matches the accent, then falls back to any English voice', () => {
    const voices = [voice('Linh', 'vi-VN'), voice('Samantha', 'en_US'), voice('Daniel', 'en-GB')];
    expect(pickLocalVoice(voices, 'en-GB')?.name).toBe('Daniel');
    expect(pickLocalVoice(voices, 'en-US')?.name).toBe('Samantha');
    expect(pickLocalVoice(voices.slice(0, 2), 'en-GB')?.name).toBe('Samantha');
    expect(pickLocalVoice(voices.slice(0, 1), 'en-US')).toBeNull();
  });
});
