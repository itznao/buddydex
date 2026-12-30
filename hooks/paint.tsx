import type { ClientElements } from 'claude-code'
import type { Cells } from './cells'

/** One calm area, however large the window; it also keeps the tree far under the engine's limit. */
export const MOST_COLUMNS = 96
export const MOST_ROWS = 30

/** Turns cells into elements, `left` and `top` cells in from the corner. */
export function paint(cells: Cells, { Box, Text }: ClientElements, { left, top } = { left: 0, top: 0 }) {
  return (
    <Box flexDirection="column" width={cells.columns + left} height={cells.rows + top} paddingLeft={left} paddingTop={top}>
      {cells.runs().map(line => (
        <Text wrap="clip">
          {line.map(({ text, color, bold, dim, inverse, underline, back }) => (
            <Text color={color} backgroundColor={back} bold={bold} dimColor={dim} inverse={inverse} underline={underline}>
              {text}
            </Text>
          ))}
        </Text>
      ))}
    </Box>
  )
}
