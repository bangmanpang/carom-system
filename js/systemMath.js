(function (global) {
  'use strict';

  /**
   * Five & Half (파이브 앤 하프) 3-Cushion Billiards Coordinate & Linear Formula Engine
   *
   * Canonical Table Coordinate System (Exact 2:1 International Carom Proportions):
   *   u in [0, 8] : Long-rail axis (8 diamond intervals)
   *   v in [0, 4] : Short-rail axis (4 diamond intervals)
   *
   * Rail roles in canonical (u, v):
   *   - Cue Ball Rail (수구수): Long rail (v = 0, u = 7 -> 0) + Short rail (u = 0, v = 0 -> 3)
   *     Corner (0, 0) is the anchor value 50.
   *   - 1st Cushion Rail (1쿠션수): Opposite Long rail (v = 4, u = 8 -> 0)
   *     Corner (8, 4) = 0, each diamond toward u = 0 adds +10 (10..70).
   *   - 2nd Cushion Rail (2쿠션): Short rail (u = 8, v = 4 -> 0)
   *   - 3rd Cushion Rail (3쿠션수): Long rail (v = 0, u = 8 -> 0) + Short rail (u = 0, v = 0 -> 1)
   *     Corner (8, 0) = 0, diamonds 10, 20, 30, 40, 45, 50, 60, 70(corner), 80.
   *
   * Pure 1st-degree linear equations only (zero physics simulation).
   */

  // Cue ball anchor points along the L-shaped departure rail (ordered by increasing system value)
  var CUE_ANCHORS = [
    { val: 15, u: 6, v: 0, label: '15', rail: 'long' },
    { val: 20, u: 5, v: 0, label: '20', rail: 'long' },
    { val: 30, u: 4, v: 0, label: '30', rail: 'long' },
    { val: 35, u: 3, v: 0, label: '35', rail: 'long' },
    { val: 40, u: 2, v: 0, label: '40', rail: 'long' },
    { val: 45, u: 1, v: 0, label: '45', rail: 'long' },
    { val: 50, u: 0, v: 0, label: '50', rail: 'corner' },
    { val: 60, u: 0, v: 1, label: '60', rail: 'short' },
    { val: 70, u: 0, v: 2, label: '70', rail: 'short' },
    { val: 80, u: 0, v: 3, label: '80', rail: 'short' }
  ];

  // 1st cushion anchor points along v = 4 (u = 8 down to u = 1)
  var FIRST_CUSHION_ANCHORS = [
    { val: 0,  u: 8, v: 4, label: '0'  },
    { val: 10, u: 7, v: 4, label: '10' },
    { val: 20, u: 6, v: 4, label: '20' },
    { val: 30, u: 5, v: 4, label: '30' },
    { val: 40, u: 4, v: 4, label: '40' },
    { val: 50, u: 3, v: 4, label: '50' },
    { val: 60, u: 2, v: 4, label: '60' },
    { val: 70, u: 1, v: 4, label: '70' }
  ];

  // 3rd cushion anchor points along v = 0 (u = 8 -> 0) and u = 0 (v = 0 -> 1)
  var THIRD_CUSHION_ANCHORS = [
    { val: 0,  u: 8, v: 0, label: '0',  rail: 'corner' },
    { val: 10, u: 7, v: 0, label: '10', rail: 'long'   },
    { val: 20, u: 6, v: 0, label: '20', rail: 'long'   },
    { val: 30, u: 5, v: 0, label: '30', rail: 'long'   },
    { val: 40, u: 4, v: 0, label: '40', rail: 'long'   },
    { val: 45, u: 3, v: 0, label: '45', rail: 'long'   },
    { val: 50, u: 2, v: 0, label: '50', rail: 'long'   },
    { val: 60, u: 1, v: 0, label: '60', rail: 'long'   },
    { val: 70, u: 0, v: 0, label: '70', rail: 'corner' },
    { val: 80, u: 0, v: 1, label: '80', rail: 'short'  }
  ];

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function roundHalf(val) {
    return Math.round(val * 2) / 2;
  }

  /**
   * Piecewise-linear lookup: systemValue -> { u, v }
   */
  function valueToPos(val, anchors) {
    if (val <= anchors[0].val) {
      return { u: anchors[0].u, v: anchors[0].v };
    }
    var last = anchors[anchors.length - 1];
    if (val >= last.val) {
      return { u: last.u, v: last.v };
    }
    for (var i = 0; i < anchors.length - 1; i++) {
      var a = anchors[i];
      var b = anchors[i + 1];
      if (val >= a.val && val <= b.val) {
        var t = (val - a.val) / (b.val - a.val);
        return {
          u: a.u + (b.u - a.u) * t,
          v: a.v + (b.v - a.v) * t
        };
      }
    }
    return { u: last.u, v: last.v };
  }

  /**
   * Project an arbitrary canonical table point (u, v) onto the closest point
   * along a polyline of anchor points and return its interpolated systemValue.
   */
  function projectToRail(u, v, anchors, snapStep) {
    var bestDistSq = Infinity;
    var bestVal = anchors[0].val;
    var bestPoint = { u: anchors[0].u, v: anchors[0].v };

    for (var i = 0; i < anchors.length - 1; i++) {
      var a = anchors[i];
      var b = anchors[i + 1];
      var du = b.u - a.u;
      var dv = b.v - a.v;
      var lenSq = du * du + dv * dv;
      var t = lenSq === 0 ? 0 : ((u - a.u) * du + (v - a.v) * dv) / lenSq;
      t = clamp(t, 0, 1);
      var pu = a.u + du * t;
      var pv = a.v + dv * t;
      var dSq = (u - pu) * (u - pu) + (v - pv) * (v - pv);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestVal = a.val + (b.val - a.val) * t;
        bestPoint = { u: pu, v: pv };
      }
    }

    if (snapStep && snapStep > 0) {
      bestVal = Math.round(bestVal / snapStep) * snapStep;
      var minVal = anchors[0].val;
      var maxVal = anchors[anchors.length - 1].val;
      bestVal = clamp(bestVal, minVal, maxVal);
      bestPoint = valueToPos(bestVal, anchors);
    } else {
      bestVal = Math.round(bestVal);
      bestPoint = valueToPos(bestVal, anchors);
    }

    return {
      value: bestVal,
      u: bestPoint.u,
      v: bestPoint.v,
      dist: Math.sqrt(bestDistSq)
    };
  }

  function cueValueToPos(cueVal) {
    return valueToPos(cueVal, CUE_ANCHORS);
  }

  function firstCushionValueToPos(c1Val) {
    var clamped = clamp(c1Val, 0, 75);
    return {
      u: clamp(8 - clamped / 10, 0.5, 8),
      v: 4
    };
  }

  function thirdCushionValueToPos(c3Val) {
    return valueToPos(c3Val, THIRD_CUSHION_ANCHORS);
  }

  /**
   * Compute the 2nd Cushion bounce point (u = 8, v = v2) via exact mirror-reflection
   * linear equation from P1 (1C on v = 4) to P3 (3C on v = 0 or u = 0).
   */
  function computeSecondCushionPoint(p1, p3) {
    // Reflect P3 across the 2nd cushion rail (u = 8)
    var mirrorU = 16 - p3.u;
    var mirrorV = p3.v;

    var denom = mirrorU - p1.u;
    if (Math.abs(denom) < 1e-6) {
      return { u: 8, v: clamp(p1.v, 0, 4) };
    }
    var t = (8 - p1.u) / denom;
    var v2 = p1.v + (mirrorV - p1.v) * t;
    return {
      u: 8,
      v: clamp(v2, 0.05, 3.95)
    };
  }

  /**
   * Compute the 4th Cushion (4C) contact point via exact 1st-degree linear reflection
   * off the 3rd Cushion (P3) using incoming direction P2 -> P3.
   */
  function computeFourthCushionPoint(p2, p3) {
    var du = p3.u - p2.u;
    var dv = p3.v - p2.v;

    // Pure linear reflection across whichever rail P3 lies on
    var outU = du;
    var outV = dv;
    if (p3.v <= 0.001) {
      // Bounced off 3C Long rail (v = 0) -> heads upward (+v) toward v = 4 or u = 0
      outV = Math.abs(dv);
    } else if (p3.u <= 0.001) {
      // Bounced off 3C Short rail (u = 0) -> heads rightward (+u) toward v = 0 or u = 8
      outU = Math.abs(du);
    }

    var bestT = Infinity;
    var hitU = p3.u;
    var hitV = p3.v;
    var hitRail = 'short';

    // Check intersection with Short rail u = 0
    if (outU < -1e-6) {
      var tLeft = (0 - p3.u) / outU;
      if (tLeft > 1e-4 && tLeft < bestT) {
        bestT = tLeft;
        hitU = 0;
        hitV = clamp(p3.v + outV * tLeft, 0, 4);
        hitRail = 'short';
      }
    }
    // Check intersection with Short rail u = 8
    if (outU > 1e-6) {
      var tRight = (8 - p3.u) / outU;
      if (tRight > 1e-4 && tRight < bestT) {
        bestT = tRight;
        hitU = 8;
        hitV = clamp(p3.v + outV * tRight, 0, 4);
        hitRail = 'short';
      }
    }
    // Check intersection with Opposite Long rail v = 4
    if (outV > 1e-6) {
      var tTop = (4 - p3.v) / outV;
      if (tTop > 1e-4 && tTop < bestT) {
        bestT = tTop;
        hitU = clamp(p3.u + outU * tTop, 0, 8);
        hitV = 4;
        hitRail = 'long';
      }
    }
    // Check intersection with Bottom Long rail v = 0 (only when P3 was on short rail)
    if (outV < -1e-6 && p3.v > 0.001) {
      var tBot = (0 - p3.v) / outV;
      if (tBot > 1e-4 && tBot < bestT) {
        bestT = tBot;
        hitU = clamp(p3.u + outU * tBot, 0, 8);
        hitV = 0;
        hitRail = 'long';
      }
    }

    return {
      u: hitU,
      v: hitV,
      rail: hitRail
    };
  }

  // Extended cue rail anchors used for continuous backward-ray projection (0..90)
  var EXTENDED_CUE_LONG = [
    { u: 8, val: 0 },
    { u: 7, val: 10 },
    { u: 6, val: 15 },
    { u: 5, val: 20 },
    { u: 4, val: 30 },
    { u: 3, val: 35 },
    { u: 2, val: 40 },
    { u: 1, val: 45 },
    { u: 0, val: 50 }
  ];

  /**
   * Inverse lookup: canonical rail point (u, v) on the L-shaped Cue Ball Rail
   * (v = 0 for u in [0,8] or u = 0 for v in [0,4]) -> Five & Half Cue Value (0..90).
   */
  function railPosToCueValue(u, v) {
    if (u <= 0.001) {
      // Short rail: (0,0) = 50 -> (0,4) = 90
      return 50 + clamp(v, 0, 4) * 10;
    }
    // Long rail: piecewise-linear interpolation along EXTENDED_CUE_LONG
    var cu = clamp(u, 0, 8);
    for (var i = 0; i < EXTENDED_CUE_LONG.length - 1; i++) {
      var a = EXTENDED_CUE_LONG[i];
      var b = EXTENDED_CUE_LONG[i + 1];
      if (cu <= a.u && cu >= b.u) {
        var t = (a.u - cu) / (a.u - b.u);
        return a.val + (b.val - a.val) * t;
      }
    }
    return 50;
  }

  /**
   * Given a 1st-cushion point P1 = (u1, 4) and an interior cue ball Q = (uQ, vQ),
   * extend the straight line from P1 through Q backward until it meets the Cue Ball Rail
   * (v = 0 or u = 0) and return the rail intersection point & its Cue system value.
   */
  function projectSightingRayToCueRail(u1, uQ, vQ) {
    var du = uQ - u1;
    var dv = vQ - 4; // Always < 0 when vQ < 4

    if (dv >= -1e-6) {
      return { u: 0, v: 4, val: 90, validRail: false };
    }

    var tLong = -4 / dv; // > 1
    var uAtLong = u1 + du * tLong;

    if (uAtLong < 0 && du < -1e-6) {
      // Hits Short rail u = 0 before reaching v = 0
      var tShort = -u1 / du;
      var vAtShort = clamp(4 + dv * tShort, 0, 4);
      return {
        u: 0,
        v: vAtShort,
        val: railPosToCueValue(0, vAtShort),
        validRail: true
      };
    }

    if (uAtLong > 8) {
      // Exits past 2C corner (u = 8); return smooth negative value so bisection stays monotonic
      return {
        u: 8,
        v: 0,
        val: -(uAtLong - 8) * 12,
        validRail: false
      };
    }

    return {
      u: uAtLong,
      v: 0,
      val: railPosToCueValue(uAtLong, 0),
      validRail: true
    };
  }

  function round1(val) {
    return Math.round(val * 10) / 10;
  }

  /**
   * Generalized Five & Half Calculator for ANY Cue Ball position Q = { u, v }
   * (either directly on the Cue Ball Rail OR freely placed anywhere inside the table).
   *
   * When Q is inside the table, solves the exact 1st-degree linear sighting equation:
   *   S_rail(P1 -> Q extended to Cue Rail) - 1C = 3C
   * via monotonic bisection (zero physics simulation).
   */
  function calculateShotFromPos(cuePos, target3CVal) {
    var uQ = clamp(cuePos.u, 0, 7.65);
    var vQ = clamp(cuePos.v, 0, 3.65);
    var p3 = thirdCushionValueToPos(target3CVal);

    // Direct rail case (Q sits right on the L-shaped Cue Ball Rail)
    var isOnRail = (vQ <= 0.02 && uQ <= 7.05) || (uQ <= 0.02 && vQ <= 3.65);
    if (isOnRail) {
      var railU = uQ <= 0.02 ? 0 : uQ;
      var railV = vQ <= 0.02 ? 0 : vQ;
      var railVal = round1(railPosToCueValue(railU, railV));
      var directShot = calculateShot(railVal, target3CVal);
      directShot.isFreePos = false;
      directShot.points.cue = { u: railU, v: railV };
      directShot.points.railOrigin = { u: railU, v: railV };
      return directShot;
    }

    // Free interior Cue Ball case: f(c1) = S_actual(c1) - c1 - target3CVal is strictly decreasing
    var minC1 = 2;
    var maxC1 = 72;

    function evalResidual(c1) {
      var u1 = 8 - c1 / 10;
      var hit = projectSightingRayToCueRail(u1, uQ, vQ);
      return {
        f: hit.val - c1 - target3CVal,
        hit: hit
      };
    }

    var rLow = evalResidual(minC1);
    var rHigh = evalResidual(maxC1);

    if (rLow.f < 0) {
      return {
        valid: false,
        isFreePos: true,
        reason: '현재 수구 위치에서 3쿠션(' + target3CVal + ')에 도달할 수 없습니다. 수구를 뒤로 옮기거나 3쿠션수를 줄여보세요.',
        cueVal: round1(Math.max(0, rLow.hit.val)),
        c1Val: null,
        c3Val: target3CVal,
        points: {
          cue: { u: uQ, v: vQ },
          railOrigin: null,
          c1: null,
          c2: null,
          c3: p3,
          c4: null
        }
      };
    }

    if (rHigh.f > 0) {
      return {
        valid: false,
        isFreePos: true,
        reason: '1쿠션수가 최대 범위(70)를 초과합니다. 3쿠션수를 높이거나 수구를 이동해 보세요.',
        cueVal: round1(rHigh.hit.val),
        c1Val: null,
        c3Val: target3CVal,
        points: {
          cue: { u: uQ, v: vQ },
          railOrigin: null,
          c1: null,
          c2: null,
          c3: p3,
          c4: null
        }
      };
    }

    // Exact 28-step bisection for unique root c1* in [2, 72]
    var lo = minC1;
    var hi = maxC1;
    var mid = (lo + hi) * 0.5;
    var midEval = null;
    for (var iter = 0; iter < 28; iter++) {
      mid = (lo + hi) * 0.5;
      midEval = evalResidual(mid);
      if (midEval.f > 0) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    var c1Val = round1(mid);
    var cueVal = round1(c1Val + target3CVal);
    var p1 = firstCushionValueToPos(c1Val);
    var originHit = projectSightingRayToCueRail(p1.u, uQ, vQ);

    if (!originHit.validRail || cueVal < 5 || cueVal > 92) {
      return {
        valid: false,
        isFreePos: true,
        reason: '수구 연장선이 유효한 수구수 레일 범위를 벗어납니다.',
        cueVal: cueVal,
        c1Val: null,
        c3Val: target3CVal,
        points: {
          cue: { u: uQ, v: vQ },
          railOrigin: null,
          c1: null,
          c2: null,
          c3: p3,
          c4: null
        }
      };
    }

    var p2 = computeSecondCushionPoint(p1, p3);
    var p4 = computeFourthCushionPoint(p2, p3);

    return {
      valid: true,
      isFreePos: true,
      reason: '',
      cueVal: cueVal,
      c1Val: c1Val,
      c3Val: target3CVal,
      points: {
        cue: { u: uQ, v: vQ },
        railOrigin: { u: originHit.u, v: originHit.v },
        c1: p1,
        c2: p2,
        c3: p3,
        c4: p4
      }
    };
  }

  /**
   * Core Five & Half Formula:
   *   1C = Cue - 3C
   */
  function calculateShot(cueVal, target3CVal) {
    var c1Val = roundHalf(cueVal - target3CVal);
    var pCue = cueValueToPos(cueVal);
    var p3 = thirdCushionValueToPos(target3CVal);

    // Valid Five & Half range: 1C between 2 and 72 (must be strictly positive and on rail)
    var valid = c1Val >= 2 && c1Val <= 72;
    var reason = '';
    if (c1Val < 2) {
      reason = '수구수가 3쿠션수보다 커야 1쿠션 경로가 형성됩니다.';
    } else if (c1Val > 72) {
      reason = '1쿠션수가 최대 범위(70)를 초과했습니다.';
    }

    if (!valid) {
      return {
        valid: false,
        reason: reason,
        cueVal: cueVal,
        c1Val: c1Val,
        c3Val: target3CVal,
        points: {
          cue: pCue,
          c1: null,
          c2: null,
          c3: p3,
          c4: null
        }
      };
    }

    var p1 = firstCushionValueToPos(c1Val);
    var p2 = computeSecondCushionPoint(p1, p3);
    var p4 = computeFourthCushionPoint(p2, p3);

    return {
      valid: true,
      reason: '',
      cueVal: cueVal,
      c1Val: c1Val,
      c3Val: target3CVal,
      points: {
        cue: pCue,
        c1: p1,
        c2: p2,
        c3: p3,
        c4: p4
      }
    };
  }

  /**
   * Reverse calculation (used in Quiz Mode to show where the user's tapped 1C actually lands):
   *   3C = Cue - 1C
   */
  function calculateShotFrom1C(cueVal, chosen1CVal) {
    var resulting3C = roundHalf(cueVal - chosen1CVal);
    var pCue = cueValueToPos(cueVal);
    var p1 = firstCushionValueToPos(chosen1CVal);

    if (resulting3C < 0 || resulting3C > 80) {
      // Clamp visual landing point to corner while reporting real arithmetic result
      var clamped3C = clamp(resulting3C, 0, 80);
      var p3Clamped = thirdCushionValueToPos(clamped3C);
      var p2Clamped = computeSecondCushionPoint(p1, p3Clamped);
      return {
        valid: false,
        outOfBounds: true,
        cueVal: cueVal,
        c1Val: chosen1CVal,
        c3Val: resulting3C,
        points: {
          cue: pCue,
          c1: p1,
          c2: p2Clamped,
          c3: p3Clamped,
          c4: computeFourthCushionPoint(p2Clamped, p3Clamped)
        }
      };
    }

    var p3 = thirdCushionValueToPos(resulting3C);
    var p2 = computeSecondCushionPoint(p1, p3);
    var p4 = computeFourthCushionPoint(p2, p3);

    return {
      valid: true,
      outOfBounds: false,
      cueVal: cueVal,
      c1Val: chosen1CVal,
      c3Val: resulting3C,
      points: {
        cue: pCue,
        c1: p1,
        c2: p2,
        c3: p3,
        c4: p4
      }
    };
  }

  /**
   * Generate a random playable Five & Half quiz problem (all values multiples of 10 or 5)
   */
  function generateRandomStage(excludeKey) {
    var cuePool = [30, 40, 50, 60, 70, 80];
    var c3Pool = [10, 20, 30, 40, 50];
    var candidates = [];

    for (var i = 0; i < cuePool.length; i++) {
      for (var j = 0; j < c3Pool.length; j++) {
        var cue = cuePool[i];
        var c3 = c3Pool[j];
        var c1 = cue - c3;
        if (c1 >= 10 && c1 <= 60 && c1 % 10 === 0) {
          var key = cue + '-' + c3;
          if (key !== excludeKey) {
            candidates.push({ cue: cue, c3: c3, c1: c1 });
          }
        }
      }
    }

    var pick = candidates[Math.floor(Math.random() * candidates.length)];
    return {
      stageId: 'random',
      title: '랜덤 실전 난구',
      difficulty: '실전',
      description: '수구수 ' + pick.cue + '에서 3쿠션 ' + pick.c3 + '을 노리는 무작위 실전 배치입니다.',
      hint: '공식: 수구수(' + pick.cue + ') - 3쿠션수(' + pick.c3 + ') = 1쿠션수',
      cueBallPos: { x: pick.cue, y: 0, systemValue: pick.cue },
      target3CushionPos: { x: 0, y: pick.c3, systemValue: pick.c3 },
      correct1CushionValue: pick.c1
    };
  }

  /* ==================== 3·4·5 Bank System Linear Pathfinder ==================== */

  function foldCoord(val, period) {
    var twoP = 2 * period;
    var mod = ((val % twoP) + twoP) % twoP;
    return mod <= period ? mod : twoP - mod;
  }

  function pointToSegmentDist(px, py, ax, ay, bx, by) {
    var dx = bx - ax;
    var dy = by - ay;
    var lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-8) return Math.hypot(px - ax, py - ay);
    var t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
  }

  function classifyBankPattern(bankCount, seqList) {
    var joined = seqList.join('');
    var longCount = 0;
    var shortCount = 0;
    for (var i = 0; i < seqList.length; i++) {
      if (seqList[i] === '장') longCount++;
      else shortCount++;
    }

    if (bankCount === 3) {
      if (shortCount === 0) return '더블 레일 (장장장)';
      if (longCount === 0) return '단쿠션 왕복 (단단단)';
      if (joined === '장단장') return '대회전형 3뱅크';
      if (joined === '단장단') return '종단 3뱅크';
      return '횡단 3뱅크';
    }
    if (bankCount === 4) {
      if (shortCount === 0) return '지그재그 4뱅크';
      if (longCount === 0) return '단쿠션 4뱅크';
      if (longCount === 2 && shortCount === 2) return '대회전 4뱅크';
      return '복합 4뱅크';
    }
    if (bankCount === 5) {
      if (shortCount === 0) return '지그재그 5뱅크';
      if (longCount === 3 && shortCount === 2) return '대회전 5뱅크';
      if (longCount === 2 && shortCount === 3) return '종단 대회전 5뱅크';
      return '복합 5뱅크';
    }
    return bankCount + '뱅크';
  }

  /**
   * Pure 1st-degree linear mirror-unfolding algorithm (zero physics simulation):
   * Finds all clean N-cushion (3, 4, or 5 bank) paths from cuePos (u, v) to targetPos (u, v)
   * on the canonical 8 x 4 international carom table, ranked by real-world playability.
   */
  function findBankPaths(cuePos, targetPos, bankCount) {
    var W = 8;
    var H = 4;
    var uA = clamp(cuePos.u, 0.25, W - 0.25);
    var vA = clamp(cuePos.v, 0.25, H - 0.25);
    var uB = clamp(targetPos.u, 0.25, W - 0.25);
    var vB = clamp(targetPos.v, 0.25, H - 0.25);

    var routes = [];

    for (var m = -bankCount; m <= bankCount; m++) {
      var rem = bankCount - Math.abs(m);
      var nCandidates = rem === 0 ? [0] : [rem, -rem];

      for (var ni = 0; ni < nCandidates.length; ni++) {
        var n = nCandidates[ni];

        // Mirror image of Target B in lattice cell (m, n)
        var uPrime = (Math.abs(m) % 2 === 0) ? (m * W + uB) : (m * W + (W - uB));
        var vPrime = (Math.abs(n) % 2 === 0) ? (n * H + vB) : (n * H + (H - vB));

        var du = uPrime - uA;
        var dv = vPrime - vA;
        var totalLength = Math.hypot(du, dv);
        if (totalLength < 1e-4) continue;

        var crossings = [];

        // Collect all short-rail (u = 8k) crossings
        if (m > 0) {
          for (var kPos = 1; kPos <= m; kPos++) {
            var uLinePos = kPos * W;
            crossings.push({
              t: (uLinePos - uA) / du,
              railType: '단',
              fixedAxis: 'u',
              fixedVal: (kPos % 2 === 0) ? 0 : W
            });
          }
        } else if (m < 0) {
          for (var kNeg = 0; kNeg >= m + 1; kNeg--) {
            var uLineNeg = kNeg * W;
            crossings.push({
              t: (uLineNeg - uA) / du,
              railType: '단',
              fixedAxis: 'u',
              fixedVal: (Math.abs(kNeg) % 2 === 0) ? 0 : W
            });
          }
        }

        // Collect all long-rail (v = 4j) crossings
        if (n > 0) {
          for (var jPos = 1; jPos <= n; jPos++) {
            var vLinePos = jPos * H;
            crossings.push({
              t: (vLinePos - vA) / dv,
              railType: '장',
              fixedAxis: 'v',
              fixedVal: (jPos % 2 === 0) ? 0 : H
            });
          }
        } else if (n < 0) {
          for (var jNeg = 0; jNeg >= n + 1; jNeg--) {
            var vLineNeg = jNeg * H;
            crossings.push({
              t: (vLineNeg - vA) / dv,
              railType: '장',
              fixedAxis: 'v',
              fixedVal: (Math.abs(jNeg) % 2 === 0) ? 0 : H
            });
          }
        }

        if (crossings.length !== bankCount) continue;

        crossings.sort(function (a, b) {
          return a.t - b.t;
        });

        // Fold crossings back into [0,8] x [0,4] and check corner clearance
        var bounces = [];
        var minCornerClearance = Infinity;
        var invalidCrossing = false;

        for (var ci = 0; ci < crossings.length; ci++) {
          var c = crossings[ci];
          if (c.t <= 0.005 || c.t >= 0.995) {
            invalidCrossing = true;
            break;
          }
          if (ci > 0 && Math.abs(c.t - crossings[ci - 1].t) < 0.015) {
            invalidCrossing = true;
            break;
          }

          var bu, bv, clearance, diamondVal;
          if (c.fixedAxis === 'u') {
            bu = c.fixedVal;
            bv = foldCoord(vA + dv * c.t, H);
            clearance = Math.min(bv, H - bv);
            diamondVal = Math.round(bv * 10) / 10;
          } else {
            bu = foldCoord(uA + du * c.t, W);
            bv = c.fixedVal;
            clearance = Math.min(bu, W - bu);
            diamondVal = Math.round(bu * 10) / 10;
          }

          if (clearance < minCornerClearance) {
            minCornerClearance = clearance;
          }

          bounces.push({
            u: bu,
            v: bv,
            railType: c.railType,
            diamondVal: diamondVal,
            railEdge: c.fixedAxis === 'u'
              ? (bu === 0 ? 'u0' : 'u8')
              : (bv === 0 ? 'v0' : 'v4')
          });
        }

        if (invalidCrossing || minCornerClearance < 0.16) continue;

        // Build full polyline: [Cue, 1C, 2C, ..., NC, Target]
        var polyline = [{ u: uA, v: vA }];
        var seqList = [];
        for (var bi = 0; bi < bounces.length; bi++) {
          polyline.push({ u: bounces[bi].u, v: bounces[bi].v });
          seqList.push(bounces[bi].railType);
        }
        polyline.push({ u: uB, v: vB });

        // Reject paths that prematurely collide with Target Ball B before completing N cushions
        var earlyKiss = false;
        for (var si = 0; si < bankCount; si++) {
          var dToTarget = pointToSegmentDist(
            uB, vB,
            polyline[si].u, polyline[si].v,
            polyline[si + 1].u, polyline[si + 1].v
          );
          if (dToTarget < 0.34) {
            earlyKiss = true;
            break;
          }
        }
        if (earlyKiss) continue;

        // Compute 1st cushion incidence angle (degrees from cushion tangent)
        var firstBounce = bounces[0];
        var d1u = firstBounce.u - uA;
        var d1v = firstBounce.v - vA;
        var angleDeg = firstBounce.railType === '장'
          ? Math.atan2(Math.abs(d1v), Math.abs(d1u)) * (180 / Math.PI)
          : Math.atan2(Math.abs(d1u), Math.abs(d1v)) * (180 / Math.PI);

        // Playability score (lower = better recommended route)
        var anglePenalty = 0;
        if (angleDeg < 14) anglePenalty = (14 - angleDeg) * 1.4;
        else if (angleDeg > 78) anglePenalty = (angleDeg - 78) * 1.1;

        var cornerPenalty = minCornerClearance < 0.45 ? (0.45 - minCornerClearance) * 8 : 0;
        var score = totalLength + anglePenalty + cornerPenalty;

        routes.push({
          id: m + '_' + n,
          bankCount: bankCount,
          m: m,
          n: n,
          sequence: seqList.join('-'),
          patternName: classifyBankPattern(bankCount, seqList),
          bounces: bounces,
          polyline: polyline,
          firstCushionAim: firstBounce.railType + ' ' + firstBounce.diamondVal.toFixed(1),
          firstCushionVal: firstBounce.diamondVal,
          angleDeg: Math.round(angleDeg),
          totalLength: Math.round(totalLength * 10) / 10,
          score: score
        });
      }
    }

    routes.sort(function (a, b) {
      return a.score - b.score;
    });

    return routes.slice(0, 6);
  }

  global.SystemMath = {
    CUE_ANCHORS: CUE_ANCHORS,
    FIRST_CUSHION_ANCHORS: FIRST_CUSHION_ANCHORS,
    THIRD_CUSHION_ANCHORS: THIRD_CUSHION_ANCHORS,
    cueValueToPos: cueValueToPos,
    firstCushionValueToPos: firstCushionValueToPos,
    thirdCushionValueToPos: thirdCushionValueToPos,
    projectCueRail: function (u, v, snapStep) {
      return projectToRail(u, v, CUE_ANCHORS, snapStep);
    },
    projectThirdCushionRail: function (u, v, snapStep) {
      return projectToRail(u, v, THIRD_CUSHION_ANCHORS, snapStep);
    },
    calculateShot: calculateShot,
    calculateShotFromPos: calculateShotFromPos,
    calculateShotFrom1C: calculateShotFrom1C,
    railPosToCueValue: railPosToCueValue,
    generateRandomStage: generateRandomStage,
    findBankPaths: findBankPaths
  };
})(window);
