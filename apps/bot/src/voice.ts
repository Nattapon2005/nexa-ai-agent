import prism from "prism-media";
import { EndBehaviorType, type VoiceReceiver } from "@discordjs/voice";

const MAX_BYTES = 48000 * 2 * 2 * 10;

export function captureNextUtterance(receiver: VoiceReceiver, userId: string): Promise<Buffer> {
  return new Promise((resolve,reject) => {
    let done = false;
    let encoded: ReturnType<VoiceReceiver["subscribe"]> | undefined;
    let decoder: prism.opus.Decoder | undefined;
    const chunks: Buffer[] = [];
    let size = 0;
    const finish = (error?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      receiver.speaking.off("start",onStart);
      encoded?.destroy();
      decoder?.destroy();
      if (error) reject(error);
      else if (size < 48000) reject(new Error("Speech was too short. Try again."));
      else resolve(Buffer.concat(chunks,size));
    };
    const onStart = (speakerId: string) => {
      if (speakerId !== userId || encoded) return;
      encoded = receiver.subscribe(userId,{end:{behavior:EndBehaviorType.AfterSilence,duration:650}});
      decoder = new prism.opus.Decoder({rate:48000,channels:2,frameSize:960});
      decoder.on("data",(chunk:Buffer) => { if (size + chunk.length > MAX_BYTES) {finish();return;} chunks.push(chunk);size += chunk.length; });
      decoder.on("end",() => finish());
      decoder.on("error",(error:Error) => finish(error));
      encoded.on("error",(error:Error) => finish(error));
      encoded.pipe(decoder);
    };
    const timeout = setTimeout(() => finish(new Error("No speech detected within 12 seconds.")),12000);
    receiver.speaking.on("start",onStart);
  });
}
