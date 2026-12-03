import {encodeRichState} from './rich-model.js';
export const EDUCATION_PREF='calendar182-lesson-v1';
export const EDUCATION_CATALOG='https://shrg182.github.io/calendar182/education-reader/catalog.json';
export const COLLECTION={category:'courses',categoryTitle:'Courses & Technical Learning',collection:'calendar182_education',collectionTitle:'Calendar182 · Tutorials & Education'};
const slugPattern=/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.md$/;
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/;
export function validateCatalog(value){
 if(value?.format!=='calendar182-education-v1'||value.version!==1||!Array.isArray(value.lessons)||!value.lessons.length||value.lessons.length>40)throw Error('Unsupported education catalog.');
 const ids=new Set(),slugs=new Set();
 for(const lesson of value.lessons){
  if(typeof lesson.slug!=='string'||!slugPattern.test(lesson.slug)||lesson.sourceId!=='calendar182:'+lesson.slug||!uuidPattern.test(lesson.editionId)||!/^[a-f0-9]{64}$/.test(lesson.revision)||typeof lesson.title!=='string'||!lesson.title.trim()||lesson.title.length>160||typeof lesson.bodyHTML!=='string'||lesson.bodyHTML.length>800000||lesson.sourceUrl!=='https://github.com/shrg182/calendar182/blob/main/education/'+lesson.slug||ids.has(lesson.editionId)||slugs.has(lesson.slug))throw Error('Invalid education lesson.');
  ids.add(lesson.editionId);slugs.add(lesson.slug);
 }
 return value;
}
export function lessonMetadata(book){
 try{const meta=JSON.parse(JSON.parse(book.richState||book.rich_state||'null')?.state?.preferences?.[EDUCATION_PREF]||'null');return meta&&typeof meta.slug==='string'&&slugPattern.test(meta.slug)&&meta.sourceId==='calendar182:'+meta.slug&&/^[a-f0-9]{64}$/.test(meta.revision)?meta:null;}catch{return null;}
}
export function personalEditions(lesson,books){return books.filter(b=>!b.deleted&&lessonMetadata(b)?.sourceId===lesson.sourceId).sort((a,b)=>String(b.updatedAt||b.updated_at||'').localeCompare(String(a.updatedAt||a.updated_at||'')));}
export function currentEdition(lesson,books){return books.find(b=>{const m=lessonMetadata(b);return m?.sourceId===lesson.sourceId&&m.revision===lesson.revision;});}
export function canCreate(lesson,books){return !currentEdition(lesson,books);}
export function createStudyBook(lesson,bodyHTML,content,hasEarlierEdition=false){
 const meta={slug:lesson.slug,sourceId:lesson.sourceId,revision:lesson.revision};
 return {id:crypto.randomUUID(),title:hasEarlierEdition?`${lesson.title} · edition ${new Date().toLocaleDateString()}`:lesson.title,language:'en',content,notes:'',deleted:false,richState:encodeRichState({version:4,bodyHTML,terms:[],footnotes:[],notes:[],log:[],media:[],sourceUrl:lesson.sourceUrl,preferences:{[EDUCATION_PREF]:JSON.stringify(meta)}})};
}
export function educationRoute(hash){const p=new URLSearchParams(hash.replace(/^#/,''));if(p.get('learn')!=='calendar182')return null;const slug=p.get('lesson')||'README.md';if(!slugPattern.test(slug))throw Error('Invalid lesson link.');return slug;}
export function educationLink(url){try{const u=new URL(url);return u.origin==='https://shrg182.github.io'&&u.pathname==='/reader-notes/'?educationRoute(u.hash):null;}catch{return null;}}
