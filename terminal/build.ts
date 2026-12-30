// Makes dist/buddydex.mjs, the one file that runs outside Claude Code: `bun terminal/build.ts`.

import { resolve } from 'node:path'

const { version } = await Bun.file('package.json').json()
const built = await Bun.build({
  entrypoints: ['terminal/main.ts'],
  target: 'node',
  tsconfig: 'terminal/tsconfig.json',
  define: { VERSION: JSON.stringify(version) },
  plugins: [{ name: 'engine', setup: build => { build.onResolve({ filter: /^claude-code$/ }, () => ({ path: resolve('terminal/engine.ts') })) } }],
})
if (!built.success) throw new AggregateError(built.logs)
await Bun.write('dist/buddydex.mjs', await built.outputs[0]!.text())
