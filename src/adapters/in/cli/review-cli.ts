import type { ReviewOperation } from '../../../application/review-launch';

type CliProcess = {
  on(signal: 'SIGINT' | 'SIGTERM', listener: () => Promise<void>): void;
  exit(code: number): void;
};

export function createCli(review: ReviewOperation) {
  return async (args = process.argv.slice(2), cliProcess: CliProcess = process) => {
    const target = args.find((a) => !a.startsWith('--')) ?? '.';
    try {
      const r = await review(target, { open: !args.includes('--no-open') });
      console.log(`Reviewer: ${r.url}`);
      if (r.reused) return console.log('(added to the Reviewer server that is already running)');
      console.log('Press Ctrl-C to stop.');
      const stop = async () => {
        await r.close?.();
        cliProcess.exit(0);
      };
      cliProcess.on('SIGINT', stop);
      cliProcess.on('SIGTERM', stop);
    } catch (e) {
      console.error(`review: ${e instanceof Error ? e.message : String(e)}`);
      cliProcess.exit(1);
    }
  };
}
