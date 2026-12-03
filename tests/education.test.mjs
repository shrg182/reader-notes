import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCatalog,lessonMetadata,personalEditions,canCreate,createStudyBook,educationRoute,educationLink,EDUCATION_PREF} from '../education-model.js';
import {groupedBooks} from '../library-groups.js';
const lesson={slug:'01-project-map.md',sourceId:'calendar182:01-project-map.md',editionId:'11111111-1111-4111-a111-111111111111',revision:'a'.repeat(64),title:'The project map',sourceUrl:'https://github.com/shrg182/calendar182/blob/main/education/01-project-map.md',bodyHTML:'<h1>The project map</h1><p>Public lesson</p>'};
const catalog={format:'calendar182-education-v1',version:1,lessons:[lesson]};
const book={id:lesson.editionId,title:'My renamed study copy',deleted:false,richState:JSON.stringify({format:'reader-notes-rich-v1',state:{bodyHTML:'<p><mark>My highlight</mark></p>',preferences:{[EDUCATION_PREF]:JSON.stringify({slug:lesson.slug,sourceId:lesson.sourceId,revision:lesson.revision})}}})};
test('catalog only accepts bounded lessons from the fixed public source',()=>{
 assert.equal(validateCatalog(catalog),catalog);
 for(const changes of [{slug:'../private.md'},{sourceUrl:'https://attacker.invalid/'},{revision:'invalid'},{editionId:'bad-id'},{bodyHTML:null}])assert.throws(()=>validateCatalog({...catalog,lessons:[{...lesson,...changes}]}));
 assert.throws(()=>validateCatalog({...catalog,lessons:[lesson,lesson]}));
});
test('repeat and changed-source imports never replace annotations or resurrect trash',()=>{
 const original=JSON.stringify(book);assert.equal(canCreate(lesson,[book]),false);assert.equal(canCreate(lesson,[{...book,deleted:true}]),false);
 assert.deepEqual(personalEditions(lesson,[book,{...book,id:'other',deleted:true}]),[book]);
 const changed={...lesson,revision:'b'.repeat(64),editionId:'22222222-2222-4222-a222-222222222222'};
 assert.equal(canCreate(changed,[book]),true);assert.equal(personalEditions(changed,[book]).length,1);assert.equal(JSON.stringify(book),original);
 assert.equal(canCreate(lesson,[{...book,richState:null}]),true);
});
test('backup metadata preserves collection classification and edited titles',()=>{
 assert.equal(lessonMetadata(book).sourceId,lesson.sourceId);const groups=groupedBooks([book],[]);assert.equal(groups[0].collection,'calendar182_education');assert.equal(groups[0].books[0].title,'My renamed study copy');
 assert.equal(lessonMetadata({...book,richState:'broken'}),null);
});
test('deep links pass only a public lesson identity, with no imported URL or credentials',()=>{
 assert.equal(educationRoute('#learn=calendar182&lesson=practice%2FREADME.md'),'practice/README.md');assert.equal(educationRoute('#library'),null);assert.throws(()=>educationRoute('#learn=calendar182&lesson=../secret.md'));
 assert.equal(educationLink('https://shrg182.github.io/reader-notes/#learn=calendar182&lesson=01-project-map.md'),lesson.slug);assert.equal(educationLink('https://evil.invalid/#learn=calendar182'),null);
});

test('public lesson IDs never become personal document IDs across libraries/accounts',()=>{
 const a=createStudyBook(lesson,lesson.bodyHTML,'Public lesson'),b=createStudyBook(lesson,lesson.bodyHTML,'Public lesson');
 assert.notEqual(a.id,lesson.editionId);assert.notEqual(b.id,lesson.editionId);assert.notEqual(a.id,b.id);assert.deepEqual(lessonMetadata(a),lessonMetadata(b));assert.equal(canCreate(lesson,[a]),false);
});
