"""scene.js = the public beta's shared/scene.js (0.1.7) with the new sheets drawn in. python3 tools/patch-scene.py <shared/scene.js>"""
import os,sys
s=open(sys.argv[1],encoding='utf-8').read()
def rep(a,b):
  global s
  assert s.count(a)==1,(s.count(a),a);s=s.replace(a,b)
rep("/* 場景：","/* 試看版：由公測版 0.1.7 的 scene.js 加上角色與同伴逐格圖（tools/patch-scene.py）。 場景：")
rep("zoom=Math.max(w<700?.75:1,","zoom=Math.max(1,")
rep("if(ks.length>8)delete sprites","if(ks.length>24)delete sprites")
rep("if(q>0&&q<3)D+=q*sp","if(q>-3&&q<3)D+=q*sp")
# s.hop false: nobody jumps, so every step lands on its beat; what is collected hangs low enough to be reached
rep("coinY=v=>G-(v==3?176:v==2?116:84)","hop=s.hop!==false,coinY=v=>G-(hop?(v==3?176:v==2?116:84):(v==3?104:v==2?92:84)),noteY=v=>hop?(v==3?-150:v==2?-112:-96):(v==3?-104:v==2?-98:-92)")
rep("w=v==3?-150:v==2?-112:-96;","w=noteY(v);")
rep("y:s.items=='note'?G-(v==3?150:112):coinY(v)","y:s.items=='note'?G-(hop?(v==3?150:112):100):coinY(v)")
rep("if(!s.on||s.calm)return 0;let u=0;","if(!s.on||s.calm||!hop)return 0;let u=0;")
# characters: s.frame is chosen once per picture by the caller and is the same for every layer
rep("const shadow=(x,w,u)=>","""const gs=s.on&&s.garment&&!pose?.front?s.garment.map(n=>sheet(n,lt,lk)):null,worn=!!gs&&gs.every(Boolean);
      const shadow=(x,w,u)=>""")
rep("if(s.on)g.drawImage(ch,cellX*128,0,128,128,px,py,128,128);","if(worn){const gy=Math.round(G-148-Math.max(up,pose?.hop||0)),k=s.frame;for(const q of gs)g.drawImage(q,k%16*160,(k>>4)*160,160,160,hx-80,gy,160,160)}else if(s.on)g.drawImage(ch,cellX*128,0,128,128,px,py,128,128);")
# companions: anchor (64,94), no extra bounce; a missing layer falls back to the finished picture, a missing picture to the old five frames
rep("if(s.pet!='none'){","""const pets=s.pet!='none'&&s.petArt?s.petArt.map(n=>sheet(n,lt,lk)):null,petArt=pets&&(pets.every(Boolean)?pets:[sheet(s.petFull,lt,lk)]);
      if(petArt&&petArt[0]){const k=s.petFrame,qx=hx-118;shadow(qx,s.on&&s.bpm>=190?44:34,0);for(const q of petArt)g.drawImage(q,k%16*128,(k>>4)*96,128,96,qx-64,G-94,128,96)}
      else if(s.pet!='none'){""")
open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),'scene.js'),'w',encoding='utf-8').write(s)
