const EPOCH = 1_704_067_200_000n
const NODE_BITS = 10n
const SEQUENCE_BITS = 12n
const MAX_NODE = (1n << NODE_BITS) - 1n
const MAX_SEQUENCE = (1n << SEQUENCE_BITS) - 1n
const configuredNode = BigInt(process.env.SNOWFLAKE_NODE_ID ?? '0')
if (configuredNode < 0n || configuredNode > MAX_NODE) throw new Error('SNOWFLAKE_NODE_ID must be between 0 and 1023.')

let lastTimestamp = -1n
let sequence = 0n

export function nextSnowflake(now = Date.now()): bigint {
  let timestamp = BigInt(now) - EPOCH
  if (timestamp < 0n) throw new Error('System clock is before the Snowflake epoch.')
  if (timestamp < lastTimestamp) throw new Error('System clock moved backwards; refusing to issue a Snowflake.')
  if (timestamp === lastTimestamp) {
    sequence = (sequence + 1n) & MAX_SEQUENCE
    if (sequence === 0n) {
      timestamp = lastTimestamp + 1n
      sequence = 0n
    }
  } else {
    sequence = 0n
  }
  lastTimestamp = timestamp
  return (timestamp << (NODE_BITS + SEQUENCE_BITS)) | (configuredNode << SEQUENCE_BITS) | sequence
}

export function nextSnowflakeString(now = Date.now()): string {
  return nextSnowflake(now).toString()
}
