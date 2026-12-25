import { describe, expect, it } from 'vitest'

import router from '@/app/router'
import { textSplitterTool, tools } from '@/app/tools'

describe('text-splitter registration', () => {
  it('registers one text tool entry and a matching lazy route', () => {
    expect(tools).toContain(textSplitterTool)
    expect(textSplitterTool.category).toBe('文本处理')
    expect(textSplitterTool.path).toBe('/tools/text-splitter')
    expect(router.getRoutes().some((route) => route.path === textSplitterTool.path)).toBe(true)
  })
})
