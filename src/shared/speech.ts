export type EnglishAccent = 'en-US' | 'en-GB';

/**
 * Only voices installed on the device: Chrome's "Google ..." voices send the text
 * to a server, which would break the promise that nothing leaves the machine.
 */
export function pickLocalVoice(
  voices: SpeechSynthesisVoice[],
  accent: EnglishAccent,
): SpeechSynthesisVoice | null {
  const local = voices.filter((v) => v.localService && /^en([-_]|$)/i.test(v.lang));
  const matching = local.filter((v) => v.lang.replace('_', '-') === accent);
  return matching.find((v) => v.default) ?? matching[0] ?? local[0] ?? null;
}

async function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const voices = speechSynthesis.getVoices();
  if (voices.length > 0) return voices;
  // Chrome fills the list asynchronously after the first call
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 1000);
    speechSynthesis.addEventListener(
      'voiceschanged',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
  return speechSynthesis.getVoices();
}

/** Returns false when the device has no English voice. */
export async function speakEnglish(text: string, accent: EnglishAccent): Promise<boolean> {
  if (typeof speechSynthesis === 'undefined') return false;
  const voice = pickLocalVoice(await loadVoices(), accent);
  if (!voice) return false;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  utterance.rate = 0.9;
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
  return true;
}
