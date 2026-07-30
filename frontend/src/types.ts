export type Sport = 'soccer' | 'cricket' | 'tennis'

export interface AnalyzeResponse {
  message: string
  verdict?: string
  reasoning?: string
  playId?: string
  sport?: Sport
  ruleIds?: string[]
  precedentPlayIds?: string[]
  matchImpact?: string
}

export interface GraphNode {
  id: string
  type: 'Play' | 'Rule' | 'Competition' | 'Sport' | 'Video'
  label: string
  used?: boolean
  [key: string]: unknown
}

export interface GraphEdge {
  source: string
  target: string
  type: 'VIOLATES' | 'SATISFIES' | 'SIMILAR_TO' | 'HAS_RULE' | 'REFERENCES'
}

export interface GraphResponse {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export interface PlaySummary {
  id: string
  sport: Sport
  verdictSummary?: string
  description?: string
  competition?: string
  createdAt?: string
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
}
