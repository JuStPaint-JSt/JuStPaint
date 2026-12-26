/* From vendor/bmp.js (scripts/build-libs.mjs); license: THIRD-PARTY-NOTICES.txt */
/**
 * Based on: https://github.com/shaozilee/bmp-js/blob/db2c466ca1869ddc09e4b2143404eb03ecd490db/lib/encoder.js
 * @author shaozilee
 * @author 1j01
 * @license MIT
 *
 * BMP format encoder, encodes 24bit, 8bit, 4bit, and 1bit BMP files.
 * Doesn't support compression.
 *
 */function encodeBMP(n,c=24){if(![1,4,8,24].includes(c))throw new Error(`not supported: ${c} bits per pixel`);const h=c/8,p=Math.ceil(n.width*h/4)*4,w=n.height*p,I=40,S=c<=8,T=2**c;let f,a,d=0;if(S){const r=UPNG.quantize(n.data,T);a=r.inds,f=r.plte.map(o=>o.est.q.map(i=>Math.round(i*255))),d=f.length}const C="BM",A=1,B=0,M=0,b=0,j=0,y=54+d*4,z=w+y,q=new ArrayBuffer(z),e=new DataView(q);let t=0;if(e.setUint8(t,C.charCodeAt(0)),t+=1,e.setUint8(t,C.charCodeAt(1)),t+=1,e.setUint32(t,z,!0),t+=4,t+=4,e.setUint32(t,y,!0),t+=4,e.setUint32(t,I,!0),t+=4,e.setInt32(t,n.width,!0),t+=4,e.setInt32(t,-n.height,!0),t+=4,e.setUint16(t,A,!0),t+=2,e.setUint16(t,c,!0),t+=2,e.setUint32(t,B,!0),t+=4,e.setUint32(t,w,!0),t+=4,e.setInt32(t,M,!0),t+=4,e.setInt32(t,b,!0),t+=4,e.setUint32(t,d,!0),t+=4,e.setUint32(t,j,!0),t+=4,f)for(const[r,o,i]of f)e.setUint8(t,i),t+=1,e.setUint8(t,o),t+=1,e.setUint8(t,r),t+=1,t+=1;const U=r=>a[r/4];let s=0;for(let r=0;r<n.height;r+=1)for(let o=0;o<n.width;){const i=t+r*p+o*h;if(c===1){let u=0;for(let l=0;l<8&&o+l<n.width;l+=1)u|=U(s)<<7-l,s+=4;e.setUint8(i,u),o+=8}else if(c===4){let u=0;for(let l=0;l<2&&o+l<n.width;l+=1)u|=U(s)<<4*(1-l),s+=4;e.setUint8(i,u),o+=2}else c===8?(e.setUint8(i,U(s)),s+=4,o+=1):(e.setUint8(i+2,n.data[s+0]),e.setUint8(i+1,n.data[s+1]),e.setUint8(i+0,n.data[s+2]),s+=4,o+=1)}return e.buffer}
