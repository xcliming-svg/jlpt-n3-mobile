"use strict";
// Independent corpus/dictionary score builder. Node.js 18+; no npm dependencies.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
function buildEvidence(words, corpora) {
  const norm=s=>String(s??"").normalize("NFKC");
  const kana=s=>norm(s).replace(/[\u3041-\u3096]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));
  const key=(w,r)=>norm(w)+"\t"+kana(r);
  const direct=new Map(), alias=new Map();
  for(let i=0;i<words.length;i++){const w=words[i];const k=key(w.word,w.reading);if(direct.has(k))throw Error("duplicate " + k);direct.set(k,i);const c=w.cejc;if(c?.rank_confidence==="lemma_pos_match"&&c.lemma&&c.reading){const a=key(c.lemma,c.reading);if(!alias.has(a))alias.set(a,new Set());alias.get(a).add(i)}}
  function lookup(w,r){if(!w||!r)return null;let k=key(w,r); if(direct.has(k))return direct.get(k);let a=alias.get(k);return a?.size===1?[...a][0]:null}
  const stats=words.map(()=>[0,0,0,0,0,0]); // sentences; SUW; extra LUW; VERB SUW; obj-bearing VERB SUW; alias SUW
  const pairs=new Map(), N=words.length;let totalSentences=0,totalTokens=0;
  const corpusStats=[];
  const pKey=(a,b)=>Math.min(a,b)*N+Math.max(a,b);
  for(const corpus of corpora){
    const seenSent=new Set();let st=0, tok=0, bad=0;
    for(const block of corpus.text.split(/\r?\n\r?\n/)){
      if(!block.trim())continue;
      const sentId=block.match(/^# sent_id = (.+)$/m)?.[1]?.trim();if(!sentId||seenSent.has(sentId))throw Error("missing/duplicate sentence id "+corpus.name+" "+sentId);seenSent.add(sentId);
      const tokens=block.split(/\r?\n/).filter(l=>/^\d+\t/.test(l)).map(l=>l.split("\t"));
      if(!tokens.length||tokens.some((x,i)=>x.length!==10||Number(x[0])!==i+1||Number(x[6])>tokens.length))throw Error("malformed "+corpus.name+" "+sentId);
      st++;tok+=tokens.length;const ids=new Set(), byToken=new Map();
      const objectHeads=new Set(tokens.filter(x=>x[7].split(":")[0]==="obj").map(x=>Number(x[6])));
      for(const x of tokens){
        const tid=Number(x[0]), u=x[9].match(/(?:^|\|)UnidicInfo=([^|]+)/)?.[1]?.split(",");
        if(!u||u.length!==10){bad++;continue}
        const id=lookup(x[2],u[0]); if(id!==null){ids.add(id);byToken.set(tid,id);stats[id][1]++;if(!direct.has(key(x[2],u[0])))stats[id][5]++;if(x[3]==="VERB"){stats[id][3]++;if(objectHeads.has(tid))stats[id][4]++}}
        // Count an additional long-unit identification only once at a B boundary, distinct from SUW on that token.
        if(/(?:^|\|)LUWBILabel=B(?:\||$)/.test(x[9])){const long=lookup(u[9],u[8]);if(long!==null&&long!==id){ids.add(long);stats[long][2]++}}
      }
      for(const id of ids)stats[id][0]++;
      const a=[...ids].sort((x,y)=>x-y);
      for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){const k=pKey(a[i],a[j]);if(!pairs.has(k))pairs.set(k,[0,0]);pairs.get(k)[0]++}
      for(const t of tokens){const a=byToken.get(+t[0]),b=byToken.get(+t[6]);if(a!==undefined&&b!==undefined&&a!==b){const k=pKey(a,b);if(!pairs.has(k))throw Error("dependency without co-occurrence");pairs.get(k)[1]++}}
    }
    totalSentences+=st;totalTokens+=tok;corpusStats.push({file:corpus.name,blob_sha:corpus.sha,sentences:st,tokens:tok,skipped_unidic_rows:bad});
  }
  return {schema_version:1,source:"Universal Dependencies Japanese-GSD (news/blog; not CEJC conversation)",source_url:"https://github.com/UniversalDependencies/UD_Japanese-GSD",license:"CC BY-SA 4.0; see upstream README and LICENSE for underlying text terms",corpora:corpusStats,total_sentences:totalSentences,total_tokens:totalTokens,word_columns:["id","sentence_count","suw_tokens","additional_luw_tokens","suw_verb_tokens","suw_verb_with_obj","suw_alias_tokens"],word_counts:words.map((w,i)=>[w.id,...stats[i]]),pair_columns:["id_a","id_b","co_sentence_count","suw_direct_dependency_edges"],pairs:[...pairs].sort((a,b)=>a[0]-b[0]).map(([k,v])=>[words[Math.floor(k/N)].id,words[k%N].id,...v])};
}
function buildHanja(selection, raw, cejcTsv){
  const stats = new Map(), seen=new Set(), cejc=new Map();
  const wanted=new Set(selection.flatMap(h=>[h.character,h.traditional].filter(Boolean)));
  let allValid=0; 
  for(const line of raw.split(/\r?\n/)){if(!line||line.startsWith("#"))continue;const [r,w]=line.split(":");if(!r||!w||!/^([가-힣]{2,})$/u.test(r)||!/^(\p{Script=Han}{2,})$/u.test(w))continue;const a=[...r],b=[...w];if(a.length!==b.length)continue;const k=r+"\t"+w;if(seen.has(k))continue;seen.add(k);allValid++;
    // Count a distinct dictionary entry at most once per char/reading pair, even if repeated.
    const perWord=new Set(b.map((c,i)=>c+"\t"+a[i]));
    for(const x of perWord){const [c,reading]=x.split("\t");if(!wanted.has(c))continue;if(!stats.has(c))stats.set(c,new Map());const m=stats.get(c);m.set(reading,(m.get(reading)||0)+1)}
  }
  let rows=0;
  for(const l of cejcTsv.trimEnd().split(/\r?\n/).slice(1)){const t=l.split("\t");if(t.length!==8||!Number.isFinite(+t[6]))throw Error("bad CEJC line");rows++;for(const c of t[2])if(wanted.has(c)&&c!=="々")cejc.set(c,(cejc.get(c)||0)+Number(t[6]));}
  const maximum=Math.max(...selection.filter(h=>h.character!=="々").map(h=>cejc.get(h.character)||0));
  const quant=x=>Math.round(x*10000)/10000;
  const results=selection.map(h=>{
    if(h.character==="々")return {character:h.character,status:"iteration_mark",cejc_lemma_character_occurrences:null,character_frequency_score:null,dictionary_form:null,dictionary_type_support:[],korean_reading_corpus_frequency:null};
    const dictionaryForm=h.traditional||h.character,m=stats.get(dictionaryForm)||new Map();
    const denom=[...m.values()].reduce((a,b)=>a+b,0), count=cejc.get(h.character)||0;
    return {character:h.character,traditional:h.traditional??null,status:h.status,display:h.display,cejc_lemma_character_occurrences:count,character_frequency_score:quant(Math.log1p(count)/Math.log1p(maximum)),dictionary_form:dictionaryForm,dictionary_reading_type_total:denom,dictionary_type_support:[...m].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],"ko")).map(([reading,count])=>({reading,count,share:quant(count/denom)})),display_reading_type_support:h.display.map(gloss=>{let r=gloss.trim().match(/([가-힣])$/u)?.[1]??null;return {gloss,reading:r,types:r===null?null:m.get(r)||0,share:r===null||!denom?null:quant((m.get(r)||0)/denom)}}),korean_reading_corpus_frequency:null,korean_reading_corpus_status:"not_measured"};
  });
  return {schema_version:1,raw_dictionary_distinct_full_hanja_compounds:allValid,cejc_rows:rows,character_frequency_max:maximum,definition:"CEJC lemma-character weighted counts are Japanese orthography exposure proxies, not Korean reading frequencies. Aligned libhangul compound dictionary entry counts are type support, not token usage. Source-selected traditional forms are used for dictionary counts; mixed-script and unequal-length entries excluded. Korean corpus reading frequency remains null.",results};
}
function buildScores(words, order, hanjaScores, evidence, curated, config) {
 const N=words.length, idMap=new Map(words.map((x,i)=>[x.id,i]));
 const check=(c,m)=>{if(!c)throw Error(m)};
 check(N===2961&&idMap.size===N,"word IDs");
 const ord=new Map(order.map(x=>["N3:"+x.source_rank,x]));
 check(ord.size===1652,"N3 taxonomy");
 const scale=10000, q=x=>x===null?null:Math.round(Math.max(0,Math.min(1,x))*scale), f=x=>x===null?null:x/scale;
 const stop=new Set("a an the to of in on at by for from with into or and as be is are was were been being do does did have has had it its one one's something someone etc e g s that this these those than about so up out off oneself one's you your".split(" "));
 const tokenizeEn=s=>[...new Set((s.normalize("NFKC").toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g)||[]).filter(t=>!stop.has(t)))];
 const tokenizeKo=s=>[...new Set((s.normalize("NFKC").match(/[가-힣]+/gu)||[]).filter(t=>t.length>0))];
 function vectors(tokenizer,field){const docs=words.map(w=>tokenizer(w[field]));const df=new Map();for(const d of docs)for(const t of d)df.set(t,(df.get(t)||0)+1);return docs.map(d=>{const m=new Map(d.map(t=>[t,Math.log((N+1)/(df.get(t)+1))+1]));const norm=Math.sqrt([...m.values()].reduce((a,b)=>a+b*b,0));if(norm)for(const [t,v]of m)m.set(t,v/norm);return m})}
 const en=vectors(tokenizeEn,"meaning_en"),ko=vectors(tokenizeKo,"meaning_ko");
 const dot=(a,b)=>{if(a.size>b.size)[a,b]=[b,a];let s=0;for(const [k,v]of a){const u=b.get(k);if(u)s+=v*u}return Math.min(1,s)};
 const charMap=new Map(hanjaScores.results.map(h=>[h.character,h]));
 const chars=words.map(w=>new Set([...w.word.normalize("NFKC")].filter(c=>/\p{Script=Han}/u.test(c)&&c!=="々")));
 const groups=words.map(w=>ord.get(w.id)??null);
 const charExposure=chars.map(s=>{if(!s.size)return null;const scores=[...s].map(c=>charMap.get(c)?.character_frequency_score);check(scores.every(Number.isFinite),"missing character");return q(scores.reduce((a,b)=>a+b,0)/scores.length)});
 const matched=w=>w.cejc?.rank_confidence==="lemma_pos_match"&&Number.isFinite(w.cejc.pmw)&&w.cejc.pmw>=0;
 const maxPmw=Math.max(...words.filter(matched).map(w=>w.cejc.pmw));
 const freq=words.map(w=>matched(w)?q(Math.log1p(w.cejc.pmw)/Math.log1p(maxPmw)):null);
 const counts=Array(N);for(const row of evidence.word_counts){const i=idMap.get(row[0]);check(i!==undefined&&!counts[i],"corpus word key");counts[i]=row.slice(1);check(row.slice(1).every(n=>Number.isInteger(n)&&n>=0),"invalid corpus count");check(row[1]<=evidence.total_sentences&&row[5]<=row[4],"corpus count bounds")}
 check(counts.every(Boolean)&&evidence.word_counts.length===N,"corpus counts missing");
 const key=(i,j)=>Math.min(i,j)*N+Math.max(i,j);
 const observed=new Map();
 for(const [a,b,c,d]of evidence.pairs){const i=idMap.get(a),j=idMap.get(b);check(i!==undefined&&j!==undefined&&i<j&&!observed.has(key(i,j)),"corpus pair ID/order");
 check(Number.isInteger(c)&&c>0&&c<=Math.min(counts[i][0],counts[j][0])&&Number.isInteger(d)&&d>=0,"pair count bounds");observed.set(key(i,j),[c,d]);}
 const trans=new Map(),wordPairs=Array.from({length:N},()=>[]);
 for(const p of curated.pairs){const t=idMap.get(p.transitive),i=idMap.get(p.intransitive);check(t!==undefined&&i!==undefined&&t!==i&&!trans.has(key(t,i)),"transitivity pair");check(words[t].word===p.transitive_word&&words[i].word===p.intransitive_word,"transitivity spelling");trans.set(key(t,i),1);wordPairs[t].push({id:p.intransitive,role:"transitive"});wordPairs[i].push({id:p.transitive,role:"intransitive"});}
 const w=config.pair_weights,v=config.word_weights;check(Object.values(w).reduce((a,b)=>a+b,0)===100&&Object.values(v).reduce((a,b)=>a+b,0)===100,"weights sum");
 const sumWeighted=(vals,weights)=>{let total=0,coverage=0;for(const [k,x]of Object.entries(vals)){if(x!==null){total+=x*weights[k];coverage+=weights[k]}}return [Math.round(total/100),coverage]};
 const best=Array.from({length:N},()=>({semantic:null,collocation:null,shared_kanji:null,combined:0,best_neighbor:null,transitivity:null}));
 const header="word_a\tword_b\tgloss_similarity\tgroup_affinity\tsemantic\tco_sentences\tdependency_edges\tcollocation\ttransitivity\tshared_kanji\tfrequency_mean\tcomposite\tknown_weight\n";
 const shards=[];let lines=[],shardRows=0,realRows=0,rawLen=header.length;
 const flush=()=>{if(!lines.length)return;shards.push(header+lines.join("\n")+"\n");lines=[];rawLen=header.length;shardRows=0};
 const update=(i,j,semantic,collocation,t,shared,combined)=>{
   const b=best[i];for(const [name,s]of Object.entries({semantic,collocation,transitivity:t,shared_kanji:shared}))if(s!==null&&(b[name]===null||s>b[name]))b[name]=s;
   if(b.best_neighbor===null||combined>b.combined){b.combined=combined;b.best_neighbor=words[j].id}
 };
 let countSem=0,countColloc=0,countShare=0,countTrans=0;
 for(let i=0;i<N;i++)for(let j=i+1;j<N;j++){
  const ew=en[i].size&&en[j].size?dot(en[i],en[j]):null,kw=ko[i].size&&ko[j].size?dot(ko[i],ko[j]):null;
  const gloss=ew===null?kw:kw===null?ew:0.75*ew+0.25*kw;
  const ga=groups[i]&&groups[j]?(groups[i].group_id===groups[j].group_id?1:groups[i].domain_id===groups[j].domain_id?0.25:0):null;
  const semantic=q(ga===null?gloss:gloss===null?ga:0.7*gloss+0.3*ga), glossScore=q(gloss), groupScore=q(ga);
  const p=observed.get(i*N+j), co=p?.[0]??0, dep=p?.[1]??0;
  const attested=counts[i][0]>0&&counts[j][0]>0;
  const colloc=attested?q(0.65*(2*co/(counts[i][0]+counts[j][0]))*(co/(co+3))+0.35*dep/(dep+3)):null;
  const t=trans.has(i*N+j)?scale:null;
  let common=0;for(const c of chars[i])if(chars[j].has(c))common++;
  const union=chars[i].size+chars[j].size-common,shared=union?q(common/union):null;
  const fm=freq[i]!==null&&freq[j]!==null?Math.round((freq[i]+freq[j])/2):null;
  const [total,known]=sumWeighted({semantic,collocation:colloc,transitivity:t,shared_kanji:shared,frequency:fm},w);
  update(i,j,semantic,colloc,t,shared,total);update(j,i,semantic,colloc,t,shared,total);
  if(semantic>0)countSem++;if(colloc>0)countColloc++;if(shared>0)countShare++;if(t!==null)countTrans++;
  // For omitted pair: all relation components that are applicable are exactly zero;
  // observed co/dependency counts are zero; unknown remains null by documented rules.
  if(!(semantic>0||glossScore>0||groupScore>0||p||t!==null||shared>0))continue;
  const row=[words[i].id,words[j].id,glossScore,groupScore,semantic,co,dep,colloc,t,shared,fm,total,known].map(x=>x===null?"":x).join("\t");
  if(rawLen+row.length+1>config.shard_max_chars)flush();lines.push(row);rawLen+=row.length+1;shardRows++;realRows++;
 }
 flush();
 const records=words.map((word,i)=>{
  const b=best[i], c=counts[i],p=wordPairs[i], [priority,known]=sumWeighted({semantic:b.semantic,collocation:b.collocation,transitivity:b.transitivity,shared_kanji:b.shared_kanji,frequency:freq[i],character_exposure:charExposure[i]},v);
  return {id:word.id,level:word.level,source_rank:word.rank,word:word.word,reading:word.reading,translation_status:word.translation_status,current_learning_index:groups[i]?.learning_index??null,domain_id:groups[i]?.domain_id??null,group_id:groups[i]?.group_id??null,frequency_score:freq[i],cejc_rank:matched(word)?word.cejc.rank:null,cejc_pmw:matched(word)?word.cejc.pmw:null,cejc_status:word.cejc?.status??"unavailable",gsd_sentences:c[0],gsd_suw_tokens:c[1],gsd_extra_luw_tokens:c[2],gsd_suw_verb_tokens:c[3],gsd_suw_verb_with_obj:c[4],gsd_object_observation_ratio:c[3]?q(c[4]/c[3]):null,max_semantic_score:b.semantic,max_collocation_score:b.collocation,max_transitivity_score:b.transitivity,transitivity_pairs:p,max_shared_kanji_score:b.shared_kanji,kanji_character_exposure_score:charExposure[i],best_pair_composite:b.combined,best_pair_id:b.best_neighbor,priority_score:priority,known_weight:known,hanja_korean_corpus_reading_frequency:null};
 });
 for(const lv of ["N3","N4","N5"]){const r=records.filter(x=>x.level===lv).sort((a,b)=>b.priority_score-a.priority_score||b.known_weight-a.known_weight||a.source_rank-b.source_rank);r.forEach((x,i)=>x.priority_rank_within_level=i+1)}
 const summary={word_count:N,all_possible_pairs:N*(N-1)/2,stored_pairs:realRows,implicit_zero_relation_pairs:N*(N-1)/2-realRows,semantic_positive_pairs:countSem,collocation_positive_pairs:countColloc,shared_kanji_positive_pairs:countShare,curated_transitivity_pairs:countTrans,word_frequency_covered:freq.filter(x=>x!==null).length,word_gsd_covered:counts.filter(x=>x[0]>0).length,word_transitivity_covered:wordPairs.filter(t=>t.length).length,levels:["N3","N4","N5"].map(l=>{const r=records.filter(x=>x.level===l);return {level:l,words:r.length,frequency_available:r.filter(x=>x.frequency_score!==null).length,gsd_attested:r.filter(x=>x.gsd_sentences>0).length,transitivity_linked:r.filter(x=>x.transitivity_pairs.length).length}}),pair_shards:shards.map((s,i)=>({filename:"pairs-"+String(i+1).padStart(3,"0")+".tsv",rows:s.trimEnd().split("\n").length-1,chars:s.length}))};
 check(summary.pair_shards.reduce((s,x)=>s+x.rows,0)===realRows,"shard count");
 return {records,shards,summary,maxPmw};
}

const DIR=__dirname, PROCESSED=path.join(DIR,"..","processed");
const read=(p)=>fs.readFileSync(p,"utf8").replace(/^\uFEFF/,"");
const readJSON=(p)=>JSON.parse(read(p));
const src=(p)=>readJSON(path.join(PROCESSED,p));
const own=(p)=>readJSON(path.join(DIR,p));
const pretty=x=>JSON.stringify(x,null,2)+"\n";
const lines=x=>x.map(v=>JSON.stringify(v)).join("\n")+"\n";
const blobHash=(b)=>crypto.createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
function loadEvidence(){
 const evidence=own("corpus-evidence.json");
 evidence.pairs=evidence.pair_files.flatMap(file=>read(path.join(DIR,file)).trimEnd().split(/\r?\n/).slice(1).map(line=>{const a=line.split("\t");if(a.length!==4)throw Error("Bad corpus row "+line);return [a[0],a[1],+a[2],+a[3]]}));
 return evidence;
}
function generate(){
 const args=process.argv.slice(2);
 if(args.includes("--help")){console.log("node build-scores.cjs [--check|--write] [--ud-dir PATH]\nDefault: --check. --ud-dir verifies exact upstream blobs and regenerates corpus evidence before comparing it. --write saves scores only; never writes lessons.");return}
 if(args.some((a,i)=>!["--check","--write","--ud-dir"].includes(a)&&args[i-1]!=="--ud-dir"))throw Error("Unknown argument");
 if(args.includes("--check")&&args.includes("--write"))throw Error("Select one mode");
 const write=args.includes("--write"), udIndex=args.indexOf("--ud-dir");
 const words=[3,4,5].flatMap(n=>src("n"+n+"-vocabulary-frequency.json").map(w=>({...w,level:"N"+n,id:"N"+n+":"+w.rank})));
 const cfg=own("config.json"),curated=own("transitivity-pairs.json"),ev=loadEvidence(),old=own("summary.json");
 const rawBuffer=fs.readFileSync(path.join(DIR,"..","raw","hanja.txt"));
 // Git on Windows may convert LF to CRLF: verify raw bytes or LF-normalized UTF-8 bytes.
 const rawText=rawBuffer.toString("utf8").replace(/^\uFEFF/,"");
 const normalized=Buffer.from(rawText.replace(/\r\n/g,"\n"),"utf8");
 if(blobHash(rawBuffer)!==old.libhangul_raw_blob_sha&&blobHash(normalized)!==old.libhangul_raw_blob_sha)throw Error("libhangul dictionary changed: verify provenance before rebuilding");
 if(udIndex!==-1){
   const folder=args[udIndex+1];if(!folder||folder.startsWith("--"))throw Error("--ud-dir requires path");
   const corpora=ev.corpora.map(c=>{const b=fs.readFileSync(path.join(folder,c.file));if(blobHash(b)!==c.blob_sha)throw Error("Corpus blob mismatch: "+c.file);return {name:c.file,sha:c.blob_sha,text:b.toString("utf8")}});
   const regenerated=buildEvidence(words,corpora);
   if(JSON.stringify(regenerated.word_counts)!==JSON.stringify(ev.word_counts)||JSON.stringify(regenerated.pairs)!==JSON.stringify(ev.pairs))throw Error("Corpus evidence mismatch");
 }
 const h=buildHanja(src("hanja-selection.json"),rawText,read(path.join(PROCESSED,"cejc-202209-overall.tsv")));
 const res=buildScores(words,src("n3-learning-order-draft.json"),h,ev,curated,cfg);
 const output={"hanja-scores.json":JSON.stringify(h)+"\n"};
 const wordFiles=[];
 for(const level of ["N3","N4","N5"]){const rows=res.records.filter(x=>x.level===level);for(let i=0;i<rows.length;i+=500){const file="words-"+level+"-"+String(i/500+1).padStart(3,"0")+".jsonl";const subset=rows.slice(i,i+500);output[file]=lines(subset);wordFiles.push({filename:file,rows:subset.length})}}
 for(let i=0;i<res.shards.length;i++)output[res.summary.pair_shards[i].filename]=res.shards[i];
 const summary={schema_version:1,...res.summary,word_files:wordFiles,hanja_symbols:h.results.length,hanja_characters:h.results.length-1,hanja_dictionary_type_support_covered:h.results.filter(x=>x.dictionary_reading_type_total>0).length,hanja_cejc_lemma_character_nonzero:h.results.filter(x=>x.cejc_lemma_character_occurrences>0).length,hanja_korean_token_reading_frequency_covered:0,gsd_corpus_sentences:ev.total_sentences,gsd_corpus_tokens:ev.total_tokens,gsd_observed_pairs:ev.pairs.length,gsd_observed_dependency_pairs:ev.pairs.filter(x=>x[3]>0).length,libhangul_raw_blob_sha:old.libhangul_raw_blob_sha,libhangul_aligned_distinct_compounds:h.raw_dictionary_distinct_full_hanja_compounds,original_checkpoint:old.original_checkpoint,unchanged:old.unchanged};
 output["summary.json"]=pretty(summary);
 if(write){for(const [name,body]of Object.entries(output))fs.writeFileSync(path.join(DIR,name),body,"utf8");console.log("Wrote "+Object.keys(output).length+" score files. Manifest is authoritative; old shard files, if any, were not deleted.")}
 else{const failed=[];for(const [name,body]of Object.entries(output)){const p=path.join(DIR,name);if(!fs.existsSync(p)||read(p).replace(/\r\n/g,"\n")!==body)failed.push(name)}if(failed.length)throw Error("Not reproducible: "+failed.join(", "));console.log("PASS: "+summary.word_count+" word records, "+summary.stored_pairs+" stored pairs, "+summary.hanja_characters+" characters; "+Object.keys(output).length+" generated files match.")}
}
if(require.main===module)generate();
module.exports={buildEvidence,buildHanja,buildScores};
