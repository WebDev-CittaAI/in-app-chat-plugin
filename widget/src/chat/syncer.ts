type Options = {
  /** Brings something up to date. Must be safe to repeat. */
  work: () => Promise<void>;
  onDone: () => void;
  isOnline: () => boolean;
};

const RETRY_MS = 3000;

/** Runs one piece of loading at a time. Asked for again meanwhile, it runs once more afterwards. */
export class Syncer {
  private isBusy = false;
  private shouldRepeat = false;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private readonly options: Options) {}

  async run(): Promise<void> {
    this.shouldRepeat = this.isBusy;
    if (this.isBusy) return;
    this.isBusy = true;
    clearTimeout(this.timer);
    try {
      await this.options.work();
    } catch {
      // While offline there is nothing to wait for: connecting runs this again.
      if (this.options.isOnline()) this.timer = setTimeout(() => void this.run(), RETRY_MS);
    }
    this.isBusy = false;
    this.options.onDone();
    if (this.shouldRepeat) void this.run();
  }

  stop(): void {
    clearTimeout(this.timer);
  }
}
