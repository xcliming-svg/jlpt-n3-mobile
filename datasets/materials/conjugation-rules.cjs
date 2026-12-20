"use strict";
const GODAN={
 "う":["わ","い","え","お","って","った"],
 "く":["か","き","け","こ","いて","いた"],
 "ぐ":["が","ぎ","げ","ご","いで","いだ"],
 "す":["さ","し","せ","そ","して","した"],
 "つ":["た","ち","て","と","って","った"],
 "ぬ":["な","に","ね","の","んで","んだ"],
 "ぶ":["ば","び","べ","ぼ","んで","んだ"],
 "む":["ま","み","め","も","んで","んだ"],
 "る":["ら","り","れ","ろ","って","った"]
};
const SOURCE="Japan Foundation Irodori Grammar Notes: https://www.irodori.jpf.go.jp/assets/data/Grammar_all.pdf ; JMdict POS class from OpenJLPT; productive morphology, not attested usages";
const sourceRules=Object.entries(GODAN).map(([ending,[a,i,e,o,te,ta]])=>({id:"godan-"+ending,group:1,ending,rows:{a,i,e,o,te,ta},source:SOURCE}));
const exceptions=[
 {id:"v5k-s",condition:"JMdict class v5k-s (行く-type)",changes:{te:"って",ta:"った"}},
 {id:"v5aru",condition:"JMdict class v5aru honorific verb",changes:{masu:"います",imperative:"い"},restrictions:"Potential/passive/causative and imperative variants are not automatically asserted beyond the standard honorific forms."},
 {id:"v5r-i",condition:"JMdict class v5r-i ある-type",changes:{negative:"ない",negative_past:"なかった"},restrictions:"Do not autogenerate semantically unsuitable voices."},
 {id:"v1-s",condition:"JMdict class v1-s くれる-type",changes:{imperative:"stem (くれ)"}},
 {id:"vk",condition:"来る / くる",changes:{dictionary:"くる",masu:"きます",te:"きて",ta:"きた",nai:"こない",potential:"こられる",passive:"こられる",causative:"こさせる",causative_passive:"こさせられる",volitional:"こよう",imperative:"こい",conditional:"くれば"}},
 {id:"vs-i",condition:"する and regular する compounds",changes:{masu:"します",te:"して",ta:"した",nai:"しない",potential:"できる",passive:"される",causative:"させる",causative_passive:"させられる",volitional:"しよう",imperative:"しろ",conditional:"すれば"}},
 {id:"vs-s",condition:"special する verbs: no automatic extrapolation",changes:null,restrictions:"Only separately attested conjugation evidence is retained."},
 {id:"adj-ix",condition:"いい/よい ending and compounds",changes:{stem:"よ (or written 良)"}}];
const rules={schema_version:1,source:SOURCE,regular:[...sourceRules,{id:"ichidan",group:2,ending:"る",source:SOURCE},{id:"i-adjective",group:null,ending:"い",source:SOURCE},{id:"na-adjective-copula",group:null,ending:null,source:SOURCE},{id:"noun-copula",group:null,ending:null,source:SOURCE},{id:"auxiliary-attachment",group:null,ending:null,source:SOURCE,conditions:"Use grammar formation requirements; no universal conjugation for all auxiliaries."}],exceptions,notes:["Forms are productive morphological rules; not proof of usage frequency or suitability for every sense.","Traditional られる potential, not colloquial ら抜き; godan causative-passive full form.","Suru-derived nominal verbs are marked separately; reverse lookup returns every compatible ID.","Nouns are not inflected; only copula attachment is represented."]};
const base=(s,x)=>s.slice(0,-x.length);
function conjugate(s,cls,kana=false) {
 if(!s)return null;
 if(cls==="v1"||cls==="v1-s"){if(!s.endsWith("る"))return null;let t=base(s,"る");return {dictionary:s,masu:t+"ます",polite_negative:t+"ません",polite_past:t+"ました",polite_past_negative:t+"ませんでした",te:t+"て",ta:t+"た",nai:t+"ない",negative_past:t+"なかった",potential:t+"られる",passive:t+"られる",causative:t+"させる",causative_passive:t+"させられる",volitional:t+"よう",imperative:cls==="v1-s"?t:t+"ろ",conditional_ba:t+"れば",conditional_tara:t+"たら"}}
 if(cls.startsWith("v5")){
  const x=[...s].at(-1),a=GODAN[x];if(!a)return null;const t=base(s,x);let [aa,i,e,o,te,ta]=a;
  if(cls==="v5k-s"){if(x!=="く")return null;te="って";ta="った";}
  if(cls==="v5aru"){if(x!=="る")return null;i="い";}
  if(cls==="v5r-i"){if(!["ある","有る","在る"].includes(s))return null;return {dictionary:s,masu:t+"ります",polite_negative:t+"りません",polite_past:t+"りました",polite_past_negative:t+"りませんでした",te:t+"って",ta:t+"った",nai:"ない",negative_past:"なかった",conditional_ba:t+"れば",conditional_tara:t+"ったら"}}
  const f={dictionary:s,masu:t+i+"ます",polite_negative:t+i+"ません",polite_past:t+i+"ました",polite_past_negative:t+i+"ませんでした",te:t+te,ta:t+ta,nai:t+aa+"ない",negative_past:t+aa+"なかった",potential:t+e+"る",passive:t+aa+"れる",causative:t+aa+"せる",causative_passive:t+aa+"せられる",volitional:t+o+"う",imperative:cls==="v5aru"?t+"い":t+e,conditional_ba:t+e+"ば",conditional_tara:t+ta+"ら"};
  if(cls==="v5aru")for(const k of ["potential","passive","causative","causative_passive"])delete f[k];
  return f;
 }
 if(cls==="vk"){
  if(!s.endsWith("くる")&&!s.endsWith("来る"))return null;
  const kan=s.endsWith("来る"),t=s.slice(0,-2),m=(r,a)=>t+(kan?"来"+a:r);
  return {dictionary:s,masu:m("きます","ます"),polite_negative:m("きません","ません"),polite_past:m("きました","ました"),polite_past_negative:m("きませんでした","ませんでした"),te:m("きて","て"),ta:m("きた","た"),nai:m("こない","ない"),negative_past:m("こなかった","なかった"),potential:m("こられる","られる"),passive:m("こられる","られる"),causative:m("こさせる","させる"),causative_passive:m("こさせられる","させられる"),volitional:m("こよう","よう"),imperative:m("こい","い"),conditional_ba:m("くれば","れば"),conditional_tara:m("きたら","たら")};
 }
 if(cls==="vs"||cls==="vs-i"){
  const root=s.endsWith("する")?s.slice(0,-2):s;
  return Object.fromEntries(Object.entries({dictionary:"する",masu:"します",polite_negative:"しません",polite_past:"しました",polite_past_negative:"しませんでした",te:"して",ta:"した",nai:"しない",negative_past:"しなかった",potential:"できる",passive:"される",causative:"させる",causative_passive:"させられる",volitional:"しよう",imperative:"しろ",conditional_ba:"すれば",conditional_tara:"したら"}).map(([k,v])=>[k,root+v]));
 }
 if(cls==="adj-i"||cls==="adj-ix"){
  if(!s.endsWith("い"))return null;let t=s.slice(0,-1);
  if(cls==="adj-ix"){if(s.endsWith("いい"))t=s.slice(0,-2)+"よ";else if(!s.endsWith("よい")&&!s.endsWith("良い"))return null;}
  return {dictionary:s,polite_nonpast:s+"です",te:t+"くて",ta:t+"かった",nai:t+"くない",negative_past:t+"くなかった",conditional_ba:t+"ければ",conditional_tara:t+"かったら",adverbial:t+"く"};
 }
 if(cls==="adj-na"||cls==="noun-copula"){
  return {dictionary:s,copula:s+"だ",polite_nonpast:s+"です",te:s+"で",ta:s+"だった",nai:s+"ではない",negative_past:s+"ではなかった",polite_negative:s+"ではありません",polite_past:s+"でした",polite_past_negative:s+"ではありませんでした",conditional_ba:s+"なら",conditional_tara:s+"だったら",...(cls==="adj-na"?{attributive:s+"な",adverbial:s+"に"}:{attributive:s+"の"})};
 }
 return null;
}
function classify(tags){
 const list=tags.filter(t=>/^(v1(?:-s)?|v5(?:aru|[bgkmnrstu]|k-s|r-i)|vk|vs(?:-[is])?|adj-i|adj-ix|adj-na)$/.test(t));
 if(list.includes("vs-i")&&list.includes("vs"))list.splice(list.indexOf("vs"),1);
 if(list.includes("vs-s")&&list.includes("vs"))list.splice(list.indexOf("vs"),1);
 if(list.includes("adj-ix")&&list.includes("adj-i"))list.splice(list.indexOf("adj-i"),1);
 // A noun may be a suru verb or a na adjective, but different inflectable lexical classes are ambiguous.
 return list.length===1?list[0]:null;
}
function validateRules(){
 const pairs=[["書く","v5k","te","書いて"],["泳ぐ","v5g","te","泳いで"],["行く","v5k-s","te","行って"],["待つ","v5t","ta","待った"],["読む","v5m","nai","読まない"],["食べる","v1","potential","食べられる"],["来る","vk","nai","来ない"],["くる","vk","masu","きます"],["する","vs-i","causative_passive","させられる"],["ある","v5r-i","nai","ない"],["くださる","v5aru","masu","くださいます"],["くれる","v1-s","imperative","くれ"],["いい","adj-ix","ta","よかった"],["静か","adj-na","attributive","静かな"]];
 for(const [s,c,f,e] of pairs)if(conjugate(s,c)?.[f]!==e)throw Error("conjugation fixture "+s+" "+f);
 return pairs.length;
}
module.exports={rules,conjugate,classify,validateRules};
