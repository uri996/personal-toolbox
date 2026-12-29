/**
 * 文本分割核心算法（纯函数）。
 *
 * 长度单位统一为 Unicode 码点（code point），与 shared/text/textStatistics 的
 * countCharacters 保持一致：Emoji 等扩展字符按 1 个字符计算，且永远不会从
 * 代理对中间切开。
 */

export type TextSplitMode = 'smart' | 'fixed'

export type TextSplitError = 'empty-text' | 'empty-after-cleanup' | 'invalid-max-characters'

export interface TextSegment {
  /** 片段序号，从 1 开始 */
  number: number
  /** 片段完整文本 */
  text: string
  /** 片段包含的 Unicode 码点数量 */
  length: number
}

export interface TextSplitResult {
  mode: TextSplitMode
  maxCharacters: number
  /** 实际参与分割的文本长度（开启清理空行时不含被删除的空行） */
  totalCharacters: number
  /** 是否在分割前清理了空行，此时片段拼接结果不再等于原始输入 */
  removedBlankLines: boolean
  segments: TextSegment[]
}

export type TextSplitOutcome =
  { ok: true; result: TextSplitResult } | { ok: false; error: TextSplitError }

export interface TextSplitOptions {
  maxCharacters: number
  mode: TextSplitMode
  /** 分割前合并连续空行，默认关闭；开启后结果会与原始文本不再逐字一致 */
  removeBlankLines?: boolean
}

export const DEFAULT_MAX_CHARACTERS = 10000

/**
 * 智能分割只会采用能保留窗口长度该比例的自然边界。
 * 边界过于靠前会让片段过短，此时改用安全的固定长度分割。
 */
export const MIN_NATURAL_BOUNDARY_FILL_RATIO = 0.6

const PARAGRAPH_BREAK_MINIMUM = 2

const LINE_BREAK_CHARACTERS = new Set(['\n', '\r', '\u2028', '\u2029', '\u0085'])
const SENTENCE_END_CHARACTERS = new Set(['。', '！', '？', '；', '…', '.', '!', '?', ';'])
const SENTENCE_TRAILING_CHARACTERS = new Set([
  '”',
  '’',
  '」',
  '』',
  '）',
  ')',
  '】',
  '》',
  ']',
  '}',
  '"',
  "'",
  '…',
])

function isLineBreak(character: string | undefined): boolean {
  return character !== undefined && LINE_BREAK_CHARACTERS.has(character)
}

interface BoundaryCandidates {
  paragraph: number
  line: number
  sentence: number
}

/**
 * 在 [start, windowEnd) 内查找各类自然边界的最后位置。
 * 边界位置指“该片段结束、下一片段开始”的码点下标。
 */
function collectBoundaryCandidates(
  points: readonly string[],
  start: number,
  windowEnd: number,
): BoundaryCandidates {
  const candidates: BoundaryCandidates = { paragraph: -1, line: -1, sentence: -1 }

  for (let index = start; index < windowEnd; index += 1) {
    const character = points[index]

    if (isLineBreak(character)) {
      let runEnd = index
      let breakCount = 0

      while (runEnd < windowEnd && isLineBreak(points[runEnd])) {
        runEnd += points[runEnd] === '\r' && points[runEnd + 1] === '\n' ? 2 : 1
        breakCount += 1
      }

      // 跨越窗口末尾的换行序列不能作为边界，否则片段会超出字符上限。
      if (runEnd <= windowEnd) {
        candidates.line = runEnd
        if (breakCount >= PARAGRAPH_BREAK_MINIMUM) {
          candidates.paragraph = runEnd
        }
      }

      index = runEnd - 1
      continue
    }

    if (character !== undefined && SENTENCE_END_CHARACTERS.has(character)) {
      let end = index + 1
      while (end < windowEnd && SENTENCE_TRAILING_CHARACTERS.has(points[end] ?? '')) {
        end += 1
      }
      candidates.sentence = end
      index = end - 1
    }
  }

  return candidates
}

function safeHardBoundary(points: readonly string[], start: number, windowEnd: number): number {
  const splitsCarriageReturnLineFeed =
    windowEnd < points.length &&
    windowEnd - start > 1 &&
    points[windowEnd - 1] === '\r' &&
    points[windowEnd] === '\n'

  return splitsCarriageReturnLineFeed ? windowEnd - 1 : windowEnd
}

function nextSmartBoundary(
  points: readonly string[],
  start: number,
  maxCharacters: number,
): number {
  const windowEnd = Math.min(start + maxCharacters, points.length)

  if (windowEnd >= points.length) {
    return points.length
  }

  const minimumFill = Math.ceil(maxCharacters * MIN_NATURAL_BOUNDARY_FILL_RATIO)
  const candidates = collectBoundaryCandidates(points, start, windowEnd)

  for (const boundary of [candidates.paragraph, candidates.line, candidates.sentence]) {
    if (boundary > start && boundary - start >= minimumFill) {
      return boundary
    }
  }

  return safeHardBoundary(points, start, windowEnd)
}

function buildSmartBoundaries(points: readonly string[], maxCharacters: number): number[] {
  const boundaries: number[] = []
  let start = 0

  while (start < points.length) {
    const end = nextSmartBoundary(points, start, maxCharacters)
    boundaries.push(end)
    start = end
  }

  return boundaries
}

function buildFixedBoundaries(points: readonly string[], maxCharacters: number): number[] {
  const boundaries: number[] = []
  let start = 0

  while (start < points.length) {
    const end = safeHardBoundary(points, start, Math.min(start + maxCharacters, points.length))
    boundaries.push(end)
    start = end
  }

  return boundaries
}

const BLANK_LINE_PATTERN = /^[\t\f\v \u00a0\u3000]*$/

/**
 * 删除空行：只含空格或 Tab 的行整行删除，连续空行最终只保留上一行末尾的 1 个换行。
 * 不转换换行符类型，也不改动任何非空行的内容。
 */
export function removeBlankLines(text: string): string {
  const lines = text.split(/(\r\n|\r|\n)/)
  let result = ''

  for (let index = 0; index < lines.length; index += 2) {
    const content = lines[index] ?? ''

    if (BLANK_LINE_PATTERN.test(content)) {
      continue
    }

    result += content

    const separator = lines[index + 1]
    if (separator !== undefined) {
      result += separator
    }
  }

  return result
}

/**
 * 按配置分割文本。未开启清理空行时，所有片段按原始顺序拼接后必须与输入完全一致。
 */
export function splitText(text: string, options: TextSplitOptions): TextSplitOutcome {
  if (!Number.isInteger(options.maxCharacters) || options.maxCharacters < 1) {
    return { ok: false, error: 'invalid-max-characters' }
  }

  if (text.length === 0) {
    return { ok: false, error: 'empty-text' }
  }

  const removedBlankLines = options.removeBlankLines === true
  const content = removedBlankLines ? removeBlankLines(text) : text

  if (content.length === 0) {
    return { ok: false, error: 'empty-after-cleanup' }
  }

  const points = Array.from(content)
  const boundaries =
    options.mode === 'fixed'
      ? buildFixedBoundaries(points, options.maxCharacters)
      : buildSmartBoundaries(points, options.maxCharacters)

  const segments: TextSegment[] = []
  let start = 0

  for (const end of boundaries) {
    segments.push({
      number: segments.length + 1,
      text: points.slice(start, end).join(''),
      length: end - start,
    })
    start = end
  }

  return {
    ok: true,
    result: {
      mode: options.mode,
      maxCharacters: options.maxCharacters,
      totalCharacters: points.length,
      removedBlankLines,
      segments,
    },
  }
}

export type MaxCharactersIssue = 'empty' | 'not-a-number' | 'not-an-integer' | 'out-of-range'

export type MaxCharactersParseResult =
  { ok: true; value: number } | { ok: false; issue: MaxCharactersIssue }

/**
 * 解析用户在配置输入框中填写的每段最大字符数。
 */
export function parseMaxCharacters(raw: string): MaxCharactersParseResult {
  const trimmed = raw.trim()

  if (trimmed.length === 0) {
    return { ok: false, issue: 'empty' }
  }

  const value = Number(trimmed)

  if (!Number.isFinite(value)) {
    return { ok: false, issue: 'not-a-number' }
  }

  if (!Number.isInteger(value)) {
    return { ok: false, issue: 'not-an-integer' }
  }

  if (value < 1) {
    return { ok: false, issue: 'out-of-range' }
  }

  return { ok: true, value }
}
