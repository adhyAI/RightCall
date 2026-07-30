import 'dotenv/config'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required env var: ${name}`)
  return value
}

export const env = {
  twelveLabsApiKey: required('TWELVELABS_API_KEY'),
  neo4jUri: required('NEO4J_URI'),
  neo4jUsername: required('NEO4J_USERNAME'),
  neo4jPassword: required('NEO4J_PASSWORD'),
  neo4jDatabase: process.env.NEO4J_DATABASE,
  get openaiApiKey(): string | undefined {
    return process.env.OPENAI_API_KEY
  },
}
