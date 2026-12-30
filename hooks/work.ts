// Reads shell commands well enough to tell a test run or a commit from the rest.

const HEREDOC = /<<-?\s*(['"]?)(\w+)\1[\s\S]*?\n\s*\2\b/g
const QUOTED = /'[^']*'|"(?:\\.|[^"\\])*"/g
const START = String.raw`(?:^|[;&|({\n])[^\S\n]*(?:\w+=\S*\s+)*`

const COMMIT = new RegExp(`${START}git\\s+(?:-[cC]\\s+\\S+\\s+|-(?![cC]\\s)-?\\w[\\w-]*(?:=\\S+)?\\s+)*commit\\b([^;&|\\n]*)`)
const RUNNERS = [
  String.raw`(?:npm|pnpm|yarn|bun|deno)\s+(?:run\s+)?(?:test|t)(?::[\w:-]+)?\b`,
  String.raw`(?:(?:npx|bunx|pnpm|yarn)\s+(?:exec\s+|dlx\s+)?)?(?:jest|vitest|mocha|ava|playwright\s+test|cypress\s+run)\b`,
  String.raw`(?:(?:uv|poetry|pipenv)\s+run\s+)?(?:python3?\s+-m\s+)?(?:pytest|unittest|tox|nox)\b`,
  String.raw`(?:cargo|go|dotnet|swift|mix|flutter|dart|zig\s+build|bazel|rails|mvnw?|\./mvnw|sbt)\s+(?:nextest|test)\b`,
  String.raw`(?:gradle|\./gradlew|gradlew)\s+(?:\S+\s+)*\S*test\w*`,
  String.raw`(?:make|just|task)\s+(?:test|check)\b`,
  String.raw`(?:bundle\s+exec\s+)?(?:rspec|rake\s+test|phpunit|ctest)\b`,
  String.raw`node\s+(?:\S+\s+)*--test\b`,
  String.raw`claude\s+plugin\s+test\b`,
]
const TEST = new RegExp(`${START}(?:${RUNNERS.join('|')})`)

// A pipe such as `| tail` hides the exit code, so the output is read as well.
const SAYS_FAILED = /\b[1-9]\d* (?:tests? |specs? )?fail(?:ed|ing|ures?|s)?\b|\bfail(?:ed|ures?)?:? [1-9]\d*\b|^[^\S\n]*(?:FAIL|FAILED|not ok)\b/m
const NOTHING_COMMITTED = /nothing (?:added )?to commit|no changes added to commit|^(?:fatal|error): /m
// Git's own line for a new commit: proof even when a later command failed.
export const COMMITTED = /^\[.+ [0-9a-f]{7,}\]/m

type Finished = { command: string; isError: boolean; output: string }
export type Deed = 'commit' | 'testsPassed' | 'testsFailed'

export function deedsOf({ command, isError, output }: Finished): Deed[] {
  const bare = command.replace(HEREDOC, ' ').replace(QUOTED, 'Q')
  const deeds: Deed[] = []
  if (TEST.test(bare)) deeds.push(isError || SAYS_FAILED.test(output) ? 'testsFailed' : 'testsPassed')
  const commit = COMMIT.exec(bare)
  const isMade = COMMITTED.test(output) || (!isError && !NOTHING_COMMITTED.test(output))
  if (commit && isMade && !/--(?:dry-run|help|allow-empty)(?![\w-])/.test(commit[1] ?? '')) {
    deeds.push('commit')
  }

  return deeds
}
