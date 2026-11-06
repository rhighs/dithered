/* App-owned preview controls. Authored markup never supplies executable code. */
export const EDITOR_CSS = `
[data-c]{cursor:grab}
[data-section-id]{cursor:pointer}
.corner[data-section-id]{pointer-events:auto}
.wm[data-section-id]{user-select:text}
[data-dither-editor-hover]{outline:1px dashed var(--accent,#88f);outline-offset:4px}
[data-dither-editor-section]{outline:2px solid var(--accent,#88f);outline-offset:-2px}
[data-dither-editor-selected]{outline:2px solid var(--accent,#88f);outline-offset:3px}
[data-dither-editor-drag]{cursor:grabbing;opacity:.9}
[data-dither-editor-editing]{cursor:text;outline:2px solid var(--accent,#88f);outline-offset:4px;caret-color:var(--accent,#88f);animation:none!important;overflow:visible!important}
.dither-editor-bar{all:initial;position:fixed;z-index:2147483647;display:none;align-items:center;gap:2px;padding:3px;border-radius:6px;background:#0b0b0d;box-shadow:0 4px 16px #0008;font:500 11px/1.2 ui-monospace,Menlo,monospace;color:#e8e8ec}
.dither-editor-bar button{all:unset;padding:6px 7px;border-radius:4px;color:#e8e8ec;cursor:pointer}
.dither-editor-bar button:hover,.dither-editor-bar button:focus-visible{background:#2a2a30;outline:1px solid #888}
.dither-editor-bar button:disabled{opacity:.35;cursor:default}
.dither-editor-bar span{padding:5px 7px;color:#aaa;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
`;

export function editorScript(roots: Record<string, { revision: string; html: string; generated?: boolean }>): string {
  // Keep only revision/ownership metadata in the frame, not large authored HTML.
  const snapshots = JSON.stringify(Object.fromEntries(Object.entries(roots).map(([id, root]) => [id, { revision: root.revision, generated: root.generated }])))
    .replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return String.raw`(function(){
"use strict";
var roots=${snapshots},page=document.querySelector("[data-hero]"),bar=document.createElement("div");
var selected=null,hover=null,drag=null,editing=null,restored=false,scrollPending=false,suppressClick=false;
bar.className="dither-editor-bar";bar.setAttribute("data-dither-editor-ui","");
bar.innerHTML='<span></span><button type="button" data-action="parent" title="Select parent element">Parent</button><button type="button" data-action="delete" title="Delete selected element">Delete</button><button type="button" data-action="part" title="Remove generated hero part">Remove part</button>';
document.body.appendChild(bar);
function send(message){parent.postMessage(message,"*")}
function element(target){return target instanceof Element?target:target&&target.parentElement}
function ui(target){return !!(target&&target.closest("[data-dither-editor-ui]"))}
function rootOf(target){return target&&target.closest("[data-section-id]")}
function rootById(id){return Array.from(document.querySelectorAll("[data-section-id]")).find(function(el){return el.getAttribute("data-section-id")===id})||null}
function sectionId(root){var id=root.getAttribute("data-section-id");return id==="page:hero"?null:id}
function nodeId(el,root){return el===root?"root":el.getAttribute("data-node-id")}
function nodeById(root,node){return node==="root"?root:Array.from(root.querySelectorAll("[data-node-id]")).find(function(el){return el.getAttribute("data-node-id")===node})||null}
function cleanClone(el){var clone=el.cloneNode(true),all=[clone].concat(Array.from(clone.querySelectorAll("*")));
all.forEach(function(node){if(node.hasAttribute("data-dither-editor-ui")){node.remove();return}Array.from(node.attributes).forEach(function(attr){if(attr.name.indexOf("data-dither-editor-")===0)node.removeAttribute(attr.name)})});return clone}
function info(el,root){var clean=cleanClone(el),attributes={},style={},ancestors=[],current=el.parentElement;
if(el!==root){Array.from(clean.attributes).forEach(function(attr){attributes[attr.name]=attr.value});if(clean.style)for(var i=0;i<clean.style.length;i++){var key=clean.style.item(i);style[key]=clean.style.getPropertyValue(key)}}
while(el!==root&&current&&root.contains(current)){ancestors.unshift({node:nodeId(current,root),tag:current===root?"root":current.localName,label:current===root?"Root":current.localName+(current.id?"#"+current.id:"")});if(current===root)break;current=current.parentElement}
return{node:nodeId(el,root),tag:el===root?"root":el.localName,text:clean.textContent||"",html:el===root?clean.innerHTML:clean.outerHTML,attributes:attributes,style:style,ancestors:ancestors}}
function showBar(){var el=selected&&selected.el;if(!el||!el.isConnected||editing||drag){bar.style.display="none";return}var rect=el.getBoundingClientRect();
if(rect.bottom<0||rect.top>innerHeight){bar.style.display="none";return}bar.style.display="flex";bar.firstChild.textContent=el.localName+(el.id?"#"+el.id:"");bar.querySelector('[data-action="parent"]').disabled=el===selected.root;
bar.querySelector('[data-action="part"]').style.display=el.closest("[data-c]")?"":"none";
bar.style.left=Math.max(4,Math.min(innerWidth-bar.offsetWidth-4,rect.left))+"px";bar.style.top=Math.max(4,Math.min(innerHeight-bar.offsetHeight-4,rect.top-bar.offsetHeight-5))+"px"}
function selectSection(id,scroll){var target=id===null?(rootById("page:hero")||page):rootById(id);if(!target)return false;
document.querySelectorAll("[data-dither-editor-section]").forEach(function(el){el.removeAttribute("data-dither-editor-section")});target.setAttribute("data-dither-editor-section","");
if(scroll)target.scrollIntoView({block:"start",behavior:"instant"});return true}
function selectElement(el,announceSection){if(!el||ui(el))return false;var root=rootOf(el),id=root&&root.getAttribute("data-section-id"),snapshot=id&&roots[id];if(!root||!snapshot)return false;
while(el!==root&&!el.hasAttribute("data-node-id"))el=el.parentElement;
var node=nodeId(el,root);if(!node)return false;if(selected&&selected.el!==el)selected.el.removeAttribute("data-dither-editor-selected");
selected={el:el,root:root,id:id,node:node};el.setAttribute("data-dither-editor-selected","");selectSection(sectionId(root),false);
if(announceSection)send({dither:"section-select",id:sectionId(root)});
send({dither:"element-select",id:id,node:node,revision:snapshot.revision,info:info(el,root)});showBar();return true}
function action(change){if(!selected||editing)return;var snapshot=roots[selected.id];if(!snapshot)return;send({dither:"element-action",id:selected.id,node:selected.node,revision:snapshot.revision,change:change})}
function selectParent(){if(selected&&selected.el!==selected.root)selectElement(selected.el.parentElement,true)}
function restoreAttribute(el,name,value){if(value===null)el.removeAttribute(name);else el.setAttribute(name,value)}
function finishEdit(cancel){if(!editing)return;var edit=editing;editing=null;
if(cancel)edit.el.innerHTML=edit.beforeInner;
restoreAttribute(edit.el,"contenteditable",edit.contentEditable);restoreAttribute(edit.el,"spellcheck",edit.spellcheck);edit.el.removeAttribute("data-dither-editor-editing");
var html=edit.root?cleanClone(edit.root).innerHTML:edit.el.innerHTML;
if(!cancel&&html!==edit.beforeHTML){if(edit.root){send({dither:"section-html",id:edit.id,revision:edit.revision,html:html,selectedNode:edit.node})}
else if(edit.el.hasAttribute("data-edit"))send({dither:"text",key:edit.el.getAttribute("data-edit"),value:edit.el.textContent||""})}
if(edit.root&&edit.el.isConnected)selectElement(edit.el,false);else showBar()}
function editableHost(target){if(target.namespaceURI!=="http://www.w3.org/1999/xhtml"||target.closest("img,input,textarea,select,video,audio,canvas,iframe"))return null;
var root=rootOf(target),host=target.closest("[data-edit],[data-section-field],p,h1,h2,h3,h4,h5,h6,li,blockquote,figcaption,pre,td,th");
if(host&&(!root||root.contains(host)))return host;return target}
function beginEdit(target){var host=editableHost(target);if(!host)return;var root=rootOf(host),id=root&&root.getAttribute("data-section-id"),snapshot=id&&roots[id];if(!snapshot&&!host.hasAttribute("data-edit"))return;
var nativeSelection=getSelection(),nativeRange=nativeSelection&&nativeSelection.rangeCount?nativeSelection.getRangeAt(0).cloneRange():null;if(nativeRange&&!host.contains(nativeRange.commonAncestorContainer))nativeRange=null;
if(editing)finishEdit(false);if(root)selectElement(host,true);
editing={el:host,root:root,id:id,node:root?nodeId(host,root):null,revision:snapshot&&snapshot.revision,beforeInner:host.innerHTML,beforeHTML:root?cleanClone(root).innerHTML:host.innerHTML,contentEditable:host.getAttribute("contenteditable"),spellcheck:host.getAttribute("spellcheck")};
host.setAttribute("data-dither-editor-editing","");host.setAttribute("contenteditable","true");host.setAttribute("spellcheck","true");host.focus({preventScroll:true});
// Native editing retains paragraph/list/link/emphasis nodes and existing identities.
document.execCommand("defaultParagraphSeparator",false,"p");var selection=getSelection(),range=nativeRange||document.createRange();if(!nativeRange){range.selectNodeContents(host);range.collapse(false)}selection.removeAllRanges();selection.addRange(range);showBar()}
function placementBox(el){var root=el.closest(".document-bottom")||page,r=root.getBoundingClientRect(),cs=getComputedStyle(root),px=parseFloat(cs.paddingLeft)||0,py=parseFloat(cs.paddingTop)||0;return{l:r.left+px,t:r.top+py,w:Math.max(1,r.width-2*px),h:Math.max(1,r.height-2*py)}}
addEventListener("message",function(event){if(event.source!==parent||!event.data||typeof event.data!=="object")return;var message=event.data;
if(message.dither==="section-focus"&&(message.id===null||typeof message.id==="string")&&typeof message.scroll==="boolean"&&selectSection(message.id,message.scroll))send({dither:"section-focused",id:message.id});
if(message.dither==="element-focus"&&typeof message.id==="string"&&typeof message.node==="string"){var root=rootById(message.id),target=root&&nodeById(root,message.node);if(target&&(!editing||editing.el!==target)){if(editing)finishEdit(false);selectElement(target,false)}}
if(message.dither==="element-do"&&(message.a==="delete"||message.a==="parent")){if(editing)finishEdit(false);if(message.a==="delete")action({kind:"remove"});else selectParent()}
if(message.dither==="element-focus"&&message.id===null){if(selected)selected.el.removeAttribute("data-dither-editor-selected");selected=null;showBar()}
if(message.dither==="preview-restore"&&typeof message.x==="number"&&isFinite(message.x)&&typeof message.y==="number"&&isFinite(message.y)){scrollTo(message.x,message.y);restored=true}});
addEventListener("scroll",function(){showBar();if(!restored||scrollPending)return;scrollPending=true;requestAnimationFrame(function(){scrollPending=false;send({dither:"preview-scroll",x:scrollX,y:scrollY})})},{passive:true});
addEventListener("resize",showBar);
bar.addEventListener("pointerdown",function(event){event.preventDefault()});
bar.addEventListener("click",function(event){var button=element(event.target).closest("button");if(!button||!selected)return;var kind=button.getAttribute("data-action");if(kind==="parent")selectParent();else if(kind==="delete")action({kind:"remove"});else if(kind==="part"){var part=selected.el.closest("[data-c]"),item=selected.el.closest("[data-item]");if(part){if(roots[selected.id].generated===false){selectElement(part,false);action({kind:"remove"})}else send({dither:"remove",id:item?item.getAttribute("data-item"):part.getAttribute("data-c")})}}});
addEventListener("pointerover",function(event){var target=element(event.target);if(!target||ui(target)||editing||drag)return;var root=rootOf(target);if(hover&&hover!==target)hover.removeAttribute("data-dither-editor-hover");hover=root?target:null;if(hover)hover.setAttribute("data-dither-editor-hover","")});
addEventListener("pointerout",function(event){if(hover&&!event.relatedTarget){hover.removeAttribute("data-dither-editor-hover");hover=null}});
addEventListener("click",function(event){var target=element(event.target);if(!target)return;
// Even rich-editing links must not navigate this opaque preview.
if(target.closest("a,area"))event.preventDefault();if(ui(target)||editing)return;if(suppressClick){suppressClick=false;event.preventDefault();return}
if(rootOf(target))selectElement(target,true);else if(target.closest("[data-hero]")){selectSection(null,false);send({dither:"section-select",id:null})}},true);
addEventListener("submit",function(event){event.preventDefault()},true);
addEventListener("auxclick",function(event){var target=element(event.target);if(target&&target.closest("a,area"))event.preventDefault()},true);
addEventListener("contextmenu",function(event){if(editing)return;var target=element(event.target);if(!target||ui(target))return;event.preventDefault();var root=rootOf(target),item=target.closest("[data-item]"),part=target.closest("[data-c]");if(root)selectElement(target,true);
send({dither:"menu",from:"landing",x:event.clientX,y:event.clientY,hit:root?"element":item?item.getAttribute("data-item"):part?part.getAttribute("data-c"):""})});
addEventListener("pointerdown",function(event){var target=element(event.target);if(!target||editing||event.button!==0||ui(target)||event.detail>1)return;var part=target.closest("[data-c]");if(!part)return;
drag={el:part,x:event.clientX,y:event.clientY,moved:false,translate:part.style.translate||""}});
addEventListener("pointermove",function(event){if(!drag)return;var dx=event.clientX-drag.x,dy=event.clientY-drag.y;if(!drag.moved&&Math.abs(dx)+Math.abs(dy)<4)return;
if(!drag.moved){drag.moved=true;drag.el.setAttribute("data-dither-editor-drag","");showBar();var selection=getSelection();if(selection)selection.removeAllRanges()}event.preventDefault();drag.el.style.translate=dx+"px "+dy+"px"});
function endDrag(cancel){if(!drag)return;var current=drag;drag=null;current.el.removeAttribute("data-dither-editor-drag");if(!current.moved){showBar();return}var b=placementBox(current.el),rect=current.el.getBoundingClientRect(),id=current.el.getAttribute("data-c");current.el.style.translate=current.translate;suppressClick=true;showBar();if(cancel)return;
var place={x:+((rect.left-b.l)/b.w).toFixed(4),y:+((rect.top-b.t)/b.h).toFixed(4),ax:0,ay:0};if(id==="headline"||id==="sub"||id==="eyebrow"||id==="wordmark")place.w=+Math.max(.1,Math.min(rect.width/b.w,1-place.x)).toFixed(4);send({dither:"move",id:id,place:place})}
addEventListener("pointerup",function(){endDrag(false)});addEventListener("pointercancel",function(){endDrag(true)});
addEventListener("dblclick",function(event){var target=element(event.target);if(!target||ui(target)||editing)return;event.preventDefault();beginEdit(target)});
addEventListener("keydown",function(event){if(editing){if(event.key==="Escape"){event.preventDefault();event.stopPropagation();var el=editing.el;finishEdit(true);el.blur()}else if(event.key==="Enter"&&(event.metaKey||event.ctrlKey)){event.preventDefault();var el=editing.el;finishEdit(false);el.blur()}return}
var target=element(event.target);if(target&&(ui(target)||target.closest("input,textarea,select,[contenteditable=true]")))return;
if(event.key==="Delete"||event.key==="Backspace"){if(selected){event.preventDefault();action({kind:"remove"})}}else if(event.key==="Escape"){endDrag(true)}else if(event.key==="ArrowUp"&&event.altKey){event.preventDefault();selectParent()}},true);
addEventListener("focusout",function(event){if(editing&&event.target===editing.el)finishEdit(false)});
// Paste text rather than letting unsanitized clipboard HTML execute inside the frame.
addEventListener("paste",function(event){if(!editing)return;event.preventDefault();var text=event.clipboardData&&event.clipboardData.getData("text/plain");if(typeof text==="string")document.execCommand("insertText",false,text)},true);
addEventListener("drop",function(event){event.preventDefault()},true);
var layoutObserver=new ResizeObserver(showBar);
document.querySelectorAll("[data-hero],.mid,[data-section-id]").forEach(function(root){layoutObserver.observe(root)});
document.fonts.ready.then(showBar);
send({dither:"preview-ready"});
})();`;
}
