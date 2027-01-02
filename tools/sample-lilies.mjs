// Optional authoring tool. Convert the provided reference's terminal grid to
// sparse lighting samples. Ignores the entire chat, code window, caption and sound.
// Usage: node tools/sample-lilies.mjs path/to/original.mp4
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

if (!process.argv[2]) throw Error('Укажите исходный ролик 1080 × 1726.');
const ffmpeg = spawn('ffmpeg', ['-nostdin', '-loglevel', 'error', '-ss', '6.333333',
  '-i', process.argv[2], '-an', '-vf', 'crop=1080:1250:0:0', '-pix_fmt', 'rgb24',
  '-frames:v', '490', '-f', 'rawvideo', '-'], { stdio: ['ignore', 'pipe', 'inherit'] });
const width = 108, height = 89;
const individual = Buffer.alloc(1080 * 1250 * 3);
const data = [];
const offsets = [];
const hues = [
  [1,.99,.99], [1,.91,.94], [1,.82,.88], [1,.72,.81], [1,.63,.74],
  [1,.79,.51], [1,.63,.32], [1,.93,.71],
  [.57,1,.69], [.70,1,.72], [.51,1,.57], [.67,1,.85], [.83,1,.86],
  [.72,1,.53], [.80,.85,1], [.79,.79,.79]
];
const palette = hues.flatMap(rgb => Array.from({length: 16}, (_, k) =>
  rgb.map(v => Math.min(255, Math.round(v * (25 + k * 15.5))))));

function sample(buf, start) {
  let hi = 0, low = 255;
  for (let y = start; y < start + 11 * 3240; y += 3240) {
    for(let i=y; i<y+24; i+=3) {
      const v = Math.max(buf[i], buf[i+1], buf[i+2]);
      if (v>hi) hi=v;
      if (v<low) low=v;
    }
  }
  if (hi < 32 || hi - low < Math.max(22, hi*.47)) return -1;
  let r=0, g=0, b=0, n=0;
  for (let y=start; y<start+11*3240; y+=3240) {
    for(let i=y; i<y+24; i+=3) {
      if (Math.max(buf[i],buf[i+1],buf[i+2]) < hi*.72) continue;
      r+=buf[i]; g+=buf[i+1]; b+=buf[i+2]; n++;
    }
  }
  if (n<4) return -1;
  const scale = Math.max(r,g,b);
  const level = Math.min(15, Math.max(0, Math.round((scale/n*1.07 - 25)/15.5)));
  r/=scale; g/=scale; b/=scale;
  let suit=0, best=Infinity;
  for(let k=0;k<hues.length;k++) {
    const h=hues[k], d=(r-h[0])**2+(g-h[1])**2+(b-h[2])**2;
    if (d<best) {best=d; suit=k;}
  }
  return suit*16 + level;
}
function encode(buf) {
  offsets.push(data.length);
  let empty=0, total=0;
  // 0..127 represent a run of empty cells, 128..255 are run lengths for ink.
  let run=-1;
  for (let y=0;y<height;y++) {
    for(let x=0;x<width;x++) {
      const colour = sample(buf,((y*14+4)*1080+x*10+1)*3);
      if(colour<0) { empty++; run=-1; continue; }
      while(empty>0) { const step=Math.min(128,empty); data.push(step-1); empty-=step; }
      if(run<0 || data[run]===255) { run=data.length; data.push(128); }
      else data[run]++;
      data.push(colour);
      total++;
    }
  }
  if (offsets.length % 30 === 1) console.log(offsets.length - 1, total, 'glyphs');
}
let pos=0;
for await (const chunk of ffmpeg.stdout) {
  let off=0;
  while (off<chunk.length) {
    const copied=chunk.copy(individual,pos,off);
    off+=copied; pos+=copied;
    if (pos===individual.length) { encode(individual); pos=0; }
  }
}
if(offsets.length!==490) throw Error('Ожидалось 490 кадров.');
offsets.push(data.length);
const payload = {width,height, fps:30, palette, offsets, pixels:Buffer.from(data).toString('base64')};
writeFileSync(new URL('../web/lilies.js',import.meta.url),
  '// Light samples of the Cyrillic character grid, 108 × 89, 30 Hz. See tools/sample-lilies.mjs.\nwindow.lilyLight='+JSON.stringify(payload)+';\n');
