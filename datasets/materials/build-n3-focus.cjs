"use strict";
// N3-centred curriculum overlay. No text/sentence generation; existing v2 materials are immutable inputs.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const DIR=__dirname,ROOT=path.resolve(DIR,"../.."),OUT=path.join(DIR,"n3-focus");
const read=p=>fs.readFileSync(p,"utf8").replace(/^\uFEFF/,"").replace(/\r\n/g,"\n");
const json=p=>JSON.parse(read(p)),jl=p=>read(p).trim().split("\n").filter(Boolean).map(JSON.parse);
const fmt=x=>JSON.stringify(x,null,2)+"\n",lines=a=>a.map(x=>JSON.stringify(x)).join("\n")+"\n";
const digest=s=>crypto.createHash("sha256").update(s,"utf8").digest("hex");
const assert=(x,m)=>{if(!x)throw Error(m)},cmp=(a,b)=>a<b?-1:a>b?1:0;
const norm=x=>String(x??"").normalize("NFKC").trim(),hira=x=>norm(x).replace(/[\u30a1-\u30f6]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
const add=(m,k,v)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(v)};
const key=(a,b)=>a<b?a+"|"+b:b+"|"+a,avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const round=x=>Math.round(x),q=x=>round(Math.max(0,Math.min(1,x))*10000);
const median=a=>{if(!a.length)return null;const x=[...a].sort((a,b)=>a-b),i=Math.floor(x.length/2);return x.length%2?x[i]:round((x[i-1]+x[i])/2)};
const state=(raw,normalized,source,status)=>({raw,normalized,source,status:status??(normalized===null?"missing":normalized===0?"observed_zero":"observed")});
const counts=(xs,f)=>{const m={};for(const x of xs){const k=f(x);m[k]=(m[k]??0)+1}return m};
const weighted=(entries,weights,priors,regularization=null)=>{
 let known=0,applicable=0,sum=0,estimate=0,missing=0;
 const contributions={};
 for(const [k,w] of Object.entries(weights)){
  const r=entries[k];assert(r&&Number.isFinite(w)&&w>=0,"component "+k);
  if(r.status==="not_applicable"){contributions[k]={weight:w,observed:null,editorial_prior:null};continue}
  applicable+=w;
  if(r.normalized!==null){assert(r.normalized>=0&&r.normalized<=10000,"range "+k);known+=w;sum+=r.normalized*w;estimate+=r.normalized*w;contributions[k]={weight:w,observed_or_proxy:r.normalized,editorial_prior:null}}
  else{missing+=w;const prior=priors[k];assert(Number.isFinite(prior),"missing prior "+k);estimate+=w*prior;contributions[k]={weight:w,observed_or_proxy:null,editorial_prior:prior}}
 }
 const unregularized=applicable?round(estimate/applicable):null;
 let factor=1,observedFrequencyWeight=0,totalFrequencyWeight=0,deviation=0;
 if(regularization){for(const k of regularization.frequency_keys){const w=weights[k]??0;totalFrequencyWeight+=w;if(entries[k].normalized!==null){observedFrequencyWeight+=w;deviation+=w*(entries[k].normalized-priors[k])}}factor=totalFrequencyWeight?Math.min(1,observedFrequencyWeight/(regularization.full_effect_coverage*totalFrequencyWeight)):1;estimate-=(1-factor)*deviation;}
 return {score:applicable?round(estimate/applicable):null,unregularized_score:unregularized,regularization:regularization?{observed_frequency_weight:observedFrequencyWeight,total_frequency_weight:totalFrequencyWeight,deviation_factor:factor,weighted_deviation:deviation,method:"symmetric_source_median_shrinkage_ordering_estimate_only"}:null,available_only:known?round(sum/known):null,lower_bound:applicable?round(sum/applicable):null,upper_bound:applicable?round((sum+missing*10000)/applicable):null,applicable_weight:applicable,known_weight:known,coverage:applicable?round(100*known/applicable):null,contributions};
};
const cfg=json(path.join(DIR,"n3-focus-config.json"));
const baseline=json(path.join(DIR,"manifest.json"));
function verifyBase(){
 for(const [f,h] of Object.entries(baseline.input_sha256_lf_normalized))assert(digest(read(path.join(ROOT,f)))===h,"baseline input changed: "+f);
 for(const [f,h] of Object.entries(baseline.generated_sha256))assert(digest(read(path.join(DIR,f)))===h,"baseline output changed: "+f);
}
function classify(words){
 const forms=new Map(),spellings=new Map(),dictionaries=new Map();
 for(const w of words){add(forms,w.normalized_spelling+"|"+w.reading_hiragana,w);add(spellings,w.normalized_spelling,w);if(w.independent_dictionary?.jmdict_id)add(dictionaries,w.independent_dictionary.jmdict_id,w)}
 const formsAudit=[...forms].filter(([,xs])=>xs.length>1).map(([form,xs])=>({form,records:xs.map(w=>({id:w.id,level:w.level,meaning_ko:w.meaning_ko,meaning_en:w.meaning_en,dictionary_id:w.independent_dictionary?.jmdict_id??null})),status:"same_form_reading_candidate_not_automatic_duplicate"}));
 const records=words.map(w=>{
  const d=w.independent_dictionary,other=forms.get(w.normalized_spelling+"|"+w.reading_hiragana).filter(x=>x.id!==w.id);
  const exact=other.filter(x=>norm(x.meaning_ko)===norm(w.meaning_ko)&&norm(x.meaning_en)===norm(w.meaning_en)&&(!d||!x.independent_dictionary||d.jmdict_id===x.independent_dictionary.jmdict_id));
  const duplicateGroup=[w,...exact].sort((a,b)=>cmp(b.level,a.level)||a.source_rank-b.source_rank||cmp(a.id,b.id));
  const canonical=duplicateGroup[0],alias=canonical.id!==w.id;
  let level=w.level,decision="retain_source_level",reason="Source classification retained as working curriculum, not official JLPT classification.";
  if(cfg.classification.demotions[w.id]){
   assert(w.spelling===cfg.classification.demotions[w.id]&&d?.level==="N5","demotion evidence mismatch "+w.id);
   level="N5";decision="editorial_basic_expression_reclassified";reason="Exact OpenJLPT spelling/reading match, N5 nonofficial classification; dictionary meaning identifies a basic greeting/polite formula.";
  }else if(d&&d.level!==w.level){decision="conflict_retain_pending_review";reason="Nonofficial lists disagree; no automatic promotion/demotion from one source."}
  if(alias){level=cfg.classification.demotions[canonical.id]?"N5":canonical.level;decision="exact_gloss_duplicate_alias";reason="Identical normalized spelling, reading, Korean and English gloss; compatible dictionary evidence; retain source row and canonical ID."}
  return {id:w.id,source_level:w.level,adjusted_level:level,role:alias?"duplicate_alias":level==="N3"?"core_target":"support",decision,reason,uncertainty:alias?"editorial_exact_record_duplicate_not_sense_certified":decision==="conflict_retain_pending_review"?"conflicting_nonofficial_classifications":d?"nonofficial_exact_match_not_sense_certified":"no_independent_exact_level_evidence",
   source_assignment:{source:"Shikken/JMdict Korean editorial draft",level:w.level},dictionary_assignment:d?{source:"OpenJLPT/Tanos nonofficial",level:d.level,id:d.id,jmdict_id:d.jmdict_id,spelling:d.word,reading:d.reading,meanings:d.meanings}:null,
   canonical_id:canonical.id,same_form_reading_ids:other.map(x=>x.id),same_spelling_different_reading_ids:(spellings.get(w.normalized_spelling)||[]).filter(x=>x.reading_hiragana!==w.reading_hiragana).map(x=>x.id),shared_dictionary_entry_ids:d?.jmdict_id?(dictionaries.get(d.jmdict_id)||[]).filter(x=>x.id!==w.id).map(x=>x.id):[]};
 });
 return {records,formsAudit};
}
function wordTypes(w){
 const types=new Set(),tags=w.pos_jmdict??[],p=w.pos_family_cejc;
 if(tags.some(t=>/^v(?:1|5|s|k|z|4|2)/.test(t))||p==="動詞")types.add("verb");
 if(tags.some(t=>t==="n"||t.startsWith("n-")||t==="pn")||p==="名詞"||p==="代名詞")types.add("noun");
 if(w.adjective_class==="i"||tags.includes("adj-i")||p==="形容詞")types.add("i_adjective");
 if(w.adjective_class==="na"||tags.includes("adj-na")||p==="形状詞")types.add("na_adjective");
 if(tags.includes("prt")||p==="助詞")types.add("particle");
 if(tags.some(t=>t.startsWith("adv"))||p==="副詞")types.add("adverb");
 if(tags.includes("conj")||p==="接続詞")types.add("conjunction");
 if(tags.includes("int")||p==="感動詞")types.add("interjection");
 return [...types].sort(cmp);
}
function grammarCandidates(w,grammar){
 const types=wordTypes(w),has=types.length>0;
 const rows=[];
 for(const g of grammar){
  const flatten=s=>hira(s).replace(/[〜～\s]/g,"");
  const exact=[w.spelling,w.reading_hiragana].some(x=>flatten(x)===flatten(g.pattern)||flatten(x)===flatten(g.reading));
  const match=g.applicable_pos.filter(t=>types.includes(t));
  const context=!exact&&!match.length&&g.applicable_pos.includes("clause")&&types.some(x=>["adverb","conjunction"].includes(x));
  if(exact||match.length||context){
   rows.push({grammar_id:g.id,level:g.level,basis:exact?"lexical_pattern_exact_candidate":match.length?"formation_pos_candidate":"clause_context_candidate",matched_pos:match,prerequisite_ids:g.prerequisite_ids,status:"candidate_review_formation_and_sense_before_use",strength:exact?3:match.length?2:1});
  }
 }
 rows.sort((a,b)=>b.strength-a.strength||cmp(a.grammar_id,b.grammar_id));
 return {types,has,rows,formationCount:rows.filter(x=>x.strength===2).length};
}
function build(){
 verifyBase();
 const words=jl(path.join(DIR,"vocabulary.jsonl")),byid=new Map(words.map(w=>[w.id,w]));
 assert(words.length===2961&&byid.size===2961,"word IDs");
 const grammar=jl(path.join(DIR,"grammar.jsonl")),grammarMap=new Map(grammar.map(g=>[g.id,g]));
 const oldOrder=jl(path.join(DIR,"learning-order.jsonl")),old=new Map(oldOrder.map(x=>[x.word_id,x]));
 const {records:classifications,formsAudit}=classify(words),cls=new Map(classifications.map(x=>[x.id,x]));
 const freqSources={cejc:"CEJC 2022-09 lemma/POS mapped raw tokens",subtitles:"OpenSubtitles 2018 linked surface count",web:"Leeds web corpus linked approximate reconstructed count",wikipedia:"KFTT Wikipedia linked count",gsd:"Japanese GSD mapped SUW tokens (news/blog)"};
 const rawFreq=w=>({cejc:w.frequency.cejc_202209.status==="lemma_pos_match"?w.frequency.cejc_202209.raw_tokens:null,subtitles:w.frequency.opensubtitles_2018?.count??null,web:w.frequency.leeds_web?.count??null,wikipedia:w.frequency.kftt_wikipedia?.count??null,gsd:w.frequency.gsd_news_blog.sentences>0?w.frequency.gsd_news_blog.suw_tokens:null});
 const frequencies=new Map(words.map(w=>[w.id,rawFreq(w)]));
 const max=Object.fromEntries(Object.keys(freqSources).map(k=>[k,Math.max(...words.map(w=>frequencies.get(w.id)[k]??0))]));
 const gcs=new Map(words.map(w=>[w.id,grammarCandidates(w,grammar)]));
 const maxGrammar=Math.max(...[...gcs.values()].map(x=>x.formationCount));
 const components=new Map(words.map(w=>{
  const c=cls.get(w.id),g=gcs.get(w.id),fr=frequencies.get(w.id),v={n3_fit:state(c.adjusted_level,c.role==="core_target"?10000:0,"editorial curriculum classification","editorial_assignment")};
  for(const k of Object.keys(freqSources)){const n=fr[k];v[k]=state(n,n===null?null:q(Math.log1p(n)/Math.log1p(max[k])),freqSources[k],n===null?(k==="cejc"||k==="gsd"?"insufficient":"missing"):undefined)}
  v.grammar_range=state(g.has?g.formationCount:null,g.has&&g.formationCount>0?q(g.formationCount/maxGrammar):null,"formation POS matching, not usage frequency","editorial_proxy");
  if(v.grammar_range.normalized===null)v.grammar_range.status="insufficient";
  return [w.id,v];
 }));
 const priors=Object.fromEntries(Object.keys(cfg.priority_weights).map(k=>[k,median([...components.values()].map(v=>v[k].normalized).filter(x=>x!==null))]));
 for(const weights of [cfg.priority_weights,...cfg.sensitivity.map(x=>x.weights),cfg.pair_weights])assert(Object.values(weights).reduce((a,b)=>a+b,0)===100,"weights not 100");
 const inflect=new Map(jl(path.join(DIR,"inflections.jsonl")).map(x=>[x.word_id,x]));
 const kanji=new Map(jl(path.join(DIR,"kanji.jsonl")).map(x=>[x.id,x]));
 const scores=words.map(w=>{
  const c=cls.get(w.id),v=components.get(w.id),g=gcs.get(w.id),f=inflect.get(w.id),kanjiCount=w.kanji_occurrences.length;
  const strokes=w.kanji_ids.map(id=>kanji.get(id)?.strokes??null);
  const difficulty={measured_learning_difficulty:null,status:"rule_based_descriptor_not_measured_learning_outcome",kanji_count:kanjiCount,kanji_strokes:state(kanjiCount?strokes:null,null,"KANJIDIC2",kanjiCount?"observed_metadata":"not_applicable"),reading_codepoints:[...w.reading_hiragana].length,lexical_inflection:f?{class:f.class,kind:f.kind,form_count:f.forms.length,status:f.status}:{class:null,form_count:null,status:w.pos_jmdict.length&& !g.types.some(t=>["verb","i_adjective","na_adjective"].includes(t))?"not_applicable":"insufficient"},grammar_candidate_count:g.formationCount,grammar_complexity_measured:null,prerequisite_candidate_ids:w.learning.prerequisite_candidates,proxy:q(1-1/(1+0.18*kanjiCount+0.05*[...w.reading_hiragana].length+0.015*(f?.kind==="lexical_inflection"?f.forms.length:0))),proxy_formula:"1-1/(1+0.18*kanji_count+0.05*reading_length+0.015*lexical_inflection_count); missing inflection detail not measured; no priority penalty"};
  const frequencyKnown=Object.keys(freqSources).filter(k=>v[k].normalized!==null);
  const reliability={dictionary:{available:!!w.independent_dictionary,verified_sense:false,match_status:w.pos_status},corpora:Object.fromEntries(Object.keys(freqSources).map(k=>[k,{status:v[k].status,available:v[k].normalized!==null,source:v[k].source,verification:k==="cejc"?"lemma/POS match; mirror identity not independently verified":k==="gsd"?"mapped SUW; not exhaustive":"linked surface/reading, not sense-specific"}])),frequency_sources_available:frequencyKnown.length,frequency_sources_total:5,source_review_required:w.source_review_required,linguistically_certified:false,kanji_applicability:kanjiCount?"applicable":"not_applicable",transitivity_applicability:g.types.includes("verb")?"potentially_applicable":g.has?"not_applicable":"insufficient",classification_uncertainty:c.uncertainty};
  return {id:w.id,source_level:w.level,adjusted_level:c.adjusted_level,role:c.role,priority_components:v,priority:weighted(v,cfg.priority_weights,priors,cfg.priority_regularization),difficulty,reliability,legacy:{composite:w.scores.composite,known_weight:w.scores.known_weight,previous_priority:w.scores.previous_priority},grammar_formation_pos:g.types};
 });
 const sb=new Map(scores.map(s=>[s.id,s]));
 const ranks=new Map([...scores].sort((a,b)=>b.priority.score-a.priority.score||cmp(a.id,b.id)).map((s,i)=>[s.id,i+1]));
 for(const s of scores)s.priority_rank_all=ranks.get(s.id);
 for(const role of ["core_target","support","duplicate_alias"]){const rs=scores.filter(s=>s.role===role).sort((a,b)=>b.priority.score-a.priority.score||cmp(a.id,b.id));rs.forEach((s,i)=>s.priority_rank_within_role=i+1)}
 for(const level of ["N3","N4","N5"]){const rs=scores.filter(s=>s.adjusted_level===level&&s.role!=="duplicate_alias").sort((a,b)=>b.priority.score-a.priority.score||cmp(a.id,b.id));rs.forEach((s,i)=>s.priority_rank_within_adjusted_level=i+1)}
 // Sparse original rows and supplemental relationships. No pair-level frequency is included.
 const pairMap=new Map(),pairSourceCount={raw:0,supplemental:0};
 function ensure(a,b){assert(a!==b&&byid.has(a)&&byid.has(b),"pair FK");const k=key(a,b);if(!pairMap.has(k)){const ids=k.split("|");pairMap.set(k,{a:ids[0],b:ids[1],raw:null,types:new Set(),confusion:0,prerequisites:[]})}return pairMap.get(k)}
 const summary=json(path.join(ROOT,"datasets/scores/summary.json"));
 for(const sh of summary.pair_shards){const a=read(path.join(ROOT,"datasets/scores",sh.filename)).trimEnd().split("\n");assert(a.shift().startsWith("word_a\tword_b\tgloss_similarity"),"pair header");assert(a.length===sh.rows,"shard count");for(const l of a){const t=l.split("\t"),r=ensure(t[0],t[1]);assert(!r.raw&&t.length===13,"pair source unique");r.raw=t.slice(2,10).map(x=>x===""?null:+x);pairSourceCount.raw++}}
 assert(pairSourceCount.raw===225832,"original pair count");
 for(const r of jl(path.join(DIR,"lexical-relations.jsonl"))){const p=ensure(r.a,r.b);p.types.add(r.type);if(["homophone","homograph","similar_orthography_candidate"].includes(r.type))p.confusion=Math.max(p.confusion,r.score??0);if(r.type==="learning_prerequisite_candidate")p.prerequisites.push([r.a,r.b]);pairSourceCount.supplemental++}
 const adj=new Map(),pairLines=["a\tb\tgloss_similarity_raw\tgroup_affinity_raw\tsemantic_normalized\tgsd_co_sentences_raw\tgsd_dependency_edges_raw\tcooccurrence_normalized\tdependency_normalized\tantonym_signal\tcross_reference_signal\ttransitivity_signal\tcompound_signal\tshared_kanji_normalized\tconfusion_signal\tpair_support_score\tknown_weight\tapplicable_weight\trelation_types\tprerequisite_directions\tcomponent_states"];
 const pairStateCounts={};
 const blank=x=>x===null?"":String(x);
 for(const p of pairMap.values()){
  const a=byid.get(p.a),b=byid.get(p.b),r=p.raw,types=p.types,bothGsd=a.frequency.gsd_news_blog.sentences>0&&b.frequency.gsd_news_blog.sentences>0;
  const c=bothGsd?(r?.[3]??0):null,d=bothGsd?(r?.[4]??0):null;
  const hasKanji=a.kanji_ids.length&&b.kanji_ids.length,ka=new Set(a.kanji_ids),kb=new Set(b.kanji_ids),inter=[...ka].filter(x=>kb.has(x)).length;
  const trApplicable=wordTypes(a).includes("verb")&&wordTypes(b).includes("verb");
  const v={semantic:r?.[2]??0,cooccurrence:c===null?null:q((2*c/(a.frequency.gsd_news_blog.sentences+b.frequency.gsd_news_blog.sentences))*(c/(c+3))),dependency:d===null?null:q(d/(d+3)),antonym:types.has("jmdict_antonym")?10000:null,cross_reference:types.has("jmdict_see_also")||types.has("shared_jmdict_entry")?10000:null,transitivity:types.has("transitivity_correspondence")?10000:null,compound:types.has("compound_component_candidate")?10000:null,kanji:hasKanji?q(inter/new Set([...ka,...kb]).size):null,confusion:p.confusion||null};
  const statuses={};let sum=0,known=0,applicable=0;
  for(const [k,w] of Object.entries(cfg.pair_weights)){
   const val=v[k];const st=val!==null?(val===0?"observed_or_algorithmic_zero":"positive_evidence"):(k==="kanji"&&!hasKanji||k==="transitivity"&&!trApplicable?"not_applicable":k==="cooccurrence"||k==="dependency"?"insufficient":"missing_or_unverified");
   statuses[k]=st;pairStateCounts[k]??={};pairStateCounts[k][st]=(pairStateCounts[k][st]??0)+1;
   if(st!=="not_applicable")applicable+=w;if(val!==null){known+=w;sum+=w*val;assert(val>=0&&val<=10000,"pair component range")}
  }
  p.score=round(sum/100);p.values=v;p.known=known;p.applicable=applicable;
  assert(p.score>=0&&p.score<=10000&&known<=applicable,"pair score");
  if(p.score>0){add(adj,p.a,{id:p.b,p});add(adj,p.b,{id:p.a,p})}
  pairLines.push([p.a,p.b,r?.[0]??0,r?.[1]??null,v.semantic,c,d,v.cooccurrence,v.dependency,v.antonym,v.cross_reference,v.transitivity,v.compound,v.kanji,v.confusion,p.score,known,applicable,[...types].sort(cmp).join(","),p.prerequisites.map(x=>x.join(">")).sort(cmp).join(","),Object.keys(cfg.pair_weights).map(k=>({positive_evidence:"P",observed_or_algorithmic_zero:"Z",not_applicable:"N",insufficient:"I",missing_or_unverified:"M"})[statuses[k]]).join("")].map(blank).join("\t"));
 }
 const targets=classifications.filter(c=>c.role==="core_target").map(c=>c.id),targetSet=new Set(targets);
 assert(targetSet.size===targets.length&&targets.length>0,"core target inventory");
 const details=(a,b)=>{if(!a||!b)return null;const p=pairMap.get(key(a,b));return p?{score:p.score,components:p.values,known_weight:p.known,applicable_weight:p.applicable,relation_types:[...p.types].sort(cmp),pair_key:key(a,b)}:{score:0,components:null,known_weight:null,applicable_weight:null,status:"sparse_no_positive_relation_evidence_not_measured_zero",pair_key:key(a,b)}};
 function order(weights,op){
  const ps=new Map(targets.map(id=>[id,weighted(components.get(id),weights,priors,cfg.priority_regularization).score]));
  const rest=new Set(targets),seq=[],groupPositions=new Map;
  while(rest.size){
   const prev=seq.at(-1)?.word_id??null,p2=seq.at(-2)?.word_id??null;
   let pick=null,best=-Infinity,chosen=null;
   for(const id of rest){
    const w=byid.get(id),p=prev?pairMap.get(key(prev,id))?.score??0:0,s=p2?pairMap.get(key(p2,id))?.score??0:0;
    const same=prev&&w.learning.group_source!=="unclassified_pos_bucket_not_semantic"&&w.learning.group===byid.get(prev).learning.group;
    const u=op.priority*ps.get(id)+op.previous_pair*p+op.second_previous_pair*s+(same?op.same_semantic_group_bonus:0);
    if(u>best||u===best&&cmp(id,pick)<0){best=u;pick=id;chosen={priority_score:ps.get(id),previous_pair:p,second_previous_pair:s,group_bonus:same?op.same_semantic_group_bonus:0,utility:Math.round(u*100)/100}}
   }
   const w=byid.get(pick),group=w.learning.group;rest.delete(pick);groupPositions.set(group,(groupPositions.get(group)??0)+1);
   seq.push({word_id:pick,n3_index:seq.length+1,source_level:w.level,adjusted_level:"N3",group_id:group,group_position:groupPositions.get(group),group_source:w.learning.group_source,prior_word_id:prev,second_prior_word_id:p2,basis:{...chosen,previous_pair_detail:details(prev,pick),second_previous_pair_detail:details(p2,pick)},legacy_n3_index:w.level==="N3"?old.get(pick)?.level_index??null:null,legacy_global_index:old.get(pick)?.global_index??null,existing_app_index:w.learning.existing_index});
  }
  return seq;
 }
 const sequence=order(cfg.priority_weights,cfg.order),newRank=new Map(sequence.map(x=>[x.word_id,x.n3_index]));
 const supportGroups=new Map();for(const w of words)if(cls.get(w.id).role==="support"&&w.learning.group_source==="semantic_similarity_proxy_to_existing_n3_group")add(supportGroups,w.learning.group,w);
 const support=sequence.map(o=>{
  const w=byid.get(o.word_id),candidates=(adj.get(w.id)||[]).filter(e=>cls.get(e.id).role==="support");
  const links=[];
  for(const level of ["N4","N5"]){
   const a=candidates.filter(e=>cls.get(e.id).adjusted_level===level).map(e=>{
    const prerequisite=e.p.prerequisites.some(([a,b])=>a===e.id&&b===w.id);
    return {word_id:e.id,level,relation_score:e.p.score,prerequisite_candidate:prerequisite,relation_types:[...e.p.types].sort(cmp),positive_components:Object.entries(e.p.values).filter(([,v])=>v>0).map(([k])=>k),priority_score:sb.get(e.id).priority.score,status:"candidate_not_verified_usage"};
   }).sort((a,b)=>Number(b.prerequisite_candidate)-Number(a.prerequisite_candidate)||b.relation_score-a.relation_score||b.priority_score-a.priority_score||cmp(a.word_id,b.word_id));
   links.push(...a.slice(0,cfg.order.max_support_per_level));
   if(!a.length&&cfg.order.group_context_fallback&&w.learning.group_source==="existing_editorial_n3"){const fallback=(supportGroups.get(w.learning.group)||[]).filter(z=>cls.get(z.id).adjusted_level===level).sort((a,b)=>b.learning.group_anchor_score-a.learning.group_anchor_score||sb.get(b.id).priority.score-sb.get(a.id).priority.score||cmp(a.id,b.id));links.push(...fallback.slice(0,cfg.order.max_support_per_level).map(z=>({word_id:z.id,level,relation_score:null,prerequisite_candidate:false,relation_types:[],positive_components:[],group_context:{group_id:w.learning.group,anchor_id:z.learning.group_anchor_id,anchor_semantic_score:z.learning.group_anchor_score,source:z.learning.group_source},priority_score:sb.get(z.id).priority.score,status:"group_context_candidate_not_direct_pair_evidence"})))}
  }
  const gc=gcs.get(w.id),gcLinks=[];
  for(const level of ["N3","N4","N5"]){
   const candidates=gc.rows.filter(x=>x.level===level);
   // Prefer actual lexical-pattern match, then broad POS and explicit form-prerequisite information.
   candidates.sort((a,b)=>b.strength-a.strength||b.prerequisite_ids.length-a.prerequisite_ids.length||cmp(a.grammar_id,b.grammar_id));
   gcLinks.push(...candidates.slice(0,cfg.order.max_grammar_per_level).map(({strength,...x})=>x));
  }
  return {word_id:w.id,n3_index:o.n3_index,support_word_candidates:links,grammar_candidates:gcLinks,grammar_candidate_pool_by_level:Object.fromEntries(["N3","N4","N5"].map(l=>[l,gc.rows.filter(z=>z.level===l).map(z=>({grammar_id:z.grammar_id,basis:z.basis}))])),support_level_status:Object.fromEntries(["N4","N5"].map(l=>[l,links.some(x=>x.level===l&&x.relation_score>0)?"direct_relation_linked":links.some(x=>x.level===l)?"group_context_only":"no_positive_evidence"])),grammar_level_status:Object.fromEntries(["N3","N4","N5"].map(l=>[l,gcLinks.some(x=>x.level===l)?"candidate_linked":"no_supported_formation_candidate"])),scope:"ID-only candidates; no sentences, no automatic claim that a specific sense accepts any formation"};
 });
 const slots={word_count:targets.length,slot_count:targets.length+2,target_occurrences:3*targets.length,targets:sequence.map((x,i)=>({word_id:x.word_id,n3_index:i+1,slot_numbers:[i+1,i+2,i+3]})),slots:Array.from({length:targets.length+2},(_,i)=>({slot:i+1,targets:sequence.slice(Math.max(0,i-2),Math.min(i+1,targets.length)).map(x=>({word_id:x.word_id,role:x.n3_index===i+1?"new":"review"}))}))};
 const groups=new Map();for(const x of sequence)add(groups,x.group_id,x.word_id);
 const mapping=classifications.map(c=>({word_id:c.id,source_level:c.source_level,adjusted_level:c.adjusted_level,role:c.role,existing_app_index:byid.get(c.id).learning.existing_index,legacy_level_index:old.get(c.id).level_index,legacy_global_index:old.get(c.id).global_index,new_n3_index:newRank.get(c.id)??null,priority_rank_all:ranks.get(c.id),legacy_n3_index_if_source_n3:c.source_level==="N3"?old.get(c.id).level_index:null}));
 // Validation with independently reconstructed weighted estimates and slot counts.
 const fixture=weighted({x:state(0,0,"fixture"),y:state(null,null,"fixture","missing"),z:state(null,null,"fixture","not_applicable")},{x:40,y:40,z:20},{x:5000,y:5000,z:5000});
 assert(fixture.score===2500&&fixture.available_only===0&&fixture.lower_bound===0&&fixture.upper_bound===5000&&fixture.known_weight===40&&fixture.applicable_weight===80,"zero/missing/not-applicable fixture");
 const reg={frequency_keys:["a","b"],full_effect_coverage:0.7},fw={a:50,b:50},fp={a:5000,b:5000};const hi=weighted({a:state(1,10000,"fixture"),b:state(null,null,"fixture")},fw,fp,reg),lo=weighted({a:state(0,0,"fixture"),b:state(null,null,"fixture")},fw,fp,reg);assert(hi.score<hi.unregularized_score&&lo.score>lo.unregularized_score&&hi.score+lo.score===10000,"symmetric sparse evidence regularization");
 for(const p of pairMap.values())assert(p.score===round(Object.entries(cfg.pair_weights).reduce((s,[k,w])=>s+(p.values[k]===null?0:p.values[k]*w),0)/100),"pair score recomputation");
 for(const s of scores){
  const v=s.priority_components,weights=cfg.priority_weights,fkeys=cfg.priority_regularization.frequency_keys;
  const obs=fkeys.filter(k=>v[k].normalized!==null).reduce((n,k)=>n+weights[k],0),total=fkeys.reduce((n,k)=>n+weights[k],0),factor=Math.min(1,obs/(cfg.priority_regularization.full_effect_coverage*total));
  const raw=Object.entries(weights).reduce((n,[k,w])=>n+w*(v[k].normalized??priors[k]),0),dev=fkeys.filter(k=>v[k].normalized!==null).reduce((n,k)=>n+weights[k]*(v[k].normalized-priors[k]),0),calc=round((raw-(1-factor)*dev)/100);
  assert(s.priority.score===calc&&s.priority.unregularized_score===round(raw/100)&&s.priority.score>=0&&s.priority.score<=10000&&s.priority.regularization.deviation_factor===factor,"priority recomputation "+s.id);
  for(const k of Object.keys(freqSources)){const r=v[k];assert(r.raw===null?r.normalized===null:r.normalized===q(Math.log1p(r.raw)/Math.log1p(max[k])),"frequency null/normalization "+s.id+" "+k);if(r.status==="observed_zero")assert(r.raw===0&&r.normalized===0,"actual zero")}
  if(!byid.get(s.id).kanji_ids.length)assert(s.reliability.kanji_applicability==="not_applicable","kana applicability");
 }
 assert(classifications.length===words.length&&classifications.every(c=>byid.has(c.id)&&byid.has(c.canonical_id)),"classification coverage");
 for(const c of classifications)if(c.role==="duplicate_alias")assert(!targetSet.has(c.id),"duplicate alias core");
 assert(sequence.length===targetSet.size&&newRank.size===targetSet.size&&sequence.every((x,i)=>targetSet.has(x.word_id)&&x.n3_index===i+1&&x.prior_word_id===(sequence[i-1]?.word_id??null)&&x.second_prior_word_id===(sequence[i-2]?.word_id??null)),"order coverage");
 const placement=new Map();
 for(const [i,slot] of slots.slots.entries()){assert(slot.slot===i+1&&slot.targets.length<=3,"slot numbering");for(const t of slot.targets){assert(targetSet.has(t.word_id),"slot core");add(placement,t.word_id,{slot:i+1,role:t.role})}}
 for(const [id,i] of newRank){const p=placement.get(id);assert(p.length===3&&p.every((x,j)=>x.slot===i+j&&x.role===(j?"review":"new")),"N+2 continuity "+id)}
 assert(support.length===targets.length&&support.every(x=>targetSet.has(x.word_id)&&new Set(x.support_word_candidates.map(z=>z.word_id)).size===x.support_word_candidates.length&&x.support_word_candidates.every(z=>cls.get(z.word_id).role==="support"&&cls.get(z.word_id).adjusted_level===z.level&&(z.relation_score>0||z.relation_score===null&&z.group_context?.group_id===byid.get(x.word_id).learning.group&&z.group_context.anchor_id===byid.get(z.word_id).learning.group_anchor_id&&z.group_context.anchor_semantic_score>=3000))&&x.grammar_candidates.every(z=>grammarMap.get(z.grammar_id)?.level===z.level&&z.prerequisite_ids.every(id=>grammarMap.has(id)))),"support references");
 const sensitivity=cfg.sensitivity.map(sc=>{
  const seq=order(sc.weights,sc.order),rank=new Map(seq.map(x=>[x.word_id,x.n3_index])),delta=targets.map(id=>Math.abs(rank.get(id)-newRank.get(id))),n=targets.length,ss=delta.reduce((s,d)=>s+d*d,0);
  return {name:sc.name,weights:sc.weights,order:sc.order,mean_absolute_rank_shift:round(avg(delta)*100)/100,max_rank_shift:Math.max(...delta),spearman:1-6*ss/(n*(n*n-1)),top20_overlap:seq.slice(0,20).filter(x=>newRank.get(x.word_id)<=20).length,top20:seq.slice(0,20).map(x=>x.word_id),rank_by_word:Object.fromEntries(rank)};
 });
 function groupStats(fn){const groups=new Map();for(const id of targets)add(groups,fn(byid.get(id)),id);return [...groups].sort((a,b)=>cmp(a[0],b[0])).map(([group,ids])=>({group,n:ids.length,mean_priority:round(avg(ids.map(id=>sb.get(id).priority.score))),mean_legacy_composite:round(avg(ids.map(id=>sb.get(id).legacy.composite))),mean_known_weight:round(avg(ids.map(id=>sb.get(id).priority.known_weight))),mean_new_rank:round(avg(ids.map(id=>newRank.get(id)))),mean_old_rank:round(avg(ids.map(id=>old.get(id).level_index))),top20:ids.filter(id=>newRank.get(id)<=20).length}));}
 const usedSupport=new Set(support.flatMap(x=>x.support_word_candidates.map(z=>z.word_id))),usedGrammar=new Set(support.flatMap(x=>x.grammar_candidates.map(z=>z.grammar_id)));
 const selection=x=>{const w=byid.get(x.word_id);return {id:w.id,word:w.spelling,reading:w.reading_hiragana,meaning_ko:w.meaning_ko,n3_index:x.n3_index,old_level_index:x.legacy_n3_index,old_global_index:x.legacy_global_index,existing_app_index:x.existing_app_index,priority:sb.get(w.id).priority.score,known_weight:sb.get(w.id).priority.known_weight,prior_word_id:x.prior_word_id,previous_pair_score:x.basis.previous_pair,second_previous_pair_score:x.basis.second_previous_pair,group_bonus:x.basis.group_bonus,utility:x.basis.utility,frequency_sources_available:sb.get(w.id).reliability.frequency_sources_available,unregularized_priority:sb.get(w.id).priority.unregularized_score,frequency_deviation_factor:sb.get(w.id).priority.regularization.deviation_factor}};
 const k=cls.get("N3:771"),greet=sb.get("N3:771");assert(k.adjusted_level==="N5"&&k.role==="support"&&!newRank.has(k.id),"greeting policy");
 const report={status:"PASS",scope:"structure, scoring arithmetic, immutable baseline verification; NOT_INDEPENDENTLY_CERTIFIED linguistic classification or learning efficacy",counts:{source_words:words.length,source_levels:counts(words,w=>w.level),adjusted_levels:counts(classifications,c=>c.adjusted_level),roles:counts(classifications,c=>c.role),support_levels:counts(classifications.filter(c=>c.role==="support"),c=>c.adjusted_level),grammar_levels:counts(grammar,g=>g.level),pair_rows:pairMap.size,source_pairs:pairSourceCount.raw,supplemental_relation_rows:pairSourceCount.supplemental,slots:slots.slot_count,placements:slots.target_occurrences},classification:{changes:classifications.filter(c=>c.adjusted_level!==c.source_level),disagreements:classifications.filter(c=>c.dictionary_assignment&&c.dictionary_assignment.level!==c.source_level).map(c=>({id:c.id,source_level:c.source_level,dictionary_level:c.dictionary_assignment.level,adjusted_level:c.adjusted_level,decision:c.decision})),same_form_reading_groups:formsAudit,homograph_record_count:classifications.filter(c=>c.same_spelling_different_reading_ids.length).length,shared_dictionary_entry_records:classifications.filter(c=>c.shared_dictionary_entry_ids.length).length,unmatched_dictionary_records:classifications.filter(c=>!c.dictionary_assignment).length},frequency:{maxima:max,editorial_priors:priors,component_states:Object.fromEntries(Object.keys(cfg.priority_weights).map(k=>[k,counts(scores,s=>s.priority_components[k].status)])),pair_component_states:pairStateCounts},bias:{by_pos:groupStats(w=>w.pos_family_cejc??w.pos_jmdict[0]??"unknown"),by_kanji:groupStats(w=>w.kanji_ids.length?"contains_kanji":"kana_or_other"),note:"Descriptive associations not causal; priority excludes transitivity, kanji sharing and difficulty. Grammar POS proxy may vary by class; sensitivity includes zero grammar weight. Sparse frequency extremes symmetrically shrunk for ordering only."},sensitivity:sensitivity.map(({rank_by_word,...r})=>r),support:{targets:targets.length,with_any_word:support.filter(x=>x.support_word_candidates.length).length,with_direct_word_relation:support.filter(x=>x.support_word_candidates.some(z=>z.relation_score>0)).length,with_group_context_fallback:support.filter(x=>x.support_word_candidates.some(z=>z.group_context)).length,with_N4:support.filter(x=>x.support_word_candidates.some(z=>z.level==="N4")).length,with_N5:support.filter(x=>x.support_word_candidates.some(z=>z.level==="N5")).length,with_any_grammar:support.filter(x=>x.grammar_candidates.length).length,with_N4_N5_grammar:support.filter(x=>x.grammar_candidates.some(z=>z.level!=="N3")).length,linked_unique_support:usedSupport.size,linked_unique_grammar:usedGrammar.size,grammar_pool_unique:new Set(support.flatMap(x=>Object.values(x.grammar_candidate_pool_by_level).flat().map(z=>z.grammar_id))).size,unlinked_support_ids:classifications.filter(c=>c.role==="support"&&!usedSupport.has(c.id)).map(c=>c.id),no_word_support_ids:support.filter(x=>!x.support_word_candidates.length).map(x=>x.word_id),no_grammar_candidate_ids:support.filter(x=>!x.grammar_candidates.length).map(x=>x.word_id),no_lower_grammar_ids:support.filter(x=>!x.grammar_candidates.some(z=>z.level!=="N3")).map(x=>x.word_id)},top20:sequence.slice(0,20).map(selection),bottom20:sequence.slice(-20).map(selection),greeting:{...k,new_n3_index:null,old_level_index:old.get(k.id).level_index,old_global_index:old.get(k.id).global_index,existing_app_index:byid.get(k.id).learning.existing_index,old_composite:greet.legacy.composite,new_priority:greet.priority.score,priority_rank_all:greet.priority_rank_all,priority_rank_within_support:greet.priority_rank_within_role,priority_rank_within_N5:greet.priority_rank_within_adjusted_level,priority_known_weight:greet.priority.known_weight,linked_as_support_count:support.filter(x=>x.support_word_candidates.some(z=>z.word_id===k.id)).length},limitations:["No official JLPT word-level lists; only conservative editorial classification.","Same-form same-reading divergent glosses preserved; sense-level certification unavailable.","Corpus identity/mapping limitations inherited; missing editorial priors not observed values.","No certified synonym/derivation taxonomy or learner error statistics; grammar candidates not validated usage.","Pair weights and order utility are editorial, not empirical learning outcome models.","No app or sentence changes; no browser/app testing."]};
 const files={"level-classification.jsonl":lines(classifications),"word-scores.jsonl":lines(scores),"pair-scores.tsv":pairLines.join("\n")+"\n","learning-order.jsonl":lines(sequence),"learning-order-mapping.jsonl":lines(mapping),"learning-groups.json":fmt([...groups].map(([group_id,word_ids])=>({group_id,word_ids}))),"support-links.jsonl":lines(support),"learning-slots.json":fmt(slots),"sensitivity-ranks.json":fmt(sensitivity),"validation.json":fmt(report),"coverage.json":fmt({counts:report.counts,frequency:report.frequency,support:report.support}),"generation-readiness.json":fmt({scope:"IDs and material readiness only; no sentences",core_targets:targets.length,core_fields_ready:targets.filter(id=>{const w=byid.get(id);return w.spelling&&w.reading_hiragana&&w.meaning_ko}).length,review_ids:targets.filter(id=>byid.get(id).source_review_required||!byid.get(id).independent_dictionary),no_word_support_ids:report.support.no_word_support_ids,no_grammar_candidate_ids:report.support.no_grammar_candidate_ids})};
 files["manifest.json"]=fmt({schema_version:1,baseline_commit:"87dcaad",baseline_manifest_sha256:digest(read(path.join(DIR,"manifest.json"))),config_sha256:digest(read(path.join(DIR,"n3-focus-config.json"))),builder_sha256:digest(read(__filename)),inputs_verified:baseline.input_sha256_lf_normalized,baseline_generated_verified:baseline.generated_sha256,generated_sha256:Object.fromEntries(Object.entries(files).map(([n,s])=>[n,digest(s)])),counts:report.counts});
 return {files,report};
}
function main(){
 const mode=process.argv[2]??"--check";assert(["--audit","--write","--check"].includes(mode),"use --audit, --write, --check");
 if(mode==="--audit"){verifyBase();const words=jl(path.join(DIR,"vocabulary.jsonl")),{records,formsAudit}=classify(words);console.log(fmt({count:words.length,conflicts:records.filter(c=>c.dictionary_assignment&&c.dictionary_assignment.level!==c.source_level),same_form_reading_groups:formsAudit,roles:counts(records,c=>c.role),greeting:records.find(c=>c.id==="N3:771")}));return}
 const {files,report}=build();
 if(mode==="--write"){fs.mkdirSync(OUT,{recursive:true});for(const [n,s] of Object.entries(files))fs.writeFileSync(path.join(OUT,n),s,"utf8")}
 for(const [n,s] of Object.entries(files))assert(read(path.join(OUT,n))===s,"disk mismatch "+n);
 verifyBase();
 console.log("PASS "+mode+" "+Object.keys(files).length+" files; "+JSON.stringify(report.counts));
 console.log(JSON.stringify({top20:report.top20.map(x=>[x.n3_index,x.word,x.reading,x.priority,x.old_level_index]),bottom20:report.bottom20.map(x=>[x.n3_index,x.word,x.priority]),greeting:report.greeting,support:{targets:report.support.targets,with_any_word:report.support.with_any_word,with_N4:report.support.with_N4,with_N5:report.support.with_N5,with_N4_N5_grammar:report.support.with_N4_N5_grammar,linked_unique_support:report.support.linked_unique_support},sensitivity:report.sensitivity.map(x=>[x.name,x.mean_absolute_rank_shift,x.spearman,x.top20_overlap])}));
}
main();
