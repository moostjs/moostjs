import { defineConfig } from 'rolldown'

export default defineConfig({
    input: 'src/main.ts',
    output: {
        format: 'esm',
        file: 'dist/main.js',
    },
    // moost and wooks keep state in their modules: the app must load one copy of each
    external: [/^(moost|wooks|@(moostjs|wooksjs|prostojs)\/.+)$/],
})
