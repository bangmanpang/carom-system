(function (global) {
  'use strict';

  /**
   * Inline fallback mirror of data/stages.json so the app works even when
   * opened directly via file:// without a local HTTP server.
   */
  global.FIVE_AND_HALF_STAGES_FALLBACK = {
    systemName: 'Five and Half',
    stages: [
      {
        stageId: 1,
        title: '코너 기본 샷',
        difficulty: '입문',
        description: '코너(50)에서 출발해 3쿠션 20 포인트로 보내는 가장 기본적인 뱅크샷 퀴즈입니다.',
        hint: '공식: 수구수(50) - 3쿠션수(20) = 1쿠션수',
        cueBallPos: { x: 50, y: 0, systemValue: 50 },
        target3CushionPos: { x: 0, y: 20, systemValue: 20 },
        correct1CushionValue: 30
      },
      {
        stageId: 2,
        title: '단쿠션 출발 롱샷',
        difficulty: '중급',
        description: '아래쪽 단쿠션 70 포인트에서 출발해 3쿠션 30 지점의 목적구를 노리는 배치입니다.',
        hint: '단쿠션 수구수(70)에서 3쿠션 목표값(30)을 빼보세요.',
        cueBallPos: { x: 70, y: 0, systemValue: 70 },
        target3CushionPos: { x: 0, y: 30, systemValue: 30 },
        correct1CushionValue: 40
      },
      {
        stageId: 3,
        title: '장쿠션 좁은 각도 난구',
        difficulty: '고급',
        description: '장쿠션 40에서 출발해 3쿠션 30으로 깊게 떨어뜨려야 하는 실전 난구입니다.',
        hint: '수구수(40) - 3쿠션수(30) = 1쿠션 목표 포인트!',
        cueBallPos: { x: 40, y: 0, systemValue: 40 },
        target3CushionPos: { x: 0, y: 30, systemValue: 30 },
        correct1CushionValue: 10
      }
    ]
  };
})(window);
