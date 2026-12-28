/* From vendor/os-gui/parse-theme.js (scripts/build-libs.mjs); license: THIRD-PARTY-NOTICES.txt */
function parseINIString(i){var t={section:/^\s*\[\s*([^\]]*)\s*\]\s*$/,param:/^\s*([^=]+?)\s*=\s*(.*?)\s*$/,comment:/^\s*;.*$/},r={},e=i.split(/[\r\n]+/),l=null;return e.forEach(function(o){if(!t.comment.test(o))if(t.param.test(o)){var a=o.match(t.param);l?r[l][a[1]]=a[2]:r[a[1]]=a[2]}else if(t.section.test(o)){var a=o.match(t.section);r[a[1]]={},l=a[1]}else o.length==0&&l&&(l=null)}),r}function renderThemeGraphics(i){var t=n=>typeof i.getPropertyValue=="function"?i.getPropertyValue(n):i[n],r=document.createElement("canvas");r.width=r.height=2;var e=r.getContext("2d");if(!e)return console.error("Failed to get 2d context for canvas to render theme graphics"),{};e.fillStyle=t("--ButtonFace"),e.fillRect(0,1,1,1),e.fillRect(1,0,1,1),e.fillStyle=t("--ButtonHilight"),e.fillRect(0,0,1,1),e.fillRect(1,1,1,1);var l=`url("${r.toDataURL()}")`,o=parseInt(t("--scrollbar-size"));isFinite(o)||(o=13);var a=o-4,h=Math.floor(.3*o);o<16&&o>13&&(h-=1);var s=h*2-1,d=document.createElement("canvas"),g=d.getContext("2d");if(!g)return console.error("Failed to get 2d context for canvas to render arrow graphics for theme"),{};d.width=s,d.height=h,g.fillStyle="white";for(let n=0;n<h;n+=1)for(let v=n;v<s-n;v+=1)g.fillRect(v,n,1,1);r.width=a*4,r.height=a;let p=0;for(let n=0;n<2;n+=1)for(let v=0;v<2;v+=1)e.save(),e.translate(p*a,0),e.translate(a/2,a/2),n&&e.rotate(-Math.PI/2),v&&e.scale(1,-1),e.translate(-a/2,-a/2),e.drawImage(d,~~(a/2-s/2),~~(a/2-h/2)),e.restore(),p+=1;e.save(),e.globalCompositeOperation="source-in",e.fillStyle=t("--ButtonText"),e.fillRect(0,0,r.width,r.height);var w=`url("${r.toDataURL()}")`;e.fillStyle=t("--GrayText"),e.fillRect(0,0,r.width,r.height);var $=`url("${r.toDataURL()}")`;e.fillStyle=t("--ButtonHilight"),e.fillRect(0,0,r.width,r.height);var b=`url("${r.toDataURL()}")`;e.restore();function c(u,v){var S=8,u=u,m=32,M=u*m,f=S*m,I=`<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="${f}px" height="${f}px" viewBox="0 0 ${f} ${f}">
			${v.replace(/(d|x|y|width|height|stroke-width)="[^"]*"/g,R=>R.replace(/\d+/g,F=>`${Number(F)*m}`))}
		</svg>`,C=`data:image/svg+xml,${encodeURIComponent(I)}`;return`url("${C}") ${M} / ${u}px`}var _=c(2,`
		<path d="M0 0h8v8h-8v-8z" fill="${t("--ButtonDkShadow")}"/>
		<path d="M1 1h6v6h-6v-6z" fill="${t("--ButtonShadow")}"/>
		<path d="M2 2h4v4h-4v-4z" fill="${t("--ButtonFace")}"/>
	`),z=c(2,`
		<path d="M0 0h8v8h-8v-8z" fill="${t("--ButtonDkShadow")}"/>
		<path d="M1 1h6v6h-6v-6z" fill="${t("--ButtonShadow")}"/>
		<path d="M2 2h4v4h-4v-4z" fill="${t("--ButtonFace")}"/>
		<rect x="0" y="0" width="8" height="8" stroke-width="2" stroke="${t("--WindowFrame")}" fill="none"/>
	`),B=c(2,`
		<path d="M0 0h7v1h-6v6h-1v-7z" fill="${t("--ButtonHilight")}"/>
		<path d="M7 0h1v8h-8v-1h7v-7z" fill="${t("--ButtonDkShadow")}"/>
		<path d="M1 1h5v1h-4v4h-1v-5z" fill="${t("--ButtonLight")}"/>
		<path d="M6 1h1v6h-6v-1h5v-5z" fill="${t("--ButtonShadow")}"/>
		<path d="M2 2h4v4h-4v-4z" fill="${t("--ButtonFace")}"/>
	`),y=c(2,`
		<path d="M0 0h7v1h-6v6h-1v-7z" fill="${t("--ButtonDkShadow")}"/>
		<path d="M7 0h1v8h-8v-1h7v-7z" fill="${t("--ButtonHilight")}"/>
		<path d="M1 1h5v1h-4v4h-1v-5z" fill="${t("--ButtonShadow")}"/>
		<path d="M6 1h1v6h-6v-1h5v-5z" fill="${t("--ButtonLight")}"/>
		<path d="M2 2h4v4h-4v-4z" fill="${t("--ButtonFace")}"/>
	`),x=c(3,`
		<path d="M0 0h8v8h-8v-8z" fill="${t("--ButtonDkShadow")}"/>
		<path d="M1 1h5v1h-4v4h-1v-5z" fill="${t("--ButtonHilight")}"/>
		<path d="M2 2h3v1h-2v2h-1v-3z" fill="${t("--ButtonLight")}"/>
		<path d="M5 2h1v4h-4v-1h3v-3z" fill="${t("--ButtonShadow")}"/>
		<path d="M3 3h2v2h-2v-2z" fill="${t("--ButtonFace")}"/>
		<rect x="0" y="0" width="8" height="8" stroke-width="2" stroke="${t("--WindowFrame")}" fill="none"/>
	`);return{"--checker":l,"--button-active-border-image":_,"--button-normal-border-image":B,"--inset-deep-border-image":y,"--button-default-border-image":x,"--button-default-active-border-image":z,"--scrollbar-arrows-ButtonText":w,"--scrollbar-arrows-GrayText":$,"--scrollbar-arrows-ButtonHilight":b,"--scrollbar-size":`${o}px`,"--scrollbar-button-inner-size":`${a}px`}}function parseThemeFileString(i){var t=parseINIString(i),r=t["Control Panel\\Colors"];if(!r){alert("Invalid theme file, no [Control Panel\\Colors] section"),console.log(t);return}if(typeof r!="object"){alert("Invalid theme file, 'Control Panel\\Colors' is not a section"),console.log(t);return}for(var e in r)e.match(/\W/)?delete r[e]:r[e]=`rgb(${r[e].split(" ").join(", ")})`;var l={};for(var e in r)l[`--${e}`]=r[e];return l=Object.assign(renderThemeGraphics(l),l),l}function applyCSSProperties(i,t={}){let r,e;"tagName"in t?(console.warn("deprecated: use options argument to applyCSSProperties, e.g. applyCSSProperties(cssProperties, { element: document.documentElement, recurseIntoIframes: true })"),r=t,e=!1):{element:r=document.documentElement,recurseIntoIframes:e=!1}=t;var l=s=>typeof i.getPropertyValue=="function"?i.getPropertyValue(s):i[s];for(var o in i)r.style.setProperty(o,l(o));if(e)for(var a=r.querySelectorAll("iframe"),h=0;h<a.length;h++)try{applyCSSProperties(i,{element:a[h].contentDocument?.documentElement,recurseIntoIframes:!0})}catch{}}
