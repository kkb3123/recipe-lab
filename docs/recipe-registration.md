# 내부 레시피 일괄 등록

등록 도구는 `scripts`에 있으며 Netlify의 웹 게시 디렉터리 `public`에는 포함되지 않습니다. Node.js 표준 라이브러리만 사용합니다.

1. 공식 원문과 중복 후보를 대조하고, 허용된 사진과 크레딧을 작업 브랜치에 준비합니다.
2. [실제 묶음 예시](../scripts/batches/2026-12-06.json) 형식으로 `items` 배열을 작성합니다. 항목마다 `action`, 숫자 ID가 포함된 `recipe`, `category`, `sourceType`, `servingsStatus`, `conversionNote`, `photo`가 필요합니다. 재료에 수치가 없으면 `amount: null`, `unit: "원문"`, `quantityText`를 씁니다. 출처 유형은 `official-post`, `official-video`, `reconstruction`을 사용합니다.
3. 교정은 `action: "correct"`와 현재 레코드의 `beforeHash`(JSON 문자열 SHA-256)를 사용합니다. 기존 ID·요리명·셰프·사진 정보를 보존합니다. 선택적인 `splits`는 0부터 시작하는 단계 번호와 재료명·수량·단위를 검사하며, 공개 조리 단계 데이터에는 별도로 검수한 기록만 반영합니다.
4. 먼저 `node scripts/register-recipes.mjs batch.json --dry-run`을 실행해 예정 변경, 카테고리별 증감, 유사 이름 경고를 확인합니다. 오류가 있으면 카탈로그는 그대로입니다.
5. 검토 후 `node scripts/register-recipes.mjs batch.json --apply`로 카탈로그를 한 번에 교체합니다. 이미 동일하게 적용된 항목은 `unchanged`입니다. 공식 출시 집계는 원문 전체를 사람이 검토한 뒤 별도로 수정합니다.

사진 파일과 크레딧은 준비 단계에서 제시하며 도구가 덮어쓰지 않습니다. 쓰기 모드는 동시 작업을 잠그고 전체 입력과 파일을 확인한 뒤 같은 디렉터리에서 원자적으로 교체합니다. `npm test`로 공개 번들의 사진·조리법, 이전 세션과 저장 호환성을 함께 확인합니다.

## 원본 링크 상태 점검

`node scripts/check-recipe-sources.mjs 47 49 98`로 지정한 공식 레시피를 확인합니다. ID 없이 실행하면 공식 검증 집계에 포함된 전체 레시피를 검사합니다. 2026년 12월 7일 ID 47·49·98의 KBS 주소는 모두 HTTP 200을 반환했습니다.

일시 오류·네트워크 실패는 한 차례 재시도합니다. 401·403은 접근 제한, 410은 서버가 명시한 삭제 응답, 반복 404는 수동 검수 대상으로 기록합니다. HTTP 200은 페이지 접근 결과입니다. 원문 여부와 재료·조리법 일치는 담당자가 직접 확인합니다. 점검은 카탈로그 및 검증 상태를 수정하지 않습니다.
