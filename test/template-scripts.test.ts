import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const nodejsDir = path.join(import.meta.dirname, '..', 'templates', 'nodejs')
const commonDir = path.join(nodejsDir, 'common')

const variants = readdirSync(nodejsDir, { withFileTypes: true })
  .filter(
    (entry) =>
      entry.isDirectory() &&
      existsSync(path.join(nodejsDir, entry.name, 'template.json'))
  )
  .map((entry) => entry.name)

function readCommon(file: string): string {
  return readFileSync(path.join(commonDir, file), 'utf8')
}

describe('template scripts convention', () => {
  it('discovers every variant', () => {
    expect(variants.length).toBeGreaterThanOrEqual(4)
  })

  describe.each(variants)('%s', (variant) => {
    const pkg = JSON.parse(
      readFileSync(path.join(nodejsDir, variant, 'package.json'), 'utf8')
    ) as { scripts: Record<string, string> }

    it('start runs the compiled output only', () => {
      expect(pkg.scripts.start).toBe('node dist/src/main.js')
    })

    it('dev is the only script that runs TypeScript directly', () => {
      expect(pkg.scripts.dev).toBe('tsx watch ./src/main.ts')
      expect(pkg.scripts.build).toBe('tsc')

      const otherDirectRuns = Object.entries(pkg.scripts)
        .filter(([name]) => name !== 'dev')
        .filter(([, command]) => /\b(tsx|ts-node)\b/.test(command))
        .map(([name]) => name)
      expect(otherDirectRuns).toEqual([])
    })

    it('has no prestart that builds implicitly', () => {
      expect(pkg.scripts.prestart).toBeUndefined()
    })
  })
})

describe('entrypoint, tsconfig and Dockerfile agreement', () => {
  const tsconfig = JSON.parse(readCommon('tsconfig.json')) as {
    compilerOptions: { outDir: string; rootDir: string }
  }
  const { outDir, rootDir } = tsconfig.compilerOptions
  const compiledMain = path.posix.join(
    outDir,
    path.posix.relative(rootDir, 'src/main.js')
  )

  it('entrypoint.sh execs the compiled file directly, without pnpm', () => {
    const entrypoint = readCommon('entrypoint.sh')

    expect(entrypoint).toMatch(/^exec node dist\/src\/main\.js$/m)
    expect(entrypoint).not.toContain('pnpm')
  })

  it('tsconfig outDir and rootDir produce the path used by start', () => {
    expect(compiledMain).toBe('dist/src/main.js')
  })

  it('Dockerfile never runs pnpm start and its runner does not derive from base', () => {
    const dockerfile = readCommon('Dockerfile')
    const lastFrom = dockerfile
      .split('\n')
      .findLast((line) => line.startsWith('FROM '))

    expect(dockerfile).not.toMatch(/pnpm (run )?start/)
    expect(lastFrom).toBeDefined()
    expect(lastFrom).not.toMatch(/^FROM base\b/)
  })
})
