// Orthographic terminal renderer with perspective, a depth buffer and a glyph atlas.
// All coordinates for the flowers are in world space. Y points up, Z towards the viewer.
(() => {
  'use strict';
  const {sin, cos, PI, pow, min, abs, floor} = Math;
  const TAU = 2 * PI, W = 108, H = 89, SIZE = W * H;
  const clamp = x => Math.max(0, Math.min(1, x));
  const mix = (a,b,t) => a+(b-a)*t;
  function smooth(a,b,t) {
    t = clamp((t-a)/(b-a));
    return t*t*(3-2*t);
  }
  function random(seed) {
    return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  }

  // Every palette is a set of stops, from the deepest shadow to the specular edge.
  const swatches = [
    '370417 980434 e90a44 ff1655 ff3e74 ff79a0 ffbad1 fff3f1', // crimson
    '340218 8c0b35 d6104b fd1e60 ff427a ff75a1 ffb4cc ffe5ee', // cool pink
    '2d0310 7f0b20 d7092d fa1736 ff345e ff6384 ffa7bc fff2ec', // warm pink
    '0b1c16 17422a 33704a 5da56a 93d88a c0ffc0', // green
    '071d1d 124736 287057 4da482 7ed7a0 bff6d2', // emerald
    '371e2b 84475b c2829d e7b1c4 f4d9e3 fff1f4 ffffff', // lilies
    '37222a 875563 c58881 e7bbae ffe4db fff9ee ffffff',
    '653314 c76019 f99730 ffc368 ffe2a3 fff7cc', // stamens
    '2d1927 613b49 9a6c76 cb9691 edb7ac ffdcd0 fff6ec', // wrapping
    '362432 584049 836875 b69da5 ddbecc f8dadd fff7f4',
    '3b1828 742b41 b23d60 e46282 fc95ad ffc2cc ffe5e7', // satin
    '301c12 6a4330 a7784f deb184 ffe3bd fff6ec',
  ];
  const palette = swatches.flatMap(line => {
    const stops = line.split(' ').map(str => str.match(/../g).map(s=>parseInt(s,16)));
    return Array.from({length:24},(_,i) => {
      const t = i*(stops.length-1)/23, j = floor(t);
      return stops[j].map((v,k) => Math.round(mix(v, stops[min(j+1,stops.length-1)][k],t-j)));
    });
  });
  const letters = 'СИЯЮЩИЕЛИЛИИМЕЧТАТЬЛЮБИТЬЦВЕСТИ';
  const roseLetters = 'РОЗАНЕЖНОСТЬЛЮБИТЬМЕЧТАТЬСИЯТЬЦВЕСТИ';
  const alphabet = Array.from(new Set(letters+roseLetters));
  const cw=26, ch=28, rows=92;
  function atlas(colours) {
    const sprite=document.createElement('canvas');
    const pageW=alphabet.length*cw, pages=Math.ceil(colours.length/rows);
    sprite.width=pageW*pages; sprite.height=ch*rows;
    // Rasterize each letter once, then tint a copy of that mask per palette entry.
    const mask=document.createElement('canvas');
    mask.width=pageW; mask.height=ch;
    const glyph=mask.getContext('2d');
    glyph.font='bold 14px "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace';
    glyph.textAlign='center'; glyph.textBaseline='alphabetic';
    glyph.fillStyle='#fff'; glyph.shadowColor='rgba(255,255,255,.76)'; glyph.shadowBlur=7;
    for(let j=0;j<alphabet.length;j++) glyph.fillText(alphabet[j],j*cw+13,19,9.3);
    const c=sprite.getContext('2d');
    for(let i=0;i<colours.length;i++)c.drawImage(mask,floor(i/rows)*pageW,(i%rows)*ch);
    c.globalCompositeOperation='source-atop';
    for(let i=0;i<colours.length;i++){
      c.fillStyle='rgb('+colours[i].join(',')+')';
      c.fillRect(floor(i/rows)*pageW,(i%rows)*ch,pageW,ch);
    }
    return {sprite,pageW};
  }

  class Cloud {
    constructor(rng) { this.rng=rng; this.batches=[]; }
    layer(start=0,end=0,wrap=false) {
      this.batch={start,end,wrap,data:[]};
      this.batches.push(this.batch);
    }
    dot(x,y,z,shade,value,folded,arch=0) {
      const v=folded || [x,y,z];
      this.batch.data.push(x,y,z,v[0],v[1],v[2],shade,value,this.rng(),this.rng(),arch);
    }
    finish(){
      for (const b of this.batches) b.data = new Float32Array(b.data);
      return this.batches;
    }
  }

  // A rose petal is a curved fan. Its free edge twists forward at one end and
  // tucks under the next petal at the other. The guard petals unfurl first.
  function rose(stem){
    const rng=random(273), cloud=new Cloud(rng);
    const scale=stem? 0.78:1, centre=stem? 0.41:-.43;
    if(stem){
      cloud.layer();
      stalk(cloud,[.06,-1.34,.04],[0,centre+.05,0],.033,.065);
      for(const [a,y,length,rise] of [[-.95,-.70,.57,.45],[1.44,-.38,.63,.36],[3.7,-.11,.52,.33],[1.96,-1.10,.38,.31]]){
        leaf(cloud,[.035,y,0],a,length,rise,.165,true);
      }
      for(let k=0;k<6;k++){
        const a=k*TAU/6;
        leaf(cloud,[0,centre-.04,0],a,.37,.11,.07,false);
      }
    }
    const rings = [
      // Count, radius, half angle, rotation, height, first bend, last bend
      [5,1.005,.90,.38,.34, .6,16.9],
      [5,.852,.93,1.12,.47, 2.3,20.1],
      [4,.67,1.05,1.79,.58, 4.8,22.4],
      [3,.498,1.37,2.61,.67, 7.6,25.9],
      [3,.37,1.39,3.6,.74, 10.1,28.2],
      [2,.249,2.06,5.28,.78, 13.3,30.1],
      [2,.15,2.07,6.7,.815,15.2,31.0],
      [2,.069,2.38,8.0,.84,17.4,31.5]
    ];
    rings.forEach(([count,R,arc,offset,h,start,end],ring)=>{
      for(let p=0;p<count;p++){
        const A=offset+TAU*p/count + .18*(rng()-.5);
        const size=R*(.965+.07*rng()), phase=rng()*TAU, shade=(p+ring)%3;
        const delay=(p/count)*1.25+rng()*.49;
        cloud.layer(start+delay, end+delay);
        const nv=stem?30:46, nu=Math.ceil((stem?43:68)*arc*size+16);
        for(let i=0;i<=nv;i++){
          const v=i/nv, lip=pow(v,5), fold=pow(v,3);
          for(let j=0;j<=nu;j++){
            const u=2*j/nu-1, side=u*u;
            const ruffle=.043*sin(6*u+phase)+.014*cos(14*u+3*phase)-.026*cos(3*u);
            const theta=A+arc*(u*(.68+.32*v)+.56*(1-v))+.18*(1-v);
            const radius=size*(.035+.965*v)*(.98-.271*side+.179*u+ruffle*fold*.68);
            const height=(h+(stem? 0.069*R:0))*sin(1.48*v)+(-.055*side-.119*u-.035*(1-side)+ruffle*.6)*fold
              +.08*(1-R)*v-.035*lip*R+.022*sin(4*u+phase)*v;
            // Initially petals curve up around the heart of a teardrop-shaped bud.
            const closedR=(.059+.295*sin(3.045*v)+.039*v)*pow(R,.57)*(.98-.13*side+.06*u);
            const closedA=A+arc*(u+.62*(1-v))+.48*(1-v);
            const closedY=v*(.899-.084*R-.082*side+.037*sin(3*u+phase))+.055*sin(PI*v);
            const edge=pow(1-abs(u),.3);
            let ink=.012+.42*v*v+.38*lip+.085*(1-edge)+.067*sin(4*u+phase+v)
              +.06*cos(theta+.8)+.04*cos(7*u+v+phase);
            ink+=.065*Math.exp(-((v-.96)**2)/.00078)+.015*sin(29*u+phase);
            ink=1.34*(ink-.211);
            cloud.dot(scale*radius*sin(theta), centre+scale*height,scale*radius*cos(theta),
              shade,ink,[scale*closedR*sin(closedA),centre+scale*closedY,scale*closedR*cos(closedA)],
              scale*.18*v*R);
          }
        }
      }
    });
    return cloud.finish();
  }
  function stalk(c,from,to,r,bend,bundled=false){
    const steps=Math.ceil(90*(to[1]-from[1]));
    for(let i=0;i<=steps;i++){
      const t=i/steps;
      for(let j=0;j<9;j++){
        const a=j*TAU/9;
        const spread=bundled?smooth(.36,1,t):t;
        c.dot(mix(from[0],to[0],spread)+r*cos(a)+bend*sin(t*TAU),mix(from[1],to[1],t),
          mix(from[2],to[2],spread)+r*sin(a),3,.39+.26*sin(a)+.11*t);
      }
    }
  }
  function leaf(c,origin,a,L,rise,width,serrated){
    const steps=Math.ceil(64*(L+rise));
    for(let i=0;i<=steps;i++){
      const t=i/steps, curve=sin(PI*t);
      for(let j=-10;j<=10;j++){
        const u=j/10, v=width*pow(curve,.85)*u*(serrated?1+.045*cos(t*PI*32):1);
        const r=L*(.5*t+.5*t*t), y=t*rise+.22*L*curve+v*(.83-t)-.32*abs(v);
        c.dot(origin[0]+r*sin(a)+v*cos(a),origin[1]+y,origin[2]+r*cos(a)-v*sin(a),u<0?4:3,
          .34+.30*t+.11*sin(a)+.10*u+(j===0? 0.28:0)+.03*cos(t*49+abs(u)*3));
      }
    }
  }

  function lily(c,x,y,z,dir,tilt,size) {
    const a=sin(dir),b=cos(dir),st=sin(tilt),ct=cos(tilt);
    function tuft(r,u,h,m,v) {
      c.dot(x+size*((r*ct+h*st)*a+u*b),y+size*(h*ct-r*st),
        z+size*((r*ct+h*st)*b-u*a),m,v);
    }
    for(let k=0;k<6;k++){
      c.layer();
      const angle=k*TAU/6+dir*.38, ca=cos(angle),sa=sin(angle);
      const hue=c.rng()>.68?6:5;
      for(let j=0;j<=38;j++){
        const t=j/38, rad=.455*pow(t,1.25), w=.125*pow(sin(PI*t),.64);
        for(let i=-9;i<=9;i++){
          const u=i/9;
          const h=.412*sin(t*2.35)-.126*pow(t,5)+.058*u*u*sin(PI*t)+.024*sin(u*3+angle)*t;
          const l=.055+.68*t+.208*abs(u)+.21*cos(t*3+angle+dir)+.094*cos(u*PI*2);
          tuft(rad*ca+u*w*sa,rad*sa-u*w*ca,h,hue,t<.5 && c.rng()<.08?l-.21:l);
        }
      }
      for(let j=0;j<22;j++){
        const f=j/21;
        tuft(.137*ca*f,.137*sa*f,.475*f,7,.53+.3*f);
        if(j>17) {
          const R=.139+.023*(j-19);
          tuft(R*ca,R*sa,.486,7,.36);
          tuft(R*ca+.023*sa,R*sa-.023*ca,.49,7,.69);
        }
      }
    }
  }
  function bouquet() {
    const c=new Cloud(random(591));
    c.layer();
    for(let k=0;k<8;k++){
      const angle=k*TAU/7, R=k===7? 0.03:.58;
      const x=R*sin(angle),z=R*cos(angle),y=k===7? 0.878:.62+.087*sin(3*angle);
      stalk(c,[x*.18,-1.35,z*.18],[x,y,z],.028,.04,true);
      lily(c,x,y,z,angle,k===7? 0.11:.725+.078*cos(angle*2),k===7?1.11:.941+.074*cos(angle*3));
      leaf(c,[x*.33,-.18,z*.33],angle+.15,.66,.85,.115);
      leaf(c,[x*.25,-.31,z*.25],angle-.34,.54,.88,.078);
    }
    // Pleated double paper sheets. Each panel has an offset apex, angled
    // folded edges and a different front/back tint. Open at the top.
    for(let layer=0;layer<2;layer++){
      for(let k=0;k<8;k++){
        const A=k*TAU/8+.15+layer*.42;
        c.layer(12.45+.12*k,15.3+layer+.13*k,true);
        for(let j=0;j<=52;j++){
          const u=j/52, a=A+(u-.5)*1.025;
          const top=.24-.22*cos(a)+.048*sin(3*A)+.15*(1-2*abs(u-.62))-.14*layer;
          for(let i=0;i<=60;i++){
            const v=i/60;
            const r=.189+(.56+.08*layer+.032*cos(a*3))*pow(v,1.26)
              +.054*(u-.5)*v+.043*pow(v,3)*sin(3*PI*u+A);
            const y=mix(-.64,top,v);
            let lum=.265+.18*v+.18*sin(a-.55)+.22*sin(PI*u*3+.4)+.13*(1-u);
            if(i>=59 || j<2) lum=.93;
            c.dot(r*sin(a),y,r*cos(a),layer===0?9:(k%2?8:11),lum);
          }
        }
      }
    }
    c.layer(12.1,15,true);
    for(let j=0;j<142;j++){
      const a=j*TAU/142;
      for(let i=0;i<=38;i++){
        const v=i/38, r=.165+v*(.14+.047*sin(8*a));
        c.dot(r*sin(a),-.59-v*(.48+.071*sin(5*a)),r*cos(a),8,i===38? 0.93:.45+.16*cos(a*8));
      }
      for(let i=0;i<11;i++) c.dot(.218*sin(a),-.662+.012*i,.218*cos(a),10,.56+.42*sin(i*.32));
    }
    // A satin bow with curled loops and notched tails.
    for(const side of [-1,1]){
      c.layer(15,17.4,true);
      for(let i=0;i<=65;i++){
        const t=i/65;
        for(let j=-7;j<=7;j++){
          const u=j/7;
          const x=side*(.04+(.404+.058*u)*sin(PI*t));
          const y=-.616+.12*sin(t*TAU)+.097*sin(t*PI)+.085*u*cos(PI*t);
          c.dot(x,y,.228+.055*sin(PI*t)+.045*cos(PI*t)+.016*u,10,abs(j)===7? 0.99:.52+.31*sin(t*TAU+.36)+.125*u);
          const f=t*(1+.08*abs(u)+.065*u);
          c.dot(side*(.045+.32*f+.067*sin(PI*f*1.9)+.055*u),-.62-(side===1? 0.47:.54)*f,
            .224+.135*f+.04*cos(7*f)+.032*u,10,abs(j)===7? 0.97:.50+.33*cos(t*9)+.1*u);
        }
      }
    }
    c.layer(14.5,16.5,true);
    for(let i=0;i<380;i++) {
      const a=i/380*TAU, r=c.rng();
      c.dot(.095*sin(a)*r,-.595+.085*cos(a)*r,.31+.045*(1-r*r),10,.62+.24*r);
    }
    return c.finish();
  }
  function camera(kind,t) {
    if(kind==='lilies') {
      const top=smooth(23,32,t)-smooth(36,44,t);
      const ribbon=smooth(39,45.5,t)-smooth(46.4,53,t);
      return {
        yaw: (t-18)*.449 + .34*sin((t-18)*.469) - .45*sin((t-46)*.75)*ribbon,
        pitch: .185+.055*cos(t*.85)+top*1.235-.14*ribbon,
        center: .03+top*.57-ribbon*.38,
        zoom: 394+15*sin(t*.4)+top*37+ribbon*153
      };
    }
    if(kind==='stem') {
      const focus=smooth(3,14,t)-smooth(23,31,t);
      return {yaw:t*.173+.25*sin(t*.31), pitch:.19+.63*focus+.05*sin(t*.49)+.215*smooth(22,31,t),
        center:-.034+.69*focus,zoom:419+143*focus};
    }
    return {yaw:.26+.025*t+.045*sin(t*.28),pitch:1.485+.079*sin(t*.14-1),
      center:.38+.07*cos(.2*t),zoom:892-398*smooth(0,20,t)+16*sin(.26*t)};
  }
  function create(canvas,kind,samples) {
    const isLily=kind==='lilies', stem=kind==='stem', end=isLily?60:36;
    const c=canvas.getContext('2d',{alpha:false});
    const names=isLily?letters:roseLetters;
    const raw=samples?atob(samples.pixels):'';
    const {sprite,pageW}=atlas(samples?palette.concat(samples.palette):palette);
    const cloud=isLily?bouquet():rose(stem);
    const inks=new Int16Array(SIZE), depth=new Float32Array(SIZE), seed=new Float32Array(SIZE);
    const r=random(1276);
    for(let i=0;i<SIZE;i++) seed[i]=r();
    const petalIds=new Uint8Array(SIZE);
    const chars=Array.from(names,s=>alphabet.indexOf(s)*cw);
    const dust=Array.from({length:96},()=>[r(),r(),r(),r()]);
    function glow(x,y,ink,shift) {
      const letter=(x+3*y+shift+(isLily?0:((y*29)%17)*7))%chars.length;
      const sx=(floor(ink/rows)*pageW)+chars[letter];
      c.drawImage(sprite,sx,(ink%rows)*ch,cw,ch,x*10-8,y*14-5,cw,ch);
    }
    function sampleFrame(t) {
      const frame=min(samples.offsets.length-2, floor(t*samples.fps));
      let i=0;
      for(let p=samples.offsets[frame], last=samples.offsets[frame+1];p<last;){
        const count=raw.charCodeAt(p++);
        if(count<128) i+=1+count;
        else for(let j=0;j<count-127;j++) inks[i++]=palette.length+raw.charCodeAt(p++);
      }
    }
    function project(t,fade) {
      const {yaw,pitch,center,zoom}=camera(kind,t);
      const ca=cos(yaw), sa=sin(yaw), cp=cos(pitch), sp=sin(pitch);
      const sway=sin(t*.72)*.021;
      const scale=zoom*(isLily&&!samples? 0.06+.94*smooth(0,2.1,t):1);
      depth.fill(-20);
      let cur=0;
      petalIds.fill(0);
      for(const batch of cloud) {
        cur++;
        const {start,end:finish,wrap,data}=batch;
        if(t<start && wrap) continue;
        const f=finish?smooth(start,finish,t):1, inv=1-f, bend=4*f*inv;
        const transition=wrap?f:1;
        for(let i=0;i<data.length;i+=11) {
          const hash=data[i+8];
          if(hash>transition) continue;
          let y=data[i+1]*f+data[i+4]*inv+data[i+10]*bend;
          let x=data[i]*f+data[i+3]*inv+sway*(y+.95);
          let z=data[i+2]*f+data[i+5]*inv;
          if(wrap && inv) y-=inv*.42;
          const horizontal=ca*x+sa*z;
          const front=ca*z-sa*x;
          const dist=front*cp+(y-center)*sp;
          const k=scale/(1-dist*.101);
          const cx=floor((horizontal*k+540)/10), cy=floor((620-((y-center)*cp-front*sp)*k)/14);
          if(cx<0 || cx>=W || cy<0 || cy>=H) continue;
          const id=cy*W+cx;
          if(isLily && !wrap && seed[id]>fade) continue;
          if(depth[id]>dist) continue;
          depth[id]=dist;
          const mat=data[i+6];
          let lum=data[i+7]+(data[i+9]-.5)*(isLily? 0.33:.116);
          if(mat<3) {petalIds[id]=cur; lum+=.028*(front-horizontal)+.088*inv;
            if(stem)lum+=.066*inv;}
          else {petalIds[id]=(mat===5||mat===6||mat>=8)?cur:0;lum+=(dist-horizontal)*.077;}
          const strength=mat<3? 0.945:(wrap? 0.79:(mat<5? 0.83:.77));
          if(seed[id]>strength+.30*lum-.16) {inks[id]=-1; continue;}
          inks[id]=mat*24+Math.round(23*clamp(lum));
        }
      }
    }
    function draw(t) {
      c.globalAlpha=1;
      c.fillStyle='#000'; c.fillRect(0,0,1080,1246);
      inks.fill(-1);
      const fade=isLily&&samples?smooth(12.05,15.8,t):1;
      if(fade<1){
        sampleFrame(t*.86);
        if(fade>0)for(let i=0;i<SIZE;i++)if(seed[i]<fade)inks[i]=-1;
      }
      if(fade>0) project(t,fade);
      if(fade>0){
        // Contact shadows: neighbouring curled edges darken only the petal behind them.
        const near=[-1,1,-W,W],far=[-2,2,-2*W,2*W,-W-1,-W+1,W-1,W+1];
        for(let i=0;i<SIZE;i++){
          if(!petalIds[i] || inks[i]<0)continue;
          let shadow=0, rim=0;
          for(let k=0;k<4;k++){
            const j=i+near[k];
            if(petalIds[j]===petalIds[i]) continue;
            if(petalIds[j] && depth[j]>depth[i]+.019) shadow=1;
            if(!petalIds[j] || depth[j]<depth[i]-.033) rim=1;
          }
          if(!isLily && !shadow)for(let k=0;k<8;k++){
            const j=i+far[k];
            if(petalIds[j] && petalIds[j]!==petalIds[i] && depth[j]>depth[i]+.031)shadow=.55;
          }
          const m=inks[i]-(inks[i]%24);
          const tone=inks[i]-m;
          if(isLily) {
            inks[i]=m+Math.round(min(23,(tone+rim*3.1)*(1-.84*shadow)));
          } else {
            inks[i]=shadow===1? -1 : m+Math.round(min(23,(tone+rim*2.7)*(1-shadow*.84)));
          }
        }
      }
      const disappearing=smooth(end-3,end,t);
      const shift=floor(t*3);
      if(fade>0) {
        c.globalAlpha=fade*(1-disappearing)*smooth(0,3,t);
        for(const [a,b,d,f] of dust) {
          const x=floor(((a+.026*sin(t*.34+TAU*b)+1)%1)*W);
          const y=floor(((b+2-t*(.008+d*.016))%1)*H);
          if(inks[y*W+x]>=0) continue;
          const glint=pow(.5+.5*sin(t*.93+f*46),2);
          const level=floor((isLily?20:14)*glint);
          if(level>2) glow(x,y,level+(isLily?120:24),shift);
        }
      }
      const alpha=smooth(-.04,.8,t)*(1-smooth(end-1.6,end,t));
      c.globalAlpha=alpha;
      for(let i=0;i<SIZE;i++){
        const color=inks[i];
        if(color<0) continue;
        let x=i%W, y=floor(i/W);
        if(disappearing>0){
          const a=seed[i]*TAU, u=seed[(i+349)%SIZE], v=seed[(i+749)%SIZE];
          const release=smooth(u*.32,.7+.3*u,disappearing);
          x+=Math.round((x-54)*release*.6+cos(a)*(8+v*34)*release);
          y+=Math.round((y-42)*release*.7+(sin(a)*21-14)*release+16*release*release);
          c.globalAlpha=alpha*(1-release*.88);
        }
        glow(x,y,color,shift);
      }
      c.globalAlpha=1;
    }
    return {draw,end};
  }
  window.FlowerModel={create};
})();
