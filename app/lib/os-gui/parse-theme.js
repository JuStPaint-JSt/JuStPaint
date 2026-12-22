/* From vendor/os-gui/parse-theme.js (scripts/build-libs.mjs); license: THIRD-PARTY-NOTICES.txt */
function parseINIString(o){var t={section:/^\s*\[\s*([^\]]*)\s*\]\s*$/,param:/^\s*([^=]+?)\s*=\s*(.*?)\s*$/,comment:/^\s*;.*$/},r={},e=o.split(/[\r\n]+/),l=null;return e.forEach(function(i){if(!t.comment.test(i))if(t.param.test(i)){var a=i.match(t.param);l?r[l][a[1]]=a[2]:r[a[1]]=a[2]}else if(t.section.test(i)){var a=i.match(t.section);r[a[1]]={},l=a[1]}else i.length==0&&l&&(l=null)}),r}function renderThemeGraphics(o){var t=n=>typeof o.getPropertyValue=="function"?o.getPropertyValue(n):o[n],r=document.createElement("canvas");r.width=r.height=2;var e=r.getContext("2d");if(!e)return console.error("Failed to get 2d context for canvas to render theme graphics"),{};e.fillStyle=t("--ButtonFace"),e.fillRect(0,1,1,1),e.fillRect(1,0,1,1),e.fillStyle=t("--ButtonHilight"),e.fillRect(0,0,1,1),e.fillRect(1,1,1,1);var l=`url("${r.toDataURL()}")`,i=parseInt(t("--scrollbar-size"));isFinite(i)||(i=13);var a=i-4,h=Math.floor(.3*i);i<16&&i>13&&(h-=1);var c=h*2-1,v=document.createElement("canvas"),g=v.getContext("2d");if(!g)return console.error("Failed to get 2d context for canvas to render arrow graphics for theme"),{};v.width=c,v.height=h,g.fillStyle="white";for(let n=0;n<h;n+=1)for(let s=n;s<c-n;s+=1)g.fillRect(s,n,1,1);r.width=a*4,r.height=a;let p=0;for(let n=0;n<2;n+=1)for(let s=0;s<2;s+=1)e.save(),e.translate(p*a,0),e.translate(a/2,a/2),n&&e.rotate(-Math.PI/2),s&&e.scale(1,-1),e.translate(-a/2,-a/2),e.drawImage(v,~~(a/2-c/2),~~(a/2-h/2)),e.restore(),p+=1;e.save(),e.globalCompositeOperation="source-in",e.fillStyle=t("--ButtonText"),e.fillRect(0,0,r.width,r.height);var b=`url("${r.toDataURL()}")`;e.fillStyle=t("--GrayText"),e.fillRect(0,0,r.width,r.height);var w=`url("${r.toDataURL()}")`;e.fillStyle=t("--ButtonHilight"),e.fillRect(0,0,r.width,r.height);var B=`url("${r.toDataURL()}")`;e.restore();function d(u,s){var T=8,u=u,m=32,M=u*m,f=T*m,k=`<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="${f}px" height="${f}px" viewBox="0 0 ${f} ${f}">
			${s.replace(/(d|x|y|width|height|stroke-width)="[^"]*"/g,C=>C.replace(/\d+/g,F=>`${Number(F)*m}`))}
		</svg>`,I=`data:image/svg+xml,${encodeURIComponent(k)}`;return`url("${I}") ${M} / ${u}px`}var x=d(2,`
		<path d="M0 0h8v8h-8v-8z" fill="${t("--ButtonDkShadow")}"/>
		<path d="M1 1h6v6h-6v-6z" fill="${t("--ButtonShadow")}"/>
		<path d="M2 2h4v4h-4v-4z" fill="${t("--ButtonFace")}"/>
	`),y=d(2,`
		<path d="M0 0h8v8h-8v-8z" fill="${t("--ButtonDkShadow")}"/>
		<path d="M1 1h6v6h-6v-6z" fill="${t("--ButtonShadow")}"/>
		<path d="M2 2h4v4h-4v-4z" fill="${t("--ButtonFace")}"/>
		<rect x="0" y="0" width="8" height="8" stroke-width="2" stroke="${t("--WindowFrame")}" fill="none"/>
	`),_=d(2,`
		<path d="M0 0h7v1h-6v6h-1v-7z" fill="${t("--ButtonHilight")}"/>
		<path d="M7 0h1v8h-8v-1h7v-7z" fill="${t("--ButtonDkShadow")}"/>
		<path d="M1 1h5v1h-4v4h-1v-5z" fill="${t("--ButtonLight")}"/>
		<path d="M6 1h1v6h-6v-1h5v-5z" fill="${t("--ButtonShadow")}"/>
		<path d="M2 2h4v4h-4v-4z" fill="${t("--ButtonFace")}"/>
	`),z=d(2,`
		<path d="M0 0h7v1h-6v6h-1v-7z" fill="${t("--ButtonDkShadow")}"/>
		<path d="M7 0h1v8h-8v-1h7v-7z" fill="${t("--ButtonHilight")}"/>
		<path d="M1 1h5v1h-4v4h-1v-5z" fill="${t("--ButtonShadow")}"/>
		<path d="M6 1h1v6h-6v-1h5v-5z" fill="${t("--ButtonLight")}"/>
		<path d="M2 2h4v4h-4v-4z" fill="${t("--ButtonFace")}"/>
	`),S=d(3,`
		<path d="M0 0h8v8h-8v-8z" fill="${t("--ButtonDkShadow")}"/>
		<path d="M1 1h5v1h-4v4h-1v-5z" fill="${t("--ButtonHilight")}"/>
		<path d="M2 2h3v1h-2v2h-1v-3z" fill="${t("--ButtonLight")}"/>
		<path d="M5 2h1v4h-4v-1h3v-3z" fill="${t("--ButtonShadow")}"/>
		<path d="M3 3h2v2h-2v-2z" fill="${t("--ButtonFace")}"/>
		<rect x="0" y="0" width="8" height="8" stroke-width="2" stroke="${t("--WindowFrame")}" fill="none"/>
	`);return{"--checker":l,"--button-active-border-image":x,"--button-normal-border-image":_,"--inset-deep-border-image":z,"--button-default-border-image":S,"--button-default-active-border-image":y,"--scrollbar-arrows-ButtonText":b,"--scrollbar-arrows-GrayText":w,"--scrollbar-arrows-ButtonHilight":B,"--scrollbar-size":`${i}px`,"--scrollbar-button-inner-size":`${a}px`}}function getThemeCSSProperties(o){const t=["--checker","--button-active-border-image","--button-normal-border-image","--inset-deep-border-image","--button-default-border-image","--button-default-active-border-image","--scrollbar-arrows-ButtonText","--scrollbar-arrows-GrayText","--scrollbar-arrows-ButtonHilight","--scrollbar-size","--scrollbar-button-inner-size","--ActiveBorder","--ActiveTitle","--AppWorkspace","--Background","--ButtonAlternateFace","--ButtonDkShadow","--ButtonFace","--ButtonHilight","--ButtonLight","--ButtonShadow","--ButtonText","--GradientActiveTitle","--GradientInactiveTitle","--GrayText","--Hilight","--HilightText","--HotTrackingColor","--InactiveBorder","--InactiveTitle","--InactiveTitleText","--InfoText","--InfoWindow","--Menu","--MenuText","--Scrollbar","--TitleText","--Window","--WindowFrame","--WindowText"],r=window.getComputedStyle(o),e={};for(const l of t)e[l]=r.getPropertyValue(l);return e}function inheritTheme(o,t){applyCSSProperties(getThemeCSSProperties(t),{element:o,recurseIntoIframes:!0})}function parseThemeFileString(o){var t=parseINIString(o),r=t["Control Panel\\Colors"];if(!r){alert("Invalid theme file, no [Control Panel\\Colors] section"),console.log(t);return}if(typeof r!="object"){alert("Invalid theme file, 'Control Panel\\Colors' is not a section"),console.log(t);return}for(var e in r)e.match(/\W/)?delete r[e]:r[e]=`rgb(${r[e].split(" ").join(", ")})`;var l={};for(var e in r)l[`--${e}`]=r[e];return l=Object.assign(renderThemeGraphics(l),l),l}function applyCSSProperties(o,t={}){let r,e;"tagName"in t?(console.warn("deprecated: use options argument to applyCSSProperties, e.g. applyCSSProperties(cssProperties, { element: document.documentElement, recurseIntoIframes: true })"),r=t,e=!1):{element:r=document.documentElement,recurseIntoIframes:e=!1}=t;var l=c=>typeof o.getPropertyValue=="function"?o.getPropertyValue(c):o[c];for(var i in o)r.style.setProperty(i,l(i));if(e)for(var a=r.querySelectorAll("iframe"),h=0;h<a.length;h++)try{applyCSSProperties(o,{element:a[h].contentDocument?.documentElement,recurseIntoIframes:!0})}catch{}}function makeThemeCSSFile(o){var t=`
/* This is a generated file. */
/* spell-checker: disable */
:root {
`;for(var r in o)t+=`	${r}: ${o[r]};
`;return t+=`}
`,t}function makeBlackToInsetFilter(){if(document.getElementById("os-gui-black-to-inset-filter"))return;$(`
		<svg style="position: absolute; pointer-events: none; bottom: 100%;">
			<defs>
				<filter id="os-gui-black-to-inset-filter" x="0" y="0" width="1px" height="1px">
					<feColorMatrix
						in="SourceGraphic"
						type="matrix"
						values="
							1 0 0 0 0
							0 1 0 0 0
							0 0 1 0 0
							-1000 -1000 -1000 1 0
						"
						result="black-parts-isolated"
					/>
					<feFlood result="shadow-color" flood-color="var(--ButtonShadow)"/>
					<feFlood result="hilight-color" flood-color="var(--ButtonHilight)"/>
					<feOffset in="black-parts-isolated" dx="1" dy="1" result="offset"/>
					<feComposite in="hilight-color" in2="offset" operator="in" result="hilight-colored-offset"/>
					<feComposite in="shadow-color" in2="black-parts-isolated" operator="in" result="shadow-colored"/>
					<feMerge>
						<feMergeNode in="hilight-colored-offset"/>
						<feMergeNode in="shadow-colored"/>
					</feMerge>
				</filter>
			</defs>
		</svg>
	`).appendTo("body")}
