import{c as l,j as t}from"./index-D4gs8J9B.js";/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const h=l("Gauge",[["path",{d:"m12 14 4-4",key:"9kzdfg"}],["path",{d:"M3.34 19a10 10 0 1 1 17.32 0",key:"19p75a"}]]),o=({delayMs:a})=>{let e="rgb(var(--mlash-muted-rgb) / 0.25)",r=0;typeof a=="number"&&a>0&&(a<200?(e="var(--mlash-good)",r=3):a<500?(e="var(--mlash-warn)",r=2):(e="var(--mlash-bad)",r=1));const i=[9,13,17];return t.jsx("span",{style:{display:"inline-flex",alignItems:"flex-end",gap:2,height:17},"aria-hidden":"true",children:i.map((s,n)=>t.jsx("span",{style:{width:4,height:s,borderRadius:1.5,background:n<r?e:"rgb(var(--mlash-muted-rgb) / 0.2)"}},s))})};export{h as G,o as S};
