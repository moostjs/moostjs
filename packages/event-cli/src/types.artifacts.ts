import type { TMoostCliOpts } from './event-cli'

export const cliOptions: TMoostCliOpts = {
  wooksCli: {
    // @ts-expect-error -- Moost handles an unmatched command itself, this would be ignored
    onNotFound: () => 'mine',
  },
}
