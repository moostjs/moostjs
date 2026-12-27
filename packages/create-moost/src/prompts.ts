import { existsSync, readdirSync } from 'fs'
import prompts from 'prompts'

import type { TInputs, TPrompts } from './types'

const defaultProjectName = 'moost-app'

export async function getPrompts(inputs: Partial<TInputs>): Promise<TPrompts> {
  const predefined: Partial<TPrompts> = {
    targetDir: inputs.name || '',
    projectName: inputs.name || '',
    packageName: inputs.name || '',
  }
  // CLI flags pre-select answers and skip their prompts; seed them into
  // `predefined` so they survive the final merge with interactive results
  // (skipped prompts are omitted from the prompts() result object)
  if (inputs.ws) {
    predefined.ws = true
  }
  if (inputs.wf) {
    predefined.wf = true
  }
  if (inputs.ssr) {
    predefined.ssr = true
  }
  if (inputs.pwa) {
    if (inputs.ssr) {
      console.log('--pwa makes an app without SSR: leave out --ssr')
      process.exit(1)
    }
    predefined.type = 'ssr'
    predefined.ssr = false
    predefined.pwa = true
  }
  if (inputs.oxc) {
    predefined.oxc = true
  }
  if (inputs.force) {
    predefined.overwrite = true
  }
  try {
    const results = await prompts<keyof TPrompts | 'overwriteChecker'>(
      [
        {
          name: 'projectName',
          type: predefined.targetDir ? null : 'text',
          message: 'Project name:',
          initial: defaultProjectName,
          onState: (state: { value: string }) =>
            (predefined.targetDir = String(state.value).trim() || defaultProjectName),
        },
        {
          name: 'overwrite',
          type: () => (canSkipEmptying(predefined.targetDir!) || inputs.force ? null : 'confirm'),
          message: () => {
            const dirForPrompt =
              predefined.targetDir === '.'
                ? 'Current directory'
                : `Target directory "${predefined.targetDir!}"`

            return `${dirForPrompt} is not empty. Remove existing files and continue?`
          },
        },
        {
          name: 'overwriteChecker',
          type: (prev, values) => {
            if (values.overwrite === false) {
              throw new Error('Operation cancelled')
            }
            return null
          },
        },
        {
          name: 'type',
          type: () => {
            if (inputs.pwa) {
              return null
            }
            const typeFlags = ['http', 'cli', 'ws', 'ssr'] as const
            // `--ws` combined with `--http` means the WebSocket add-on, not the ws app type
            const selected = typeFlags.filter((t) => inputs[t] && !(t === 'ws' && inputs.http))
            if (selected.length === 1) {
              predefined.type = selected[0]
              return null
            }
            return 'select'
          },
          message: 'Moost Adapter:',
          choices: [
            { title: 'HTTP (Web) Application', value: 'http' },
            { title: 'Vue + Moost (SSR/SPA)', value: 'ssr' },
            { title: 'WebSocket Application', value: 'ws' },
            { title: 'CLI Application', value: 'cli' },
          ],
        },
        {
          name: 'packageName',
          type: () => (isValidPackageName(predefined.targetDir!) ? null : 'text'),
          message: 'Package name:',
          initial: () => toValidPackageName(predefined.targetDir!),
          validate: (dir: string) => isValidPackageName(dir) || 'Invalid package.json name',
        },
        {
          name: 'ssr',
          type: (prev, values) => {
            const type = values.type || predefined.type
            if (type !== 'ssr' || inputs.ssr || inputs.pwa) {
              return null
            }
            return 'toggle'
          },
          message: 'Enable SSR (Server-Side Rendering)?',
          initial: true,
          active: 'Yes',
          inactive: 'No (SPA only)',
        },
        {
          name: 'pwa',
          // only an app without SSR opens without a network
          type: (prev, values) => (values.ssr === false && !inputs.pwa ? 'toggle' : null),
          message: 'Make it installable (PWA)?',
          initial: false,
          active: 'Yes',
          inactive: 'No',
        },
        {
          name: 'ws',
          type: (prev, values) => {
            const type = values.type || predefined.type
            if (type !== 'http' || inputs.ws) {
              return null
            }
            return 'toggle'
          },
          message: 'Add WebSockets?',
          initial: false,
          active: 'Yes',
          inactive: 'No',
        },
        {
          name: 'wf',
          type: (prev, values) => {
            const type = values.type || predefined.type
            if (type !== 'http' || inputs.wf) {
              return null
            }
            return 'toggle'
          },
          message: 'Add Moost Workflows Example?',
          initial: false,
          active: 'Yes',
          inactive: 'No',
        },
        {
          name: 'oxc',
          type: () => (inputs.oxc ? null : 'toggle'),
          message: 'Add OXC lint and formatter (oxlint + oxfmt)?',
          initial: false,
          active: 'Yes',
          inactive: 'No',
        },
      ],
      {
        onCancel: () => {
          throw new Error('Operation cancelled')
        },
      },
    )
    return {
      ...predefined,
      ...results,
      packageName: (results.packageName || results.targetDir || predefined.targetDir) as string,
    }
  } catch (error) {
    console.log((error as Error).message)
    process.exit(1)
  }
}

function canSkipEmptying(dir: string) {
  if (!existsSync(dir)) {
    return true
  }

  const files = readdirSync(dir)
  if (files.length === 0) {
    return true
  }
  if (files.length === 1 && files[0] === '.git') {
    return true
  }

  return false
}

function isValidPackageName(projectName: string) {
  return /^(?:@[\d*a-z~-][\d*._a-z~-]*\/)?[\da-z~-][\d._a-z~-]*$/.test(projectName)
}

function toValidPackageName(projectName: string) {
  return projectName
    .trim()
    .toLowerCase()
    .replaceAll(/\s+/g, '-')
    .replace(/^[._]/, '')
    .replaceAll(/[^\da-z~-]+/g, '-')
}
