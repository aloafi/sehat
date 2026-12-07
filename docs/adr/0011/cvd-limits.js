const c=require("culori");const dE=c.differenceEuclidean("oklab");
const sim=[x=>x,c.filterDeficiencyDeuter(1),c.filterDeficiencyProt(1),c.filterDeficiencyTrit(1)];
const W=(a,b)=>Math.min(...sim.map(f=>dE(f(a),f(b))));
const col=(h,l,C=0.10)=>({mode:"oklch",l,c:C,h});
const H=[250,195,150,85,55,20,320,280];
// worst pair in V5 first five
const o=[250,85,195,55,280];let w=[];for(let i=0;i<5;i++)for(let j=i+1;j<5;j++)w.push([o[i]+"-"+o[j],+W(col(o[i],.72),col(o[j],.72)).toFixed(3)]);
console.log("V5 first5 pairs",w.sort((a,b)=>a[1]-b[1]).slice(0,4));
// best 5-subset at L=.72 C=.10 (all pairs)
const comb=(a,k,s=0,cur=[],out=[])=>{if(cur.length===k){out.push([...cur]);return out}for(let i=s;i<a.length;i++){cur.push(a[i]);comb(a,k,i+1,cur,out);cur.pop()}return out};
let best={m:0};for(const s of comb(H,5)){let m=9;for(let i=0;i<5;i++)for(let j=i+1;j<5;j++)m=Math.min(m,W(col(s[i],.72),col(s[j],.72)));if(m>best.m)best={m,s}}
console.log("best 5 at same L", best.s, best.m.toFixed(3));
// allow L in {0.68,0.72,0.76} per colour
const Ls=[.68,.72,.76];let b2={m:0};
for(const s of comb(H,5)){const rec=(i,ls)=>{if(i===5){let m=9;for(let a=0;a<5;a++)for(let b=a+1;b<5;b++)m=Math.min(m,W(col(s[a],ls[a]),col(s[b],ls[b])));if(m>b2.m)b2={m,s,ls:[...ls]};return}for(const L of Ls){ls.push(L);rec(i+1,ls);ls.pop()}};rec(0,[])}
console.log("best 5 with L∈.68/.72/.76",b2.s,b2.ls,b2.m.toFixed(3));
// how many colours can be pairwise >=0.08 at same L, C=.10?
for(let k=2;k<=5;k++){let bb=0,bs;for(const s of comb(H,k)){let m=9;for(let i=0;i<k;i++)for(let j=i+1;j<k;j++)m=Math.min(m,W(col(s[i],.72),col(s[j],.72)));if(m>bb){bb=m;bs=s}}console.log("k="+k,bs,bb.toFixed(3))}
// minimal L fixes
const P=c.parse;const wc=(a,b)=>c.wcagContrast(a,b);
for(let L=0.60;L<0.70;L+=0.005){const m=col(255,L,0.02);if(wc(m,P("oklch(0.26 0.03 255)"))>=4.5){console.log("dark muted L>=",L.toFixed(3),wc(m,P("oklch(0.26 0.03 255)")).toFixed(2),wc(m,P("oklch(0.19 0.025 255)")).toFixed(2));break}}
for(let L=0.22;L<0.40;L+=0.005){const t=col(255,L,0.02);const r=["oklch(0.985 0.003 255)","oklch(1 0 0)","oklch(0.965 0.005 255)"].map(s=>wc(t,P(s)));if(Math.max(...r)<=15){console.log("light primary L>=",L.toFixed(3),r.map(x=>x.toFixed(2)));break}}
// light status: in gamut and >=4.5 vs bg/base, highest L within 0.50–0.60, C<=0.16
for(const [n,h] of [["positive",155],["positive-strong",160],["warning",75],["alert",50],["critical",25]]){let ok=null;for(let L=0.60;L>=0.45;L-=0.005){for(let C=0.16;C>=0.08;C-=0.005){const x=col(h,L,C);if(c.inGamut("rgb")(x)&&wc(x,P("oklch(0.985 0.003 255)"))>=4.5){ok=[L.toFixed(3),C.toFixed(3),c.formatHex(x),wc(x,P("oklch(0.985 0.003 255)")).toFixed(2)];break}}if(ok)break}console.log("light",n,ok)}
