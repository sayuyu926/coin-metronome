/* Local worker: PCM arrives only from the capture session; no network/upload. */
'use strict';
importScripts('analysis-v2.js');
self.onmessage=async event=>{
  const {id,samples,sr,lead}=event.data||{};
  try {
    const result=await self.RhythmAnalysis.estimate(samples,sr,{lead});
    self.postMessage({id,result});
  } catch(error){self.postMessage({id,error:String(error?.message||error)});}
};
