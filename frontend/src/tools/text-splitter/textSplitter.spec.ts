import { describe, expect, it } from 'vitest'

import {
  DEFAULT_MAX_CHARACTERS,
  MIN_NATURAL_BOUNDARY_FILL_RATIO,
  parseMaxCharacters,
  removeBlankLines,
  splitText,
} from './textSplitter'
import type { TextSplitMode, TextSplitOutcome } from './textSplitter'

function characterCount(value: string): number {
  return Array.from(value).length
}

/** 断言分割结果满足内容完整性要求，返回片段文本便于进一步断言。 */
function expectIntactSegments(
  text: string,
  outcome: TextSplitOutcome,
  maxCharacters: number,
  expectedContent: string = text,
): string[] {
  expect(outcome.ok).toBe(true)
  if (!outcome.ok) {
    return []
  }

  const { segments, totalCharacters, maxCharacters: reportedMax, mode } = outcome.result
  const pieces = segments.map((segment) => segment.text)

  expect(pieces.join('')).toBe(expectedContent)
  expect(totalCharacters).toBe(characterCount(expectedContent))
  expect(reportedMax).toBe(maxCharacters)
  expect(mode === 'fixed' || mode === 'smart').toBe(true)
  expect(segments.map((segment) => segment.number)).toEqual(segments.map((_, index) => index + 1))
  expect(segments.every((segment) => segment.text.length > 0)).toBe(true)
  expect(segments.every((segment) => segment.length === characterCount(segment.text))).toBe(true)
  expect(segments.every((segment) => segment.length <= maxCharacters)).toBe(true)
  expect(segments.reduce((sum, segment) => sum + segment.length, 0)).toBe(totalCharacters)
  expect(hasUnpairedSurrogate(pieces.join(''))).toBe(false)

  return pieces
}

function hasUnpairedSurrogate(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)

    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1)
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true
      index += 1
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true
    }
  }

  return false
}

/** 生成中性虚构中文长文本，包含段落、换行与中文标点。 */
function buildChineseText(minimumLength: number): string {
  const sentence = '这是一段用于验证分割结果完整性的中性虚构文本，内容与任何真实文档无关。'
  let text = ''
  let index = 0

  while (text.length < minimumLength) {
    text += sentence
    index += 1
    if (index % 5 === 0) text += '\n'
    if (index % 13 === 0) text += '\n'
  }

  return text
}

describe('splitText 参数校验', () => {
  it('rejects empty text', () => {
    expect(splitText('', { maxCharacters: 10, mode: 'fixed' })).toEqual({
      ok: false,
      error: 'empty-text',
    })
  })

  it.each([0, -1, -9999, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects maxCharacters %s',
    (maxCharacters) => {
      expect(splitText('abc', { maxCharacters, mode: 'smart' })).toEqual({
        ok: false,
        error: 'invalid-max-characters',
      })
    },
  )

  it('keeps whitespace-only content instead of trimming it', () => {
    const outcome = splitText('   \n\t\n  ', { maxCharacters: 4, mode: 'fixed' })

    expect(expectIntactSegments('   \n\t\n  ', outcome, 4)).toEqual(['   \n', '\t\n  '])
  })
})

describe('parseMaxCharacters', () => {
  it('accepts positive integers and trims surrounding whitespace', () => {
    expect(parseMaxCharacters('10000')).toEqual({ ok: true, value: 10000 })
    expect(parseMaxCharacters(' 250 ')).toEqual({ ok: true, value: 250 })
    expect(parseMaxCharacters('1')).toEqual({ ok: true, value: 1 })
    expect(parseMaxCharacters(String(DEFAULT_MAX_CHARACTERS))).toEqual({
      ok: true,
      value: DEFAULT_MAX_CHARACTERS,
    })
  })

  it('reports every invalid configuration reason', () => {
    expect(parseMaxCharacters('')).toEqual({ ok: false, issue: 'empty' })
    expect(parseMaxCharacters('   ')).toEqual({ ok: false, issue: 'empty' })
    expect(parseMaxCharacters('abc')).toEqual({ ok: false, issue: 'not-a-number' })
    expect(parseMaxCharacters('Infinity')).toEqual({ ok: false, issue: 'not-a-number' })
    expect(parseMaxCharacters('2.5')).toEqual({ ok: false, issue: 'not-an-integer' })
    expect(parseMaxCharacters('0')).toEqual({ ok: false, issue: 'out-of-range' })
    expect(parseMaxCharacters('-100')).toEqual({ ok: false, issue: 'out-of-range' })
  })
})

describe('固定长度分割', () => {
  it('handles the 9999 / 10000 / 10001 character boundary', () => {
    const below = 'A'.repeat(9999)
    const exact = 'A'.repeat(10000)
    const above = 'A'.repeat(10001)

    expect(
      expectIntactSegments(below, splitText(below, { maxCharacters: 10000, mode: 'fixed' }), 10000),
    ).toHaveLength(1)
    expect(
      expectIntactSegments(exact, splitText(exact, { maxCharacters: 10000, mode: 'fixed' }), 10000),
    ).toHaveLength(1)
    expect(
      expectIntactSegments(above, splitText(above, { maxCharacters: 10000, mode: 'fixed' }), 10000),
    ).toEqual(['A'.repeat(10000), 'A'])
  })

  it('splits a 30000+ character Chinese text without losing content', () => {
    const text = buildChineseText(32000)
    const pieces = expectIntactSegments(
      text,
      splitText(text, { maxCharacters: 4000, mode: 'fixed' }),
      4000,
    )

    expect(text.length).toBeGreaterThan(30000)
    expect(pieces.length).toBe(Math.ceil(characterCount(text) / 4000))
    expect(pieces.slice(0, -1).every((piece) => characterCount(piece) === 4000)).toBe(true)
  })

  it('splits a 100000+ character text and keeps every segment within the limit', () => {
    const text = buildChineseText(105000)
    const outcome = splitText(text, { maxCharacters: 10000, mode: 'fixed' })
    const pieces = expectIntactSegments(text, outcome, 10000)

    expect(characterCount(text)).toBeGreaterThan(100000)
    expect(pieces.length).toBe(11)
  })

  it('splits text without any natural boundary into equal parts', () => {
    const text = 'X'.repeat(50000)
    const pieces = expectIntactSegments(
      text,
      splitText(text, { maxCharacters: 10000, mode: 'fixed' }),
      10000,
    )

    expect(pieces).toHaveLength(5)
    expect(pieces.every((piece) => piece.length === 10000)).toBe(true)
  })

  it('keeps a carriage-return line-feed pair inside one segment when possible', () => {
    const text = `${'A'.repeat(9)}\r\n${'B'.repeat(9)}`
    const pieces = expectIntactSegments(
      text,
      splitText(text, { maxCharacters: 10, mode: 'fixed' }),
      10,
    )

    expect(pieces).toEqual(['A'.repeat(9), `\r\n${'B'.repeat(8)}`, 'B'])
  })

  it('never splits surrogate pairs of emoji and extended characters', () => {
    const text = `${'😀'.repeat(1500)}𠈓${'中文ABC'.repeat(500)}`
    const outcome = splitText(text, { maxCharacters: 500, mode: 'fixed' })
    const pieces = expectIntactSegments(text, outcome, 500)

    expect(characterCount(text)).toBe(1501 + 2500)
    expect(pieces[0]).toBe('😀'.repeat(500))
    expect(pieces.every((piece) => !hasUnpairedSurrogate(piece))).toBe(true)
  })

  it('preserves consecutive spaces, blank lines, tabs and mixed line breaks', () => {
    const text = 'A   B\n\n\t\tC\r\nD\rE\u2028F\u2029G'
    const pieces = expectIntactSegments(
      text,
      splitText(text, { maxCharacters: 6, mode: 'fixed' }),
      6,
    )

    expect(pieces).toEqual(['A   B\n', '\n\t\tC\r\n', 'D\rE\u2028F\u2029', 'G'])
  })
})

describe('智能分割', () => {
  it('prefers a paragraph boundary close to the limit', () => {
    const text = `${'A'.repeat(6000)}\n\n${'B'.repeat(6000)}`
    const pieces = expectIntactSegments(
      text,
      splitText(text, { maxCharacters: 10000, mode: 'smart' }),
      10000,
    )

    expect(pieces).toHaveLength(2)
    expect(pieces[0]).toBe(`${'A'.repeat(6000)}\n\n`)
    expect(pieces[1]).toBe('B'.repeat(6000))
  })

  it('ignores a boundary that would create an unnecessarily short segment', () => {
    const text = `${'A'.repeat(100)}\n\n${'B'.repeat(20000)}`
    const pieces = expectIntactSegments(
      text,
      splitText(text, { maxCharacters: 10000, mode: 'smart' }),
      10000,
    )
    const minimumFill = Math.ceil(10000 * MIN_NATURAL_BOUNDARY_FILL_RATIO)

    expect(minimumFill).toBe(6000)
    expect(pieces[0]).toHaveLength(10000)
    expect(pieces[0]).toContain('\n\n')
  })

  it('falls back to a line boundary when no paragraph break is available', () => {
    const text = `${'A'.repeat(99)}\n${'B'.repeat(99)}\n${'C'.repeat(500)}`
    const pieces = expectIntactSegments(
      text,
      splitText(text, { maxCharacters: 150, mode: 'smart' }),
      150,
    )

    expect(pieces[0]).toBe(`${'A'.repeat(99)}\n`)
    expect(pieces[1]).toBe(`${'B'.repeat(99)}\n`)
  })

  it('splits Chinese sentences at sentence-ending punctuation', () => {
    const sentence = '这是一个句子。'
    const text = sentence.repeat(2000)
    const pieces = expectIntactSegments(
      text,
      splitText(text, { maxCharacters: 10000, mode: 'smart' }),
      10000,
    )

    expect(pieces).toHaveLength(2)
    expect(pieces[0]).toHaveLength(9996)
    expect(pieces[0]?.endsWith('。')).toBe(true)
  })

  it('prefers sentence boundaries over mid-sentence hard splits in mixed text', () => {
    const paragraph = `${'Mixed 中英文本 content. '.repeat(200)}`
    const text = `${paragraph}\n${paragraph}`
    const outcome = splitText(text, { maxCharacters: 3000, mode: 'smart' })

    expectIntactSegments(text, outcome, 3000)
    if (!outcome.ok) return

    const breakable = outcome.result.segments.slice(0, -1)
    expect(breakable.every((segment) => segment.text.endsWith('.'))).toBe(true)
  })

  it('still splits a 100000+ character text completely', () => {
    const text = buildChineseText(105000)
    const outcome = splitText(text, { maxCharacters: 10000, mode: 'smart' })
    const pieces = expectIntactSegments(text, outcome, 10000)

    expect(pieces.length).toBeGreaterThanOrEqual(11)
    expect(pieces.join('')).toBe(text)
  })

  it('handles text shorter than the configured limit as a single segment', () => {
    const text = '短文本。'
    expect(
      expectIntactSegments(text, splitText(text, { maxCharacters: 10000, mode: 'smart' }), 10000),
    ).toEqual([text])
  })

  it('never breaks surrogate pairs with a limit of one character', () => {
    const text = '😀中𠈓A'
    const pieces = expectIntactSegments(
      text,
      splitText(text, { maxCharacters: 1, mode: 'smart' }),
      1,
    )

    expect(pieces).toEqual(['😀', '中', '𠈓', 'A'])
  })
})

describe('模式一致性', () => {
  const scenarios: Array<[string, TextSplitMode, number]> = [
    ['plain ascii', 'fixed', 7],
    ['中文长文本', 'smart', 64],
    ['mixed 中英 😀 text', 'smart', 9],
    ['mixed 中英 😀 text', 'fixed', 9],
    ['tabs\tand   spaces', 'smart', 4],
  ]

  it.each(scenarios)('keeps content identical for %s in %s mode', (sample, mode, limit) => {
    const text = sample.repeat(40)
    const pieces = expectIntactSegments(
      text,
      splitText(text, { maxCharacters: limit, mode }),
      limit,
    )

    expect(pieces.join('')).toBe(text)
  })
})

describe('removeBlankLines', () => {
  it.each([
    ['A\n\n\nB', 'A\nB'],
    ['A\n\nB\n\nC', 'A\nB\nC'],
    ['A\n   \n\t\nB', 'A\nB'],
    ['\n\nA\n\n', 'A\n'],
    ['A\r\n\r\nB', 'A\r\nB'],
    ['A\r\rB', 'A\rB'],
    ['第一段\n\n\n第二段', '第一段\n第二段'],
  ])('collapses blank lines in %j', (input, expected) => {
    expect(removeBlankLines(input)).toBe(expected)
  })

  it('keeps text without blank lines unchanged', () => {
    const text = 'A\nB\r\nC\rabc  def\n\tindent'
    expect(removeBlankLines(text)).toBe(text)
  })

  it('keeps meaningful spaces and tabs inside non-empty lines', () => {
    expect(removeBlankLines('  A  \n\n\tB\t')).toBe('  A  \n\tB\t')
  })

  it('removes content that consists only of blank lines', () => {
    expect(removeBlankLines('\n\n')).toBe('')
    expect(removeBlankLines('   \n\t\n\u3000\n')).toBe('')
  })
})

describe('分割前清理空行', () => {
  it('splits the cleaned text and reports the removed blank lines', () => {
    const text = '第一段\n\n\n第二段\n\n第三段'
    const outcome = splitText(text, { maxCharacters: 100, mode: 'fixed', removeBlankLines: true })

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return

    expect(outcome.result.removedBlankLines).toBe(true)
    expect(outcome.result.segments.map((segment) => segment.text)).toEqual([
      '第一段\n第二段\n第三段',
    ])
    expect(expectIntactSegments(text, outcome, 100, '第一段\n第二段\n第三段')).toEqual([
      '第一段\n第二段\n第三段',
    ])
  })

  it('keeps the original text when the option is off', () => {
    const text = 'A\n\n\nB'
    const outcome = splitText(text, { maxCharacters: 100, mode: 'fixed' })

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return

    expect(outcome.result.removedBlankLines).toBe(false)
    expect(expectIntactSegments(text, outcome, 100)).toEqual([text])
  })

  it('reports an error when nothing remains after cleanup', () => {
    expect(
      splitText('\n\n\n', { maxCharacters: 10, mode: 'smart', removeBlankLines: true }),
    ).toEqual({ ok: false, error: 'empty-after-cleanup' })
  })

  it('still respects the length limit and content while cleaning a long text', () => {
    const text = buildChineseText(32000).replaceAll('\n', '\n\n\n')
    const expectedContent = removeBlankLines(text)
    const outcome = splitText(text, { maxCharacters: 4000, mode: 'smart', removeBlankLines: true })
    const pieces = expectIntactSegments(text, outcome, 4000, expectedContent)

    expect(expectedContent.length).toBeLessThan(text.length)
    expect(pieces.every((piece) => !piece.includes('\n\n'))).toBe(true)
    expect(characterCount(expectedContent)).toBeGreaterThan(30000)
  })
})
