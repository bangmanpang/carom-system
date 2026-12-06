(function (global) {
  'use strict';

  /**
   * 2D Top-Down Carom Billiard Table Renderer (HTML5 Canvas)
   * - Strict 2:1 international playing surface proportions (300x600 portrait / 600x300 landscape)
   * - Zero 3D perspective; crisp HiDPI rendering
   * - Supports Portrait (1:2, default mobile) and Landscape (2:1) orientations
   */

  var PLAY_SHORT = 300;
  var PLAY_LONG = 600;
  var FRAME = 54;
  var CUSHION_NOSE = 10;
  var BALL_RADIUS = 11.5;

  function TableRenderer(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.orientation = 'portrait'; // 'portrait' | 'landscape'
    this.mirrored = false;         // false: default, true: horizontal flip (좌우 반전)
    this.mascotImg = null;         // Optional club mascot character image
    this.logicalWidth = PLAY_SHORT + FRAME * 2;  // 408
    this.logicalHeight = PLAY_LONG + FRAME * 2;  // 708
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this._setupCanvasSize();
  }

  TableRenderer.prototype.setMascotImage = function (img) {
    this.mascotImg = img;
  };

  TableRenderer.prototype.setMirrored = function (mirrored) {
    this.mirrored = Boolean(mirrored);
  };

  TableRenderer.prototype.setOrientation = function (orientation) {
    this.orientation = orientation === 'landscape' ? 'landscape' : 'portrait';
    if (this.orientation === 'portrait') {
      this.logicalWidth = PLAY_SHORT + FRAME * 2;
      this.logicalHeight = PLAY_LONG + FRAME * 2;
    } else {
      this.logicalWidth = PLAY_LONG + FRAME * 2;
      this.logicalHeight = PLAY_SHORT + FRAME * 2;
    }
    this._setupCanvasSize();
  };

  TableRenderer.prototype._setupCanvasSize = function () {
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.canvas.width = Math.round(this.logicalWidth * this.dpr);
    this.canvas.height = Math.round(this.logicalHeight * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  };

  /**
   * Convert canonical table coordinates (u in [0,8], v in [0,4])
   * to logical canvas pixel coordinates { x, y }.
   *
   * Portrait (default):
   *   u = 0 -> bottom, u = 8 -> top
   *   v = 0 -> right,  v = 4 -> left
   *   (Corner 50 is bottom-right; 1C is left long rail; 2C is top short rail; 3C is right long rail)
   *
   * Landscape:
   *   u = 0 -> left,   u = 8 -> right
   *   v = 0 -> bottom, v = 4 -> top
   *   (Corner 50 is bottom-left; 1C is top long rail; 2C is right short rail; 3C is bottom long rail)
   */
  TableRenderer.prototype.tableToCanvas = function (u, v) {
    var x, y;
    if (this.orientation === 'portrait') {
      x = FRAME + ((4 - v) / 4) * PLAY_SHORT;
      y = FRAME + ((8 - u) / 8) * PLAY_LONG;
    } else {
      x = FRAME + (u / 8) * PLAY_LONG;
      y = FRAME + ((4 - v) / 4) * PLAY_SHORT;
    }
    if (this.mirrored) {
      x = this.logicalWidth - x;
    }
    return { x: x, y: y };
  };

  /**
   * Convert logical canvas pixel coordinates { x, y } back to canonical (u, v).
   */
  TableRenderer.prototype.canvasToTable = function (x, y) {
    var lx = this.mirrored ? this.logicalWidth - x : x;
    if (this.orientation === 'portrait') {
      var v = 4 - ((lx - FRAME) / PLAY_SHORT) * 4;
      var u = 8 - ((y - FRAME) / PLAY_LONG) * 8;
      return { u: u, v: v };
    }
    var uL = ((lx - FRAME) / PLAY_LONG) * 8;
    var vL = 4 - ((y - FRAME) / PLAY_SHORT) * 4;
    return { u: uL, v: vL };
  };

  /**
   * Convert client pointer event coordinates into logical canvas { x, y }.
   */
  TableRenderer.prototype.clientToLogical = function (clientX, clientY) {
    var rect = this.canvas.getBoundingClientRect();
    var scaleX = this.logicalWidth / rect.width;
    var scaleY = this.logicalHeight / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  };

  /**
   * Offset a cushion-rail point slightly inward into the playing cloth by BALL_RADIUS
   * so the rendered 2D ball sits tangentially against the cushion rather than overlapping wood.
   */
  TableRenderer.prototype.getBallCenter = function (u, v) {
    var p = this.tableToCanvas(u, v);
    var playLeft = FRAME;
    var playRight = this.logicalWidth - FRAME;
    var playTop = FRAME;
    var playBottom = this.logicalHeight - FRAME;

    var inset = BALL_RADIUS + 1.5;
    var cx = Math.max(playLeft + inset, Math.min(playRight - inset, p.x));
    var cy = Math.max(playTop + inset, Math.min(playBottom - inset, p.y));
    return { x: cx, y: cy, contactX: p.x, contactY: p.y };
  };

  /**
   * Return the list of clickable 1C diamond targets (10..70) in logical canvas coords.
   */
  TableRenderer.prototype.getQuiz1CTargets = function () {
    var targets = [];
    var anchors = global.SystemMath.FIRST_CUSHION_ANCHORS;
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      if (a.val === 0) continue; // 10 ~ 70 are clickable 1C diamond points
      var contact = this.tableToCanvas(a.u, a.v);
      var railPos = this._getFirstCushionRailMarkerPos(a.u, a.v);
      targets.push({
        val: a.val,
        u: a.u,
        v: a.v,
        contactX: contact.x,
        contactY: contact.y,
        railX: railPos.x,
        railY: railPos.y
      });
    }
    return targets;
  };

  TableRenderer.prototype._getFirstCushionRailMarkerPos = function (u, v) {
    var p = this.tableToCanvas(u, v);
    var mx = this.mirrored ? -1 : 1;
    if (this.orientation === 'portrait') {
      // 1C is Left Long Rail (normal) or Right Long Rail (mirrored)
      return { x: p.x - 24 * mx, y: p.y };
    }
    // Landscape: 1C is always Top Long Rail
    return { x: p.x, y: p.y - 24 };
  };

  TableRenderer.prototype._symTableToCanvas = function (u, v, sym) {
    var su = (sym && sym.flipU) ? (8 - u) : u;
    var sv = (sym && sym.flipV) ? (4 - v) : v;
    return this.tableToCanvas(su, sv);
  };

  /**
   * Main render entry point.
   */
  TableRenderer.prototype.render = function (state) {
    var ctx = this.ctx;
    ctx.save();
    ctx.clearRect(0, 0, this.logicalWidth, this.logicalHeight);

    this._drawTableBase(ctx);
    this._drawGridAndSpots(ctx, state.mode);

    if (state.mode === 'bank') {
      var activeSym = (state.selectedBankRoute && state.selectedBankRoute.sym)
        ? state.selectedBankRoute.sym
        : { flipU: false, flipV: false };
      var bankNumState = {
        cueVal: state.selectedBankRoute ? state.selectedBankRoute.cueVal : -999,
        active1CVal: state.selectedBankRoute ? state.selectedBankRoute.c1Val : null,
        active2CVal: state.selectedBankRoute ? state.selectedBankRoute.c2Val : null,
        target3CVal: state.selectedBankRoute ? state.selectedBankRoute.c3Val : -999
      };
      this._drawDiamondsAndNumbers(ctx, bankNumState, activeSym);
      this._drawRailRoleTags(ctx, activeSym);
      this._drawBankScene(ctx, state);
    } else {
      var defaultSym = { flipU: false, flipV: false };
      this._drawDiamondsAndNumbers(ctx, state, defaultSym);
      this._drawRailRoleTags(ctx, defaultSym);
      if (state.mode === 'calculator') {
        this._drawCalculatorScene(ctx, state);
      } else {
        this._drawQuizScene(ctx, state);
      }
    }

    ctx.restore();
  };

  TableRenderer.prototype._drawTableBase = function (ctx) {
    var W = this.logicalWidth;
    var H = this.logicalHeight;
    var playW = W - FRAME * 2;
    var playH = H - FRAME * 2;
    var r = 18;

    // 1. Outer hardwood walnut/mahogany frame
    ctx.save();
    this._roundRect(ctx, 2, 2, W - 4, H - 4, r);
    var woodGrad = ctx.createLinearGradient(0, 0, W, H);
    woodGrad.addColorStop(0, '#4a2c1a');
    woodGrad.addColorStop(0.5, '#331d10');
    woodGrad.addColorStop(1, '#231309');
    ctx.fillStyle = woodGrad;
    ctx.fill();

    // Subtle metallic outer rim highlight
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(217, 175, 114, 0.35)';
    ctx.stroke();

    // Decorative inner rail trim
    this._roundRect(ctx, 7, 7, W - 14, H - 14, r - 4);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255, 224, 178, 0.12)';
    ctx.stroke();
    ctx.restore();

    // 2. Rubber cushion bevel (darker tournament blue)
    ctx.save();
    var cX = FRAME - CUSHION_NOSE;
    var cY = FRAME - CUSHION_NOSE;
    var cW = playW + CUSHION_NOSE * 2;
    var cH = playH + CUSHION_NOSE * 2;
    this._roundRect(ctx, cX, cY, cW, cH, 6);
    ctx.fillStyle = '#063154';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#031c33';
    ctx.stroke();
    ctx.restore();

    // 3. International Tournament Blue Cloth (Simonis 300 Royal Blue)
    ctx.save();
    var clothGrad = ctx.createRadialGradient(
      W * 0.5, H * 0.45, 30,
      W * 0.5, H * 0.5, Math.max(playW, playH) * 0.68
    );
    clothGrad.addColorStop(0, '#127bc0');
    clothGrad.addColorStop(0.55, '#0c6099');
    clothGrad.addColorStop(1, '#084775');
    ctx.fillStyle = clothGrad;
    ctx.fillRect(FRAME, FRAME, playW, playH);

    // Subtle inner cushion shadow along all 4 edges
    ctx.strokeStyle = 'rgba(2, 16, 32, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(FRAME + 1.5, FRAME + 1.5, playW - 3, playH - 3);

    // Crisp playing boundary line
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(FRAME, FRAME, playW, playH);
    ctx.restore();
  };

  TableRenderer.prototype._drawGridAndSpots = function (ctx, mode) {
    ctx.save();
    // Subtle diamond reference grid inside cloth
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.065)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 5]);

    for (var u = 1; u <= 7; u++) {
      var a = this.tableToCanvas(u, 0);
      var b = this.tableToCanvas(u, 4);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (var v = 1; v <= 3; v++) {
      var c = this.tableToCanvas(0, v);
      var d = this.tableToCanvas(8, v);
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Carom baulk/head/center spots (3 traditional reference spots)
    var spots = [
      { u: 2, v: 2 },
      { u: 4, v: 2 },
      { u: 6, v: 2 }
    ];
    for (var i = 0; i < spots.length; i++) {
      var sp = this.tableToCanvas(spots[i].u, spots[i].v);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.fill();
    }

    // Club Mascot circular emblem imprinted cleanly at center of table felt (large, no caption text)
    var center = this.tableToCanvas(4, 2);
    if (this.mascotImg && this.mascotImg.complete && this.mascotImg.naturalWidth > 0) {
      var emblemR = 122;
      ctx.save();
      ctx.globalAlpha = 0.52;

      // Soft ambient halo behind emblem
      ctx.beginPath();
      ctx.arc(center.x, center.y, emblemR + 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(4, 28, 52, 0.4)';
      ctx.fill();

      // Circular clip for the mascot illustration
      ctx.save();
      ctx.beginPath();
      ctx.arc(center.x, center.y, emblemR, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(
        this.mascotImg,
        center.x - emblemR,
        center.y - emblemR,
        emblemR * 2,
        emblemR * 2
      );
      ctx.restore();

      // Subtle gold tournament emblem ring
      ctx.beginPath();
      ctx.arc(center.x, center.y, emblemR, 0, Math.PI * 2);
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
      ctx.stroke();

      ctx.restore();
    } else {
      ctx.font = '700 11px "Pretendard", "Noto Sans KR", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(mode === 'bank' ? 'FIVE & HALF BANK' : 'FIVE & HALF', center.x, center.y - 7);
      ctx.font = '600 9px "Pretendard", "Noto Sans KR", system-ui, sans-serif';
      ctx.fillText('3-CUSHION SYSTEM', center.x, center.y + 7);
    }
    ctx.restore();
  };

  TableRenderer.prototype._drawDiamondShape = function (ctx, x, y, size, fillColor, strokeColor) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size * 0.85, y);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size * 0.85, y);
    ctx.closePath();
    ctx.fillStyle = fillColor || '#f5deb3';
    ctx.fill();
    if (strokeColor) {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  };

  TableRenderer.prototype._drawDiamondsAndNumbers = function (ctx, state, sym) {
    var isPortrait = this.orientation === 'portrait';
    var flipU = Boolean(sym && sym.flipU);
    var flipV = Boolean(sym && sym.flipV);
    var mx = isPortrait
      ? ((this.mirrored !== flipV) ? -1 : 1)
      : ((this.mirrored !== flipU) ? -1 : 1);
    var my = isPortrait
      ? (flipU ? -1 : 1)
      : (flipV ? -1 : 1);
    var SM = global.SystemMath;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 1. Physical inlaid diamonds along all 4 rails
    for (var u = 1; u <= 7; u++) {
      var p1C = this._symTableToCanvas(u, 4, sym);
      var p3C = this._symTableToCanvas(u, 0, sym);
      if (isPortrait) {
        this._drawDiamondShape(ctx, p1C.x - 23 * mx, p1C.y, 4.3, '#e8d5a3', 'rgba(0,0,0,0.45)');
        this._drawDiamondShape(ctx, p3C.x + 23 * mx, p3C.y, 4.3, '#e8d5a3', 'rgba(0,0,0,0.45)');
      } else {
        this._drawDiamondShape(ctx, p1C.x, p1C.y - 23 * my, 4.3, '#e8d5a3', 'rgba(0,0,0,0.45)');
        this._drawDiamondShape(ctx, p3C.x, p3C.y + 23 * my, 4.3, '#e8d5a3', 'rgba(0,0,0,0.45)');
      }
    }
    for (var v = 1; v <= 3; v++) {
      var pCueShort = this._symTableToCanvas(0, v, sym);
      var p2C = this._symTableToCanvas(8, v, sym);
      if (isPortrait) {
        this._drawDiamondShape(ctx, pCueShort.x, pCueShort.y + 23 * my, 4.3, '#e8d5a3', 'rgba(0,0,0,0.45)');
        this._drawDiamondShape(ctx, p2C.x, p2C.y - 23 * my, 4.3, '#e8d5a3', 'rgba(0,0,0,0.45)');
      } else {
        this._drawDiamondShape(ctx, pCueShort.x - 23 * mx, pCueShort.y, 4.3, '#e8d5a3', 'rgba(0,0,0,0.45)');
        this._drawDiamondShape(ctx, p2C.x + 23 * mx, p2C.y, 4.3, '#e8d5a3', 'rgba(0,0,0,0.45)');
      }
    }

    // 2. 1st Cushion Numbers (1쿠션수 - Sky Cyan) on outer rail
    var firstAnchors = SM.FIRST_CUSHION_ANCHORS;
    for (var i = 0; i < firstAnchors.length; i++) {
      var fa = firstAnchors[i];
      var fp = this._symTableToCanvas(fa.u, fa.v, sym);
      var isHighlighted1C = state.active1CVal !== null && Math.abs(state.active1CVal - fa.val) < 1.8;
      var fx = isPortrait ? fp.x - 41 * mx : fp.x;
      var fy = isPortrait ? fp.y : fp.y - 41 * my;

      if (fa.val === 0) {
        fx = isPortrait ? fp.x - 36 * mx : fp.x + 12 * mx;
        fy = isPortrait ? fp.y - 14 * my : fp.y - 38 * my;
      }

      ctx.font = (isHighlighted1C ? '800 12px' : '700 10.5px') + ' "Pretendard", system-ui, sans-serif';
      ctx.fillStyle = isHighlighted1C ? '#7dd3fc' : 'rgba(56, 189, 248, 0.92)';
      ctx.fillText(fa.label, fx, fy);
    }

    // 3. Cue Ball Numbers (수구수 - Amber Gold) on outer wooden rail
    var cueAnchors = SM.CUE_ANCHORS;
    for (var j = 0; j < cueAnchors.length; j++) {
      var ca = cueAnchors[j];
      var cp = this._symTableToCanvas(ca.u, ca.v, sym);
      var isHighlightedCue = Math.abs(state.cueVal - ca.val) < 1.8;
      var cx, cy;

      if (ca.rail === 'corner') {
        cx = isPortrait ? cp.x + 36 * mx : cp.x - 36 * mx;
        cy = cp.y + 36 * my;
      } else if (ca.rail === 'long') {
        cx = isPortrait ? cp.x + 41 * mx : cp.x;
        cy = isPortrait ? cp.y : cp.y + 41 * my;
      } else {
        cx = isPortrait ? cp.x : cp.x - 41 * mx;
        cy = isPortrait ? cp.y + 41 * my : cp.y;
      }

      if (ca.rail === 'corner') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, 12.5, 0, Math.PI * 2);
        ctx.fillStyle = isHighlightedCue ? 'rgba(251, 191, 36, 0.35)' : 'rgba(251, 191, 36, 0.14)';
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = isHighlightedCue ? '#fbbf24' : 'rgba(251, 191, 36, 0.5)';
        ctx.stroke();
        ctx.restore();
      }

      ctx.font = (isHighlightedCue ? '800 12px' : '700 10.5px') + ' "Pretendard", system-ui, sans-serif';
      ctx.fillStyle = isHighlightedCue ? '#fde68a' : 'rgba(251, 191, 36, 0.92)';
      ctx.fillText(ca.label, cx, cy);
    }

    // 4. 3rd Cushion Numbers (3쿠션수 - Coral Rose) on inner cloth edge
    var thirdAnchors = SM.THIRD_CUSHION_ANCHORS;
    for (var k = 0; k < thirdAnchors.length; k++) {
      var ta = thirdAnchors[k];
      var tp = this._symTableToCanvas(ta.u, ta.v, sym);
      var isHighlighted3C = Math.abs(state.target3CVal - ta.val) < 1.8;
      var tx, ty;

      if (ta.val === 0) {
        tx = tp.x - 14 * mx;
        ty = isPortrait ? tp.y + 13 * my : tp.y - 13 * my;
      } else if (ta.val === 70) {
        tx = isPortrait ? tp.x - 14 * mx : tp.x + 15 * mx;
        ty = tp.y - 14 * my;
      } else if (ta.rail === 'long') {
        tx = isPortrait ? tp.x - 16 * mx : tp.x;
        ty = isPortrait ? tp.y : tp.y - 15 * my;
      } else {
        tx = isPortrait ? tp.x : tp.x + 16 * mx;
        ty = isPortrait ? tp.y - 15 * my : tp.y;
      }

      ctx.save();
      this._roundRect(ctx, tx - 10, ty - 7.5, 20, 15, 4);
      ctx.fillStyle = isHighlighted3C ? 'rgba(244, 63, 94, 0.45)' : 'rgba(6, 26, 46, 0.52)';
      ctx.fill();
      if (isHighlighted3C) {
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#fda4af';
        ctx.stroke();
      }
      ctx.restore();

      ctx.font = (isHighlighted3C ? '800 10.5px' : '700 9.5px') + ' "Pretendard", system-ui, sans-serif';
      ctx.fillStyle = isHighlighted3C ? '#ffe4e6' : '#fda4af';
      ctx.fillText(ta.label, tx, ty + 0.5);
    }

    // 5. 2nd Cushion Numbers (2쿠션수: 10, 20, 30 from 1C corner -> 3C corner) on inner 2C rail edge
    var secondAnchors = [
      { v: 3, val: 10, label: '10' },
      { v: 2, val: 20, label: '20' },
      { v: 1, val: 30, label: '30' }
    ];
    for (var s2 = 0; s2 < secondAnchors.length; s2++) {
      var sa = secondAnchors[s2];
      var sp2 = this._symTableToCanvas(8, sa.v, sym);
      var isHighlighted2C = state.active2CVal !== null && state.active2CVal !== undefined && Math.abs(state.active2CVal - sa.val) < 2.2;
      var s2x = isPortrait ? sp2.x : sp2.x - 16 * mx;
      var s2y = isPortrait ? sp2.y + 15 * my : sp2.y;

      ctx.save();
      this._roundRect(ctx, s2x - 10, s2y - 7.5, 20, 15, 4);
      ctx.fillStyle = isHighlighted2C ? 'rgba(45, 212, 191, 0.38)' : 'rgba(6, 26, 46, 0.48)';
      ctx.fill();
      if (isHighlighted2C) {
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#5eead4';
        ctx.stroke();
      }
      ctx.restore();

      ctx.font = (isHighlighted2C ? '800 10px' : '700 9px') + ' "Pretendard", system-ui, sans-serif';
      ctx.fillStyle = isHighlighted2C ? '#ccfbf1' : '#5eead4';
      ctx.fillText(sa.label, s2x, s2y + 0.5);
    }

    ctx.restore();
  };

  TableRenderer.prototype._drawRailRoleTags = function (ctx, sym) {
    var isPortrait = this.orientation === 'portrait';
    var flipU = Boolean(sym && sym.flipU);
    var flipV = Boolean(sym && sym.flipV);
    var isLeftRightSwapped = isPortrait ? (this.mirrored !== flipV) : (this.mirrored !== flipU);
    var isTopBottomSwapped = isPortrait ? flipU : flipV;

    ctx.save();
    ctx.font = '700 9.5px "Pretendard", "Noto Sans KR", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (isPortrait) {
      var y2C = isTopBottomSwapped ? this.logicalHeight - 13 : 13;
      var yTopCorner = isTopBottomSwapped ? this.logicalHeight - 18 : 18;
      var yBotCorner = isTopBottomSwapped ? 24 : this.logicalHeight - 24;

      ctx.fillStyle = 'rgba(226, 232, 240, 0.6)';
      ctx.fillText('2쿠션 (2C)', this.logicalWidth / 2, y2C);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.fillText('1쿠션', isLeftRightSwapped ? this.logicalWidth - 24 : 24, yTopCorner);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.fillText('수구/3C', isLeftRightSwapped ? 26 : this.logicalWidth - 26, yTopCorner);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.78)';
      ctx.fillText('수구수', isLeftRightSwapped ? this.logicalWidth - 28 : 28, yBotCorner);
    } else {
      var y1C = isTopBottomSwapped ? this.logicalHeight - 22 : 22;
      var yCueTag = isTopBottomSwapped ? 15 : this.logicalHeight - 15;

      ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.fillText('1쿠션', isLeftRightSwapped ? this.logicalWidth - 28 : 28, y1C);
      ctx.save();
      ctx.translate(isLeftRightSwapped ? 13 : this.logicalWidth - 13, this.logicalHeight / 2);
      ctx.rotate(isLeftRightSwapped ? -Math.PI / 2 : Math.PI / 2);
      ctx.fillStyle = 'rgba(226, 232, 240, 0.6)';
      ctx.fillText('2쿠션 (2C)', 0, 0);
      ctx.restore();
      ctx.fillStyle = 'rgba(251, 191, 36, 0.78)';
      ctx.fillText('수구/3C', isLeftRightSwapped ? 52 : this.logicalWidth - 52, yCueTag);
    }

    ctx.restore();
  };

  TableRenderer.prototype._drawCalculatorScene = function (ctx, state) {
    var shot = state.shot;
    var cuePos = state.cuePos || global.SystemMath.cueValueToPos(state.cueVal);
    var c3Pos = global.SystemMath.thirdCushionValueToPos(state.target3CVal);
    var displayCueVal = (shot && shot.cueVal !== undefined && shot.cueVal !== null)
      ? shot.cueVal
      : state.cueVal;

    // 1. Draw dashed trajectory if valid (including sighting extension line if cue is inside cloth)
    if (shot && shot.valid) {
      this._drawTrajectory(ctx, shot, {
        lineColor: '#38bdf8',
        glowColor: 'rgba(56, 189, 248, 0.35)',
        dash: [8, 6],
        lineWidth: 2.6,
        showBadges: true,
        badgePrefix: ''
      });
    } else {
      // Draw subtle warning notice inside center of cloth
      var mid = this.tableToCanvas(4, 2);
      ctx.save();
      this._roundRect(ctx, mid.x - 118, mid.y - 24, 236, 48, 10);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.65)';
      ctx.stroke();

      ctx.font = '700 11.5px "Pretendard", "Noto Sans KR", system-ui, sans-serif';
      ctx.fillStyle = '#fca5a5';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('경로 계산 불가', mid.x, mid.y - 7);
      ctx.font = '500 10px "Pretendard", "Noto Sans KR", system-ui, sans-serif';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('수구를 뒤로 이동하거나 3쿠션수를 줄여보세요', mid.x, mid.y + 9);
      ctx.restore();
    }

    // 2. Draw Target 1 (Red 3C Ball) & Target 2 (Yellow 2nd Object Ball)
    var tBall = this.getBallCenter(c3Pos.u, c3Pos.v);
    this._drawTargetBall(ctx, tBall, state.target3CVal, state.dragging === 'target', true);

    if (state.calcYellowPos) {
      var yPos = this.tableToCanvas(state.calcYellowPos.u, state.calcYellowPos.v);
      this._drawFreeBall(ctx, yPos.x, yPos.y, {
        label: '2적',
        isDragging: state.dragging === 'calcYellow',
        haloColor: 'rgba(250, 204, 21, 0.88)',
        haloFill: state.dragging === 'calcYellow' ? 'rgba(250, 204, 21, 0.34)' : 'rgba(250, 204, 21, 0.14)',
        gradStops: ['#fef08a', '#facc15', '#b45309'],
        stroke: '#fef9c3',
        textColor: '#422006'
      });
    }

    // 3. Draw Cue Ball (either on rail or freely inside cloth)
    var cBall = this.getBallCenter(cuePos.u, cuePos.v);
    var isFree = Boolean(shot && shot.isFreePos);
    this._drawCueBall(ctx, cBall, displayCueVal, state.dragging === 'cue', true, isFree);
  };

  TableRenderer.prototype._drawQuizScene = function (ctx, state) {
    var stage = state.stage;
    if (!stage) return;

    var cueVal = stage.cueBallPos.systemValue;
    var c3Val = stage.target3CushionPos.systemValue;
    var cuePos = global.SystemMath.cueValueToPos(cueVal);
    var c3Pos = global.SystemMath.thirdCushionValueToPos(c3Val);

    // 1. Highlight 1st Cushion rail edge while awaiting tap in Quiz Mode
    if (!state.quizAnswered) {
      var railStart = this.tableToCanvas(8, 4);
      var railEnd = this.tableToCanvas(0, 4);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(railStart.x, railStart.y);
      ctx.lineTo(railEnd.x, railEnd.y);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Draw interactive 1C diamond touch targets along 1st Cushion rail
    var targets = this.getQuiz1CTargets();
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      var isHovered = state.hovered1CVal === t.val;
      var isChosen = state.quizChosen1C === t.val;
      var isCorrectAnswer = state.quizAnswered && stage.correct1CushionValue === t.val;

      this._drawQuiz1CTargetNode(ctx, t, {
        answered: state.quizAnswered,
        isHovered: isHovered,
        isChosen: isChosen,
        isCorrectAnswer: isCorrectAnswer,
        pulsePhase: state.pulsePhase || 0
      });
    }

    // 2. If answered, render trajectories
    if (state.quizAnswered) {
      // If user chose wrong, show their missed trajectory in dashed coral-red first
      if (!state.quizIsCorrect && state.quizUserShot) {
        this._drawTrajectory(ctx, state.quizUserShot, {
          lineColor: '#fb7185',
          glowColor: 'rgba(251, 113, 133, 0.25)',
          dash: [5, 5],
          lineWidth: 2.2,
          showBadges: false,
          isMissed: true
        });
      }

      // Always render the correct Five & Half trajectory in bright emerald/cyan!
      if (state.quizCorrectShot && state.quizCorrectShot.valid) {
        this._drawTrajectory(ctx, state.quizCorrectShot, {
          lineColor: '#34d399',
          glowColor: 'rgba(52, 211, 153, 0.42)',
          dash: [9, 5],
          lineWidth: 3.0,
          showBadges: true
        });
      }
    }

    // 4. Draw fixed Target 1 (Red 3C Ball), Target 2 (Yellow 2nd Object Ball), & Cue Ball
    var tBall = this.getBallCenter(c3Pos.u, c3Pos.v);
    this._drawTargetBall(ctx, tBall, c3Val, false, false);

    // Place 2nd object ball (yellow) along the stage's 3C -> 4C scoring line
    var refShot = global.SystemMath.calculateShot(cueVal, c3Val);
    if (refShot && refShot.points && refShot.points.c3 && refShot.points.c4) {
      var yU = refShot.points.c3.u + (refShot.points.c4.u - refShot.points.c3.u) * 0.58;
      var yV = refShot.points.c3.v + (refShot.points.c4.v - refShot.points.c3.v) * 0.58;
      var yPt = this.tableToCanvas(yU, yV);
      this._drawFreeBall(ctx, yPt.x, yPt.y, {
        label: '2적',
        isDragging: false,
        showHalo: false,
        gradStops: ['#fef08a', '#facc15', '#b45309'],
        stroke: '#fef9c3',
        textColor: '#422006'
      });
    }

    var cBall = this.getBallCenter(cuePos.u, cuePos.v);
    this._drawCueBall(ctx, cBall, cueVal, false, false, false);
  };

  TableRenderer.prototype._drawQuiz1CTargetNode = function (ctx, t, opts) {
    ctx.save();
    var pulse = 0.5 + 0.5 * Math.sin((opts.pulsePhase || 0) * 3.2);

    if (!opts.answered) {
      // Inviting touch ring right on the 1C cushion diamond
      var ringRadius = opts.isHovered ? 13.5 : 10.5 + pulse * 1.8;
      ctx.beginPath();
      ctx.arc(t.contactX, t.contactY, ringRadius, 0, Math.PI * 2);
      ctx.fillStyle = opts.isHovered
        ? 'rgba(56, 189, 248, 0.45)'
        : 'rgba(56, 189, 248, ' + (0.16 + pulse * 0.12).toFixed(2) + ')';
      ctx.fill();
      ctx.lineWidth = opts.isHovered ? 2.2 : 1.5;
      ctx.strokeStyle = opts.isHovered ? '#e0f2fe' : '#38bdf8';
      ctx.stroke();

      // Center dot
      ctx.beginPath();
      ctx.arc(t.contactX, t.contactY, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#e0f2fe';
      ctx.fill();
    } else if (opts.isCorrectAnswer) {
      ctx.beginPath();
      ctx.arc(t.contactX, t.contactY, 12.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(52, 211, 153, 0.35)';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#34d399';
      ctx.stroke();
    } else if (opts.isChosen) {
      ctx.beginPath();
      ctx.arc(t.contactX, t.contactY, 11.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(251, 113, 133, 0.35)';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#fb7185';
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(t.contactX, t.contactY, 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.fill();
    }

    ctx.restore();
  };

  TableRenderer.prototype._drawTrajectory = function (ctx, shot, style) {
    var pts = shot.points;
    if (!pts || !pts.c1 || !pts.c2 || !pts.c3) return;

    var pCueCenter = this.getBallCenter(pts.cue.u, pts.cue.v);
    var p0 = { x: pCueCenter.x, y: pCueCenter.y };
    var p1 = this.tableToCanvas(pts.c1.u, pts.c1.v);
    var p2 = this.tableToCanvas(pts.c2.u, pts.c2.v);
    var p3 = this.tableToCanvas(pts.c3.u, pts.c3.v);
    var p4 = pts.c4 ? this.tableToCanvas(pts.c4.u, pts.c4.v) : null;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Soft outer glow under dashed line (Cue -> 1C -> 2C -> 3C -> 4C)
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    if (p4) {
      ctx.lineTo(p4.x, p4.y);
    }
    ctx.strokeStyle = style.glowColor;
    ctx.lineWidth = style.lineWidth + 4.5;
    ctx.setLineDash([]);
    ctx.stroke();

    // Backward sighting extension line (Rail Origin -> Interior Cue Ball) when cue is placed inside cloth
    if (shot.isFreePos && pts.railOrigin) {
      var pOrigin = this.tableToCanvas(pts.railOrigin.u, pts.railOrigin.v);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pOrigin.x, pOrigin.y);
      ctx.lineTo(p0.x, p0.y);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Glowing amber anchor ring on the Cue Ball Rail showing the projected 수구수 origin
      ctx.beginPath();
      ctx.arc(pOrigin.x, pOrigin.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.3)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fbbf24';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pOrigin.x, pOrigin.y, 2.4, 0, Math.PI * 2);
      ctx.fillStyle = '#fef3c7';
      ctx.fill();
      ctx.restore();
    }

    // Primary dashed trajectory (Cue -> 1C -> 2C -> 3C)
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.strokeStyle = style.lineColor;
    ctx.lineWidth = style.lineWidth;
    ctx.setLineDash(style.dash);
    ctx.stroke();

    // Extended 3C -> 4C trajectory segment (clear continuous dashed line to 4th cushion)
    if (p4) {
      ctx.beginPath();
      ctx.moveTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.strokeStyle = style.isMissed ? style.lineColor : '#a78bfa';
      ctx.globalAlpha = style.isMissed ? 0.5 : 0.92;
      ctx.lineWidth = style.lineWidth * 0.95;
      ctx.setLineDash([7, 5]);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.setLineDash([]);

    // Directional chevrons at the midpoint of every segment (including 3C -> 4C)
    this._drawSegmentArrow(ctx, p0, p1, style.lineColor);
    this._drawSegmentArrow(ctx, p1, p2, style.lineColor);
    this._drawSegmentArrow(ctx, p2, p3, style.lineColor);
    if (p4) {
      this._drawSegmentArrow(ctx, p3, p4, style.isMissed ? style.lineColor : '#a78bfa');
    }

    if (style.showBadges) {
      // Cushion bounce badges: 1C, 2C, and 4C (3C is marked by red target ball)
      this._drawCushionBadge(ctx, p1.x, p1.y, '1C', style.lineColor);
      this._drawCushionBadge(ctx, p2.x, p2.y, '2C', '#2dd4bf');
      if (p4) {
        this._drawCushionBadge(ctx, p4.x, p4.y, '4C', '#a78bfa');
      }

      // Floating coordinate pills for 1C, 2C, and 4C
      this._drawCoordPill(ctx, p1, '1C: ' + shot.c1Val, style.lineColor, 34, 24);
      if (shot.c2Val !== null && shot.c2Val !== undefined) {
        this._drawCoordPill(ctx, p2, '2C: ' + shot.c2Val, '#2dd4bf', 32, 30);
      }
      if (p4 && shot.c4Info) {
        this._drawCoordPill(ctx, p4, '4C: ' + shot.c4Info.label, '#a78bfa', 38, 28);
      }
    } else if (style.isMissed) {
      // Mark missed landing point with an X marker
      ctx.beginPath();
      ctx.arc(p3.x, p3.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(251, 113, 133, 0.9)';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(p3.x - 3, p3.y - 3);
      ctx.lineTo(p3.x + 3, p3.y + 3);
      ctx.moveTo(p3.x + 3, p3.y - 3);
      ctx.lineTo(p3.x - 3, p3.y + 3);
      ctx.stroke();
    }

    ctx.restore();
  };

  /* ==================== Five & Half 3·4·5 Bank Mode Renderer ==================== */

  TableRenderer.prototype._drawBankScene = function (ctx, state) {
    var route = state.selectedBankRoute;
    var bankCount = state.bankCount || 3;

    var palette = {
      3: { line: '#38bdf8', glow: 'rgba(56, 189, 248, 0.34)' },
      4: { line: '#a78bfa', glow: 'rgba(167, 139, 250, 0.34)' },
      5: { line: '#fbbf24', glow: 'rgba(251, 191, 36, 0.34)' }
    };
    var col = palette[bankCount] || palette[3];

    // 1. Draw selected Five & Half N-bank dashed trajectory
    if (route && route.polyline && route.polyline.length >= 2) {
      var canvasPts = [];
      for (var i = 0; i < route.polyline.length; i++) {
        canvasPts.push(this.tableToCanvas(route.polyline[i].u, route.polyline[i].v));
      }

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Amber dotted sighting extension line (Cue Rail Origin -> Cue Ball) matching Five & Half 수구수
      if (route.railOrigin) {
        var pOrigin = this.tableToCanvas(route.railOrigin.u, route.railOrigin.v);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pOrigin.x, pOrigin.y);
        ctx.lineTo(canvasPts[0].x, canvasPts[0].y);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.82)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(pOrigin.x, pOrigin.y, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.32)';
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = '#fbbf24';
        ctx.stroke();
        ctx.restore();
      }

      // Soft outer glow
      ctx.beginPath();
      ctx.moveTo(canvasPts[0].x, canvasPts[0].y);
      for (var g = 1; g < canvasPts.length; g++) {
        ctx.lineTo(canvasPts[g].x, canvasPts[g].y);
      }
      ctx.strokeStyle = col.glow;
      ctx.lineWidth = 7;
      ctx.setLineDash([]);
      ctx.stroke();

      // Main dashed trajectory
      ctx.beginPath();
      ctx.moveTo(canvasPts[0].x, canvasPts[0].y);
      for (var d = 1; d < canvasPts.length; d++) {
        ctx.lineTo(canvasPts[d].x, canvasPts[d].y);
      }
      ctx.strokeStyle = col.line;
      ctx.lineWidth = 2.6;
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Directional arrows on each segment
      for (var s = 0; s < canvasPts.length - 1; s++) {
        this._drawSegmentArrow(ctx, canvasPts[s], canvasPts[s + 1], col.line);
      }

      // Cushion bounce badges 1C .. NC
      for (var b = 0; b < route.bounces.length; b++) {
        var bp = canvasPts[b + 1];
        var badgeColor = b === 0 ? col.line
          : (b === 1 ? '#2dd4bf'
          : (b === 2 ? '#fb7185'
          : (b === 3 ? '#a78bfa' : '#34d399')));
        this._drawCushionBadge(ctx, bp.x, bp.y, (b + 1) + 'C', badgeColor);
      }

      // Floating Five & Half coordinate pills for 1C, 2C, 3C, 4C (and 5C)
      this._drawCoordPill(ctx, canvasPts[1], '1C: ' + route.c1Val, col.line, 34, 24);
      if (route.c2Val !== null && route.c2Val !== undefined && canvasPts[2]) {
        this._drawCoordPill(ctx, canvasPts[2], '2C: ' + route.c2Val, '#2dd4bf', 32, 30);
      }
      if (route.c3Val !== null && route.c3Val !== undefined && canvasPts[3]) {
        this._drawCoordPill(ctx, canvasPts[3], '3C: ' + route.c3Val, '#fb7185', 34, 24);
      }
      if (route.c4Info && canvasPts[4]) {
        this._drawCoordPill(ctx, canvasPts[4], '4C: ' + route.c4Info.label, '#a78bfa', 38, 28);
      }
      if (route.c5Val !== null && route.c5Val !== undefined && canvasPts[5]) {
        this._drawCoordPill(ctx, canvasPts[5], '5C: ' + route.c5Val, '#34d399', 34, 24);
      }

      ctx.restore();
    } else {
      // No clean Five & Half route found notice
      var mid = this.tableToCanvas(4, 2);
      ctx.save();
      this._roundRect(ctx, mid.x - 122, mid.y - 24, 244, 48, 10);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.65)';
      ctx.stroke();

      ctx.font = '700 11.5px "Pretendard", "Noto Sans KR", system-ui, sans-serif';
      ctx.fillStyle = '#fca5a5';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('유효한 파이브&하프 ' + bankCount + '뱅크 경로 없음', mid.x, mid.y - 7);
      ctx.font = '500 10px "Pretendard", "Noto Sans KR", system-ui, sans-serif';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('수구나 적구 위치를 조금 이동해 보세요', mid.x, mid.y + 9);
      ctx.restore();
    }

    // 2. Draw ALL 3 Carom Balls: 2 Object Balls (Red 1적구 + Yellow 2적구) & White Cue Ball (수구)
    var pCue = this.tableToCanvas(state.bankCuePos.u, state.bankCuePos.v);
    var pTarget1 = this.tableToCanvas(state.bankTargetPos.u, state.bankTargetPos.v);
    var pTarget2 = this.tableToCanvas(state.bankTarget2Pos.u, state.bankTarget2Pos.v);

    // Yellow 2nd Object Ball (2적구)
    this._drawFreeBall(ctx, pTarget2.x, pTarget2.y, {
      label: '2적',
      isDragging: state.dragging === 'bankTarget2',
      showHalo: true,
      haloColor: 'rgba(250, 204, 21, 0.88)',
      haloFill: state.dragging === 'bankTarget2' ? 'rgba(250, 204, 21, 0.34)' : 'rgba(250, 204, 21, 0.14)',
      gradStops: ['#fef08a', '#facc15', '#b45309'],
      stroke: '#fef9c3',
      textColor: '#422006'
    });

    // Red 1st Object Ball (1적구 - Primary Bank Target)
    this._drawFreeBall(ctx, pTarget1.x, pTarget1.y, {
      label: '1적',
      isDragging: state.dragging === 'bankTarget',
      showHalo: true,
      haloColor: 'rgba(244, 63, 94, 0.88)',
      haloFill: state.dragging === 'bankTarget' ? 'rgba(244, 63, 94, 0.34)' : 'rgba(244, 63, 94, 0.14)',
      gradStops: ['#fda4af', '#ef4444', '#991b1b'],
      stroke: '#fecdd3',
      textColor: '#ffffff'
    });

    // White Cue Ball (수구)
    this._drawFreeBall(ctx, pCue.x, pCue.y, {
      label: route ? String(route.cueVal) : '수구',
      isDragging: state.dragging === 'bankCue',
      showHalo: true,
      haloColor: 'rgba(251, 191, 36, 0.88)',
      haloFill: state.dragging === 'bankCue' ? 'rgba(251, 191, 36, 0.34)' : 'rgba(251, 191, 36, 0.14)',
      gradStops: ['#ffffff', '#f8fafc', '#cbd5e1'],
      stroke: '#fbbf24',
      textColor: '#0f172a'
    });
  };

  TableRenderer.prototype._drawFreeBall = function (ctx, x, y, opts) {
    ctx.save();

    // Drag halo (optional)
    if (opts.showHalo !== false) {
      ctx.beginPath();
      ctx.arc(x, y, opts.isDragging ? BALL_RADIUS + 9 : BALL_RADIUS + 5.5, 0, Math.PI * 2);
      ctx.fillStyle = opts.haloFill;
      ctx.fill();
      ctx.lineWidth = opts.isDragging ? 2 : 1.2;
      ctx.strokeStyle = opts.haloColor;
      ctx.setLineDash(opts.isDragging ? [] : [3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Soft top-down shadow
    ctx.beginPath();
    ctx.arc(x + 2, y + 2.5, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fill();

    // 2D top-down ball
    var grad = ctx.createRadialGradient(x - 3.5, y - 3.5, 1.5, x, y, BALL_RADIUS);
    grad.addColorStop(0, opts.gradStops[0]);
    grad.addColorStop(0.55, opts.gradStops[1]);
    grad.addColorStop(1, opts.gradStops[2]);

    ctx.beginPath();
    ctx.arc(x, y, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = opts.stroke;
    ctx.stroke();

    var textStr = String(opts.label);
    var fSize = textStr.length >= 4 ? 7.5 : 8.5;
    ctx.font = '800 ' + fSize + 'px "Pretendard", "Noto Sans KR", system-ui, sans-serif';
    ctx.fillStyle = opts.textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(textStr, x, y + 0.5);

    ctx.restore();
  };

  TableRenderer.prototype._drawSegmentArrow = function (ctx, from, to, color) {
    var dx = to.x - from.x;
    var dy = to.y - from.y;
    var dist = Math.hypot(dx, dy);
    if (dist < 36) return;

    var mx = (from.x + to.x) * 0.5;
    var my = (from.y + to.y) * 0.5;
    var angle = Math.atan2(dy, dx);

    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(5, 0);
    ctx.lineTo(-4, -4.5);
    ctx.lineTo(-1.8, 0);
    ctx.lineTo(-4, 4.5);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  };

  TableRenderer.prototype._drawCoordPill = function (ctx, anchorPt, label, borderColor, pushX, pushY) {
    if (!anchorPt) return;
    var center = this.tableToCanvas(4, 2);
    var dx = center.x - anchorPt.x;
    var dy = center.y - anchorPt.y;
    var len = Math.hypot(dx, dy) || 1;

    ctx.save();
    ctx.font = '800 9.5px "Pretendard", "Noto Sans KR", system-ui, sans-serif';
    var tw = ctx.measureText(label).width;
    var halfW = tw / 2 + 7;
    var halfH = 9;

    var px = anchorPt.x + (dx / len) * (pushX || 32);
    var py = anchorPt.y + (dy / len) * (pushY || 26);

    px = Math.max(FRAME + halfW + 4, Math.min(this.logicalWidth - FRAME - halfW - 4, px));
    py = Math.max(FRAME + halfH + 4, Math.min(this.logicalHeight - FRAME - halfH - 4, py));

    this._roundRect(ctx, px - halfW, py - halfH, halfW * 2, halfH * 2, 9);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fill();
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = borderColor;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px, py + 0.5);
    ctx.restore();
  };

  TableRenderer.prototype._drawCushionBadge = function (ctx, x, y, text, color) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 9.5, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.font = '800 8.5px "Pretendard", system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  };

  TableRenderer.prototype._drawCueBall = function (ctx, ball, cueVal, isDragging, isDraggable, isFree) {
    ctx.save();

    // Cushion anchor dot (only when resting on the rail itself)
    if (!isFree) {
      ctx.beginPath();
      ctx.arc(ball.contactX, ball.contactY, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
    }

    // Drag halo
    if (isDraggable) {
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, isDragging ? BALL_RADIUS + 9 : BALL_RADIUS + 5.5, 0, Math.PI * 2);
      ctx.fillStyle = isDragging ? 'rgba(251, 191, 36, 0.34)' : 'rgba(251, 191, 36, 0.14)';
      ctx.fill();
      ctx.lineWidth = isDragging ? 2 : 1.2;
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.setLineDash(isDragging ? [] : [3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Soft top-down shadow
    ctx.beginPath();
    ctx.arc(ball.x + 2, ball.y + 2.5, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fill();

    // Ivory White 2D top-down Cue Ball
    var grad = ctx.createRadialGradient(
      ball.x - 3.5, ball.y - 3.5, 1.5,
      ball.x, ball.y, BALL_RADIUS
    );
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.65, '#f8fafc');
    grad.addColorStop(1, '#cbd5e1');

    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#fbbf24';
    ctx.stroke();

    // Cue ball value inside ball (auto-fit decimal values)
    var cueText = String(cueVal);
    var cueFontSize = cueText.length >= 4 ? 8 : 9.5;
    ctx.font = '800 ' + cueFontSize + 'px "Pretendard", system-ui, sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cueText, ball.x, ball.y + 0.5);

    ctx.restore();
  };

  TableRenderer.prototype._drawTargetBall = function (ctx, ball, c3Val, isDragging, isDraggable) {
    ctx.save();

    // Exact 3C cushion contact target ring
    ctx.beginPath();
    ctx.arc(ball.contactX, ball.contactY, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(244, 63, 94, 0.32)';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#fb7185';
    ctx.stroke();

    // Drag halo
    if (isDraggable) {
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, isDragging ? BALL_RADIUS + 9 : BALL_RADIUS + 5.5, 0, Math.PI * 2);
      ctx.fillStyle = isDragging ? 'rgba(244, 63, 94, 0.34)' : 'rgba(244, 63, 94, 0.14)';
      ctx.fill();
      ctx.lineWidth = isDragging ? 2 : 1.2;
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.85)';
      ctx.setLineDash(isDragging ? [] : [3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Soft top-down shadow
    ctx.beginPath();
    ctx.arc(ball.x + 2, ball.y + 2.5, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fill();

    // Carom Red 2D top-down Object/Target Ball
    var grad = ctx.createRadialGradient(
      ball.x - 3.5, ball.y - 3.5, 1.5,
      ball.x, ball.y, BALL_RADIUS
    );
    grad.addColorStop(0, '#fda4af');
    grad.addColorStop(0.45, '#ef4444');
    grad.addColorStop(1, '#991b1b');

    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#fecdd3';
    ctx.stroke();

    // Target value inside ball
    ctx.font = '800 9.5px "Pretendard", system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(c3Val), ball.x, ball.y + 0.5);

    ctx.restore();
  };

  TableRenderer.prototype._roundRect = function (ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  global.TableRenderer = TableRenderer;
})(window);
