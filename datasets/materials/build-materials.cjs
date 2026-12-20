"use strict";
// Independent learning-material database. Node.js 18+, no external packages. No sentences.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),cp=require("node:child_process");
const {rules,conjugate,classify,validateRules}=require("./conjugation-rules.cjs");
const OUT=__dirname,ROOT=path.resolve(OUT,"../.."),PROC=path.join(ROOT,"datasets/processed"),SCO=path.join(ROOT,"datasets/scores"),EVID=path.join(OUT,"source-evidence");
const read=p=>fs.readFileSync(p,"utf8").replace(/^\uFEFF/,"").replace(/\r\n/g,"\n");
const J=p=>JSON.parse(read(p));const JL=p=>read(p).trim().split("\n").filter(Boolean).map(JSON.parse);
const fmt=x=>JSON.stringify(x,null,2)+"\n",jsonl=a=>a.map(x=>JSON.stringify(x)).join("\n")+"\n";
const digest=s=>crypto.createHash("sha256").update(s,"utf8").digest("hex");
const norm=s=>String(s??"").normalize("NFKC");
const hira=s=>norm(s).replace(/[\u30a1-\u30f6]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
const isHan=c=>/\p{Script=Han}/u.test(c)&&c!=="々";
const chars=s=>[...norm(s)];
const q=x=>x===null?null:Math.round(Math.max(0,Math.min(1,x))*10000);
const assert=(x,m)=>{if(!x)throw Error(m)};
const add=(m,k,v)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(v)};
const key=(a,b)=>a<b?a+"\t"+b:b+"\t"+a;
const count=(a,p)=>a.filter(p).length;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function composite(vals,weights){let sum=0,known=0;for(const [k,w] of Object.entries(weights)){const v=vals[k];assert(v===null||Number.isFinite(v),"missing score field "+k);if(v!==null){assert(v>=0&&v<=10000,"score range "+k);sum+=v*w;known+=w}}return {score:Math.round(sum/100),known_weight:known}}
function logScore(n,max){return n===null||!Number.isFinite(n)||max<=0?null:q(Math.log1p(n)/Math.log1p(max))}
function editOne(a,b){if(a===b)return false;if(Math.abs(a.length-b.length)>1||Math.min(a.length,b.length)<2)return false;if(a.length>b.length)[a,b]=[b,a];let i=0,j=0,d=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;}else{if(++d>1)return false;if(a.length===b.length)i++;j++;}}return d+(b.length-j)+(a.length-i)===1}
function posFamily(p){return p?.split("-")[0]??null}
function build(){
 const cfg=J(path.join(OUT,"config.json")),oldSummary=J(path.join(SCO,"summary.json")),sourceMeta=J(path.join(EVID,"sources.json"));
 for(const weights of [cfg.word_weights,cfg.pair_weights])assert(Object.values(weights).every(v=>Number.isFinite(v)&&v>=0)&&Object.values(weights).reduce((a,b)=>a+b,0)===100,"weights");
 assert(cfg.scale===10000,"score scale");
 const srcfiles=[...["n3","n4","n5"].map(n=>"datasets/processed/"+n+"-vocabulary-frequency.json"),"datasets/processed/hanja-selection.json","datasets/processed/cejc-unresolved-review.json","datasets/processed/n3-learning-order-draft.json","datasets/processed/cejc-source.json","datasets/processed/cejc-202209-overall.tsv","datasets/scores/summary.json","datasets/scores/config.json","datasets/scores/transitivity-pairs.json","datasets/scores/hanja-scores.json","datasets/scores/corpus-evidence.json",...oldSummary.word_files.map(x=>"datasets/scores/"+x.filename),...oldSummary.pair_shards.map(x=>"datasets/scores/"+x.filename),...sourceMeta.files.map(f=>"datasets/materials/source-evidence/"+f),"datasets/materials/source-evidence/sources.json","datasets/materials/config.json","datasets/materials/conjugation-rules.cjs","datasets/materials/build-materials.cjs"];
 const inputs=Object.fromEntries(srcfiles.map(f=>[f,digest(read(path.join(ROOT,f)))]));
 const raw=[3,4,5].flatMap(n=>J(path.join(PROC,"n"+n+"-vocabulary-frequency.json")).map(v=>({...v,id:"N"+n+":"+v.rank,level:"N"+n})));
 const ext=sourceMeta.files.filter(f=>/^words-/.test(f)).flatMap(f=>JL(path.join(EVID,f))),extmap=new Map(ext.map(v=>[v.id,v]));
 const scs=oldSummary.word_files.flatMap(x=>JL(path.join(SCO,x.filename))),scmap=new Map(scs.map(x=>[x.id,x]));
 const reviews=J(path.join(PROC,"cejc-unresolved-review.json")),revmap=new Map(reviews.map(x=>["N"+x.level+":"+x.source_rank,x]));
 const hsel=J(path.join(PROC,"hanja-selection.json")),hsmap=new Map(J(path.join(SCO,"hanja-scores.json")).results.map(h=>[h.character,h]));
 const hext=new Map(JL(path.join(EVID,"kanji.jsonl")).map(h=>[h.character,h]));
 const oldOrder=new Map(J(path.join(PROC,"n3-learning-order-draft.json")).map(o=>["N3:"+o.source_rank,o]));
 const freqKeys=["jkfreq","jkwiki","jksub"],freqNames={jkfreq:"leeds_web",jkwiki:"kftt_wikipedia",jksub:"opensubtitles_2018"};
 const maxFreq=Object.fromEntries(freqKeys.map(k=>[k,Math.max(...ext.map(x=>x.frequencies[k]?.count??0))]));
 const words=[],byid=new Map,byRead=new Map,bySpelling=new Map,occ=new Map,conjugations=[],reverse=new Map;
 for(const v of raw){
  const e=extmap.get(v.id),sc=scmap.get(v.id);assert(e&&sc&&sc.word===v.word&&sc.reading===v.reading,"word source mismatch "+v.id);
  const spelling=norm(v.word),reading=hira(v.reading),d=e.openjlpt,tags=d?.pos??[];
  if(d)assert(norm(d.word)===spelling&&hira(d.reading)===reading,"dictionary key mismatch "+v.id);
  const ce=v.cejc??{},matched=ce.rank_confidence==="lemma_pos_match",cepos=matched?ce.pos??null:null;
  let cls=classify(tags),group=cls?.startsWith("v5")?1:cls?.startsWith("v1")?2:cls==="vk"||cls?.startsWith("vs")?3:null;
  const adj=cls==="adj-i"||cls==="adj-ix"?"i":cls==="adj-na"?"na":null;
  const tr=tags.includes("vi")&&tags.includes("vt")?"both_sense_dependent":tags.includes("vi")?"intransitive_entry":tags.includes("vt")?"transitive_entry":null;
  const tokens=chars(spelling),h=Array.from(new Set(tokens.filter(isHan)));
  let alignment=e.furigana??null;
  if(alignment&&!(norm(alignment.map(x=>x.ruby).join(""))===spelling&&hira(alignment.map(x=>x.rt??x.ruby).join(""))===reading))alignment=null;
  const parts=[];if(alignment){let start=0;for(const seg of alignment){const n=chars(seg.ruby).length;parts.push({text:seg.ruby,reading:seg.rt==null?null:hira(seg.rt),start,end_exclusive:start+n,source:"jmdict_furigana",type:n===1?"single_character":"segment"});start+=n}}
  // A word consisting of one kanji has a whole-word reading; no segmentation inference needed.
  if(!parts.length&&tokens.length===1&&isHan(tokens[0]))parts.push({text:tokens[0],reading,start:0,end_exclusive:1,source:"whole_word_reading",type:"single_character"});
  const occurrences=[];for(let i=0;i<tokens.length;i++){const c=tokens[i];if(!isHan(c))continue;const p=parts.find(p=>p.start<=i&&i<p.end_exclusive);const actual=p?.end_exclusive-p?.start===1?p.reading:null;const entry={word_id:v.id,position:i,character:c,kanji_id:"K:"+c,reading:actual,reading_status:actual?"aligned_single_character":p?.reading?"group_reading_not_separable":"unresolved",group_reading:p?.reading??null};occurrences.push(entry);add(occ,c,entry)}
  const fr={cejc_202209:{status:ce.rank_confidence??"unavailable",rank:matched?ce.rank:null,raw_tokens:matched?ce.frequency:null,per_million:matched?ce.pmw:null,lemma:matched?ce.lemma:null,reading:matched?ce.reading:null,pos:cepos,sublemma:matched?ce.sublemma??null:null},gsd_news_blog:{sentences:sc.gsd_sentences,suw_tokens:sc.gsd_suw_tokens,extra_luw_tokens:sc.gsd_extra_luw_tokens,suw_per_million:sc.gsd_suw_tokens?sc.gsd_suw_tokens*1e6/oldSummary.gsd_corpus_tokens:null,source:"GSD observed SUW counts, not exhaustive frequency; extra LUW separate"}};
  for(const k of freqKeys){const f=e.frequencies[k];fr[freqNames[k]]=f?{...f,per_million:k==="jkfreq"?f.count*1e6/sourceMeta.corpus_metadata[k].corpus_size_tokens:k==="jkwiki"?f.count*1e6/sourceMeta.corpus_metadata[k].total_tokens:null,normalized_score:logScore(f.count,maxFreq[k])}:null}
  const covered=occurrences.filter(o=>o.reading!==null).length;
  const rawEase={kanji_count:occurrences.length,reading_length:chars(reading).length,level:v.level};const ease=q(1/(1+0.18*rawEase.kanji_count+0.05*rawEase.reading_length+({N5:0,N4:0.2,N3:0.4})[v.level]));
  const scoreComponents={semantic:sc.max_semantic_score,collocation_gsd:sc.max_collocation_score,transitivity:sc.max_transitivity_score,shared_kanji:sc.max_shared_kanji_score,cejc:sc.frequency_score,web:fr.leeds_web?.normalized_score??null,wikipedia:fr.kftt_wikipedia?.normalized_score??null,subtitles:fr.opensubtitles_2018?.normalized_score??null,character_exposure:sc.kanji_character_exposure_score,reading_support:occurrences.length?q(covered/occurrences.length):null,ease_proxy:ease};
  const scored=composite(scoreComponents,cfg.word_weights);
  let conjugationClass=cls;if(!cls&&tags.length===1&&tags[0]==="n")conjugationClass="noun-copula";
  let forms=conjugationClass?conjugate(reading,conjugationClass,true):null,display=conjugationClass?conjugate(spelling,conjugationClass,false):null;
  // Only suffix-valid, paired forms are exported. Source-derived conjugation is retained separately as evidence.
  if(forms&&display&&Object.keys(forms).every(k=>typeof display[k]==="string")){
   const record={word_id:v.id,jmdict_id:d?.jmdict_id??null,class:conjugationClass,verb_group:group,kind:conjugationClass==="noun-copula"?"copula_attachment":conjugationClass.startsWith("vs")&&!reading.endsWith("する")?"suru_derivation":"lexical_inflection",forms:Object.keys(forms).map(k=>({form:k,reading:forms[k],surface:display[k]})),status:"rule_generated_not_corpus_attested",reference_source:e.conjugation??null};
   conjugations.push(record);for(const f of record.forms){const k=norm(f.surface)+"\t"+hira(f.reading);add(reverse,k,{word_id:v.id,form:f.form})}
  }else if(e.conjugation){const ref=e.conjugation;const f=Object.entries(ref.forms).filter(([k,r])=>typeof r==="string"&&typeof ref.display_forms?.[k]==="string").map(([k,r])=>({form:k,reading:hira(r),surface:ref.display_forms[k]}));if(f.length){conjugations.push({word_id:v.id,jmdict_id:d?.jmdict_id??null,class:ref.class,verb_group:group,kind:"source_table",forms:f,status:"source_rule_generated_not_corpus_attested",reference_source:ref});for(const z of f)add(reverse,norm(z.surface)+"\t"+hira(z.reading),{word_id:v.id,form:z.form})}}
  const w={id:v.id,level:v.level,source_rank:v.rank,spelling:v.word,normalized_spelling:spelling,reading_hiragana:reading,source_reading:v.reading,base_form:d?v.word:matched?ce.lemma??null:null,base_form_status:d?"matched_dictionary_headword":matched?"cejc_lemma_candidate":"unresolved",alternative_spellings:[...new Set([...(d?.other_forms??[]),...(matched&&ce.lemma!==v.word?[ce.lemma]:[])].filter(Boolean))],meaning_ko:v.meaning_ko,meaning_en:v.meaning_en,meaning_segments_ko:v.meaning_ko.split(/\s*;\s*/).filter(Boolean).map((text,i)=>({id:v.id+":gloss:"+(i+1),text,status:"editorial_gloss_segment_not_dictionary_sense"})),independent_dictionary:d??null,pos_jmdict:tags,pos_cejc:cepos,pos_family_cejc:posFamily(cepos),pos_status:tags.length?"exact_headword_reading_match_not_sense_specific":cepos?"cejc_only":"unresolved",verb_group:group,verb_class:cls?.startsWith("v")?cls:null,transitivity:tr,adjective_class:adj,inflectable:conjugations.at(-1)?.word_id===v.id?conjugations.at(-1).kind!=="copula_attachment":null,kanji_ids:h.map(c=>"K:"+c),kanji_occurrences:occurrences,iteration_mark_positions:tokens.map((c,i)=>c==="々"?i:-1).filter(i=>i>=0),reading_alignment:parts,homophone_ids:[],homograph_ids:[],source_review_required:v.translation_status==="source_review_required",meaning_review_status:v.translation_status,meaning_review_note:v.review_note_ko??null,frequency:fr,frequency_review:revmap.get(v.id)??null,scores:{components:scoreComponents,composite:scored.score,known_weight:scored.known_weight,previous_priority:sc.priority_score,difficulty_proxy:10000-ease,reading_alignment_coverage:scoreComponents.reading_support,confusion_candidate_max:null,prerequisite_support:null},difficulty_inputs:rawEase,learning:{existing_index:oldOrder.get(v.id)?.learning_index??null,existing_group:sc.group_id??null,existing_domain:sc.domain_id??null,group:sc.group_id??null,group_source:sc.group_id?"existing_editorial_n3":null},sources:{core:"Shikken/JMdict Korean editorial draft",dictionary:d?"openjlpt":null,alignment:parts.length?"jmdictFurigana or whole word":"unresolved",frequency:"source-specific corpus fields"},linguistic_review:"not_independently_certified"};
  words.push(w);byid.set(w.id,w);add(byRead,reading,w);add(bySpelling,spelling,w);
 }
 for(const w of words){w.homophone_ids=(byRead.get(w.reading_hiragana)||[]).filter(v=>v.id!==w.id&&v.normalized_spelling!==w.normalized_spelling).map(v=>v.id);w.homograph_ids=(bySpelling.get(w.normalized_spelling)||[]).filter(v=>v.id!==w.id&&v.reading_hiragana!==w.reading_hiragana).map(v=>v.id)}
 const kanji=hsel.filter(x=>x.character!=="々").map(h=>{
  const k=hext.get(h.character),hs=hsmap.get(h.character),entries=occ.get(h.character)||[];assert(k&&hs,"kanji source "+h.character);
  const proxy=new Map(),seen=new Set;
  for(const e of entries){const w=byid.get(e.word_id),c=w.frequency.cejc_202209;if(e.reading&&Number.isFinite(c.raw_tokens)){const z=[c.lemma,c.reading,c.pos,c.sublemma,e.position,e.reading].join("\t");if(!seen.has(z)){seen.add(z);proxy.set(e.reading,(proxy.get(e.reading)||0)+c.raw_tokens)}}}
  const exp=[...proxy].sort((a,b)=>b[1]-a[1]||cmp(a[0],b[0])).map(([reading,weighted_lemma_count])=>({reading,weighted_lemma_count}));
  return {id:"K:"+h.character,character:h.character,japanese_form:h.character,kyujitai:h.traditional??null,korean_correspondence:h.traditional??null,variant_status:h.traditional?"existing_editorial_mapping":"no_independent_variant_assignment",japanese_on_readings:k.readings_on,japanese_kun_readings:k.readings_kun,japanese_name_readings:k.name_readings,korean_candidates:h.candidates??[],korean_display:h.display??[],representative_korean:h.display?.[0]??null,representative_basis:h.source??h.status,additional_korean_readings_kanjidic2:k.kanjidic2_korean_hangul,strokes:k.strokes,radical:{number:k.radical_number,glyph:k.radical_glyph,source:k.radical_source,unihan_kRSKangXi:k.classical_radical_unihan},word_occurrences:entries,word_ids:[...new Set(entries.map(x=>x.word_id))],exposure:{cejc_lemma_character_occurrences:hs.cejc_lemma_character_occurrences,normalized:hs.character_frequency_score,newspaper_kanji_rank:k.newspaper_rank,aligned_cejc_lemma_reading_proxy:exp,actual_japanese_reading_token_frequency:null,korean_dictionary_type_support:hs.dictionary_type_support,korean_dictionary_type_total:hs.dictionary_reading_type_total,korean_actual_reading_token_frequency:null},sources:{japanese_dictionary:k.japanese_dictionary_source,korean_selection:h.status,reading_proxy:"matched CEJC lemma count × known furigana position; deduplicated by lemma/reading/POS/sublemma/position/reading, not actual corpus surface reading"},review_status:"source_matched_not_independently_certified"};
 });
 const pairRows=new Map(),adj=new Map(),pairHeader="word_a\tword_b\tgloss_similarity\tgroup_affinity\tsemantic\tco_sentences\tdependency_edges\tcollocation\ttransitivity\tshared_kanji\tfrequency_mean\tcomposite\tknown_weight";
 const rels=[],relSeen=new Set(),relCounts={},prereqs=new Map;
 function relation(a,b,type,directed,evidence,score=null){assert(byid.has(a)&&byid.has(b)&&a!==b,"relation foreign key");if(!directed&&cmp(a,b)>0)[a,b]=[b,a];const k=[a,b,type].join("\t");if(relSeen.has(k))return;relSeen.add(k);rels.push({a,b,type,directed,evidence,score});relCounts[type]=(relCounts[type]||0)+1}
 const groupBest=new Map;
 for(const shard of oldSummary.pair_shards){const lines=read(path.join(SCO,shard.filename)).trimEnd().split("\n");assert(lines.shift()===pairHeader,"score header");assert(lines.length===shard.rows,"shard row count "+shard.filename);for(const l of lines){
  const t=l.split("\t"),[a,b]=t;assert(t.length===13&&byid.has(a)&&byid.has(b)&&a!==b,"pair format");const k=key(a,b);assert(!pairRows.has(k),"duplicate score pair");
  const values={semantic:+t[4],collocation:t[7]===""?null:+t[7],transitivity:t[8]===""?null:+t[8],shared_kanji:t[9]===""?null:+t[9],frequency_mean:t[10]===""?null:+t[10]};
  const p=composite(values,cfg.pair_weights);pairRows.set(k,p);add(adj,a,{id:b,score:p.score});add(adj,b,{id:a,score:p.score});
  for(const [x,y] of [[byid.get(a),byid.get(b)],[byid.get(b),byid.get(a)]])if(x.level!=="N3"&&y.learning.existing_group&&values.semantic>=cfg.learning.semantic_group_min){const old=groupBest.get(x.id);if(!old||values.semantic>old.score||(values.semantic===old.score&&cmp(y.id,old.anchor)<0))groupBest.set(x.id,{score:values.semantic,anchor:y.id,group:y.learning.existing_group,domain:y.learning.existing_domain})}
 }}
 assert(pairRows.size===oldSummary.stored_pairs,"pair coverage");
 for(const w of words){if(!w.learning.group){const m=groupBest.get(w.id);if(m){w.learning.group=m.group;w.learning.group_source="semantic_similarity_proxy_to_existing_n3_group";w.learning.group_anchor_id=m.anchor;w.learning.group_anchor_score=m.score;w.learning.domain_candidate=m.domain}else{w.learning.group="unassigned:"+ (w.pos_family_cejc??w.pos_jmdict[0]??"unknown");w.learning.group_source="unclassified_pos_bucket_not_semantic"}}}
 for(const p of J(path.join(SCO,"transitivity-pairs.json")).pairs)relation(p.transitive,p.intransitive,"transitivity_correspondence",true,{source:"existing_editorial_pairs",status:p.status},10000);
 for(const p of JL(path.join(EVID,"relations.jsonl"))){relation(p.a,p.b,p.relation==="antonym"?"jmdict_antonym":"jmdict_see_also",p.relation!=="antonym",{source:"jkindrix JMdict cross references",source_jmdict_id:p.source_jmdict_id,target_jmdict_id:p.target_jmdict_id,status:"entry_level_not_sense_specific"});}
 const jmd=new Map;for(const w of words)if(w.independent_dictionary)add(jmd,w.independent_dictionary.jmdict_id,w);
 for(const list of jmd.values())if(list.length>1)for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++)relation(list[i].id,list[j].id,"shared_jmdict_entry",false,{source:"exact OpenJLPT match",status:"candidate_alternate_or_sense_link"},10000);
 const levelNum={N5:0,N4:1,N3:2};const structures=words.map(w=>({w,s:chars(w.normalized_spelling),r:chars(w.reading_hiragana)}));
 const confMax=new Map;
 for(let i=0;i<structures.length;i++)for(let j=i+1;j<structures.length;j++){
  const A=structures[i],B=structures[j],a=A.w,b=B.w;
  const sameRead=a.reading_hiragana===b.reading_hiragana&&a.normalized_spelling!==b.normalized_spelling,sameSpell=a.normalized_spelling===b.normalized_spelling&&a.reading_hiragana!==b.reading_hiragana;
  if(sameRead)relation(a.id,b.id,"homophone",false,{source:"normalized exact kana, different spelling",status:"not necessarily different meanings"},10000);
  if(sameSpell)relation(a.id,b.id,"homograph",false,{source:"exact spelling, different reading"},10000);
  if(sameRead||sameSpell){confMax.set(a.id,10000);confMax.set(b.id,10000)}
  if(!sameSpell&&editOne(A.s,B.s)){const v=q(1-1/Math.max(A.s.length,B.s.length));relation(a.id,b.id,"similar_orthography_candidate",false,{source:"one character edit, each spelling at least 2 codepoints; not measured learner confusion"},v);confMax.set(a.id,Math.max(confMax.get(a.id)||0,v));confMax.set(b.id,Math.max(confMax.get(b.id)||0,v))}
  let short=A,long=B;if(short.s.length>long.s.length)[short,long]=[long,short];
  if(short.s.length<long.s.length&&short.s.some(isHan)&&long.w.normalized_spelling.includes(short.w.normalized_spelling)&&long.w.reading_hiragana.includes(short.w.reading_hiragana)){
   relation(short.w.id,long.w.id,"compound_component_candidate",true,{source:"proper spelling substring and kana substring; not morphological certification"});
   if(levelNum[short.w.level]<levelNum[long.w.level]){relation(short.w.id,long.w.id,"learning_prerequisite_candidate",true,{source:"lower-JLPT-level spelling-and-reading component; editorial learning heuristic"},10000);add(prereqs,long.w.id,short.w.id);}
  }
 }
 for(const w of words){w.scores.confusion_candidate_max=confMax.get(w.id)??null;w.scores.prerequisite_support=prereqs.has(w.id)?10000:null;w.learning.prerequisite_candidates=prereqs.get(w.id)??[]}
 // GSD dependency evidence is not directed; aggregate only known broad CEJC/JMdict tags where both sides have evidence.
 const pairPos={};for(const shard of oldSummary.pair_shards){for(const line of read(path.join(SCO,shard.filename)).trimEnd().split("\n").slice(1)){const t=line.split("\t"),d=+t[6];if(!d)continue;const a=byid.get(t[0]),b=byid.get(t[1]),pa=a.pos_family_cejc,pb=b.pos_family_cejc;if(!pa||!pb)continue;const k=[pa,pb].sort(cmp).join("|");pairPos[k]??={pair_count:0,dependency_edge_count:0};pairPos[k].pair_count++;pairPos[k].dependency_edge_count+=d}}
 const grammar=JL(path.join(EVID,"grammar.jsonl"));const gid=new Map(grammar.map(g=>[g.id,g]));
 const contrasts=[["wa","ga-subject"],["ni-destination","e"],["ni-location","de-place"],["kara-reason","node"],["sou-da-appearance","sou-da-hearsay"],["sou-da-appearance","you-da"],["you-da","mitai"],["rashii","sou-da-hearsay"],["noni-although","noni-purpose"],["ba","tara"],["tara","nara"],["to","tara"],["wake-ga-nai","wake-de-wa-nai"],["wake-ga-nai","hazu-ga-nai"],["okage-de","sei-de"],["made","made-ni"],["bakari","ta-bakari"],["naide","zu-ni"],["te-iru","te-aru"],["te-iku","te-kuru"],["koto-ni-suru","koto-ni-naru"],["you-ni-suru","you-ni-naru"],["ni-shite-wa","wari-ni-wari-ni-wa"],["kuse-ni","noni-although"],["dake","shika-nai"],["koto-wa-nai","nakute-mo-ii"],["ni-chigai-nai","hazu-da"],["kurai-gurai","kurai-gurai-extent"],["nagara","aida-aida-ni"],["toki","uchi-ni"]];
 const prereqFor=[[/て|te-form|te form/i,"te"],[/ない|nai-form|negative verb|negative form/i,"nai"],[/た-form|ta-form|past form|past tense/i,"ta"],[/ます|masu-stem|masu form/i,"masu"],[/potential/i,"eru-rareru-potential"],[/passive/i,"reru-rareru-passive"],[/causative/i,"seru-saseru"],[/volitional/i,"ou-you"],[/na-Adj|na.adjective/i,"na-na-adjective"],[/i-Adj|i.adjective/i,"ku-nai-katta-ku-nakatta"]];
 const grammarRelations=[];
 for(const g of grammar){
  g.level_assignments=[{source:"OpenJLPT",level:g.level,status:"unofficial_community_level"},...g.secondary_candidates.map(x=>({source:"jkindrix grammar pattern-only candidate",level:x.level,status:x.review_status,id:x.id}))];
  const typeSet=new Set;for(const [r,k] of [[/verb|\bV\b/i,"verb"],[/i-adj|i adjective/i,"i_adjective"],[/na-adj|na adjective/i,"na_adjective"],[/noun|\bN\b/i,"noun"],[/sentence|clause/i,"clause"],[/particle/i,"particle"]])if(r.test(g.formation))typeSet.add(k);
  g.applicable_pos=[...typeSet];g.applicable_pos_status=typeSet.size?"parsed_from_source_formation":"see_formation";
  g.function_tags=g.tags;g.prerequisite_ids=prereqFor.filter(([r,k])=>r.test(g.formation)&&gid.has("G:"+k)&&"G:"+k!==g.id&&levelNum[gid.get("G:"+k).level]<=levelNum[g.level]).map(([r,k])=>"G:"+k);
  g.prerequisite_ids=[...new Set(g.prerequisite_ids)];g.prerequisite_status="editorial form dependency candidate";
  const same=grammar.filter(h=>h.id!==g.id&&g.tags.some(t=>h.tags.includes(t))).sort((a,b)=>b.tags.filter(t=>g.tags.includes(t)).length-a.tags.filter(t=>g.tags.includes(t)).length||cmp(a.id,b.id)).slice(0,12).map(h=>h.id);g.similar_function_candidate_ids=same;
  g.contrast_ids=contrasts.filter(([a,b])=>["G:"+a,"G:"+b].includes(g.id)).map(([a,b])=>g.id==="G:"+a?"G:"+b:"G:"+a).filter(x=>gid.has(x));
  g.register=g.secondary_candidates.length===1?{value:g.secondary_candidates[0].formality,source:"secondary pattern-only candidate; tentative"}:null;g.register_status=g.register?"candidate":"unspecified_see_source_usage";
  for(const x of g.prerequisite_ids)grammarRelations.push({a:x,b:g.id,type:"formation_prerequisite_candidate",directed:true});
  for(const x of g.contrast_ids)if(cmp(g.id,x)<0)grammarRelations.push({a:g.id,b:x,type:"editorial_contrast",directed:false});
 }
 // Explicitly separate objective base corpus observations from scores. Only mapped evidence is assigned.
 const unresolved=reviews.map(r=>{const id="N"+r.level+":"+r.source_rank,w=byid.get(id);assert(w,"CEJC review ID");return {word_id:id,word:w.spelling,reading:w.reading_hiragana,category:r.category,candidates:r.candidates??[],related_form_reference:r.related_form_reference??null,additional_dictionary_pos:w.pos_jmdict,alternative_corpus_frequency:{web:w.frequency.leeds_web,wikipedia:w.frequency.kftt_wikipedia,subtitles:w.frequency.opensubtitles_2018,gsd:w.frequency.gsd_news_blog.sentences?w.frequency.gsd_news_blog:null},cejc_resolution:"unresolved_do_not_assign",reason:"Other corpora and dictionary POS are supporting research, not verified CEJC target lemma/POS counts"}});
 const all=[],sequence={},slots={},groups=new Map;let global=0;
 function pair(a,b){
  const p=pairRows.get(key(a,b));if(p)return p;
  const x=byid.get(a),y=byid.get(b),v={semantic:0,collocation:x.frequency.gsd_news_blog.sentences&&y.frequency.gsd_news_blog.sentences?0:null,transitivity:null,shared_kanji:x.kanji_ids.length||y.kanji_ids.length?0:null,frequency_mean:x.scores.components.cejc===null||y.scores.components.cejc===null?null:Math.round((x.scores.components.cejc+y.scores.components.cejc)/2)};
  return composite(v,cfg.pair_weights);
 }
 for(const level of cfg.learning.level_order){
  const rest=new Set(words.filter(w=>w.level===level).map(w=>w.id)),list=[],groupPositions=new Map;
  while(rest.size){
   let pick=null,max=-Infinity,basis=null;const prev=list.at(-1),p2=list.at(-2);
   for(const id of rest){const w=byid.get(id),p=prev?pair(prev,id):null,s=p2?pair(p2,id):null,same=prev&&byid.get(prev).learning.group===w.learning.group&&w.learning.group_source!=="unclassified_pos_bucket_not_semantic";
    const prereq=w.learning.prerequisite_candidates.length?cfg.learning.prerequisite_bonus:0;
    const val=w.scores.composite+(p?Math.round(cfg.learning.previous_pair_factor*p.score):0)+(s?Math.round(cfg.learning.second_previous_pair_factor*s.score):0)+(same?cfg.learning.group_bonus:0)+prereq;
    if(val>max||(val===max&&cmp(id,pick)<0)){max=val;pick=id;basis={word_score:w.scores.composite,previous_pair:p,second_previous_pair:s,group_bonus:same?cfg.learning.group_bonus:0,lower_level_prerequisite_bonus:prereq,utility:val}}}
   assert(pick,"learning candidate");rest.delete(pick);list.push(pick);const w=byid.get(pick),g=level+":"+w.learning.group;groupPositions.set(g,(groupPositions.get(g)||0)+1);
   const row={word_id:pick,level,level_index:list.length,global_index:++global,group_id:g,group_position:groupPositions.get(g),group_status:w.learning.group_source,prior_word_id:prev??null,second_prior_word_id:p2??null,basis,existing_n3_index:w.learning.existing_index};all.push(row);add(groups,g,pick);
  }
  sequence[level]=list;
 }
 sequence.ALL=all.map(x=>x.word_id);
 for(const [level,ids] of Object.entries(sequence)){
  const targets=ids.map((id,i)=>({word_id:id,learning_index:i+1,slot_numbers:[i+1,i+2,i+3]}));
  const plan=Array.from({length:ids.length+2},(_,i)=>({slot:i+1,targets:ids.slice(Math.max(0,i-2),Math.min(i+1,ids.length)).map(id=>({word_id:id,role:id===ids[i]?"new":"review"}))}));
  slots[level]={word_count:ids.length,slot_count:plan.length,target_occurrences:ids.length*3,targets,slots:plan};
 }
 const files={},emit=(n,o)=>files[n]=fmt(o),emitl=(n,o)=>files[n]=jsonl(o);
 emitl("vocabulary.jsonl",words);emitl("kanji.jsonl",kanji);emitl("lexical-relations.jsonl",rels);
 emit("relations-index.json",{existing_pair_shards:oldSummary.pair_shards.map(p=>"../scores/"+p.filename),existing_pair_counts:{semantic:oldSummary.semantic_positive_pairs,gsd_collocation:oldSummary.collocation_positive_pairs,shared_kanji:oldSummary.shared_kanji_positive_pairs,transitivity:oldSummary.curated_transitivity_pairs},supplemental_counts:relCounts,orientation:"undirected relations canonical ID order, directed types a->b; JMdict see-also not necessarily synonyms",gsd_pos_dependency_counts:pairPos,unavailable:["certified synonym/hypernym/hyponym taxonomy","true conversation collocation","measured learner confusion","morphologically verified exhaustive derived/compound family"]});
 emitl("grammar.jsonl",grammar);emitl("grammar-relations.jsonl",grammarRelations);emit("inflection-rules.json",rules);emitl("inflections.jsonl",conjugations);emitl("inflection-reverse.jsonl",[...reverse].sort((a,b)=>cmp(a[0],b[0])).map(([k,matches])=>{const [surface,reading]=k.split("\t");return {surface,reading,matches}}));
 emitl("frequency-unresolved.jsonl",unresolved);emit("frequency-pos-summary.json",{description:"Sum of corpus-mapped vocabulary counts by CEJC POS (not whole-corpus POS distribution; potential overlapping lemma entries retained), sources separate",groups:[...new Set(words.map(w=>w.pos_family_cejc).filter(Boolean))].sort(cmp).map(pos=>{const ws=words.filter(w=>w.pos_family_cejc===pos);return {pos,word_count:ws.length,cejc_mapped_lemma_tokens:ws.reduce((s,w)=>s+(w.frequency.cejc_202209.raw_tokens??0),0),gsd_suw_tokens:ws.reduce((s,w)=>s+w.frequency.gsd_news_blog.suw_tokens,0)}})});
 emitl("word-scores.jsonl",words.map(w=>({id:w.id,...w.scores})));
 emitl("learning-order.jsonl",all);emit("learning-groups.json",[...groups].map(([group_id,word_ids],i)=>({group_id,first_appearance_group_order:i+1,word_ids})));emit("learning-slots.json",slots);emitl("learning-order-mapping.jsonl",all.map(x=>({word_id:x.word_id,existing_n3_learning_index:x.existing_n3_index,new_level_index:x.level_index,new_global_index:x.global_index})));
 const counts={words:words.length,levels:Object.fromEntries(["N5","N4","N3"].map(l=>[l,count(words,w=>w.level===l)])),kanji:kanji.length,kanji_strokes:count(kanji,k=>k.strokes!==null),kanji_radical:count(kanji,k=>k.radical.number!==null),kanji_on_or_kun:count(kanji,k=>k.japanese_on_readings.length||k.japanese_kun_readings.length),word_kanji_occurrences:words.reduce((s,w)=>s+w.kanji_occurrences.length,0),aligned_character_occurrences:words.reduce((s,w)=>s+count(w.kanji_occurrences,o=>o.reading!==null),0),dictionary_exact_matches:count(words,w=>!!w.independent_dictionary),pos_jmdict:count(words,w=>w.pos_jmdict.length>0),pos_cejc:count(words,w=>w.pos_cejc!==null),language_review_flagged:count(words,w=>w.source_review_required),cejc_frequency:count(words,w=>w.frequency.cejc_202209.rank!==null),cejc_unresolved:unresolved.length,web_frequency:count(words,w=>w.frequency.leeds_web!==null),wikipedia_frequency:count(words,w=>w.frequency.kftt_wikipedia!==null),subtitles_frequency:count(words,w=>w.frequency.opensubtitles_2018!==null),gsd_attested:count(words,w=>w.frequency.gsd_news_blog.sentences>0),unresolved_cejc_with_other_corpus:count(unresolved,x=>Object.values(x.alternative_corpus_frequency).some(Boolean)),grammar:grammar.length,grammar_levels:Object.fromEntries(["N5","N4","N3"].map(l=>[l,count(grammar,g=>g.level===l)])),grammar_relationships:grammarRelations.length,conjugation_rule_sets:rules.regular.length,conjugation_exception_sets:rules.exceptions.length,conjugated_lexemes:conjugations.length,conjugated_forms:conjugations.reduce((s,x)=>s+x.forms.length,0),reverse_keys:reverse.size,source_pairs:pairRows.size,additional_relation_types:relCounts,word_score_coverage:Object.fromEntries(Object.keys(cfg.word_weights).map(k=>[k,count(words,w=>w.scores.components[k]!==null)])),learning_groups:groups.size,learning_slots:Object.fromEntries(Object.entries(slots).map(([k,p])=>[k,{slots:p.slot_count,placements:p.target_occurrences}]))};
 const gaps={word_dictionary_unmatched:words.filter(w=>!w.independent_dictionary).map(w=>w.id),pos_unresolved:words.filter(w=>!w.pos_jmdict.length&&!w.pos_cejc).map(w=>w.id),source_review_required:words.filter(w=>w.source_review_required).map(w=>w.id),unresolved_character_readings:words.flatMap(w=>w.kanji_occurrences.filter(x=>x.reading===null).map(x=>({word_id:w.id,position:x.position,kanji_id:x.kanji_id,status:x.reading_status}))),grammar_register_unspecified:grammar.filter(g=>!g.register).map(g=>g.id),grammar_linguistic_review:"all editorial translations and source formation, not independently certified",unavailable:["true Japanese per-kanji reading token frequency; proxy stored separately","actual Korean hanja reading token frequency; dictionary type support stored separately","sense-level Korean and JMdict alignment certification","all CEJC unresolved frequencies are still unresolved","true CEJC conversation collocation unavailable","verified complete synonym/antonym/hypernym/hyponym/semantic taxonomy and learner-confusion outcomes","some inflection classes/semantic restrictions unverified"]};
 emit("coverage.json",counts);emit("unresolved.json",gaps);
 const readiness={word_count:words.length,core_ready:count(words,w=>!!(w.spelling?.trim()&&w.reading_hiragana?.trim()&&w.meaning_ko?.trim())),kanji_display_ready:count(kanji,k=>!!k.representative_korean?.trim()),review_word_ids:words.filter(w=>w.source_review_required||(!w.pos_jmdict.length&&!w.pos_cejc)).map(w=>w.id),policy:{required:["spelling","reading_hiragana","meaning_ko"],optional:["frequency","relations","scores","individual_character_reading","grammar_register"],missing_frequency:"retain null; never exclude a target for missing statistics",missing_character_reading:"use whole-word reading; do not invent a split",uncertain_pos_or_inflection:"review usage before generating; do not invent conjugation",uncertain_meaning:"review intended sense before generating",korean_hanja:"use existing representative display with provenance; dictionary type frequency is not required"},scope:"material readiness only; no sentences generated or certified"};
 emit("generation-readiness.json",readiness);
 const manifest={schema_version:2,version:"materials-v2",baseline:"existing Shikken 2961; existing N3 lessons preserved",input_sha256_lf_normalized:inputs,source_evidence:"source-evidence/sources.json",generated_sha256:Object.fromEntries(Object.entries(files).map(([k,v])=>[k,digest(v)])),counts,disclaimer:"Structure and reproducibility checked; language not independently certified. Licensed derivative materials CC BY-SA 4.0, source-specific attribution in source-evidence/sources.json; Unicode data attribution retained."};
 emit("manifest.json",manifest);
 return {files,counts,words,kanji,grammar,grammarRelations,conjugations,reverse,rels,slots,all,sequence,pairRows,byid,cfg};
}
function validate(g){
 const {counts:c,words,kanji,grammar,grammarRelations,conjugations,reverse,rels,slots,all,sequence,pairRows,byid,cfg}=g;const unique=a=>new Set(a).size===a.length,ks=new Set(kanji.map(k=>k.id)),gs=new Set(grammar.map(k=>k.id));
 assert(c.words===2961&&c.levels.N3===1652&&c.levels.N4===632&&c.levels.N5===677&&c.kanji===1296,"inventory counts");
 assert(unique(words.map(w=>w.id))&&unique(kanji.map(k=>k.id))&&unique(grammar.map(g=>g.id)),"unique IDs");
 assert(c.kanji_strokes===1296&&c.kanji_radical===1296&&c.kanji_on_or_kun===1296,"kanji external coverage");
 assert(kanji.every(k=>typeof k.representative_korean==="string"&&k.representative_korean.trim()),"Korean hanja display coverage");
 const occMap=new Set(kanji.flatMap(k=>k.word_occurrences.map(o=>o.word_id+"\t"+o.position+"\t"+k.id)));
 for(const w of words){assert(w.spelling&&w.reading_hiragana&&w.meaning_ko,"core fields");for(const k of w.kanji_ids)assert(ks.has(k),"kanji foreign key");for(const o of w.kanji_occurrences)assert(chars(w.normalized_spelling)[o.position]===o.character&&occMap.has(w.id+"\t"+o.position+"\t"+o.kanji_id),"kanji occurrence");for(const id of w.homophone_ids)assert(byid.get(id)?.homophone_ids.includes(w.id),"homophone symmetry");for(const id of w.homograph_ids)assert(byid.get(id)?.homograph_ids.includes(w.id),"homograph symmetry");const s=composite(w.scores.components,cfg.word_weights);assert(s.score===w.scores.composite&&s.known_weight===w.scores.known_weight,"weighted score");if(w.frequency.cejc_202209.status!=="lemma_pos_match")assert(w.frequency.cejc_202209.rank===null&&w.frequency.cejc_202209.raw_tokens===null,"unverified CEJC assigned")}
 for(const k of kanji)for(const o of k.word_occurrences)assert(byid.get(o.word_id)?.kanji_occurrences.some(x=>x.position===o.position&&x.kanji_id===k.id),"reverse kanji");
 assert(c.cejc_frequency===2607&&c.cejc_unresolved===354,"CEJC coverage");
 assert(c.grammar===280&&c.grammar_levels.N5===81&&c.grammar_levels.N4===98&&c.grammar_levels.N3===101,"grammar inventory");
 for(const x of grammar){assert(x.pattern&&x.reading&&x.meaning_ko&&x.formation,"grammar fields "+x.id);for(const id of [...x.prerequisite_ids,...x.contrast_ids,...x.similar_function_candidate_ids])assert(gs.has(id)&&x.id!==id,"grammar reference")}
 for(const x of grammarRelations)assert(gs.has(x.a)&&gs.has(x.b)&&x.a!==x.b,"grammar graph reference");
 assert(unique(rels.map(x=>x.a+"|"+x.b+"|"+x.type)),"relation uniqueness");for(const r of rels){assert(byid.has(r.a)&&byid.has(r.b)&&r.a!==r.b,"word relation FK");if(!r.directed)assert(r.a<r.b,"undirected ordering")}
 assert(unique(conjugations.map(x=>x.word_id)),"conjugation IDs");for(const r of conjugations){assert(byid.has(r.word_id)&&r.forms.length&&unique(r.forms.map(f=>f.form)),"inflection structure");for(const f of r.forms){assert(f.surface&&f.reading,"inflection fields");assert(reverse.get(norm(f.surface)+"\t"+hira(f.reading))?.some(x=>x.word_id===r.word_id&&x.form===f.form),"reverse conjugation")}}
 assert(all.length===2961&&unique(all.map(x=>x.word_id))&&all.every((x,i)=>x.global_index===i+1&&byid.has(x.word_id)),"learning order");
 for(const [l,p] of Object.entries(slots)){const ids=sequence[l];assert(unique(ids)&&p.word_count===ids.length&&p.slot_count===ids.length+2&&p.targets.length===ids.length,"plan inventory "+l);assert(p.slots.reduce((s,r)=>s+r.targets.length,0)===ids.length*3,"placement count");for(let i=0;i<ids.length;i++){const x=p.targets[i];assert(x.word_id===ids[i]&&x.slot_numbers.every((n,j)=>n===i+j+1),"target consecutive");for(const n of x.slot_numbers){const t=p.slots[n-1].targets.filter(t=>t.word_id===x.word_id);assert(t.length===1&&t[0].role===(n===i+1?"new":"review"),"target role")}}}
 assert(pairRows.size===225832,"score pair rows");
 return {status:"PASS",scope:"structural validations and regeneration only",counts:c,checks:["word and kanji counts/unique IDs","bidirectional character occurrences/positions","dictionary key matching and CEJC null handling","relation FK, uniqueness, symmetry","grammar references and formation fields","conjugation/reverse lookup and fixtures","score ranges and weighted sum","learning order and consecutive N+2 slots","input and generated LF-normalized checksums"],rule_fixtures_passed:validateRules(),language_accuracy:"NOT_INDEPENDENTLY_CERTIFIED",source_licenses:"documented; existing CEJC mirror identity remains unverified"};
}
function main(){
 const mode=process.argv[2]??"--check";assert(["--write","--check"].includes(mode),"use --write or --check");const a=build(),report=validate(a);const b=build();validate(b);assert(Object.keys(a.files).every(k=>a.files[k]===b.files[k]),"repeat build differs");
 // Recalculate existing original score files without modifying any existing app, lesson or order files.
 const old=cp.spawnSync(process.execPath,[path.join(SCO,"build-scores.cjs"),"--check"],{encoding:"utf8",maxBuffer:2*1024*1024});if(old.status!==0)throw Error("Existing score check failed: "+old.stdout+"\n"+old.stderr);report.existing_score_check=old.stdout.trim();report.reproducible="two in-memory builds byte-identical";
 a.files["validation.json"]=fmt(report);
 if(mode==="--write")for(const [k,v] of Object.entries(a.files))fs.writeFileSync(path.join(OUT,k),v,"utf8");
 for(const [k,v] of Object.entries(a.files)){assert(fs.existsSync(path.join(OUT,k))&&read(path.join(OUT,k))===v,"disk mismatch "+k)}
 console.log("PASS: "+Object.keys(a.files).length+" generated files verified; "+a.counts.words+" words; "+a.counts.kanji+" kanji; "+a.counts.grammar+" grammar items; "+a.counts.conjugated_lexemes+" inflection records.");console.log(JSON.stringify(a.counts));console.log(report.existing_score_check);
}
main();
