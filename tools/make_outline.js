const topo=require('topojson-client');
const w=require('world-atlas/countries-10m.json');
const fc=topo.feature(w,w.objects.countries);
const ie=fc.features.find(f=>f.id==='372'), uk=fc.features.find(f=>f.id==='826');
const polys=[];
const add=g=>{(g.type==='Polygon'?[g.coordinates]:g.coordinates).forEach(p=>polys.push(p[0]));};
add(ie.geometry);
const ukp=uk.geometry.type==='Polygon'?[uk.geometry.coordinates]:uk.geometry.coordinates;
ukp.forEach(p=>{const r=p[0];const mx=Math.max(...r.map(c=>c[0]));const my=Math.min(...r.map(c=>c[1]));if(mx<-5.3&&my>53.9)polys.push(r)});
const K=Math.cos(53.5*Math.PI/180), L0=-10.7, T0=55.45, S=100;
const P=([lo,la])=>[((lo-L0)*K*S),((T0-la)*S)];
let d='',n=0;
for(const r of polys){const pts=r.map(P);if(pts.length<8)continue;let last=null,s='';for(const [x,y] of pts){const q=[x.toFixed(1),y.toFixed(1)];if(last&&Math.hypot(x-last[0],y-last[1])<0.6)continue;s+=(s?'L':'M')+q[0]+' '+q[1];last=[x,y];n++}d+=s+'Z'}
const W=(( -5.35-L0)*K*S), H=((T0-51.35)*S);
require('fs').writeFileSync('path.txt',d);
console.log(polys.length,n,d.length,W.toFixed(1),H.toFixed(1));
