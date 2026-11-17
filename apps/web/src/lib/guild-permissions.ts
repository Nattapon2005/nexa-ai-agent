export function isGuildAdmin(guild: {owner:boolean;permissions:string}): boolean {
  try { return guild.owner || (BigInt(guild.permissions) & 0x28n) !== 0n; }
  catch { return false; }
}
