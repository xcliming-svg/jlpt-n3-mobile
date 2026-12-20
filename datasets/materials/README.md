# JLPT 학습 재료 데이터 v2

## 목적 및 범위
기존 앱, N3 학습 순서 및 770개 학습 문장은 변경하지 않는다. 신규 학습 문장이나 예문은 만들지 않는다. 본 디렉터리는 N5/N4/N3의 사전, 관계, 활용, 빈도, 점수, 학습 순서 및 **단어 ID만 포함한 N+2 슬롯 계획**을 독립적으로 제공한다. 기존 `datasets/processed/`와 `datasets/scores/`는 읽기 전용 입력으로 재사용한다. 구축 기준 커밋: c5c23e36265b004a1a83667841d37c73a2f41eb4.

## 재현 및 검증
Node.js 18 이상, 추가 패키지 불필요. 저장소 루트에서 실행한다.

```sh
node datasets/materials/build-materials.cjs --write
node datasets/materials/build-materials.cjs --check
```

첫 명령은 두 번 독립적으로 메모리에서 생성해 결과 일치를 확인하고, 구조 검증, 저장 및 저장 결과 대조, 기존 스코어의 재현 검사를 수행한다. 두 번째 명령은 저장 파일을 변경하지 않고 재계산과 일치를 확인한다. `manifest.json`에 UTF-8 BOM 제거 및 LF 정규화 텍스트의 SHA-256이 기록된다. 외부 원천은 `source-evidence/sources.json`의 URL, Git blob SHA 및 버전과 함께 필요한 필드만 고정한 스냅샷으로 포함된다. 동일 스냅샷에서 전체 산출물을 재현할 수 있으며, 외부 원천 전체를 자동 다운로드하고 스냅샷을 재추출하는 프로그램은 제공하지 않는다. 원천 갱신 시 매핑을 다시 검토해야 한다.

## 파일 및 참조 명세
JSONL은 줄당 하나의 객체이며 모든 텍스트 파일은 UTF-8이다. ID는 단어 `N3:원천rank` 등의 등급별 키, 한자 `K:문자`, 문법 `G:원천slug` 방식이다. ID의 rank는 신규 학습 순서와 무관하다. 한자 위치는 NFKC 표기의 유니코드 코드포인트 기준 0부터 시작하며 end_exclusive는 끝 다음 위치이다. 단어, 관계, 활용, 학습 데이터는 단어 ID로 연결된다. null은 근거 미확보 또는 적용 불가이며 관측 빈도 0과 구분한다.

| 파일 | 주요 필드 및 역할 |
|---|---|
| vocabulary.jsonl | id, level, source_rank, spelling, reading_hiragana, base_form 및 상태, 대체표기, 기존 한국어 뜻/뜻 조각, 독립 사전 매칭, JMdict/CEJC 품사, 동사군, 자타/형용사 구분, 한자 위치와 읽기, 동음·동형 관계, 빈도, 점수/학습 참조, 검토 상태 |
| kanji.jsonl | id, character, 일본자체/기존 이체 대응, KANJIDIC2 일본어 음·훈 및 한글 독음, 기존 한국어 음훈 후보/대표 선정 근거, 획수, 부수, word_occurrences, 노출/읽기 대리값, 사전 등재 빈도, 실측 결측 필드 |
| lexical-relations.jsonl | a,b,type,directed,evidence,score; 방향성 관계는 a→b, 무방향은 ID 순으로 정규화 |
| relations-index.json | 기존 pairs-*.tsv 참조와 수, 추가 관계 유형과 수, GSD 의존 관계의 품사 조합 집계, 확보되지 않은 관계 |
| grammar.jsonl | id, 표기, 읽기, 편집 한국어 의미, JLPT 분류별 출처, formation, 사용 정보, 태그/품사, 관련·대조·선행 ID 및 후보 상태, 격식 후보 |
| grammar-relations.jsonl | a,b,type,directed; 문법 형태 선행 및 편집 대조 관계 |
| inflection-rules.json | 규칙 집합 및 예외 집합 |
| inflections.jsonl | word_id, class, verb_group, kind, forms, status, reference_source; 활용/접속형의 표기와 읽기 |
| inflection-reverse.jsonl | surface,reading,matches(단어 ID 및 활용 형태); 동형일 경우 복수 후보 보존 |
| frequency-unresolved.jsonl | CEJC 미확정 354개, 기존 후보/사유, 별도 말뭉치 근거 및 미확정 상태 |
| frequency-pos-summary.json | CEJC 품사별 매핑 단어/CEJC lemma/GSD SUW 집계; 전체 말뭉치 품사 분포 아님 |
| word-scores.jsonl | id, components, composite, known_weight, 이전 점수, 난이도·혼동·선행 대리점수 |
| learning-order.jsonl | word_id, level_index, global_index, group_id/position, prior_word_id, 인접 관계/개별 점수 선정 근거, 기존 N3 인덱스 |
| learning-groups.json | 그룹의 최초 등장 순위, 그룹 내 단어 ID 순서 |
| learning-slots.json | 등급별 및 ALL의 슬롯 수, 각 단어의 연속 3개 슬롯, 신규/복습 ID 역할 (문장 아님) |
| learning-order-mapping.jsonl | 기존 N3 인덱스 및 새로운 레벨/통합 인덱스 대응 |
| coverage.json | 수치별 커버리지 |
| unresolved.json | 미확정/검토·근거 불충분 목록 |
| manifest.json | 스키마 버전, 입력과 생성물 체크섬, 출처 메타데이터 |
| validation.json | 일괄 구조 검증 결과 및 활용 테스트 통과 수 |
| config.json | 독립 편집 점수 가중치와 순서 알고리즘 설정 |
| build-materials.cjs | 통합 생성/검증 |
| conjugation-rules.cjs | 활용 규칙과 예외, 테스트 |
| source-evidence/ | 필터된 원천 증거(단어 8개 샤드, 한자, 문법, 관계 및 sources.json) |

## 출처, 버전, 재배포
- 기존 데이터와 점수의 출처 및 라이선스는 상위 datasets/README.md 및 datasets/scores/README.md를 따른다. CEJC 기존 미러의 원본 동일성은 독립적으로 인증되지 않았다.
- OpenJLPT 0.3.0: [NOTICE](https://github.com/evanclan/OpenJLPT/blob/main/NOTICE.md), OpenJLPT contributors; EDRDG JMdict/KANJIDIC2 및 Jonathan Waller의 비공식 JLPT 분류([Tanos](https://www.tanos.co.uk/jlpt/)). 사전 필드와 문법 정보 필터, 한국어 풀이 편집; 원천 예문 제외.
- [jkindrix/japanese-language-data](https://github.com/jkindrix/japanese-language-data) v0.9.0 (2026-04-14): EDRDG, [Doublevil JmdictFurigana](https://github.com/Doublevil/JmdictFurigana), 교차 참조 및 활용·문법 보조 근거. 빈도 원천은 Serge Sharoff의 [Leeds web corpus](http://corpus.leeds.ac.uk/frqc/internet-jp.num) (CC BY), [KFTT](https://www.phontron.com/kftt/) Wikipedia Kyoto 문어 자료(CC BY-SA 3.0/4.0), Hermit Dave의 [FrequencyWords](https://github.com/hermitdave/FrequencyWords) / OpenSubtitles 2018(CC BY-SA 4.0).
- [davidluzgouveia/kanji-data](https://github.com/davidluzgouveia/kanji-data): KANJIDIC2 유래 필드만 사용, WaniKani 필드 제외.
- Unicode 13.0 UCD Unihan_RadicalStrokeCounts/kRSKangXi, © 2020 Unicode, Inc. [Unicode data files and software license](https://www.unicode.org/terms_of_use.html). 원천별 blob 및 구체적인 필드 정의는 sources.json.
- CC BY-SA 원천에서 발췌·편집·결합한 본 재료 데이터의 해당 부분은 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)으로 제공되며 원천 귀속을 유지해야 한다. [EDRDG 라이선스](https://www.edrdg.org/edrdg/licence.html), Unicode 등 개별 원천의 별도 조건도 유지한다. 이 안내는 기존 저장소의 다른 자료나 앱 코드 라이선스를 변경하지 않는다.

## 편집 기준과 계산식
- 표기·읽기는 NFKC 및 히라가나 정규화 후 유일한 정확 일치만 독립 사전 근거에 사용한다. 한국어 뜻 조각은 기존 세미콜론 분리이며 JMdict 의미별 원문 sense ID 매핑과 동일하지 않다. 품사 및 자타 등 사전 항목 정보는 의미별 확정과 구분한다.
- CEJC 2022-09 lemma/POS 일치 빈도만 회화 빈도로 사용. Leeds, Wikipedia, 자막, GSD 뉴스·블로그는 분리한다. Leeds의 원천 count는 추정 재구성치이며 원천의 한계를 계승한다. GSD SUW 및 추가 LUW도 분리한다. 외부 빈도 reading은 단어 사전의 대표 읽기 매핑이며 토큰 단위 독음 관측이 아니다.
- 기존 0~10000 척도 재사용, 추가 3개 빈도 정규화는 대상 목록 내 관측 최대값 대비 log(1+count)/log(1+max) ×10000. 자료 없음은 null. composite = round(sum(known component × weight)/100), known_weight는 관측 항목 가중치 합. 결측은 관측 0으로 기록하지 않으며 종합점수에는 기여하지 않는다.
- 단어 기본 가중치(%): 의미 20, GSD 연어 15, 자타 10, 한자 공유 5, CEJC 15, 웹 10, Wikipedia 5, 자막 5, 한자 노출 5, 한자 독음 정렬 지원 5, 용이성 대리값 5. 용이성 = 10000 × 1/(1+0.18×한자수+0.05×읽기길이+등급페널티), 페널티 N5=0/N4=0.2/N3=0.4. 난이도는 10000−용이성. 실측 난이도 아님.
- 단어 쌍 가중치(%): 의미 40, GSD 연어 25, 자타 15, 한자 공유 10, CEJC 평균 10. 기존 쌍의 원시/정규화 데이터는 기존 shards에서 재사용하고 신규 가중치는 순서 산출 시 재계산한다. 원천 sparse 관계에 없는 항목은 기존 관계 정의에 따른 미관측/해당 없음 처리를 하며 빈도 원천을 임의 보정하지 않는다. 전체 신규 pair table을 중복 저장하지 않는다.
- 혼동 후보는 동음/동형 또는 1자 편집 거리(두 표기 모두 2자 이상), 복합·선행 후보는 한자 포함 표기 및 읽기 부분 문자열, 하위 JLPT 선행으로 산출. 이 값들은 실제 학습자의 오류율 또는 형태론적 검증 결과가 아니다.
- 새 순서는 등급별 N5→N4→N3 순서를 고정하고 매 단계 미배치 단어의 종합점수 + 직전 관계점수×0.8 + 직전 두 번째 관계점수×0.25 + 같은 의미 그룹이면 1200 + 낮은 등급 선행 후보가 있으면 250을 비교하는 결정론적 탐욕 방식이다. 동점 ID 순. 기존 N3 그룹으로 의미점수 3000 이상인 N4/N5 단어는 그룹 연결 후보, 그 외는 품사 미분류 버킷. 최적해 보장이나 학습효과 검증은 아니다.
- N+2: 단어 순번 i의 슬롯 i,i+1,i+2. 각 등급과 전체 통합 목록은 독립 계획이며 신규 문장 텍스트를 포함하지 않는다.

## 실행 결과와 범위의 한계
- 전체 단어 2,961개(N5 677/N4 632/N3 1,652), 실제 한자 1,296자(々 제외). 획수/부수/일본어 음독 또는 훈독 모두 1,296자. 한자 위치 3,883개 중 개별 읽기 정렬 3,766개(117개 개별 대응 미확정).
- 독립 사전 정확 매칭 2,849개, 기존 번역 검토 플래그 30개. 나머지 112개는 정확 매칭 미확정. 고유 sense별 한국어 뜻, 자타 및 품사 세분화, 신구자체의 완전하고 독립적인 확인은 추가 언어학 검토 필요.
- CEJC 2,607개; 미확정 354개 그대로 보존. 별도 말뭉치에서 269개 관측 근거 확보(85개는 추가 관측 근거 없음). 웹 2,556개, Wikipedia 2,217개, 자막 1,104개, GSD 2,434개.
- 한국어 음훈 사전 등재 빈도와 실제 사용량은 별개이다. 한국어 실제 음훈 사용 빈도, 일본어 읽기별 실제 토큰 빈도는 미확보(null). 매핑 가능한 CEJC lemma 빈도와 읽기 위치를 이용한 노출 대리값만 제공.
- 기존 225,832 쌍 재사용. JMdict 교차 참조를 유의어 인증으로 해석하지 않는다. 반의어 33쌍, 교차 참조 196개, 동일 항목 11쌍, 자타 56쌍, 동음 241쌍, 동형 50쌍, 표기 유사 14,349쌍, 복합 성분 후보 706개, 선행 후보 164개. 확정 유의어·상하위어 분류 체계, 형태론 증거에 기반한 파생어 전체 관계, 진정한 회화 연어, 학습자 혼동 실측은 미확보.
- 문법 280개(N5 81/N4 98/N3 101), 문법 형태 선행·대조 관계 234개. 공식 JLPT 전수 목록이 아니라 출처의 비공식 분류이며 다른 원천 표기 일치는 후보로 표시한다. 한국어 풀이와 접속/격식/사용역은 독립 언어학 감수 전.
- 활용 규칙 14집합, 예외 8집합, 활용 및 명사 등의 접속 대상 2,312개, 생성형 33,164개, 역검색 키 32,979개. 규칙 생성형은 말뭉치에서 검증된 사용형을 뜻하지 않는다.
- 의미 그룹 및 미분류 버킷 401개. 슬롯 N5 679/N4 634/N3 1,654/ALL 2,963; 각 단어 ID가 3회 연속 등장한다.
- 구조 검증과 동일 입력의 재생성 성공은 문법·활용·사전 항목의 전수 언어학 검증과 다르다. 검증 상태를 NOT_INDEPENDENTLY_CERTIFIED로 명시한다. 미확정 목록과 실제 커버리지는 unresolved.json 및 coverage.json 참조.
