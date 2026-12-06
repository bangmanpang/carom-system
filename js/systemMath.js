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
   * 2nd Cushion coordinate (10 per diamond from 1C corner v=4 toward 3C corner v=0: 0..40)
   */
  function getSecondCushionVal(p2) {
    if (!p2) return null;
    return Math.round((4 - clamp(p2.v, 0, 4)) * 10);
  }

  /**
   * 4th Cushion coordinate aligned with the printed rail numbers:
   *  - Short rail (u = 0): matches Cue Short Rail scale 50..90 (50 + v * 10) -> "단 72"
   *  - Opposite Long rail (v = 4): matches 1C Long Rail scale 0..80 ((8 - u) * 10) -> "장 70"
   */
  function getFourthCushionInfo(p4) {
    if (!p4) return null;
    if (p4.rail === 'short' || p4.u <= 0.001) {
      var shortVal = Math.round(50 + clamp(p4.v, 0, 4) * 10);
      return {
        rail: 'short',
        val: shortVal,
        label: '단 ' + shortVal
      };
    }
    var longVal = Math.round((8 - clamp(p4.u, 0, 8)) * 10);
    return {
      rail: 'long',
      val: longVal,
      label: '장 ' + longVal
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
      c2Val: getSecondCushionVal(p2),
      c3Val: target3CVal,
      c4Info: getFourthCushionInfo(p4),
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
      c2Val: getSecondCushionVal(p2),
      c3Val: target3CVal,
      c4Info: getFourthCushionInfo(p4),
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

  /* ==================== Five & Half 3·4·5 Bank System Pathfinder ==================== */

  function pointToSegmentDist(px, py, ax, ay, bx, by) {
    var dx = bx - ax;
    var dy = by - ay;
    var lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-8) return Math.hypot(px - ax, py - ay);
    var t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
  }

  /**
   * Intersect a ray starting at (u0, v0) with direction (du, dv) against the [0,8]x[0,4] cushions.
   */
  function traceLinearRayToRail(u0, v0, du, dv, excludeRail) {
    var bestT = Infinity;
    var hitU = u0;
    var hitV = v0;
    var hitRail = 'long';

    if (du < -1e-6 && excludeRail !== 'u0') {
      var t0 = (0 - u0) / du;
      if (t0 > 1e-4 && t0 < bestT) {
        bestT = t0;
        hitU = 0;
        hitV = clamp(v0 + dv * t0, 0, 4);
        hitRail = 'u0';
      }
    }
    if (du > 1e-6 && excludeRail !== 'u8') {
      var t8 = (8 - u0) / du;
      if (t8 > 1e-4 && t8 < bestT) {
        bestT = t8;
        hitU = 8;
        hitV = clamp(v0 + dv * t8, 0, 4);
        hitRail = 'u8';
      }
    }
    if (dv < -1e-6 && excludeRail !== 'v0') {
      var tv0 = (0 - v0) / dv;
      if (tv0 > 1e-4 && tv0 < bestT) {
        bestT = tv0;
        hitU = clamp(u0 + du * tv0, 0, 8);
        hitV = 0;
        hitRail = 'v0';
      }
    }
    if (dv > 1e-6 && excludeRail !== 'v4') {
      var tv4 = (4 - v0) / dv;
      if (tv4 > 1e-4 && tv4 < bestT) {
        bestT = tv4;
        hitU = clamp(u0 + du * tv4, 0, 8);
        hitV = 4;
        hitRail = 'v4';
      }
    }

    return { u: hitU, v: hitV, rail: hitRail };
  }

  var BANK_SYMMETRIES = [
    { id: 's0', flipU: false, flipV: false, dirLabel: '정방향' },
    { id: 's1', flipU: false, flipV: true,  dirLabel: '좌우대칭' },
    { id: 's2', flipU: true,  flipV: false, dirLabel: '상하대칭' },
    { id: 's3', flipU: true,  flipV: true,  dirLabel: '점대칭' }
  ];

  function toSymLocal(p, sym) {
    return {
      u: sym.flipU ? (8 - p.u) : p.u,
      v: sym.flipV ? (4 - p.v) : p.v
    };
  }

  function fromSymLocal(p, sym) {
    return {
      u: sym.flipU ? (8 - p.u) : p.u,
      v: sym.flipV ? (4 - p.v) : p.v
    };
  }

  /**
   * Evaluate a single Five & Half trajectory in local canonical coordinates for a given 1C value:
   *   Sighting Ray (1C -> Cue -> Cue Rail Origin S) -> 3C = S - 1C -> 2C -> 3C -> 4C -> 5C -> Post5C
   */
  function evalFiveAndHalfChain(lQ, c1, bankCount) {
    var p1 = firstCushionValueToPos(c1);
    var origin = projectSightingRayToCueRail(p1.u, lQ.u, lQ.v);
    if (!origin.validRail || origin.val < 8 || origin.val > 92) return null;

    var cueVal = origin.val;
    var c3Val = cueVal - c1;
    // Strict 장-단-장 requires 3C strictly on the 3rd Cushion Long Rail (v = 0, c3 in [2, 68])
    if (c3Val < 2 || c3Val > 68) return null;

    var p3 = thirdCushionValueToPos(c3Val);
    if (p3.v > 0.001 || p3.u < 0.15 || p3.u > 7.85) return null;

    var p2 = computeSecondCushionPoint(p1, p3);
    if (p2.v < 0.14 || p2.v > 3.86) return null;

    // 3C -> 4C linear reflection off v = 0
    var d3u = p3.u - p2.u;
    var d3v = Math.abs(p3.v - p2.v); // Bounce upward (+v) from v = 0
    var p4 = traceLinearRayToRail(p3.u, p3.v, d3u, d3v, 'v0');

    if (bankCount === 3) {
      return {
        cueVal: cueVal,
        c1Val: c1,
        c3Val: c3Val,
        railOrigin: { u: origin.u, v: origin.v },
        bounces: [p1, p2, p3],
        segA: p3,
        segB: p4
      };
    }

    // Strict 4-bank (장-단-장-단) & 5-bank (장-단-장-단-장) require 4C on Short Rail u = 0
    if (p4.rail !== 'u0' || p4.v < 0.14 || p4.v > 3.86) return null;

    // 4C -> 5C linear reflection off Short Rail u = 0
    var d4u = Math.abs(d3u); // Bounce rightward (+u) from u = 0
    var d4v = d3v;
    var p5 = traceLinearRayToRail(p4.u, p4.v, d4u, d4v, 'u0');

    if (bankCount === 4) {
      return {
        cueVal: cueVal,
        c1Val: c1,
        c3Val: c3Val,
        railOrigin: { u: origin.u, v: origin.v },
        bounces: [p1, p2, p3, p4],
        segA: p4,
        segB: p5
      };
    }

    // Strict 5-bank (장-단-장-단-장) requires 5C on Long Rail v = 4
    if (p5.rail !== 'v4' || p5.u < 0.14 || p5.u > 7.86) return null;

    // 5C -> Post-5C linear reflection off Long Rail v = 4
    var d5u = d4u;
    var d5v = -Math.abs(d4v); // Bounce downward (-v) from v = 4
    var p6 = traceLinearRayToRail(p5.u, p5.v, d5u, d5v, 'v4');

    return {
      cueVal: cueVal,
      c1Val: c1,
      c3Val: c3Val,
      railOrigin: { u: origin.u, v: origin.v },
      bounces: [p1, p2, p3, p4, p5],
      segA: p5,
      segB: p6
    };
  }

  function classifyBankPattern(bankCount) {
    if (bankCount === 3) return '3뱅크 (장-단-장)';
    if (bankCount === 4) return '4뱅크 (장-단-장-단)';
    if (bankCount === 5) return '5뱅크 (장-단-장-단-장)';
    return bankCount + '뱅크';
  }

  function getBankSeqString(bankCount) {
    if (bankCount === 3) return '장-단-장';
    if (bankCount === 4) return '장-단-장-단';
    return '장-단-장-단-장';
  }

  /**
   * Five & Half 3·4·5 Bank Pathfinder across all 4 table symmetries (max 4 ranked routes).
   * Every route strictly obeys Five & Half (수구수 - 1쿠션수 = 3쿠션수) and alternates 장-단-장...
   * Avoids early kisses against BOTH target1Pos (1적구 빨강) and target2Pos (2적구 노랑).
   */
  function findBankPaths(cuePos, target1Pos, bankCount, target2Pos) {
    var routes = [];

    for (var si = 0; si < BANK_SYMMETRIES.length; si++) {
      var sym = BANK_SYMMETRIES[si];
      var lQ = toSymLocal(cuePos, sym);
      var lT1 = toSymLocal(target1Pos, sym);
      var lT2 = target2Pos ? toSymLocal(target2Pos, sym) : null;

      // Scan c1 in [3, 70] in 0.5 increments to detect exact sign changes of cross product to lT1
      var prevC1 = null;
      var prevCross = null;
      var bestRouteForSym = null;

      for (var c1 = 3; c1 <= 70; c1 += 0.5) {
        var ch = evalFiveAndHalfChain(lQ, c1, bankCount);
        if (!ch) {
          prevC1 = null;
          prevCross = null;
          continue;
        }

        var vx = ch.segB.u - ch.segA.u;
        var vy = ch.segB.v - ch.segA.v;
        var cross = vx * (lT1.v - ch.segA.v) - vy * (lT1.u - ch.segA.u);

        if (prevC1 !== null && prevCross !== null && (cross === 0 || (prevCross < 0 && cross > 0) || (prevCross > 0 && cross < 0))) {
          // Refine exact c1* via 22-step bisection
          var lo = prevC1;
          var hi = c1;
          var fLo = prevCross;
          var solvedCh = ch;
          var solvedC1 = c1;

          for (var iter = 0; iter < 22; iter++) {
            var mid = (lo + hi) * 0.5;
            var midCh = evalFiveAndHalfChain(lQ, mid, bankCount);
            if (!midCh) break;
            var mvx = midCh.segB.u - midCh.segA.u;
            var mvy = midCh.segB.v - midCh.segA.v;
            var fMid = mvx * (lT1.v - midCh.segA.v) - mvy * (lT1.u - midCh.segA.u);
            solvedCh = midCh;
            solvedC1 = mid;
            if ((fLo < 0 && fMid < 0) || (fLo > 0 && fMid > 0)) {
              lo = mid;
              fLo = fMid;
            } else {
              hi = mid;
            }
          }

          if (solvedCh) {
            // Confirm lT1 lies cleanly on the arrival segment segA -> segB
            var svx = solvedCh.segB.u - solvedCh.segA.u;
            var svy = solvedCh.segB.v - solvedCh.segA.v;
            var segLenSq = svx * svx + svy * svy;
            var proj = segLenSq > 1e-6
              ? ((lT1.u - solvedCh.segA.u) * svx + (lT1.v - solvedCh.segA.v) * svy) / segLenSq
              : -1;
            var perpDist = pointToSegmentDist(
              lT1.u, lT1.v,
              solvedCh.segA.u, solvedCh.segA.v,
              solvedCh.segB.u, solvedCh.segB.v
            );

            if (proj > 0.03 && proj < 0.99 && perpDist < 0.08) {
              // Build local polyline [lQ, 1C, 2C, ..., NC, lT1]
              var localPoly = [lQ];
              for (var bi = 0; bi < solvedCh.bounces.length; bi++) {
                localPoly.push(solvedCh.bounces[bi]);
              }
              localPoly.push(lT1);

              // Check premature kiss with 1st object ball (lT1) or 2nd object ball (lT2) before cushion N
              var earlyKiss = false;
              for (var segIdx = 0; segIdx < bankCount; segIdx++) {
                var a = localPoly[segIdx];
                var b = localPoly[segIdx + 1];
                if (pointToSegmentDist(lT1.u, lT1.v, a.u, a.v, b.u, b.v) < 0.34) {
                  earlyKiss = true;
                  break;
                }
                if (lT2 && pointToSegmentDist(lT2.u, lT2.v, a.u, a.v, b.u, b.v) < 0.32) {
                  earlyKiss = true;
                  break;
                }
              }

              if (!earlyKiss) {
                // Compute total path length & 1st cushion incidence angle
                var totalLen = 0;
                for (var li = 0; li < localPoly.length - 1; li++) {
                  totalLen += Math.hypot(
                    localPoly[li + 1].u - localPoly[li].u,
                    localPoly[li + 1].v - localPoly[li].v
                  );
                }

                var b1 = solvedCh.bounces[0];
                var angleDeg = Math.atan2(Math.abs(b1.v - lQ.v), Math.abs(b1.u - lQ.u)) * (180 / Math.PI);
                var anglePenalty = angleDeg < 16 ? (16 - angleDeg) * 1.4 : (angleDeg > 78 ? (angleDeg - 78) * 1.1 : 0);

                // Small bonus if the continuation after lT1 passes near 2nd object ball (lT2)
                var secondBallBonus = 0;
                if (lT2) {
                  var dAfter = pointToSegmentDist(lT2.u, lT2.v, lT1.u, lT1.v, solvedCh.segB.u, solvedCh.segB.v);
                  if (dAfter < 0.85) secondBallBonus = -1.5;
                }

                var score = totalLen + anglePenalty + secondBallBonus;

                // Convert polyline & rail origin back to global canonical coordinates
                var globalPoly = [];
                for (var gi = 0; gi < localPoly.length; gi++) {
                  globalPoly.push(fromSymLocal(localPoly[gi], sym));
                }
                var globalBounces = [];
                for (var gbi = 0; gbi < solvedCh.bounces.length; gbi++) {
                  globalBounces.push(fromSymLocal(solvedCh.bounces[gbi], sym));
                }

                var c1Rounded = round1(solvedC1);
                var c2Rounded = getSecondCushionVal(solvedCh.bounces[1]);
                var c3Rounded = round1(solvedCh.c3Val);
                var cueRounded = round1(c1Rounded + c3Rounded);
                var c4BounceLocal = solvedCh.bounces.length >= 4
                  ? { u: solvedCh.bounces[3].u, v: solvedCh.bounces[3].v, rail: 'short' }
                  : null;
                var c4InfoBank = c4BounceLocal ? getFourthCushionInfo(c4BounceLocal) : null;
                var c5ValBank = solvedCh.bounces.length >= 5
                  ? Math.round((8 - clamp(solvedCh.bounces[4].u, 0, 8)) * 10)
                  : null;

                var candidate = {
                  id: sym.id,
                  sym: sym,
                  bankCount: bankCount,
                  sequence: getBankSeqString(bankCount),
                  patternName: classifyBankPattern(bankCount),
                  cueVal: cueRounded,
                  c1Val: c1Rounded,
                  c2Val: c2Rounded,
                  c3Val: c3Rounded,
                  c4Info: c4InfoBank,
                  c5Val: c5ValBank,
                  railOrigin: fromSymLocal(solvedCh.railOrigin, sym),
                  bounces: globalBounces,
                  polyline: globalPoly,
                  postTargetEnd: fromSymLocal(solvedCh.segB, sym),
                  firstCushionAim: '1C ' + c1Rounded,
                  angleDeg: Math.round(angleDeg),
                  totalLength: Math.round(totalLen * 10) / 10,
                  score: score
                };

                if (!bestRouteForSym || candidate.score < bestRouteForSym.score) {
                  bestRouteForSym = candidate;
                }
              }
            }
          }
        }

        prevC1 = c1;
        prevCross = cross;
      }

      if (bestRouteForSym) {
        routes.push(bestRouteForSym);
      }
    }

    routes.sort(function (a, b) {
      return a.score - b.score;
    });

    return routes.slice(0, 4);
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
