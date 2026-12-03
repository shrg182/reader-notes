import * as db from './storage.js';
import {validateCatalog,lessonMetadata,personalEditions,currentEdition,canCreate,createStudyBook,educationRoute,EDUCATION_CATALOG,COLLECTION} from './education-model.js';
import {cleanRichHtml} from './rich-editor.js';
import {plainText} from './migration-model.js';
const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
const cacheKey='public-calendar182-education-v1';
export class EducationLibrary{
 constructor({context,run,notify,beforeOpen,create,open}){
  Object.assign(this,{context,run,notify,beforeOpen,create,open});
  this.button=node('button','Calendar182 Education');this.button.id='calendar182-education';document.querySelector('.library-tools').append(this.button);this.button.onclick=()=>run(()=>this.show());
  this.dialog=document.createElement('dialog');this.dialog.id='education-library';this.dialog.setAttribute('aria-labelledby','education-library-title');
  const title=node('h2',COLLECTION.collectionTitle);title.id='education-library-title';
  const close=node('button','Close education');close.onclick=()=>this.dialog.close();
  this.status=node('p','');this.status.setAttribute('role','status');this.rows=document.createElement('div');
  this.addAll=node('button','Add missing lessons');this.addAll.onclick=()=>run(()=>this.addMissing());
  const heading=document.createElement('div');heading.className='education-heading';heading.append(title,close);
  this.dialog.append(heading,node('p','Public tutorials from Calendar182. Add a personal study copy to highlight, underline and annotate using the existing rich editor. Your annotations are private. Updated sources never replace a saved edition.'),this.status,this.addAll,this.rows);document.body.append(this.dialog);
 }
 reset(){this.dialog.close();this.catalog=null;}
 async load(){
  const owner=this.context().scope;let value,offline=false;
  try{const r=await fetch(EDUCATION_CATALOG,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Catalog unavailable.');const text=await r.text();if(text.length>1500000)throw Error('Catalog too large.');value=validateCatalog(JSON.parse(text));await db.setSetting(cacheKey,value);}
  catch(error){value=await db.getSetting(cacheKey);if(!value)throw Error('Connect once to load the Calendar182 lessons. Your library is unchanged.');validateCatalog(value);offline=true;}
  if(this.context().scope!==owner)throw Error('Library changed. Reopen Education in the intended library.');
  this.catalog=value;this.status.textContent=offline?'Using the previously loaded source catalog offline.':`Source catalog: ${value.lessons.length} lessons. Copies are added to ${owner==='local'?'this browser’s local library':'your signed-in private library'}.`;return value;
 }
 async show(slug){
  if(!await this.beforeOpen())return;
  await this.load();this.paint(slug);if(!this.dialog.open)this.dialog.showModal();
  if(slug)this.rows.querySelector(`[data-lesson="${CSS.escape(slug)}"]`)?.scrollIntoView({block:'nearest'});
 }
 paint(selected){
  this.rows.replaceChildren();const books=this.context().books;
  for(const lesson of this.catalog.lessons){
   const row=document.createElement('section');row.dataset.lesson=lesson.slug;row.className='education-lesson';if(selected===lesson.slug)row.classList.add('education-selected');
   const copies=personalEditions(lesson,books),current=copies.find(b=>lessonMetadata(b).revision===lesson.revision),title=node('h3',lesson.title);
   const info=node('p',copies.length?`${copies.length} personal edition${copies.length===1?'':'s'}. ${current?'Current source already saved.':'An updated source is available; your earlier editions are kept.'}`:'No personal study copy yet.');
   const details=document.createElement('details');details.append(node('summary','Source details'),node('p',`Lesson: ${lesson.slug} · Version: ${lesson.revision.slice(0,12)}`));
   const action=node('button',copies.length?'Open my copy':'Add study copy');action.onclick=()=>this.run(()=>copies.length?this.openCopy(current||copies[0]):this.addLesson(lesson,true));row.append(title,info,action,details);
   if(copies.length&&!current){const update=node('button','Create latest edition');update.onclick=()=>this.run(()=>this.addLesson(lesson,true));row.append(update);}
   this.rows.append(row);
  }
 }
 async openCopy(book){const meta=lessonMetadata(book);if(meta)history.replaceState(null,'',location.pathname+location.search+'#'+new URLSearchParams({learn:'calendar182',lesson:meta.slug}));this.dialog.close();await this.open(book.id);}
 async addLesson(lesson,open){
  const books=this.context().books;
  if(!canCreate(lesson,books)){const existing=currentEdition(lesson,books);if(existing.deleted)throw Error('This edition is in Trash. Restore it in My Library; no annotations were overwritten.');if(open)await this.openCopy(existing);return;}
  const html=cleanRichHtml(lesson.bodyHTML);
  const book=createStudyBook(lesson,html,plainText(html),personalEditions(lesson,books).length>0);
  await this.create(book);this.paint(lesson.slug);if(open)await this.openCopy(book);
 }
 async addMissing(){let count=0;for(const lesson of this.catalog.lessons){const books=this.context().books;if(books.some(b=>lessonMetadata(b)?.sourceId===lesson.sourceId)||!canCreate(lesson,books))continue;await this.addLesson(lesson,false);count++;}this.status.textContent=`${count} missing lessons added. Existing editions and annotations were kept. Use Save & sync for your account library.`;}
 async visitLesson(slug){
  if(!await this.beforeOpen())return;await this.load();const lesson=this.catalog.lessons.find(l=>l.slug===slug);if(!lesson)throw Error('This lesson is not in the current catalog.');const copies=personalEditions(lesson,this.context().books);if(copies.length)return this.openCopy(copies.find(b=>lessonMetadata(b).revision===lesson.revision)||copies[0]);this.paint(slug);if(!this.dialog.open)this.dialog.showModal();
 }
 async handleRoute(){const slug=educationRoute(location.hash);if(slug)await this.visitLesson(slug);}
}
