<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import ToolPageLayout from '@/shared/components/ToolPageLayout.vue'
import { countCharacters } from '@/shared/text/textStatistics'

import {
  DEFAULT_MAX_CHARACTERS,
  parseMaxCharacters,
  splitText,
  type MaxCharactersIssue,
  type TextSegment,
  type TextSplitMode,
} from './textSplitter'

type SplitterState = 'idle' | 'empty' | 'invalid-config' | 'success' | 'copy-success' | 'copy-error'

const maxCharactersMessages: Record<MaxCharactersIssue, string> = {
  empty: '请输入每段最大字符数。',
  'not-a-number': '每段最大字符数必须是有效数字。',
  'not-an-integer': '每段最大字符数必须是整数，不能是小数。',
  'out-of-range': '每段最大字符数必须大于 0。',
}

const inputText = ref('')
const maxCharactersInput = ref(String(DEFAULT_MAX_CHARACTERS))
const mode = ref<TextSplitMode>('smart')
const cleanBlankLines = ref(false)
const segments = ref<TextSegment[]>([])
const copiedNumbers = ref<number[]>([])
const activeCleanup = ref(false)
const state = ref<SplitterState>('idle')
const statusMessage = ref('粘贴文本并设置每段最大字符数后点击“开始分割”。')

const inputCharacterCount = computed(() => countCharacters(inputText.value))
const hasSegments = computed(() => segments.value.length > 0)
const copiedCount = computed(() => copiedNumbers.value.length)
const splitCharacterCount = computed(() =>
  segments.value.reduce((sum, segment) => sum + segment.length, 0),
)
const nextSegment = computed(
  () => segments.value.find((segment) => !copiedNumbers.value.includes(segment.number)) ?? null,
)

watch([inputText, maxCharactersInput, mode, cleanBlankLines], invalidateResult, { flush: 'sync' })

function resetSegments() {
  segments.value = []
  copiedNumbers.value = []
  activeCleanup.value = false
}

function runSplit() {
  const parsedMaxCharacters = parseMaxCharacters(maxCharactersInput.value)
  if (!parsedMaxCharacters.ok) {
    resetSegments()
    state.value = 'invalid-config'
    statusMessage.value = maxCharactersMessages[parsedMaxCharacters.issue]
    return
  }

  const outcome = splitText(inputText.value, {
    maxCharacters: parsedMaxCharacters.value,
    mode: mode.value,
    removeBlankLines: cleanBlankLines.value,
  })

  if (!outcome.ok) {
    resetSegments()
    if (outcome.error === 'empty-text') {
      state.value = 'empty'
      statusMessage.value = '请输入要分割的文本。'
    } else if (outcome.error === 'empty-after-cleanup') {
      state.value = 'empty'
      statusMessage.value = '清理空行后没有可分割的内容，请关闭“分割前清理空行”或检查输入。'
    } else {
      state.value = 'invalid-config'
      statusMessage.value = '每段最大字符数必须是大于 0 的整数。'
    }
    return
  }

  segments.value = outcome.result.segments
  copiedNumbers.value = []
  activeCleanup.value = outcome.result.removedBlankLines
  state.value = 'success'
  statusMessage.value = outcome.result.removedBlankLines
    ? `已清理空行，并将 ${outcome.result.totalCharacters} 个字符分割为 ${outcome.result.segments.length} 段。`
    : `已将 ${outcome.result.totalCharacters} 个字符分割为 ${outcome.result.segments.length} 段。`
}

function clearAll() {
  inputText.value = ''
  maxCharactersInput.value = String(DEFAULT_MAX_CHARACTERS)
  mode.value = 'smart'
  cleanBlankLines.value = false
  resetSegments()
  state.value = 'idle'
  statusMessage.value = '已清空输入和分割结果。'
}

async function writeToClipboard(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
      return false
    }
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

function markCopied(number: number) {
  if (copiedNumbers.value.includes(number)) {
    return
  }
  copiedNumbers.value = [...copiedNumbers.value, number].sort((left, right) => left - right)
}

function reportCopyFailure(segment: TextSegment) {
  state.value = 'copy-error'
  statusMessage.value = `复制第 ${segment.number} 段失败，请手动选中该段文本后复制。`
}

async function copySegment(segment: TextSegment) {
  if (!(await writeToClipboard(segment.text))) {
    reportCopyFailure(segment)
    return
  }

  markCopied(segment.number)
  state.value = 'copy-success'
  statusMessage.value = `已复制第 ${segment.number} 段（${segment.length} 字符）。`
}

async function copyNextSegment() {
  const segment = nextSegment.value
  if (!segment) {
    return
  }

  if (!(await writeToClipboard(segment.text))) {
    reportCopyFailure(segment)
    return
  }

  markCopied(segment.number)
  state.value = 'copy-success'
  const following = nextSegment.value
  statusMessage.value = following
    ? `已复制第 ${segment.number} 段，下一段为第 ${following.number} 段。`
    : `已复制第 ${segment.number} 段，全部片段已复制完成。`
}

function isCopied(number: number): boolean {
  return copiedNumbers.value.includes(number)
}

function invalidateResult() {
  if (segments.value.length === 0 && state.value === 'idle') {
    return
  }

  resetSegments()
  state.value = 'idle'
  statusMessage.value = '输入或分割配置已变更，请重新开始分割。'
}
</script>

<template>
  <ToolPageLayout
    title="文本分割工具"
    description="按指定字符数把长文本分割为多段可独立复制的文本片段，并保持原始内容完全一致。"
  >
    <div class="text-splitter">
      <section class="text-panel">
        <div class="panel-heading">
          <label for="splitter-source-text">原始文本</label>
          <p class="text-metrics" aria-label="输入文本统计">{{ inputCharacterCount }} 字符</p>
        </div>
        <textarea
          id="splitter-source-text"
          v-model="inputText"
          placeholder="粘贴要分割的长文本"
          spellcheck="false"
        />
      </section>

      <section class="config" aria-labelledby="splitter-config-heading">
        <div class="section-heading">
          <h2 id="splitter-config-heading">分割配置</h2>
          <p>长度按 Unicode 字符（码点）计算，Emoji 等扩展字符不会被拆开。</p>
        </div>

        <div class="config-fields">
          <div class="field">
            <label for="splitter-max-characters">每段最大字符数</label>
            <input
              id="splitter-max-characters"
              v-model="maxCharactersInput"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              spellcheck="false"
            />
            <p class="field-note">默认为 {{ DEFAULT_MAX_CHARACTERS }}，必须是大于 0 的整数。</p>
          </div>

          <div class="field">
            <span class="field-label">分割方式</span>
            <div class="mode-options">
              <label class="mode-option">
                <span class="mode-choice">
                  <input v-model="mode" type="radio" value="smart" />智能分割
                </span>
                <span class="mode-description">
                  优先在段落、换行或句子结束处断开，避免产生过多不必要的短片段。
                </span>
              </label>
              <label class="mode-option">
                <span class="mode-choice">
                  <input v-model="mode" type="radio" value="fixed" />固定长度分割
                </span>
                <span class="mode-description">
                  严格按每段最大字符数切分，最后一段保留剩余内容。
                </span>
              </label>
            </div>
          </div>
        </div>

        <div class="option">
          <label class="checkbox-label">
            <input v-model="cleanBlankLines" type="checkbox" />
            分割前清理空行
          </label>
          <p class="option-note">
            多个连续空行只保留 1 个换行，只含空格或 Tab
            的空行也会删除；开启后片段拼接结果与原始文本不再逐字一致。
          </p>
        </div>

        <div class="actions">
          <button type="button" class="primary-action" @click="runSplit">开始分割</button>
          <button type="button" @click="clearAll">清空</button>
        </div>
      </section>

      <p class="status-message" :class="`state-${state}`" role="status">{{ statusMessage }}</p>

      <section v-if="hasSegments" class="results" aria-labelledby="splitter-results-heading">
        <div class="results-heading">
          <h2 id="splitter-results-heading">分割结果</h2>
          <p class="result-stats" aria-label="分割统计">
            原始文本 {{ inputCharacterCount }} 字符<span v-if="activeCleanup">
              · 清理后 {{ splitCharacterCount }} 字符</span
            >
            · 共 {{ segments.length }} 段 · 已复制 {{ copiedCount }} 段
          </p>
        </div>

        <div class="next-copy">
          <button
            type="button"
            class="primary-action"
            :disabled="!nextSegment"
            @click="copyNextSegment"
          >
            {{ nextSegment ? `复制下一段（第 ${nextSegment.number} 段）` : '全部片段已复制' }}
          </button>
          <p class="next-copy-note">
            只有剪贴板写入成功后才会更新复制进度，便于在其他应用中逐段粘贴。
          </p>
        </div>

        <ol class="segment-list">
          <li v-for="segment in segments" :key="segment.number" class="segment-card">
            <div class="segment-heading">
              <span class="segment-title">第 {{ segment.number }} 段</span>
              <span class="segment-length">{{ segment.length }} 字符</span>
              <button
                type="button"
                class="copy-action"
                :class="{ 'is-copied': isCopied(segment.number) }"
                :aria-label="`复制第 ${segment.number} 段`"
                @click="copySegment(segment)"
              >
                {{ isCopied(segment.number) ? '已复制' : '复制' }}
              </button>
            </div>
            <pre
              class="segment-text"
              tabindex="0"
              :aria-label="`第 ${segment.number} 段完整文本`"
              >{{ segment.text }}</pre>
          </li>
        </ol>
      </section>
    </div>
  </ToolPageLayout>
</template>

<style scoped>
.text-splitter,
.text-panel,
.config,
.results {
  display: grid;
  gap: var(--space-4);
}
.text-panel {
  gap: var(--space-2);
  min-width: 0;
}
.panel-heading,
.results-heading {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
  align-items: baseline;
  justify-content: space-between;
  min-width: 0;
}
.text-metrics,
.result-stats {
  color: var(--color-text-muted);
  font-size: 0.8125rem;
}
label,
.field-label {
  color: var(--color-text-primary);
  font-weight: 700;
}
textarea {
  min-width: 0;
  min-height: 20rem;
  resize: vertical;
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-control);
  background: var(--color-surface);
  padding: 0.875rem;
  color: var(--color-text-primary);
  line-height: 1.6;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
textarea:focus-visible {
  border-color: var(--color-accent);
}
.config {
  border-top: 1px solid var(--color-border-subtle);
  border-bottom: 1px solid var(--color-border-subtle);
  padding-block: var(--space-4);
}
.section-heading {
  display: grid;
  gap: var(--space-1);
}
.section-heading h2,
.results-heading h2 {
  color: var(--color-text-primary);
  font-size: 1rem;
}
.section-heading p,
.field-note,
.mode-description,
.next-copy-note,
.option-note {
  color: var(--color-text-muted);
  font-size: 0.8125rem;
  font-weight: 400;
  line-height: 1.5;
}
.option {
  display: grid;
  gap: var(--space-1);
}
.checkbox-label {
  display: inline-flex;
  gap: var(--space-2);
  align-items: center;
  cursor: pointer;
}
.option-note {
  max-width: 62rem;
  padding-left: calc(1rem + var(--space-2));
}
.config-fields {
  display: grid;
  grid-template-columns: minmax(12rem, 1fr) minmax(0, 2fr);
  gap: var(--space-4);
  align-items: start;
}
.field {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  align-content: start;
}
.field input[type='text'] {
  min-width: 0;
  max-width: 12rem;
  min-height: var(--control-height);
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-control);
  background: var(--color-surface);
  padding: 0.4rem 0.6rem;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}
.field input[type='text']:focus-visible {
  border-color: var(--color-accent);
}
.mode-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3) var(--space-4);
}
.mode-option {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
  align-content: start;
  cursor: pointer;
}
.mode-choice {
  display: inline-flex;
  gap: var(--space-2);
  align-items: center;
}
.mode-description {
  padding-left: calc(1rem + var(--space-2));
  overflow-wrap: anywhere;
}
.actions,
.next-copy {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: center;
}
.next-copy-note {
  flex: 1 1 14rem;
}
button {
  min-height: var(--control-height);
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-control);
  background: var(--color-surface);
  padding: 0.55rem 0.85rem;
  color: var(--color-text-primary);
  font-weight: 700;
  cursor: pointer;
}
button:hover {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-surface));
}
button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.primary-action {
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: var(--color-accent-contrast);
}
.primary-action:hover {
  border-color: var(--color-accent-hover);
  background: var(--color-accent-hover);
}
.status-message {
  color: var(--color-text-muted);
}
.state-empty,
.state-invalid-config,
.state-copy-error {
  color: var(--color-danger);
}
.state-success,
.state-copy-success {
  color: var(--color-success);
}
.results {
  border-top: 1px solid var(--color-border-strong);
  padding-top: var(--space-4);
}
.segment-list {
  display: grid;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
.segment-card {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-control);
  background: color-mix(in srgb, var(--color-surface-strong) 35%, var(--color-surface));
  padding: var(--space-3);
}
.segment-heading {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
  align-items: center;
  justify-content: space-between;
}
.segment-title {
  color: var(--color-text-primary);
  font-weight: 700;
}
.segment-length {
  margin-right: auto;
  color: var(--color-text-muted);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: var(--font-size-meta);
  font-variant-numeric: tabular-nums;
}
.copy-action {
  min-height: 2rem;
  padding: 0.3rem 0.7rem;
  font-size: var(--font-size-meta);
}
.copy-action.is-copied {
  border-color: var(--color-success);
  color: var(--color-success);
}
.segment-text {
  max-height: 14rem;
  overflow: auto;
  margin: 0;
  border-left: 2px solid var(--color-border-subtle);
  padding-left: var(--space-3);
  color: var(--color-text-secondary);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.8125rem;
  line-height: 1.55;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  user-select: text;
}
@media (max-width: 760px) {
  .config-fields,
  .mode-options {
    grid-template-columns: 1fr;
  }
  textarea {
    min-height: 14rem;
  }
  .field input[type='text'] {
    max-width: none;
  }
}
</style>
