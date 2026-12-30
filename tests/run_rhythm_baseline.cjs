/* Baseline test of the actual analysis core using generated PCM test signals.
   Run: node tests/run_rhythm_baseline.cjs /tmp/coin-metronome-rhythm
   This bypasses web decoding/capture/Worker; always test the live UI separately. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { analyzeTrack } = require(path.resolve(__dirname,'../analysis-v2.js'));

function readPcm16Mono(wavPath) {
  const data = fs.readFileSync(wavPath);
  assert.equal(data.toString('ascii',0,4),'RIFF');
  assert.equal(data.toString('ascii',8,12),'WAVE');
  let sr, samples;
  for (let i=12;i+8<=data.length;) {
    const name=data.toString('ascii',i,i+4), size=data.readUInt32LE(i+4), off=i+8;
    assert(off+size<=data.length,'Invalid WAV chunk length');
    if(name==='fmt ') {
      assert.equal(data.readUInt16LE(off),1,'Expected linear PCM');
      assert.equal(data.readUInt16LE(off+2),1,'Expected mono');
      sr=data.readUInt32LE(off+4);
      assert.equal(data.readUInt16LE(off+14),16,'Expected 16-bit samples');
    } else if(name==='data') {
      samples=new Float32Array(size/2);
      for(let j=0;j<samples.length;j++) samples[j]=data.readInt16LE(off+j*2)/32768;
    }
    i=off+size+(size%2);
  }
  assert(sr && samples?.length,'Missing WAV format or samples');
  return {samples,sr};
}

(async()=>{
  const dir=path.resolve(process.argv[2]||'rhythm-fixtures');
  const manifest=JSON.parse(fs.readFileSync(path.join(dir,'ground_truth.json'),'utf8'));
  const report=[];
  for(const item of manifest.cases) {
    const {samples,sr}=readPcm16Mono(path.join(dir,item.file));
    const start=performance.now();
    const result=await analyzeTrack(samples,sr);
    const sections=result.sections.map(({start,end,bpm,meter,unit,confidence,meterConfidence,anchor}) =>
      ({start,end,bpm,meter,unit,confidence,meterConfidence,anchor}));
    assert(sections.length>0,'No analysis sections returned');
    assert(Math.abs(result.duration-item.duration)<.02,'Detected duration mismatch');
    assert(sections.every(s=>Number.isFinite(s.start)&&Number.isFinite(s.end)&&s.end>=s.start),'Invalid section boundary');
    if(item.file==='silence.wav') assert.equal(result.bpm,null,'Silence must not report reliable BPM');
    report.push({file:item.file,elapsed_ms:Math.round(performance.now()-start),
      expected_segments:item.expected_segments,
      detected:{bpm:result.bpm,meter:result.meter,unit:result.unit,
        confidence:result.confidence,meterConfidence:result.meterConfidence,
        sections,beats:result.beats.length}});
  }
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
})().catch(e=>{console.error(e);process.exitCode=1;});
