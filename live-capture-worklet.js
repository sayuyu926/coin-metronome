/* Downmix capture input and send short PCM blocks to the page. No playback. */
'use strict';
class RhythmCapture extends AudioWorkletProcessor {
  constructor(){super();this.chunk=new Float32Array(2048);this.offset=0;}
  process(inputs){
    const channels=inputs[0];
    if(!channels?.length)return true;
    const n=channels[0].length;
    for(let i=0;i<n;i++){
      let mono=0;for(const c of channels)mono+=c[i]||0;
      this.chunk[this.offset++]=mono/channels.length;
      if(this.offset===this.chunk.length){
        const samples=this.chunk;
        this.port.postMessage({samples,endContextTime:(currentFrame+i+1)/sampleRate},[samples.buffer]);
        this.chunk=new Float32Array(2048);this.offset=0;
      }
    }
    return true;
  }
}
registerProcessor('rhythm-capture-v2',RhythmCapture);
