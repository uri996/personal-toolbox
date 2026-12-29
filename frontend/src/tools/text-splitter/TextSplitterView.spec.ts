import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { MIN_NATURAL_BOUNDARY_FILL_RATIO } from './textSplitter'
import TextSplitterView from './TextSplitterView.vue'

function mountView() {
  return mount(TextSplitterView)
}

type SplitterView = ReturnType<typeof mountView>

function buttonByText(wrapper: SplitterView, text: string) {
  const button = wrapper.findAll('button').find((candidate) => candidate.text() === text)
  if (!button) throw new Error(`Expected button: ${text}`)
  return button
}

function radioByLabel(wrapper: SplitterView, label: string) {
  const option = wrapper.findAll('label').find((candidate) => candidate.text().includes(label))
  if (!option) throw new Error(`Expected radio label: ${label}`)
  return option.find('input[type="radio"]')
}

function segmentTexts(wrapper: SplitterView): string[] {
  return wrapper
    .findAll('.segment-text')
    .map((node) => (node.element as HTMLElement).textContent ?? '')
}

function copyButtonIn(wrapper: SplitterView, segmentIndex: number) {
  const card = wrapper.findAll('.segment-card')[segmentIndex]
  if (!card) throw new Error(`Expected segment card ${segmentIndex + 1}`)
  return card.find('button')
}

async function splitWith(
  wrapper: SplitterView,
  text: string,
  maxCharacters: string,
  mode?: '智能分割' | '固定长度分割',
) {
  await wrapper.find('#splitter-source-text').setValue(text)
  await wrapper.find('#splitter-max-characters').setValue(maxCharacters)
  if (mode) await radioByLabel(wrapper, mode).setValue(true)
  await buttonByText(wrapper, '开始分割').trigger('click')
}

describe('TextSplitterView', () => {
  beforeEach(() => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn<(text: string) => Promise<void>>() } })
  })

  it('starts with the default limit, smart mode and no results', () => {
    const wrapper = mountView()

    expect((wrapper.find('#splitter-max-characters').element as HTMLInputElement).value).toBe(
      '10000',
    )
    expect((radioByLabel(wrapper, '智能分割').element as HTMLInputElement).checked).toBe(true)
    expect((radioByLabel(wrapper, '固定长度分割').element as HTMLInputElement).checked).toBe(false)
    expect(wrapper.findAll('.segment-card')).toHaveLength(0)
    expect(wrapper.find('[aria-label="输入文本统计"]').text()).toBe('0 字符')
    expect(wrapper.text()).toContain('粘贴文本并设置每段最大字符数后点击“开始分割”。')
  })

  it('counts the source text live, including one emoji as one character', async () => {
    const wrapper = mountView()

    await wrapper.find('#splitter-source-text').setValue('😀中A')
    expect(wrapper.find('[aria-label="输入文本统计"]').text()).toBe('3 字符')
  })

  it('splits fixed-length text and shows per-segment numbers and lengths', async () => {
    const wrapper = mountView()
    await splitWith(wrapper, 'abcdefghij', '4', '固定长度分割')

    expect(wrapper.findAll('.segment-card')).toHaveLength(3)
    expect(wrapper.findAll('.segment-title').map((node) => node.text())).toEqual([
      '第 1 段',
      '第 2 段',
      '第 3 段',
    ])
    expect(wrapper.findAll('.segment-length').map((node) => node.text())).toEqual([
      '4 字符',
      '4 字符',
      '2 字符',
    ])
    expect(segmentTexts(wrapper)).toEqual(['abcd', 'efgh', 'ij'])
    expect(wrapper.find('[aria-label="分割统计"]').text()).toBe(
      '原始文本 10 字符 · 共 3 段 · 已复制 0 段',
    )
    expect(wrapper.text()).toContain('已将 10 个字符分割为 3 段。')
  })

  it('splits at natural boundaries in smart mode by default', async () => {
    const wrapper = mountView()
    const text = `${'A'.repeat(6000)}\n\n${'B'.repeat(6000)}`
    await splitWith(wrapper, text, '10000')

    const texts = segmentTexts(wrapper)
    expect(texts).toHaveLength(2)
    expect(texts[0]).toBe(`${'A'.repeat(6000)}\n\n`)
    expect(texts.join('')).toBe(text)
    expect(Math.ceil(10000 * MIN_NATURAL_BOUNDARY_FILL_RATIO)).toBe(6000)
  })

  it('keeps a 10000+ character text fully intact through the page', async () => {
    const wrapper = mountView()
    const text = `${'中文测试'.repeat(2500)}尾`
    await splitWith(wrapper, text, '10000', '固定长度分割')

    const texts = segmentTexts(wrapper)
    expect(text.length).toBe(10001)
    expect(texts).toHaveLength(2)
    expect(texts.join('')).toBe(text)
    expect(wrapper.findAll('.segment-length').map((node) => node.text())).toEqual([
      '10000 字符',
      '1 字符',
    ])
  })

  it('rejects empty text without rendering results', async () => {
    const wrapper = mountView()
    await buttonByText(wrapper, '开始分割').trigger('click')

    expect(wrapper.text()).toContain('请输入要分割的文本。')
    expect(wrapper.findAll('.segment-card')).toHaveLength(0)
  })

  it.each([
    ['', '请输入每段最大字符数。'],
    ['   ', '请输入每段最大字符数。'],
    ['0', '每段最大字符数必须大于 0。'],
    ['-20', '每段最大字符数必须大于 0。'],
    ['2.5', '每段最大字符数必须是整数，不能是小数。'],
    ['abc', '每段最大字符数必须是有效数字。'],
  ])('reports the invalid limit %j', async (raw, message) => {
    const wrapper = mountView()
    await splitWith(wrapper, '待分割文本', raw)

    expect(wrapper.text()).toContain(message)
    expect(wrapper.findAll('.segment-card')).toHaveLength(0)
    expect(wrapper.find('[aria-label="分割统计"]').exists()).toBe(false)
  })

  it('copies one segment and reflects the copied state', async () => {
    const wrapper = mountView()
    const writeText = vi.mocked(navigator.clipboard.writeText)
    writeText.mockResolvedValue()
    await splitWith(wrapper, 'abcdefghij', '4', '固定长度分割')

    await copyButtonIn(wrapper, 1).trigger('click')

    expect(writeText).toHaveBeenCalledWith('efgh')
    expect(copyButtonIn(wrapper, 1).text()).toBe('已复制')
    expect(copyButtonIn(wrapper, 0).text()).toBe('复制')
    expect(wrapper.find('[aria-label="分割统计"]').text()).toContain('已复制 1 段')
    expect(wrapper.text()).toContain('已复制第 2 段（4 字符）。')
  })

  it('copies the next segment in order and advances after each success', async () => {
    const wrapper = mountView()
    const writeText = vi.mocked(navigator.clipboard.writeText)
    writeText.mockResolvedValue()
    await splitWith(wrapper, 'abcdefghij', '4', '固定长度分割')
    const nextButton = () => wrapper.find('.next-copy button')

    expect(nextButton().text()).toBe('复制下一段（第 1 段）')

    await nextButton().trigger('click')
    expect(writeText).toHaveBeenLastCalledWith('abcd')
    expect(wrapper.text()).toContain('已复制第 1 段，下一段为第 2 段。')
    expect(nextButton().text()).toBe('复制下一段（第 2 段）')

    await nextButton().trigger('click')
    expect(writeText).toHaveBeenLastCalledWith('efgh')
    expect(wrapper.find('[aria-label="分割统计"]').text()).toContain('已复制 2 段')

    await nextButton().trigger('click')
    expect(writeText).toHaveBeenLastCalledWith('ij')
    expect(wrapper.text()).toContain('已复制第 3 段，全部片段已复制完成。')
    expect(nextButton().text()).toBe('全部片段已复制')
    expect(nextButton().attributes('disabled')).toBeDefined()
    expect(wrapper.find('[aria-label="分割统计"]').text()).toContain('已复制 3 段')
  })

  it('keeps copy progress unchanged when the clipboard write fails', async () => {
    const wrapper = mountView()
    const writeText = vi.mocked(navigator.clipboard.writeText)
    writeText.mockRejectedValueOnce(new Error('blocked'))
    await splitWith(wrapper, 'abcdefghij', '4', '固定长度分割')

    await wrapper.find('.next-copy button').trigger('click')

    expect(wrapper.text()).toContain('复制第 1 段失败，请手动选中该段文本后复制。')
    expect(wrapper.find('[aria-label="分割统计"]').text()).toContain('已复制 0 段')
    expect(wrapper.find('.next-copy button').text()).toBe('复制下一段（第 1 段）')
    expect(copyButtonIn(wrapper, 0).text()).toBe('复制')

    writeText.mockResolvedValue()
    await wrapper.find('.next-copy button').trigger('click')

    expect(wrapper.find('[aria-label="分割统计"]').text()).toContain('已复制 1 段')
    expect(wrapper.find('.next-copy button').text()).toBe('复制下一段（第 2 段）')
  })

  it('reports a clipboard failure for a single segment copy', async () => {
    const wrapper = mountView()
    vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(new Error('blocked'))
    await splitWith(wrapper, 'abcdefghij', '4', '固定长度分割')

    await copyButtonIn(wrapper, 0).trigger('click')

    expect(wrapper.text()).toContain('复制第 1 段失败，请手动选中该段文本后复制。')
    expect(copyButtonIn(wrapper, 0).text()).toBe('复制')
  })

  it('clears results and copy progress when the source text changes', async () => {
    const wrapper = mountView()
    vi.mocked(navigator.clipboard.writeText).mockResolvedValue()
    await splitWith(wrapper, 'abcdefghij', '4', '固定长度分割')
    await wrapper.find('.next-copy button').trigger('click')

    await wrapper.find('#splitter-source-text').setValue('abcde')

    expect(wrapper.findAll('.segment-card')).toHaveLength(0)
    expect(wrapper.text()).toContain('输入或分割配置已变更，请重新开始分割。')

    await buttonByText(wrapper, '开始分割').trigger('click')
    expect(wrapper.find('[aria-label="分割统计"]').text()).toContain('已复制 0 段')
    expect(wrapper.find('.next-copy button').text()).toBe('复制下一段（第 1 段）')
  })

  it('clears results and copy progress when the configuration changes', async () => {
    const wrapper = mountView()
    vi.mocked(navigator.clipboard.writeText).mockResolvedValue()
    await splitWith(wrapper, 'abcdefghij', '4', '固定长度分割')
    await wrapper.find('.next-copy button').trigger('click')

    await wrapper.find('#splitter-max-characters').setValue('5')
    expect(wrapper.findAll('.segment-card')).toHaveLength(0)

    await buttonByText(wrapper, '开始分割').trigger('click')
    expect(wrapper.find('[aria-label="分割统计"]').text()).toContain('已复制 0 段')
    expect(wrapper.findAll('.segment-length').map((node) => node.text())).toEqual([
      '5 字符',
      '5 字符',
    ])

    await radioByLabel(wrapper, '智能分割').setValue(true)
    expect(wrapper.findAll('.segment-card')).toHaveLength(0)
    expect(wrapper.text()).toContain('输入或分割配置已变更，请重新开始分割。')
  })

  it('keeps blank lines by default and cleans them only when the option is enabled', async () => {
    const wrapper = mountView()
    const checkbox = wrapper.find('input[type="checkbox"]')

    expect((checkbox.element as HTMLInputElement).checked).toBe(false)
    await splitWith(wrapper, 'A\n\n\nB', '100', '固定长度分割')
    expect(segmentTexts(wrapper)).toEqual(['A\n\n\nB'])
    expect(wrapper.find('[aria-label="分割统计"]').text()).toBe(
      '原始文本 5 字符 · 共 1 段 · 已复制 0 段',
    )

    await checkbox.setValue(true)
    expect(wrapper.findAll('.segment-card')).toHaveLength(0)
    await buttonByText(wrapper, '开始分割').trigger('click')

    expect(segmentTexts(wrapper)).toEqual(['A\nB'])
    expect(wrapper.find('[aria-label="分割统计"]').text()).toBe(
      '原始文本 5 字符 · 清理后 3 字符 · 共 1 段 · 已复制 0 段',
    )
    expect(wrapper.text()).toContain('已清理空行，并将 3 个字符分割为 1 段。')
  })

  it('resets copy progress when the cleanup option changes', async () => {
    const wrapper = mountView()
    vi.mocked(navigator.clipboard.writeText).mockResolvedValue()
    await splitWith(wrapper, 'A\n\nB\n\nC', '100', '固定长度分割')
    await wrapper.find('.next-copy button').trigger('click')
    expect(wrapper.find('[aria-label="分割统计"]').text()).toContain('已复制 1 段')

    await wrapper.find('input[type="checkbox"]').setValue(true)

    expect(wrapper.findAll('.segment-card')).toHaveLength(0)
    expect(wrapper.text()).toContain('输入或分割配置已变更，请重新开始分割。')
  })

  it('reports an error when cleanup leaves nothing to split', async () => {
    const wrapper = mountView()
    await wrapper.find('#splitter-source-text').setValue('\n\n\n')
    await wrapper.find('input[type="checkbox"]').setValue(true)
    await buttonByText(wrapper, '开始分割').trigger('click')

    expect(wrapper.text()).toContain(
      '清理空行后没有可分割的内容，请关闭“分割前清理空行”或检查输入。',
    )
    expect(wrapper.findAll('.segment-card')).toHaveLength(0)
  })

  it('clears text, configuration, results and progress', async () => {
    const wrapper = mountView()
    vi.mocked(navigator.clipboard.writeText).mockResolvedValue()
    await splitWith(wrapper, 'abcdefghij', '4', '固定长度分割')
    await wrapper.find('.next-copy button').trigger('click')
    await wrapper.find('input[type="checkbox"]').setValue(true)

    await buttonByText(wrapper, '清空').trigger('click')

    expect((wrapper.find('#splitter-source-text').element as HTMLTextAreaElement).value).toBe('')
    expect((wrapper.find('#splitter-max-characters').element as HTMLInputElement).value).toBe(
      '10000',
    )
    expect((radioByLabel(wrapper, '智能分割').element as HTMLInputElement).checked).toBe(true)
    expect((wrapper.find('input[type="checkbox"]').element as HTMLInputElement).checked).toBe(false)
    expect(wrapper.findAll('.segment-card')).toHaveLength(0)
    expect(wrapper.text()).toContain('已清空输入和分割结果。')
  })
})
