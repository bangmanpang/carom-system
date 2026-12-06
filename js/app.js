(function (global) {
  'use strict';

  var SM = global.SystemMath;

  var state = {
    mode: 'calculator',       // 'calculator' | 'quiz' | 'bank'
    orientation: 'portrait',  // 'portrait' | 'landscape'
    mirrored: false,          // false: 우→좌 (portrait) / 좌→우 (landscape), true: 좌우 반전
    snapStep: 5,              // 5 or 1

    // Calculator mode values (cuePos & calcYellowPos support free interior table positions)
    cueVal: 50,
    cuePos: { u: 0, v: 0 },
    target3CVal: 20,
    calcYellowPos: { u: 3.1, v: 2.3 },
    dragging: null,           // null | 'cue' | 'target' | 'calcYellow' | 'bankCue' | 'bankTarget' | 'bankTarget2'
    activePointerId: null,

    // Bank mode state (free 3-ball placement: Cue + Red 1적구 + Yellow 2적구)
    bankCount: 3,             // 3 | 4 | 5
    bankCuePos: { u: 2.0, v: 1.0 },
    bankTargetPos: { u: 3.0, v: 2.2 },
    bankTarget2Pos: { u: 2.2, v: 2.9 },
    bankRoutes: [],
    selectedBankRouteIndex: 0,

    // Quiz mode data & progress
    stages: [],
    currentStageIndex: 0,     // 0..N-1 or -1 for random
    currentStage: null,
    clearedStageIds: {},
    quizAnswered: false,
    quizChosen1C: null,
    quizIsCorrect: false,
    quizCorrectShot: null,
    quizUserShot: null,
    hovered1CVal: null,
    hintVisible: false,

    // Lightweight visual pulse for interactive quiz 1C targets
    pulsePhase: 0
  };

  var dom = {};
  var renderer = null;
  var rafId = null;
  var lastTime = 0;

  function cacheDom() {
    dom.appShell = document.getElementById('appShell');
    dom.tableStage = document.getElementById('tableStage');
    dom.canvasFrame = document.getElementById('canvasFrame');
    dom.canvas = document.getElementById('billiardCanvas');
    dom.btnMirror = document.getElementById('btnMirror');
    dom.mirrorLabel = document.getElementById('mirrorLabel');
    dom.btnOrientation = document.getElementById('btnOrientation');
    dom.orientIcon = document.getElementById('orientIcon');
    dom.orientLabel = document.getElementById('orientLabel');

    dom.tabCalculator = document.getElementById('tabCalculator');
    dom.tabQuiz = document.getElementById('tabQuiz');
    dom.tabBank = document.getElementById('tabBank');
    dom.quizProgressPill = document.getElementById('quizProgressPill');

    dom.calculatorHud = document.getElementById('calculatorHud');
    dom.calcCueVal = document.getElementById('calcCueVal');
    dom.calc3CVal = document.getElementById('calc3CVal');
    dom.calc1CVal = document.getElementById('calc1CVal');
    dom.calc1CChip = document.getElementById('calc1CChip');
    dom.calcStatusText = document.getElementById('calcStatusText');
    dom.btnSnapToggle = document.getElementById('btnSnapToggle');

    dom.quizHud = document.getElementById('quizHud');
    dom.stageSelector = document.getElementById('stageSelector');
    dom.quizStageBadge = document.getElementById('quizStageBadge');
    dom.quizCueVal = document.getElementById('quizCueVal');
    dom.quiz3CVal = document.getElementById('quiz3CVal');
    dom.quizDescription = document.getElementById('quizDescription');
    dom.btnHintToggle = document.getElementById('btnHintToggle');
    dom.quizHintText = document.getElementById('quizHintText');

    dom.quizFeedback = document.getElementById('quizFeedback');
    dom.feedbackIcon = document.getElementById('feedbackIcon');
    dom.feedbackTitle = document.getElementById('feedbackTitle');
    dom.feedbackDetail = document.getElementById('feedbackDetail');
    dom.btnRetryStage = document.getElementById('btnRetryStage');
    dom.btnNextStage = document.getElementById('btnNextStage');

    dom.bankHud = document.getElementById('bankHud');
    dom.bankSummaryTitle = document.getElementById('bankSummaryTitle');
    dom.bankSummaryDetail = document.getElementById('bankSummaryDetail');
    dom.bankRouteList = document.getElementById('bankRouteList');

    dom.legendFiveHalf = document.getElementById('legendFiveHalf');
    dom.legendBank = document.getElementById('legendBank');
    dom.legendNote = document.getElementById('legendNote');
  }

  function loadStages() {
    return fetch('data/stages.json')
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (data && Array.isArray(data.stages) && data.stages.length > 0) {
          return data.stages;
        }
        throw new Error('Invalid stages JSON');
      })
      .catch(function () {
        // Fallback for file:// execution
        return global.FIVE_AND_HALF_STAGES_FALLBACK.stages;
      });
  }

  /**
   * Fit the billiard table cleanly inside the remaining viewport height (.table-stage)
   * while strictly preserving the exact 2:1 playing surface aspect ratio.
   */
  function fitCanvasToViewport() {
    if (!dom.tableStage || !dom.canvasFrame || !renderer) return;
    var availW = dom.tableStage.clientWidth;
    var availH = dom.tableStage.clientHeight;
    if (availW <= 0 || availH <= 0) return;

    var aspect = renderer.logicalWidth / renderer.logicalHeight;
    var fitH = availH;
    var fitW = fitH * aspect;

    if (fitW > availW) {
      fitW = availW;
      fitH = fitW / aspect;
    }

    dom.canvasFrame.style.width = Math.max(180, Math.floor(fitW)) + 'px';
    dom.canvasFrame.style.height = Math.max(180, Math.floor(fitH)) + 'px';
  }

  function loadMascotImage() {
    var img = new Image();
    img.onload = function () {
      renderer.setMascotImage(img);
      renderScene();
    };
    img.src = 'assets/mascot.png';
  }

  function init() {
    cacheDom();
    renderer = new global.TableRenderer(dom.canvas);
    bindEvents();
    loadMascotImage();

    loadStages().then(function (stages) {
      state.stages = stages;
      selectStage(0);
      updateDirectionLabels();
      updateCalculatorUI();
      updateQuizProgressBadge();
      recalculateBankRoutes(true);
      fitCanvasToViewport();
      renderScene();
    });
  }

  function updateDirectionLabels() {
    // Portrait: normal is 우→좌 (1C on left), mirrored is 좌→우 (1C on right)
    // Landscape: normal is 좌→우 (2C on right), mirrored is 우→좌 (2C on left)
    var isLeftToRight = state.orientation === 'portrait' ? state.mirrored : !state.mirrored;
    dom.mirrorLabel.textContent = isLeftToRight ? '좌→우' : '우→좌';
    dom.btnMirror.classList.toggle('active', state.mirrored);
  }

  function bindEvents() {
    // Keep exact 2:1 table fitted inside phone viewport on resize / rotation
    window.addEventListener('resize', function () {
      fitCanvasToViewport();
    });
    window.addEventListener('orientationchange', function () {
      setTimeout(fitCanvasToViewport, 120);
    });

    // Horizontal flip (좌우 반전) toggle
    dom.btnMirror.addEventListener('click', function () {
      state.mirrored = !state.mirrored;
      renderer.setMirrored(state.mirrored);
      updateDirectionLabels();
      requestAnimationFrame(function () {
        fitCanvasToViewport();
        renderScene();
      });
    });

    // Orientation toggle
    dom.btnOrientation.addEventListener('click', function () {
      state.orientation = state.orientation === 'portrait' ? 'landscape' : 'portrait';
      renderer.setOrientation(state.orientation);

      if (state.orientation === 'landscape') {
        dom.appShell.classList.add('landscape-layout');
        dom.orientIcon.textContent = '🖥️';
        dom.orientLabel.textContent = '가로';
      } else {
        dom.appShell.classList.remove('landscape-layout');
        dom.orientIcon.textContent = '📱';
        dom.orientLabel.textContent = '세로';
      }
      updateDirectionLabels();
      requestAnimationFrame(function () {
        fitCanvasToViewport();
        renderScene();
      });
    });

    // Mode tabs
    dom.tabCalculator.addEventListener('click', function () {
      switchMode('calculator');
    });
    dom.tabQuiz.addEventListener('click', function () {
      switchMode('quiz');
    });
    dom.tabBank.addEventListener('click', function () {
      switchMode('bank');
    });

    // Bank count selector buttons (3뱅크 / 4뱅크 / 5뱅크)
    var bankCountBtns = document.querySelectorAll('[data-bank-count]');
    for (var bi = 0; bi < bankCountBtns.length; bi++) {
      bankCountBtns[bi].addEventListener('click', function (e) {
        var count = Number(e.currentTarget.getAttribute('data-bank-count'));
        state.bankCount = count;
        for (var j = 0; j < bankCountBtns.length; j++) {
          bankCountBtns[j].classList.toggle(
            'active',
            Number(bankCountBtns[j].getAttribute('data-bank-count')) === count
          );
        }
        recalculateBankRoutes(true);
        renderScene();
      });
    }

    // Bank preset position buttons (Cue, Red 1적구, Yellow 2적구)
    var bankPresetBtns = document.querySelectorAll('[data-bank-preset]');
    for (var pi = 0; pi < bankPresetBtns.length; pi++) {
      bankPresetBtns[pi].addEventListener('click', function (e) {
        var p = e.currentTarget.getAttribute('data-bank-preset').split(',').map(Number);
        state.bankCuePos = { u: p[0], v: p[1] };
        state.bankTargetPos = { u: p[2], v: p[3] };
        state.bankTarget2Pos = { u: p[4], v: p[5] };
        recalculateBankRoutes(true);
        renderScene();
      });
    }

    // Snap toggle
    dom.btnSnapToggle.addEventListener('click', function () {
      state.snapStep = state.snapStep === 5 ? 1 : 5;
      dom.btnSnapToggle.textContent = state.snapStep === 5 ? '5단위 스냅' : '1단위 자유';
      dom.btnSnapToggle.classList.toggle('active', state.snapStep === 5);
    });

    // Calculator rail preset buttons
    var presetBtns = document.querySelectorAll('[data-preset]');
    for (var i = 0; i < presetBtns.length; i++) {
      presetBtns[i].addEventListener('click', function (e) {
        var parts = e.currentTarget.getAttribute('data-preset').split(',');
        state.cueVal = Number(parts[0]);
        state.cuePos = SM.cueValueToPos(state.cueVal);
        state.target3CVal = Number(parts[1]);
        updateCalculatorUI();
        renderScene();
      });
    }

    // Calculator free-interior cue ball preset buttons
    var freePresetBtns = document.querySelectorAll('[data-free-preset]');
    for (var fi = 0; fi < freePresetBtns.length; fi++) {
      freePresetBtns[fi].addEventListener('click', function (e) {
        var parts = e.currentTarget.getAttribute('data-free-preset').split(',').map(Number);
        state.cuePos = { u: parts[0], v: parts[1] };
        state.target3CVal = parts[2];
        updateCalculatorUI();
        renderScene();
      });
    }

    // Quiz hint button
    dom.btnHintToggle.addEventListener('click', function () {
      state.hintVisible = !state.hintVisible;
      dom.quizHintText.classList.toggle('hidden', !state.hintVisible);
      dom.btnHintToggle.textContent = state.hintVisible ? '💡 힌트 숨기기' : '💡 힌트 보기';
      requestAnimationFrame(fitCanvasToViewport);
    });

    // Quiz retry / next stage buttons
    dom.btnRetryStage.addEventListener('click', function () {
      resetCurrentStageAttempt();
    });
    dom.btnNextStage.addEventListener('click', function () {
      if (state.currentStageIndex === -1) {
        selectRandomStage();
      } else if (state.currentStageIndex < state.stages.length - 1) {
        selectStage(state.currentStageIndex + 1);
      } else {
        selectRandomStage();
      }
    });

    // Pointer interactions on Canvas (unified mouse & touch)
    dom.canvas.addEventListener('pointerdown', handlePointerDown);
    dom.canvas.addEventListener('pointermove', handlePointerMove);
    dom.canvas.addEventListener('pointerup', handlePointerUp);
    dom.canvas.addEventListener('pointercancel', handlePointerUp);
    dom.canvas.addEventListener('pointerleave', function () {
      if (state.hovered1CVal !== null) {
        state.hovered1CVal = null;
        renderScene();
      }
    });
  }

  function switchMode(newMode) {
    if (state.mode === newMode) return;
    state.mode = newMode;
    state.dragging = null;
    state.hovered1CVal = null;

    var isCalc = newMode === 'calculator';
    var isQuiz = newMode === 'quiz';
    var isBank = newMode === 'bank';

    dom.tabCalculator.classList.toggle('active', isCalc);
    dom.tabCalculator.setAttribute('aria-selected', String(isCalc));
    dom.tabQuiz.classList.toggle('active', isQuiz);
    dom.tabQuiz.setAttribute('aria-selected', String(isQuiz));
    dom.tabBank.classList.toggle('active', isBank);
    dom.tabBank.setAttribute('aria-selected', String(isBank));

    dom.calculatorHud.classList.toggle('hidden', !isCalc);
    dom.quizHud.classList.toggle('hidden', !isQuiz);
    dom.bankHud.classList.toggle('hidden', !isBank);

    dom.legendFiveHalf.classList.toggle('hidden', isBank);
    dom.legendBank.classList.toggle('hidden', !isBank);
    dom.legendNote.innerHTML = isBank
      ? '공식: <strong>파이브 앤 하프 (수구수 − 1쿠션수 = 3쿠션수)</strong> · 4대칭 장-단-장 3·4·5뱅크 탐색'
      : '공식: <strong>수구수 − 3쿠션수 = 1쿠션수</strong> · 4쿠션 지점까지 1차 선형 반사 경로 표시';

    if (isCalc) {
      dom.quizFeedback.classList.add('hidden');
      stopPulseLoop();
      updateCalculatorUI();
    } else if (isQuiz) {
      if (!state.currentStage && state.stages.length > 0) {
        selectStage(0);
      } else {
        updateQuizUI();
      }
      if (!state.quizAnswered) {
        startPulseLoop();
      }
    } else if (isBank) {
      dom.quizFeedback.classList.add('hidden');
      stopPulseLoop();
      recalculateBankRoutes(false);
    }
    requestAnimationFrame(function () {
      fitCanvasToViewport();
      renderScene();
    });
  }

  /* ==================== Calculator Mode ==================== */

  function updateCalculatorUI() {
    var shot = SM.calculateShotFromPos(state.cuePos, state.target3CVal);
    state.cueVal = shot.cueVal;
    dom.calcCueVal.textContent = String(shot.cueVal);
    dom.calc3CVal.textContent = String(state.target3CVal);

    if (shot.valid) {
      dom.calc1CVal.textContent = String(shot.c1Val);
      dom.calc1CChip.classList.remove('invalid');
      var c2Text = (shot.c2Val !== null && shot.c2Val !== undefined) ? ('2C(' + shot.c2Val + ')') : '2C';
      var c4Text = shot.c4Info ? (' → 4C(' + shot.c4Info.label + ')') : '';
      var prefix = shot.isFreePos ? '연장 수구(' : '수구(';
      dom.calcStatusText.textContent =
        prefix + shot.cueVal + ') → 1C(' + shot.c1Val + ') → ' + c2Text + ' → 3C(' + shot.c3Val + ')' + c4Text;
      dom.calcStatusText.classList.remove('warning');
    } else {
      dom.calc1CVal.textContent = '불가';
      dom.calc1CChip.classList.add('invalid');
      dom.calcStatusText.textContent = shot.reason;
      dom.calcStatusText.classList.add('warning');
    }
  }

  /* ==================== Five & Half 3·4·5 Bank System Mode ==================== */

  function recalculateBankRoutes(resetSelection) {
    var prevId = (!resetSelection && state.bankRoutes[state.selectedBankRouteIndex])
      ? state.bankRoutes[state.selectedBankRouteIndex].id
      : null;

    state.bankRoutes = SM.findBankPaths(
      state.bankCuePos,
      state.bankTargetPos,
      state.bankCount,
      state.bankTarget2Pos
    );

    if (prevId) {
      var foundIdx = -1;
      for (var i = 0; i < state.bankRoutes.length; i++) {
        if (state.bankRoutes[i].id === prevId) {
          foundIdx = i;
          break;
        }
      }
      state.selectedBankRouteIndex = foundIdx >= 0 ? foundIdx : 0;
    } else {
      state.selectedBankRouteIndex = 0;
    }

    updateBankUI();
  }

  function updateBankUI() {
    dom.bankRouteList.innerHTML = '';

    if (!state.bankRoutes || state.bankRoutes.length === 0) {
      dom.bankSummaryTitle.textContent =
        '현재 배치에서 파이브 앤 하프 ' + state.bankCount + '뱅크 경로가 없습니다.';
      dom.bankSummaryDetail.textContent =
        '수구(흰 공) 또는 적구(빨강·노랑)를 드래그하거나 다른 뱅크 수(3·4·5뱅크)를 선택해 보세요.';
      return;
    }

    var activeRoute = state.bankRoutes[state.selectedBankRouteIndex] || state.bankRoutes[0];
    dom.bankSummaryTitle.textContent =
      (state.selectedBankRouteIndex + 1) + '순위 · ' + activeRoute.patternName;
    var extraCoords = ' · 2C ' + activeRoute.c2Val;
    if (activeRoute.c4Info) extraCoords += ' · 4C ' + activeRoute.c4Info.label;
    dom.bankSummaryDetail.textContent =
      '수구 ' + activeRoute.cueVal + ' − 1C ' + activeRoute.c1Val + ' = 3C ' + activeRoute.c3Val + extraCoords;

    for (var i = 0; i < state.bankRoutes.length; i++) {
      (function (idx, route) {
        var card = document.createElement('button');
        card.type = 'button';
        var isActive = idx === state.selectedBankRouteIndex;
        card.className = 'bank-route-card bank-' + state.bankCount + (isActive ? ' active' : '');
        card.innerHTML =
          '<span class="route-rank">' + (idx === 0 ? '★ ' : '') + (idx + 1) + '순위 · ' + route.sym.dirLabel + '</span>' +
          '<span class="route-seq">수구 ' + route.cueVal + ' → 1C ' + route.c1Val + '</span>' +
          '<span class="route-meta">3C ' + route.c3Val + ' · ' + route.totalLength + '칸</span>';
        card.addEventListener('click', function () {
          state.selectedBankRouteIndex = idx;
          updateBankUI();
          renderScene();
        });
        dom.bankRouteList.appendChild(card);
      })(i, state.bankRoutes[i]);
    }
  }

  /* ==================== Quiz Mode ==================== */

  function buildStageSelector() {
    dom.stageSelector.innerHTML = '';

    for (var i = 0; i < state.stages.length; i++) {
      (function (idx, stage) {
        var btn = document.createElement('button');
        btn.type = 'button';
        var isCleared = Boolean(state.clearedStageIds[stage.stageId]);
        var isActive = state.currentStageIndex === idx;
        btn.className = 'stage-btn' + (isActive ? ' active' : '') + (isCleared ? ' cleared' : '');
        btn.textContent = (isCleared ? '✓ ' : '') + 'Stage ' + stage.stageId;
        btn.addEventListener('click', function () {
          selectStage(idx);
        });
        dom.stageSelector.appendChild(btn);
      })(i, state.stages[i]);
    }

    var rndBtn = document.createElement('button');
    rndBtn.type = 'button';
    rndBtn.className = 'stage-btn' + (state.currentStageIndex === -1 ? ' active' : '');
    rndBtn.textContent = '🎲 랜덤';
    rndBtn.addEventListener('click', function () {
      selectRandomStage();
    });
    dom.stageSelector.appendChild(rndBtn);
  }

  function selectStage(index) {
    state.currentStageIndex = index;
    state.currentStage = state.stages[index];
    resetCurrentStageAttempt();
  }

  function selectRandomStage() {
    var prevKey = state.currentStage
      ? state.currentStage.cueBallPos.systemValue + '-' + state.currentStage.target3CushionPos.systemValue
      : '';
    state.currentStageIndex = -1;
    state.currentStage = SM.generateRandomStage(prevKey);
    resetCurrentStageAttempt();
  }

  function resetCurrentStageAttempt() {
    state.quizAnswered = false;
    state.quizChosen1C = null;
    state.quizIsCorrect = false;
    state.quizCorrectShot = null;
    state.quizUserShot = null;
    state.hintVisible = false;

    dom.quizHintText.classList.add('hidden');
    dom.btnHintToggle.textContent = '💡 힌트 보기';
    dom.quizFeedback.classList.add('hidden');

    updateQuizUI();
    if (state.mode === 'quiz') {
      startPulseLoop();
    }
    renderScene();
  }

  function updateQuizUI() {
    var st = state.currentStage;
    if (!st) return;

    buildStageSelector();

    var stageLabel = st.stageId === 'random'
      ? '랜덤 난구 · ' + st.difficulty
      : 'Stage ' + st.stageId + ' · ' + (st.title || st.difficulty);

    dom.quizStageBadge.textContent = stageLabel;
    dom.quizCueVal.textContent = String(st.cueBallPos.systemValue);
    dom.quiz3CVal.textContent = String(st.target3CushionPos.systemValue);
    dom.quizDescription.textContent = st.description;
    dom.quizHintText.textContent = st.hint || (
      '수구수(' + st.cueBallPos.systemValue + ') - 3쿠션수(' + st.target3CushionPos.systemValue + ') = 1쿠션수'
    );

    if (state.quizAnswered) {
      showQuizFeedback();
    } else {
      dom.quizFeedback.classList.add('hidden');
    }
    requestAnimationFrame(fitCanvasToViewport);
  }

  function submitQuizChoice(chosen1CVal) {
    if (state.quizAnswered || !state.currentStage) return;

    var st = state.currentStage;
    var cueVal = st.cueBallPos.systemValue;
    var c3Val = st.target3CushionPos.systemValue;
    var correct1C = st.correct1CushionValue;

    state.quizAnswered = true;
    state.quizChosen1C = chosen1CVal;
    state.quizIsCorrect = chosen1CVal === correct1C;
    state.quizCorrectShot = SM.calculateShot(cueVal, c3Val);
    state.quizUserShot = state.quizIsCorrect ? null : SM.calculateShotFrom1C(cueVal, chosen1CVal);

    if (state.quizIsCorrect && st.stageId !== 'random') {
      state.clearedStageIds[st.stageId] = true;
      updateQuizProgressBadge();
    }

    stopPulseLoop();
    updateQuizUI();
    renderScene();
  }

  function showQuizFeedback() {
    var st = state.currentStage;
    var cueVal = st.cueBallPos.systemValue;
    var c3Val = st.target3CushionPos.systemValue;
    var correct1C = st.correct1CushionValue;

    dom.quizFeedback.classList.remove('hidden', 'correct', 'wrong');

    if (state.quizIsCorrect) {
      dom.quizFeedback.classList.add('correct');
      dom.feedbackIcon.textContent = '🎉';
      dom.feedbackTitle.textContent = '정답입니다! 완벽한 파이브 앤 하프 샷!';
      dom.feedbackDetail.textContent =
        '수구수(' + cueVal + ') − 3쿠션수(' + c3Val + ') = 1쿠션수(' + correct1C + ') · 초록색 정답 궤적을 확인하세요.';
    } else {
      var landed3C = state.quizUserShot ? state.quizUserShot.c3Val : cueVal - state.quizChosen1C;
      var landingDesc = landed3C < 0
        ? '코너 밖(짧음)'
        : '3쿠션 ' + landed3C;

      dom.quizFeedback.classList.add('wrong');
      dom.feedbackIcon.textContent = '❌';
      dom.feedbackTitle.textContent = '오답입니다! (선택: 1쿠션 ' + state.quizChosen1C + ')';
      dom.feedbackDetail.textContent =
        '선택한 1쿠션 ' + state.quizChosen1C + '은 ' + landingDesc + '으로 떨어집니다. ' +
        '정답은 1쿠션 ' + correct1C + ' (' + cueVal + ' − ' + c3Val + ' = ' + correct1C + ')입니다.';
    }

    if (state.currentStageIndex === -1) {
      dom.btnNextStage.textContent = '🎲 다음 랜덤 난구 →';
    } else if (state.currentStageIndex < state.stages.length - 1) {
      dom.btnNextStage.textContent = '다음 스테이지 (Stage ' + state.stages[state.currentStageIndex + 1].stageId + ') →';
    } else {
      dom.btnNextStage.textContent = '🎲 랜덤 난구 도전 →';
    }
  }

  function updateQuizProgressBadge() {
    var clearedCount = 0;
    for (var i = 0; i < state.stages.length; i++) {
      if (state.clearedStageIds[state.stages[i].stageId]) {
        clearedCount++;
      }
    }
    dom.quizProgressPill.textContent = clearedCount + '/' + state.stages.length;
  }

  /* ==================== Pointer / Touch Input ==================== */

  function findClosestQuiz1CTarget(logicalPt, maxRadius) {
    var targets = renderer.getQuiz1CTargets();
    var best = null;
    var bestDist = maxRadius;

    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      // Allow tapping either on the cushion contact dot OR the rail diamond/number beside it
      var dContact = Math.hypot(logicalPt.x - t.contactX, logicalPt.y - t.contactY);
      var dRail = Math.hypot(logicalPt.x - t.railX, logicalPt.y - t.railY);
      var d = Math.min(dContact, dRail);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    return best;
  }

  function handlePointerDown(e) {
    var pt = renderer.clientToLogical(e.clientX, e.clientY);

    if (state.mode === 'quiz') {
      if (state.quizAnswered) return;
      var hitTarget = findClosestQuiz1CTarget(pt, 32);
      if (hitTarget) {
        submitQuizChoice(hitTarget.val);
      }
      return;
    }

    if (state.mode === 'bank') {
      var pCueB = renderer.tableToCanvas(state.bankCuePos.u, state.bankCuePos.v);
      var pTargetB = renderer.tableToCanvas(state.bankTargetPos.u, state.bankTargetPos.v);
      var pTarget2B = renderer.tableToCanvas(state.bankTarget2Pos.u, state.bankTarget2Pos.v);
      var dBankCue = Math.hypot(pt.x - pCueB.x, pt.y - pCueB.y);
      var dBankTarget = Math.hypot(pt.x - pTargetB.x, pt.y - pTargetB.y);
      var dBankTarget2 = Math.hypot(pt.x - pTarget2B.x, pt.y - pTarget2B.y);
      var bankHitRadius = 36;

      var minBankD = Math.min(dBankCue, dBankTarget, dBankTarget2);
      if (minBankD <= bankHitRadius) {
        if (minBankD === dBankCue) state.dragging = 'bankCue';
        else if (minBankD === dBankTarget) state.dragging = 'bankTarget';
        else state.dragging = 'bankTarget2';

        state.activePointerId = e.pointerId;
        dom.canvas.setPointerCapture(e.pointerId);
        dom.canvas.classList.remove('cursor-grab');
        dom.canvas.classList.add('cursor-grabbing');
        renderScene();
      }
      return;
    }

    // Calculator Mode: check hit on Cue Ball, Red 1적구 (3C), or Yellow 2적구
    var cuePos = state.cuePos;
    var c3Pos = SM.thirdCushionValueToPos(state.target3CVal);
    var cueBall = renderer.getBallCenter(cuePos.u, cuePos.v);
    var targetBall = renderer.getBallCenter(c3Pos.u, c3Pos.v);
    var yellowBall = renderer.tableToCanvas(state.calcYellowPos.u, state.calcYellowPos.v);

    var dCue = Math.hypot(pt.x - cueBall.x, pt.y - cueBall.y);
    var dTarget = Math.hypot(pt.x - targetBall.x, pt.y - targetBall.y);
    var dYellow = Math.hypot(pt.x - yellowBall.x, pt.y - yellowBall.y);
    var hitRadius = 36;
    var minCalcD = Math.min(dCue, dTarget, dYellow);

    if (minCalcD <= hitRadius) {
      if (minCalcD === dCue) state.dragging = 'cue';
      else if (minCalcD === dTarget) state.dragging = 'target';
      else state.dragging = 'calcYellow';

      state.activePointerId = e.pointerId;
      dom.canvas.setPointerCapture(e.pointerId);
      dom.canvas.classList.remove('cursor-grab');
      dom.canvas.classList.add('cursor-grabbing');
      renderScene();
    }
  }

  function handlePointerMove(e) {
    var pt = renderer.clientToLogical(e.clientX, e.clientY);

    if (state.mode === 'quiz') {
      if (state.quizAnswered) {
        dom.canvas.classList.remove('cursor-pointer');
        return;
      }
      var hit = findClosestQuiz1CTarget(pt, 30);
      var nextHover = hit ? hit.val : null;
      dom.canvas.classList.toggle('cursor-pointer', Boolean(hit));
      if (nextHover !== state.hovered1CVal) {
        state.hovered1CVal = nextHover;
        renderScene();
      }
      return;
    }

    // Bank Mode dragging & hover (3 balls: Cue, Red 1적구, Yellow 2적구)
    if (state.mode === 'bank') {
      if (state.dragging === 'bankCue' || state.dragging === 'bankTarget' || state.dragging === 'bankTarget2') {
        var bTablePt = renderer.canvasToTable(pt.x, pt.y);
        var clampedU = Math.max(0.35, Math.min(7.65, Math.round(bTablePt.u * 20) / 20));
        var clampedV = Math.max(0.35, Math.min(3.65, Math.round(bTablePt.v * 20) / 20));

        var others = [];
        if (state.dragging !== 'bankCue') others.push(state.bankCuePos);
        if (state.dragging !== 'bankTarget') others.push(state.bankTargetPos);
        if (state.dragging !== 'bankTarget2') others.push(state.bankTarget2Pos);

        var clearOfOthers = true;
        for (var oi = 0; oi < others.length; oi++) {
          if (Math.hypot(clampedU - others[oi].u, clampedV - others[oi].v) < 0.42) {
            clearOfOthers = false;
            break;
          }
        }

        if (clearOfOthers) {
          if (state.dragging === 'bankCue') {
            state.bankCuePos = { u: clampedU, v: clampedV };
          } else if (state.dragging === 'bankTarget') {
            state.bankTargetPos = { u: clampedU, v: clampedV };
          } else {
            state.bankTarget2Pos = { u: clampedU, v: clampedV };
          }
          recalculateBankRoutes(false);
          renderScene();
        }
        return;
      }

      var hpCue = renderer.tableToCanvas(state.bankCuePos.u, state.bankCuePos.v);
      var hpTarget = renderer.tableToCanvas(state.bankTargetPos.u, state.bankTargetPos.v);
      var hpTarget2 = renderer.tableToCanvas(state.bankTarget2Pos.u, state.bankTarget2Pos.v);
      var nearBankBall =
        Math.hypot(pt.x - hpCue.x, pt.y - hpCue.y) <= 28 ||
        Math.hypot(pt.x - hpTarget.x, pt.y - hpTarget.y) <= 28 ||
        Math.hypot(pt.x - hpTarget2.x, pt.y - hpTarget2.y) <= 28;
      dom.canvas.classList.toggle('cursor-grab', nearBankBall);
      return;
    }

    // Calculator Mode dragging
    if (state.dragging) {
      var tablePt = renderer.canvasToTable(pt.x, pt.y);
      if (state.dragging === 'cue') {
        // Free 2D placement anywhere inside playing cloth, with gentle rail-edge snap near the Cue Rail
        var rawU = Math.max(0, Math.min(7.55, tablePt.u));
        var rawV = Math.max(0, Math.min(3.55, tablePt.v));

        if ((rawV < 0.22 && rawU <= 6.8) || (rawU < 0.22 && rawV <= 3.3)) {
          var projCue = SM.projectCueRail(rawU, rawV, state.snapStep);
          state.cuePos = { u: projCue.u, v: projCue.v };
        } else {
          state.cuePos = {
            u: Math.round(rawU * 20) / 20,
            v: Math.round(rawV * 20) / 20
          };
        }
        updateCalculatorUI();
        renderScene();
      } else if (state.dragging === 'target') {
        var proj3C = SM.projectThirdCushionRail(tablePt.u, tablePt.v, state.snapStep);
        if (proj3C.value !== state.target3CVal) {
          state.target3CVal = proj3C.value;
          updateCalculatorUI();
          renderScene();
        }
      } else if (state.dragging === 'calcYellow') {
        state.calcYellowPos = {
          u: Math.max(0.35, Math.min(7.65, Math.round(tablePt.u * 20) / 20)),
          v: Math.max(0.35, Math.min(3.65, Math.round(tablePt.v * 20) / 20))
        };
        renderScene();
      }
      return;
    }

    // Hover cursor feedback in Calculator Mode
    var cuePos = state.cuePos;
    var c3Pos = SM.thirdCushionValueToPos(state.target3CVal);
    var cueBall = renderer.getBallCenter(cuePos.u, cuePos.v);
    var targetBall = renderer.getBallCenter(c3Pos.u, c3Pos.v);
    var yBall = renderer.tableToCanvas(state.calcYellowPos.u, state.calcYellowPos.v);
    var nearBall =
      Math.hypot(pt.x - cueBall.x, pt.y - cueBall.y) <= 28 ||
      Math.hypot(pt.x - targetBall.x, pt.y - targetBall.y) <= 28 ||
      Math.hypot(pt.x - yBall.x, pt.y - yBall.y) <= 28;
    dom.canvas.classList.toggle('cursor-grab', nearBall);
  }

  function handlePointerUp(e) {
    if (!state.dragging) return;
    if (state.activePointerId !== null && dom.canvas.hasPointerCapture(state.activePointerId)) {
      dom.canvas.releasePointerCapture(state.activePointerId);
    }
    state.dragging = null;
    state.activePointerId = null;
    dom.canvas.classList.remove('cursor-grabbing');
    renderScene();
  }

  /* ==================== Render & Lightweight UI Pulse ==================== */

  function startPulseLoop() {
    if (rafId !== null) return;
    lastTime = performance.now();
    function tick(now) {
      if (state.mode !== 'quiz' || state.quizAnswered) {
        rafId = null;
        return;
      }
      var dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;
      state.pulsePhase += dt;
      renderScene();
      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);
  }

  function stopPulseLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function renderScene() {
    if (!renderer) return;

    if (state.mode === 'calculator') {
      var shot = SM.calculateShotFromPos(state.cuePos, state.target3CVal);
      renderer.render({
        mode: 'calculator',
        cueVal: shot.cueVal,
        cuePos: state.cuePos,
        target3CVal: state.target3CVal,
        calcYellowPos: state.calcYellowPos,
        active1CVal: shot.valid ? shot.c1Val : null,
        active2CVal: shot.valid ? shot.c2Val : null,
        dragging: state.dragging,
        shot: shot
      });
    } else if (state.mode === 'bank') {
      var activeBankRoute = state.bankRoutes[state.selectedBankRouteIndex] || null;
      renderer.render({
        mode: 'bank',
        bankCount: state.bankCount,
        bankCuePos: state.bankCuePos,
        bankTargetPos: state.bankTargetPos,
        bankTarget2Pos: state.bankTarget2Pos,
        selectedBankRoute: activeBankRoute,
        dragging: state.dragging
      });
    } else if (state.currentStage) {
      renderer.render({
        mode: 'quiz',
        stage: state.currentStage,
        cueVal: state.currentStage.cueBallPos.systemValue,
        target3CVal: state.currentStage.target3CushionPos.systemValue,
        active1CVal: state.quizAnswered ? state.currentStage.correct1CushionValue : state.hovered1CVal,
        active2CVal: (state.quizAnswered && state.quizCorrectShot) ? state.quizCorrectShot.c2Val : null,
        quizAnswered: state.quizAnswered,
        quizChosen1C: state.quizChosen1C,
        quizIsCorrect: state.quizIsCorrect,
        quizCorrectShot: state.quizCorrectShot,
        quizUserShot: state.quizUserShot,
        hovered1CVal: state.hovered1CVal,
        pulsePhase: state.pulsePhase
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
