import { tool } from '@strands-agents/sdk'
import z from 'zod'
import { run } from '../lib/neo4j.js'

export const matchRulesTool = tool({
  name: 'match_rules',
  description:
    'Find the rulebook Rule(s) relevant to a play description for a given sport. ' +
    'Optionally pass a competition (soccer only) to also see how OTHER competitions interpret the same rule.',
  inputSchema: z.object({
    sport: z.string().describe('e.g. soccer, cricket, tennis'),
    keywords: z.string().describe('key terms from the play description to match against rule text, e.g. "offside handball"'),
    competition: z.string().optional().describe('e.g. "Premier League" or "Champions League" — soccer only'),
  }),
  callback: async ({ sport, keywords, competition }) => {
    const terms = keywords.toLowerCase().split(/\s+/).filter((t) => t.length > 3)

    const records = await run(
      `MATCH (s:Sport {name: $sport})-[:HAS_RULE]->(r:Rule)
       WHERE any(term IN $terms WHERE toLower(r.text) CONTAINS term OR toLower(r.name) CONTAINS term)
       OPTIONAL MATCH (c:Competition)-[a:APPLIES]->(r)
       RETURN r.id AS id, r.name AS name, r.text AS text,
              collect({competition: c.name, interpretation: a.interpretation}) AS interpretations`,
      { sport, terms },
    )

    const rules = records.map((rec: any) => ({
      id: rec.get('id'),
      name: rec.get('name'),
      text: rec.get('text'),
      interpretations: (rec.get('interpretations') as any[]).filter((i) => i.competition),
    }))

    if (competition) {
      return {
        requestedCompetition: competition,
        rules,
        note: 'Each rule includes an `interpretations` array — compare the requested competition against others in there.',
      }
    }
    return { rules }
  },
})
