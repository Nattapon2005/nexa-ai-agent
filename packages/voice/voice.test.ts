import {test} from "node:test";
import assert from "node:assert/strict";
import {parseVoiceIntent,wavFromPcm} from "./src/index.ts";

test("Thai and English spoken requests route to a song search",()=>{
  assert.deepEqual(parseVoiceIntent("Hey Nexa, play Blinding Lights"),{action:"play",query:"Blinding Lights"});
  assert.deepEqual(parseVoiceIntent("เปิดเพลง แสงสุดท้าย"),{action:"play",query:"แสงสุดท้าย"});
  assert.deepEqual(parseVoiceIntent("Hey Nexa, skip"),{action:"skip"});
});
test("PCM becomes a valid 48 kHz stereo WAV payload",()=>{
  const wav = wavFromPcm(Buffer.alloc(48000*4));
  assert.equal(wav.toString("ascii",0,4),"RIFF");
  assert.equal(wav.toString("ascii",8,12),"WAVE");
  assert.equal(wav.readUInt32LE(24),48000);
  assert.equal(wav.readUInt16LE(22),2);
  assert.equal(wav.readUInt32LE(40),48000*4);
});
