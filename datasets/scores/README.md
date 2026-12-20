# 독립 정적 스코어 데이터 v1

이 디렉터리는 N3/N4/N5 단어의 관계 및 학습 우선순위 **데이터 층**이다. 기존 `data.js`, `hanja-data.js`, `n3-learning-order-draft.json`, `n3-sentence-target-plan.json`, 작성 완료된 770문장에는 변경을 가하지 않는다. 생성 문장을 입력으로 사용하지 않는다. 정렬/문장 생성/UI 연결은 별도 작업이며 이 스코어가 기존 학습 순서를 자동으로 대체하지 않는다.

## 사용 파일

- `summary.json`: 전체 수량, 출처 범위, 읽어야 할 파일 목록(매니페스트).
- `config.json`: 점수 척도와 편집 가능한 가중치. 사용자 확정 가중치가 아닌 v1 제안값이다.
- `words-N*-*.jsonl`: 2,961개 단어 (원본 등급+원본 순위 ID, 1행 1객체). N3 기존 학습 인덱스와 의미 그룹은 참고 정보로 보존. `priority_rank_within_level`은 **독립 점수 순위**이며 실제 학습 순서가 아니다.
- `pairs-*.tsv`: 모든 4,382,280 조합 중 하나 이상의 관계 근거가 양수인 조합 또는 관측된 조합 225,832개를 저장. 각 쌍은 하나의 방향 없는 행. 희소 저장 규칙은 아래 참고.
- `hanja-scores.json`: 1,296자+반복기호 々. 기존 한국어 음훈 selection 데이터 유지. 일본어 표제어 한자 노출량 및 한국어 사전 등재 독음 근거를 구분.
- `corpus-evidence.json`, `corpus-pairs-*.tsv`: 원본 문장을 포함하지 않는 말뭉치 파생 수치. 정규화/가중치 변경 시 재사용할 수 있는 근거.
- `transitivity-pairs.json`: 자타동사 대응 편집 선정 56쌍, 원본 ID와 읽기, 선정 상태.
- `build-scores.cjs`: 외부 npm 의존성 없이 재계산하는 도구 (Node.js 18+).

## 점수 정의

모든 단어 및 쌍 점수는 정수 0–10,000: 10,000=1.0. 한자 파일의 character_frequency_score와 사전 독음 share만 0–1 범위이다. `null`(JSON) 또는 TSV 빈 셀은 확인 불가/적용 불가로, 0과 다르다.

| 스코어 | 계산 방식 | 근거와 한계 |
| --- | --- | --- |
| frequency_score | log(1 + CEJC PMW) / log(1 + 2,961단어 중 매핑된 최대 PMW) | 기존 lemma/POS 매핑 2,607개만 사용. 모호한 후보, 미확정, 미일치 354개 null. 원본 CEJC 자료는 공식 파일 직접 확인이 안 된 미러 기반이라는 기존 제한 유지. |
| gloss_similarity | 영어/한국어 뜻의 TF-IDF 코사인, 영어 75% + 한국어 25%; 한쪽 어휘의 토큰이 비면 다른 언어만 사용 | 의미 유사성의 설명어 기반 근사치. 동의어/반의어, 의미 구별에 대한 독립 감수 아님. |
| group_affinity | 둘 다 N3일 때 같은 세부 그룹=1, 동일 영역=0.25, 그 외=0 | 기존 편집 의미 그룹을 계량화. N4/N5 그룹은 정의되지 않아 null. |
| semantic | N3 쌍은 gloss 70% + group 30%; 다른 수준/교차 수준은 gloss 단독 | 원문 의미 분류 및 사전 정의 기반 스코어. |
| collocation | 0.65 × (2c/(sA+sB)) × c/(c+3) + 0.35 × d/(d+3) | 실제 GSD 동시 출현 c, 단어별 출현 문장 수 sA,sB, 직접 의존관계 d. 한 번 관측된 결과의 과대평가를 줄이는 규칙. 양쪽이 말뭉치에서 식별되면 미관측 관계는 0, 하나라도 미식별이면 null. 회화 연어 스코어와 동일하지 않음. |
| transitivity | 편집 확인된 관련 자타동사 의미 쌍=1, 그 외 null | 목록에 없다고 비대응으로 확정하지 않음. 별도 GSD VERB 토큰의 직접 obj 자식 관측 비율 제공; 자타동사 품사 자체와 동일하지 않음. |
| shared_kanji | 단어의 서로 다른 한자 집합 Jaccard(교집합/합집합) | 일본어 실제 표기 기준. 반복 기호 제외. 둘 다 한자가 없으면 null. |
| character_frequency_score | CEJC 표제형에 포함된 해당 한자의 빈도 가중합을 log 정규화 | 실제 일본어 표면 표기 또는 한국어 음훈 발생 빈도가 아닌 일본어 표제형 노출량 근사. 단어의 character_exposure는 구성 한자 점수의 평균. |
| dictionary_type_support | libhangul의 한글·한자 길이가 동일한 순수 한자 복합어 중 해당 위치의 독음이 일치하는 서로 다른 등재 쌍 건수와 비율 | 238,047개의 고유 복합어 기록을 사용. 편집에서 선정한 전통 자형이 있으면 그 형태 사용; 두음법칙 및 자형 차이는 자동 통합하지 않음. 동 한자가 다른 독음으로 한 표제어에 반복되면 독음별 incidence에 각각 집계. 한국어 말뭉치 토큰 빈도는 모든 한자에서 확인 불가(null). |
| composite / priority_score | 아래 가중합 | 점수 가중치는 v1 편집 가정. 사용자가 조정 가능. |

### 가중치

쌍 비교: 의미 40%, 연어 25%, 자타동사 15%, 한자 공유 10%, CEJC 빈도 10%(두 단어 점수 평균).
단어 우선순위: 연결 가능한 다른 단어에 대한 최대 의미 35%, 최대 연어 25%, 최대 자타동사 15%, 최대 한자 공유 5%, 자신의 CEJC 15%, 한자 표제형 노출 5%.

알려진 항목의 정규화 점수 × 가중치를 더하고 100으로 나눈 **관계 근거 하한 점수**이다. 확인되지 않은 항목을 0으로 측정한 것으로 표기하지 않는다. 미확인 항목의 기여를 추가하지 않은 결과이며 `known_weight`로 확인된 가중치의 합(0–100)을 같이 기록한다. 우선순위 동점은 known_weight 내림차순, source_rank 오름차순으로 결정한다. 글로스/한자/연어 등은 정규화 과정에서 경험적 가중치가 포함된 데이터이므로 사전 수준의 참/거짓 판정과 구별해야 한다.

### 희소 쌍 데이터

두 ID를 입력으로 저장된 행을 조회한다. 모든 파일의 열을 일관되게 정의하며 ID 순서는 N3→N4→N5, 각 등급 원본 순위 오름차순이다. TSV에서 생략된 쌍은 gloss_similarity=0, semantic=0, group_affinity는 양쪽 N3이면 0 아니면 null, 관측 co_sentences/dependency_edges=0, collocation은 양쪽 gsd_sentences>0이면 0 아니면 null, transitivity=null, shared_kanji는 적어도 한 단어에 한자가 있으면 0 아니면 null이다. frequency_mean은 양쪽 frequency_score가 null이 아닐 때 평균 반올림, 그 외 null이다. composite 및 known_weight는 위 산식으로 복원한다. 따라서 4,382,280행의 0 포함 행렬을 복제할 필요가 없다. 단어별 최고 관계 점수와 우선순위는 이미 정적으로 저장되어 있다.

## 자료 출처와 검증

- 기존 Shikken/JMdict 한국어 편집 어휘 및 CEJC 202209 회화 표제어 빈도 파일: `../README.md`(datasets/README.md)의 출처·검토 상태 참조. 기존 미확정 뜻/회화 빈도를 이번에 확정한 것은 아니다.
- Japanese GSD: [Universal Dependencies Japanese-GSD](https://universaldependencies.org/treebanks/ja_gsd/). 학습 7,050문장, 개발 507문장, 시험 543문장, 총 8,100문장/193,654 토큰. 뉴스·블로그 중심의 CC BY-SA 4.0 말뭉치(원문 사용 조건은 upstream README/LICENSE 참조). 이 프로젝트는 원문이 아닌 집계치만 보관하며 GSD 파생 집계치는 동일 라이선스 CC BY-SA 4.0으로 배포한다. 세 파일의 정확한 Git blob SHA는 corpus-evidence.json에 기록. UniDic 읽기와 표제형 일치, 기존 CEJC의 검토된 alias(유일 매치만)로 식별. LUW 단위는 B 경계에서 추가 일치만 집계. 직접 의존관계는 SUW 간 정확히 식별된 토큰만 사용. 1,320개 토큰은 10필드 UniDicInfo 조건에 맞지 않아 매치에서 제외. 2,434개 단어와 96,238개 동시 출현 쌍 관측. CEJC 회화 원문 자체는 라이선스/자료 없어서 사용하지 않았으므로 GSD 연어를 CEJC 회화 연어로 표기하지 않는다.
- libhangul 원본 `../raw/hanja.txt` Copyright (c) 2005,2006 Choe Hwanjin; BSD 조건 원본 헤더 보존. 원본 blob SHA와 복합어 수를 summary에 기록.
- 자타동사: 원본 의미·읽기로 선별한 56쌍의 편집 초안. 참고: Jim Breen, [Japanese Verbs - Transitive and Intransitive Pairs](https://www.edrdg.org/~jwb/mondir/ti_list.html), 2005. 한 단어의 모든 용법이 단일 자타동사 유형이라는 뜻은 아니며 독립 일본어 감수 및 전체 짝 목록 대조는 남아 있다.

## 재현

프로젝트 루트에서:

```sh
node datasets/scores/build-scores.cjs --check
```

기존 자료와 정적 말뭉치 집계치로 전체 생성 파일을 메모리에서 재계산하고 하나씩 비교한다. --write로 점수 산출 파일만 다시 작성할 수 있다. 가중치 수정 후 --write, --check를 실행한다. 원본 말뭉치의 세 CoNLL-U 파일을 별도 디렉터리에 확보한 경우 다음 명령으로 정확한 blob SHA를 검증하고 집계치도 다시 계산할 수 있다.

```sh
node datasets/scores/build-scores.cjs --check --ud-dir /path/to/ud-gsd
```

초기 수행 기록: 전체 26개 생성 파일 재계산 일치(PASS), 2,961개 단어, 225,832개 관계, 1,296자. 기본 데이터의 기존 학습 문장은 생성·삭제·재배열하지 않았다.
