import { run, closeDriver } from '../lib/neo4j.js'

// Rule text condensed from the IFAB Laws of the Game (Law 11 - Offside, Law 12 - Fouls
// and Misconduct). Condensed for the graph, not the full legal text.
const RULES = [
  {
    id: 'law11-offside',
    name: 'Law 11 — Offside',
    text: 'A player is in an offside position if any part of the head, body or feet is in the opponents\' half and closer to the opponents\' goal line than both the ball and the second-last opponent, at the moment the ball is played by a teammate. Being in an offside position is not an offence in itself; it becomes an offence when the player interferes with play, an opponent, or gains an advantage.',
  },
  {
    id: 'law12-handball',
    name: 'Law 12 — Handball',
    text: 'It is an offence if a player deliberately touches the ball with their hand/arm, or if the hand/arm makes their body unnaturally bigger, unless the position is a consequence of the player\'s own body movement in that specific situation. Scoring directly from the hand/arm, even accidentally, is always an offence.',
  },
  {
    id: 'law12-foul-dfk',
    name: 'Law 12 — Direct Free Kick Foul',
    text: 'A direct free kick is awarded if a player commits any of the following against an opponent in a manner considered careless, reckless or using excessive force: kicks, trips, jumps at, charges, strikes, pushes, or tackles/challenges the opponent, playing the ball before touching the opponent.',
  },
  {
    id: 'law12-dogso',
    name: 'Law 12 — Denial of an Obvious Goal-Scoring Opportunity (DOGSO)',
    text: 'A player committing an offence against an opponent whose overall movement is towards the offender\'s goal, denying an obvious goal-scoring opportunity, is sent off (red card), considering distance to goal/ball, direction of play, likelihood of keeping/gaining control, and location/number of defenders.',
  },
]

const COMPETITIONS = [
  {
    name: 'Premier League',
    ruleId: 'law11-offside',
    interpretation:
      'Strict application: when calibrated (semi-automated) offside technology is available, the offside line is enforced to the calibrated result, including marginal (centimetre-level) offside positions.',
  },
  {
    name: 'Champions League',
    ruleId: 'law11-offside',
    interpretation:
      'UEFA VAR protocol favours the "clear and obvious" standard for overturning on-field decisions: marginal, unclear offside calls are generally not overturned by VAR unless the offside is clear and obvious.',
  },
]

async function seed() {
  await run('MERGE (s:Sport {name: $name})', { name: 'soccer' })

  for (const rule of RULES) {
    await run(
      `MERGE (r:Rule {id: $id})
       SET r.name = $name, r.text = $text, r.sport = 'soccer'
       WITH r
       MATCH (s:Sport {name: 'soccer'})
       MERGE (s)-[:HAS_RULE]->(r)`,
      rule,
    )
  }

  for (const comp of COMPETITIONS) {
    await run(
      `MERGE (c:Competition {name: $name})
       WITH c
       MATCH (r:Rule {id: $ruleId})
       MERGE (c)-[a:APPLIES]->(r)
       SET a.interpretation = $interpretation`,
      comp,
    )
  }

  console.log(`Seeded ${RULES.length} rules and ${COMPETITIONS.length} competitions for soccer.`)
  await closeDriver()
}

seed().catch((err) => {
  console.error(err)
  process.exit(1)
})
