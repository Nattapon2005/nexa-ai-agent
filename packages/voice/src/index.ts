export type VoiceIntent = {action:"play";query:string}|{action:"pause"|"resume"|"skip"};

export function parseVoiceIntent(transcript: string): VoiceIntent | null {
  const text = transcript.trim().replace(/^hey\s+nexa[,\s]*/i, "").replace(/^เฮ้\s*เน็กซ่า[,\s]*/u, "").trim();
  if (!text) return null;
  if (/^(pause|หยุด|หยุดเพลง|หยุดชั่วคราว|พักเพลง)$/i.test(text)) return {action:"pause"};
  if (/^(resume|เล่นต่อ|เปิดต่อ)$/i.test(text)) return {action:"resume"};
  if (/^(skip|next|ข้าม|ข้ามเพลง|เพลงถัดไป)$/i.test(text)) return {action:"skip"};
  const query = text.replace(/^(play|search|find)\s+/i, "").replace(/^(เปิดเพลง|เล่นเพลง|ฟังเพลง|หาเพลง|ค้นหาเพลง|เปิด)\s*/u, "").trim();
  return query ? {action:"play",query} : null;
}

export function wavFromPcm(pcm: Buffer, sampleRate = 48000, channels = 2): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF",0); header.writeUInt32LE(36+pcm.length,4); header.write("WAVE",8);
  header.write("fmt ",12); header.writeUInt32LE(16,16); header.writeUInt16LE(1,20);
  header.writeUInt16LE(channels,22); header.writeUInt32LE(sampleRate,24);
  header.writeUInt32LE(sampleRate*channels*2,28); header.writeUInt16LE(channels*2,32);
  header.writeUInt16LE(16,34); header.write("data",36); header.writeUInt32LE(pcm.length,40);
  return Buffer.concat([header,pcm]);
}

export async function transcribePcm(pcm: Buffer): Promise<string> {
  const key = process.env.STT_API_KEY || process.env.AI_API_KEY;
  if (!key) throw new Error("Set STT_API_KEY or AI_API_KEY to enable voice search");
  const base = (process.env.STT_BASE_URL || process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/,"");
  const body = new FormData();
  body.append("model",process.env.STT_MODEL || "whisper-1");
  body.append("file",new Blob([new Uint8Array(wavFromPcm(pcm))],{type:"audio/wav"}),"voice.wav");
  const response = await fetch(`${base}/audio/transcriptions`,{method:"POST",headers:{Authorization:`Bearer ${key}`},body,signal:AbortSignal.timeout(30000)});
  if (!response.ok) throw new Error(`Speech recognition unavailable (${response.status})`);
  const result = await response.json() as {text?:string};
  return result.text?.trim() ?? "";
}
