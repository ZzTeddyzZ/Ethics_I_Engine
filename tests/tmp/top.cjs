const fs=require('fs');const d='/tmp/prof/';const p=JSON.parse(fs.readFileSync(d+fs.readdirSync(d)[0]));const m=new Map(p.nodes.map(n=>[n.id,n]));const s={};
p.samples.forEach((x,i)=>{const n=m.get(x).callFrame;if(!/engine|havok|Havok|garbage|physics|Physics|core\//.test(n.url+n.functionName))return;const k=n.functionName+' '+n.url.split('/').pop().split('?')[0]+':'+n.lineNumber;s[k]=(s[k]||0)+p.timeDeltas[i]/1000});
console.log(Object.entries(s).sort((a,b)=>b[1]-a[1]).slice(0,16).map(([k,v])=>v.toFixed(0).padStart(6)+' ms  '+k).join('\n'));
