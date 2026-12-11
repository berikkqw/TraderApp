/** Renderer-lifetime audio, unlocked by a user gesture, retained across navigation. */
export class SignalAudio {
  private context: AudioContext | null = null;
  private nextStart = 0;
  async unlock(): Promise<void> {
    this.context ??= new AudioContext();
    if (this.context.state !== 'running') await this.context.resume();
    if (this.context.state !== 'running') throw new Error('AUDIO_UNAVAILABLE');
  }
  async play(volume: number, test = false, stage?: 'zone' | 'sweep' | 'entry'): Promise<void> {
    await this.unlock();
    const ctx = this.context!;
    const notes = stage === 'zone' ? [440, 660] : stage === 'sweep' ? [550, 770, 990] : [660, 880, 1100, 880];
    // Distinct stages queue rather than being swallowed by the old cooldown.
    const beginning = test ? ctx.currentTime : Math.max(ctx.currentTime, this.nextStart);
    this.nextStart = beginning + notes.length * .22 + .15;
    for (const [i, frequency] of notes.entries()) {
      const oscillator = ctx.createOscillator(), gain = ctx.createGain(), start = beginning + i * .22;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(.0001, Math.min(1, volume) * .2), start + .025);
      gain.gain.exponentialRampToValueAtTime(.0001, start + .19);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
      oscillator.start(start); oscillator.stop(start + .21);
    }
  }
  dispose() { void this.context?.close().catch(() => {}); this.context = null; }
}
