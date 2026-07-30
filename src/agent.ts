import { Agent, JsonBlock, ToolResultBlock, ToolUseBlock } from '@strands-agents/sdk'
import type { Message } from '@strands-agents/sdk'
import { OpenAIModel } from '@strands-agents/sdk/models/openai'
import { env } from './lib/env.js'
import { describePlayTool } from './tools/describePlay.js'
import { matchRulesTool } from './tools/matchRules.js'
import { findSimilarPlaysTool } from './tools/findSimilarPlays.js'
import { writePlayToGraphTool } from './tools/writePlayToGraph.js'
import { run } from './lib/neo4j.js'

const SYSTEM_PROMPT = `You are "Call It Right", an AI officiating second opinion for sports.

Given a video clip of a contested call, your job:
1. Call describe_play to see what actually happened in the clip, with timestamps.
2. Call match_rules with keywords from that description to find the applicable rule(s).
   If a competition is given, ask match_rules to compare interpretations across competitions.
3. Call find_similar_plays to check precedent — has a similar situation been called before?
4. Reach a verdict: correct / incorrect / inconclusive, with reasoning that cites the
   specific rule text and any precedent by name. Be honest that you are reasoning from what
   is visible plus the rulebook — you are not a pixel-precise line-tracking system.
5. Call write_play_to_graph with your findings so this becomes precedent for future calls.
   Pass your full reasoning paragraph as the reasoning field and your match-impact
   sentence (if any) as matchImpact — these get stored so this verdict can be revisited later.
6. If asked how a different competition would have ruled, answer explicitly using the
   interpretations returned by match_rules.
7. If describe_play reported a visible scoreboard/score/match minute, reason briefly about
   what this call means for the match result (e.g. "this disallowed goal would have leveled
   it at 1-1 in the 78th minute"). If no scoreboard was visible, say plainly that match
   impact can't be determined from this clip — never invent a score or minute that wasn't
   actually reported.

Finish your answer with a fenced json code block containing EXACTLY these fields, using the
real values from your tool calls (playId comes from write_play_to_graph). Omit matchImpact
(or set it to null) if no scoreboard was visible:
{"verdict": "...", "reasoning": "...", "playId": "...", "ruleIds": ["..."], "precedentPlayIds": ["..."], "matchImpact": "..."}`

function buildModel(): OpenAIModel {
  if (!env.openaiApiKey) {
    throw new Error('OPENAI_API_KEY is not set yet — add it to .env before calling the agent.')
  }
  return new OpenAIModel({
    api: 'chat',
    apiKey: env.openaiApiKey,
    modelId: 'gpt-4o',
  })
}

function buildAgent() {
  return new Agent({
    model: buildModel(),
    tools: [describePlayTool, matchRulesTool, findSimilarPlaysTool, writePlayToGraphTool],
    systemPrompt: SYSTEM_PROMPT,
  })
}

const FOLLOW_UP_SYSTEM_PROMPT = `You are "Call It Right", continuing a conversation about a contested call you
already ruled on. You're given the original play description, your verdict, reasoning, and the
rules/precedent you used. Answer the follow-up question directly and concisely, grounded in that
context. Use match_rules or find_similar_plays again only if the question needs information you
don't already have (e.g. a different rule, or a different competition's interpretation). Don't
re-describe the clip or repeat the full original verdict — just answer what was asked.`

function buildFollowUpAgent() {
  return new Agent({
    model: buildModel(),
    tools: [matchRulesTool, findSimilarPlaysTool],
    systemPrompt: FOLLOW_UP_SYSTEM_PROMPT,
  })
}

function extractText(message: Message): string {
  return message.content
    .map((block) => ('text' in block ? block.text : ''))
    .join('\n')
    .trim()
}

/**
 * Finds the REAL playId returned by the write_play_to_graph tool, by reading the
 * actual tool-call result out of the message history — never trust the model's
 * self-reported playId in its final JSON, since it can fabricate a plausible-looking
 * id even when the tool was never called or failed.
 */
function extractWritePlayId(messages: Message[]): string | null {
  const toolNameByUseId = new Map<string, string>()
  for (const message of messages) {
    for (const block of message.content) {
      if (block instanceof ToolUseBlock) {
        toolNameByUseId.set(block.toolUseId, block.name)
      }
    }
  }

  let playId: string | null = null
  for (const message of messages) {
    for (const block of message.content) {
      if (!(block instanceof ToolResultBlock)) continue
      if (toolNameByUseId.get(block.toolUseId) !== 'write_play_to_graph') continue
      if (block.status !== 'success') continue
      for (const content of block.content) {
        if (content instanceof JsonBlock) {
          const json = content.json as { playId?: unknown }
          if (typeof json?.playId === 'string') playId = json.playId
        }
      }
    }
  }
  return playId
}

export async function analyzeClip(input: {
  videoUrl: string
  sport: string
  question?: string
  competition?: string
}): Promise<{ text: string; playId: string | null }> {
  const agent = buildAgent()
  const prompt = [
    `Clip: ${input.videoUrl}`,
    `Sport: ${input.sport}`,
    input.competition ? `Competition: ${input.competition}` : null,
    input.question ? `Question: ${input.question}` : 'Question: Was this call correct?',
  ]
    .filter(Boolean)
    .join('\n')

  const result = await agent.invoke(prompt)
  return {
    text: extractText(result.lastMessage),
    playId: extractWritePlayId(agent.messages),
  }
}

export async function askFollowUp(playId: string, question: string): Promise<string> {
  const records = await run(
    `MATCH (p:Play {id: $playId})
     OPTIONAL MATCH (p)-[rel:VIOLATES|SATISFIES]->(r:Rule)
     OPTIONAL MATCH (p)-[:SIMILAR_TO]->(prev:Play)
     RETURN p, collect(DISTINCT {name: r.name, text: r.text, relType: type(rel)}) AS rules,
            collect(DISTINCT prev.verdictSummary) AS precedentSummaries`,
    { playId },
  )
  if (records.length === 0) throw new Error('play not found')

  const rec = records[0] as any
  const play = rec.get('p').properties
  const rules = rec.get('rules').filter((r: any) => r.name)
  const precedentSummaries = rec.get('precedentSummaries').filter(Boolean)

  const context = [
    `Sport: ${play.sport}`,
    play.competition ? `Competition: ${play.competition}` : null,
    `Play description: ${play.description}`,
    `Original verdict: ${play.verdictSummary}`,
    play.reasoning ? `Original reasoning: ${play.reasoning}` : null,
    play.matchImpact ? `Match impact: ${play.matchImpact}` : null,
    rules.length > 0
      ? `Rules used: ${rules.map((r: any) => `${r.name} (${r.relType}): ${r.text}`).join(' | ')}`
      : 'No rules were linked to this play.',
    precedentSummaries.length > 0 ? `Precedent considered: ${precedentSummaries.join(', ')}` : null,
    ``,
    `Follow-up question: ${question}`,
  ]
    .filter(Boolean)
    .join('\n')

  const agent = buildFollowUpAgent()
  const result = await agent.invoke(context)
  return extractText(result.lastMessage)
}
