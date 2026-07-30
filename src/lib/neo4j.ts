import neo4j, { Driver, Record as Neo4jRecord } from 'neo4j-driver'
import { env } from './env.js'

let driver: Driver | null = null

export function getDriver(): Driver {
  if (!driver) {
    driver = neo4j.driver(env.neo4jUri, neo4j.auth.basic(env.neo4jUsername, env.neo4jPassword))
  }
  return driver
}

export async function run<T = Neo4jRecord>(cypher: string, params: Record<string, unknown> = {}): Promise<T[]> {
  const session = getDriver().session({ database: env.neo4jDatabase })
  try {
    const result = await session.run(cypher, params)
    return result.records as unknown as T[]
  } finally {
    await session.close()
  }
}

export async function verifyConnection(): Promise<void> {
  await getDriver().verifyConnectivity()
}

export async function closeDriver(): Promise<void> {
  if (driver) {
    await driver.close()
    driver = null
  }
}
