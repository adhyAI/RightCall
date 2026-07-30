import { tool } from '@strands-agents/sdk'
import z from 'zod'
import { describePlay } from '../lib/twelvelabs.js'

export const describePlayTool = tool({
  name: 'describe_play',
  description:
    'Watch the video clip with TwelveLabs and get back a factual, timestamp-grounded description ' +
    'of the contested play: what happened, who was involved, positioning, contact, timing.',
  inputSchema: z.object({
    videoUrl: z
      .string()
      .describe('Public URL of the video clip, or an "asset:<id>" reference returned by a prior upload'),
  }),
  callback: async ({ videoUrl }) => {
    const result = await describePlay(videoUrl)
    return result
  },
})
